import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TRIP_CACHE_MAX, TRIP_SOCKET_TRIPS_MAX, TRIP_TTL_MS, fetchTripStops, makeTripService, parseTripRequest, serviceDate, tripAllowed } from '../live/src/trip.mjs';

const KEY = 'secret-key-not-real-123';
const T0 = Date.UTC(2026, 11, 20, 18, 0, 0);
const row = (n) => ({ stopId: `s${n}`, stopName: `Stop ${n}`, stopSequence: n, tripStopStatus: 'Scheduled', predictedArrivalTime: T0 + n, predictedDepartureTime: T0 + n + 1, scheduledArrivalTime: T0 + n - 5, scheduledDepartureTime: T0 + n - 4, lat: 39.7, lng: -104.9 });
const ok = (times) => ({ ok: true, status: 200, json: async () => ({ data: { tripTimes: { times } } }) });
const counter = (make) => { const f = async (url, init) => { f.calls.push({ url, init }); return make(init, f.calls.length); }; f.calls = []; return f; };
const service = (fetchImpl, extra = {}) => { let t = T0; const s = makeTripService({ getKey: () => KEY, fetchImpl, now: () => t, ...extra }); s.advance = (ms) => { t += ms; }; return s; };

test('parseTripRequest accepts a trip message and rejects bad input', () => {
  assert.equal(parseTripRequest('{"type":"trip","tripId":"abc"}'), 'abc');
  for (const bad of [null, 5, '', 'nope', '[]', '{"type":"trip"}', '{"type":"trip","tripId":""}', '{"type":"trip","tripId":7}', '{"type":"stops","tripId":"a"}', `{"type":"trip","tripId":"${'x'.repeat(200)}"}`, '{"type":"trip","tripId":"a\\nb"}', `{"type":"trip","tripId":"a","pad":"${'x'.repeat(600)}"}`]) {
    assert.equal(parseTripRequest(bad), null, String(bad).slice(0, 40));
  }
});

test('serviceDate follows RTD\'s 3 a.m. Denver boundary', () => {
  assert.equal(serviceDate(new Date('2026-12-20T09:30:00Z')), '2026-12-19'); // 2:30 a.m. MST
  assert.equal(serviceDate(new Date('2026-12-20T10:30:00Z')), '2026-12-20'); // 3:30 a.m. MST
});

test('a reply carries the stops in RTD\'s names, the time, and one request', async () => {
  const f = counter(() => ok([row(1), row(2)]));
  const s = service(f);
  const r = await s.trip('t1');
  assert.deepEqual(Object.keys(r), ['type', 'tripId', 'stops', 'at']);
  assert.equal(r.stops.length, 2);
  assert.deepEqual(r.stops[0], { stopId: 's1', stopName: 'Stop 1', stopSequence: 1, status: 'Scheduled', predictedArrival: T0 + 1, predictedDeparture: T0 + 2, scheduledArrival: T0 - 4, scheduledDeparture: T0 - 3, lat: 39.7, lng: -104.9 });
  assert.equal(r.at, T0);
  const sent = JSON.parse(f.calls[0].init.body);
  assert.equal(sent.variables.id, 't1');
  assert.equal(f.calls[0].init.headers['x-api-key'], KEY);
});

test('cache hit within 15 s, refetch after', async () => {
  const f = counter(() => ok([row(1)]));
  const s = service(f);
  await s.trip('t1');
  s.advance(TRIP_TTL_MS - 1);
  const hit = await s.trip('t1');
  assert.equal(f.calls.length, 1);
  assert.equal(hit.at, T0);
  s.advance(2);
  await s.trip('t1');
  assert.equal(f.calls.length, 2);
});

test('concurrent requests for one trip share one call', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const f = counter(async () => { await gate; return ok([row(1)]); });
  const s = service(f);
  const all = Promise.all([s.trip('t1'), s.trip('t1'), s.trip('t1')]);
  release();
  const rs = await all;
  assert.equal(f.calls.length, 1);
  assert.ok(rs.every((r) => r.stops.length === 1));
});

test('the cache is capped, oldest out first', async () => {
  const f = counter(() => ok([row(1)]));
  const s = service(f, { max: 3 });
  for (const id of ['a', 'b', 'c', 'd']) await s.trip(id);
  assert.equal(s.cacheSize(), 3);
  await s.trip('a');
  assert.equal(f.calls.length, 5, 'a was evicted');
  assert.ok(TRIP_CACHE_MAX > 0);
});

test('failures answer with a short error and the key is never in it', async () => {
  const logs = [];
  for (const make of [() => ({ ok: false, status: 403, json: async () => ({}) }), () => { throw Object.assign(new Error(`boom ${KEY}`), { name: 'TimeoutError' }); }, () => ({ ok: true, status: 200, json: async () => { throw new Error(KEY); } }), () => ({ ok: true, status: 200, json: async () => ({ errors: [{ message: KEY }] }) })]) {
    const s = service(counter(make), { log: (m) => logs.push(m) });
    const r = await s.trip('t1');
    assert.equal(r.type, 'trip');
    assert.equal(r.tripId, 't1');
    assert.equal(typeof r.error, 'string');
    assert.ok(r.error.length < 30);
    assert.ok(!JSON.stringify(r).includes(KEY));
  }
  assert.ok(!logs.join('\n').includes(KEY));
});

test('no key, and a key problem backs off without calling RTD again', async () => {
  const noneLogs = [];
  const none = makeTripService({ getKey: () => undefined, fetchImpl: counter(() => ok([])), log: (m) => noneLogs.push(m) });
  assert.equal((await none.trip('t')).error, 'unavailable');
  assert.match(noneLogs.join('\n'), /no-key/, 'the log says the key was missing');
  const f = counter(() => ({ ok: false, status: 401, json: async () => ({}) }));
  const logs = [];
  const s = service(f, { log: (m) => logs.push(m) });
  await s.trip('a');
  const r = await s.trip('b');
  assert.equal(f.calls.length, 1);
  assert.equal(r.error, 'unavailable');
  assert.match(logs.join('\n'), /backoff/, 'the skipped request says it was the back-off');
});

test('one transient bad reply is retried inside the request, not turned into a lockout', async () => {
  // The full query and the base-field fallback both fail once (a bad reply), then RTD answers.
  let n = 0;
  const f = counter(() => (++n <= 2 ? { ok: true, status: 200, json: async () => ({ errors: [{ message: 'upstream hiccup' }] }) } : ok([row(1)])));
  const logs = [];
  const s = service(f, { log: (m) => logs.push(m), retryDelayMs: 0 });
  const r = await s.trip('t1');
  assert.equal(f.calls.length, 3, 'the first request waited for the retry');
  assert.equal(r.stops.length, 1);
  assert.ok(!logs.join('\n').includes('unavailable'));
  // The retry did not poison the shared back-off: the next trip still asks RTD.
  assert.equal((await s.trip('t2')).stops.length, 1);
  assert.equal(f.calls.length, 4);
});

test('a schema that refuses the departure fields falls back to the known fields, once', async () => {
  const f = counter((init) => (JSON.parse(init.body).query.includes('predictedDepartureTime') ? { ok: true, status: 200, json: async () => ({ errors: [{ message: 'Cannot query field' }] }) } : ok([{ ...row(1), predictedDepartureTime: undefined, scheduledDepartureTime: undefined }])));
  const state = { base: false };
  const stops = await fetchTripStops({ key: KEY, tripId: 't', fetchImpl: f, state });
  assert.equal(f.calls.length, 2);
  assert.equal(stops[0].predictedDeparture, null);
  await fetchTripStops({ key: KEY, tripId: 't2', fetchImpl: f, state });
  assert.equal(f.calls.length, 3);
});

test('a trip RTD does not know is an empty list, not an error', async () => {
  const f = counter(() => ({ ok: true, status: 200, json: async () => ({ data: { tripTimes: null } }) }));
  assert.deepEqual((await service(f).trip('t')).stops, []);
});

test('tripAllowed: one request per trip per 2 s per socket', () => {
  const seen = {};
  assert.equal(tripAllowed(seen, 'a', 1000), true);
  assert.equal(tripAllowed(seen, 'a', 2500), false);
  assert.equal(tripAllowed(seen, 'b', 2500), true);
  assert.equal(tripAllowed(seen, 'a', 3000), true);
});

test('tripAllowed: a socket cannot send unlimited distinct trip ids', () => {
  const seen = {};
  for (let i = 0; i < TRIP_SOCKET_TRIPS_MAX; i++) assert.equal(tripAllowed(seen, `t${i}`, 1000 + i), true);
  assert.equal(tripAllowed(seen, 'new', 5000), false, 'over the cap');
  assert.equal(tripAllowed(seen, 't0', 5000), true, 'a tracked trip still allowed after its gap');
  assert.equal(tripAllowed(seen, 'new', 62_000), true, 'window passed');
});
