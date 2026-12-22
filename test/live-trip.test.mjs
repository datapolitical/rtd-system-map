import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TRIP_CACHE_MAX, TRIP_HOLD_MS, TRIP_SOCKET_TRIPS_MAX, TRIP_TTL_MS, fetchTripStops, makeTripService, parseTripRequest, serviceDate, tripAllowed } from '../live/src/trip.mjs';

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

// ---- A bad reply holds its own trip; the shared wait needs three different trips (#1047) ----
const idOf = (init) => JSON.parse(init.body).variables.id;
const callsFor = (f, id) => f.calls.filter((c) => idOf(c.init) === id).length;
const REPLIES = {
  'not json': () => ({ ok: true, status: 200, json: async () => { throw new Error(KEY); } }),
  'graphql errors': () => ({ ok: true, status: 200, json: async () => ({ errors: [{ message: KEY, extensions: { code: 'INTERNAL_SERVER_ERROR' } }] }) }),
  'no data': () => ({ ok: true, status: 200, json: async () => ({ data: null }) }),
  'times not a list': () => ({ ok: true, status: 200, json: async () => ({ data: { tripTimes: { times: KEY } } }) }),
};
// A fetch where a trip whose id starts with "bad" gets `reply` and every other trip is fine.
const mixed = (reply = REPLIES['not json']) => counter((init) => (idOf(init).startsWith('bad') ? reply() : ok([row(1)])));
const logged = (extra = {}) => { const logs = []; return { logs, extra: { retryDelayMs: 0, log: (m) => logs.push(m), ...extra } }; };
const failedLines = (logs) => logs.filter((m) => m.startsWith('live trip: failed'));

test('a bad reply that survives the retry holds only that trip for 60 s; other trips keep working', async () => {
  const f = mixed();
  const { logs, extra } = logged();
  const s = service(f, extra);
  assert.equal((await s.trip('bad1')).error, 'unavailable');
  assert.equal(callsFor(f, 'bad1'), 2, 'the request and its one retry');
  assert.equal((await s.trip('good1')).stops.length, 1, 'one bad trip does not block another');
  s.advance(TRIP_HOLD_MS - 1);
  assert.equal((await s.trip('bad1')).error, 'unavailable', 'a repeat tap on the bad trip is refused');
  assert.equal(callsFor(f, 'bad1'), 2, 'without a call to RTD');
  assert.match(logs.join('\n'), /live trip: unavailable reason=held wait=1s trip=bad1/);
  assert.equal((await s.trip('good2')).stops.length, 1, 'and the shared back-off never started');
  assert.ok(!logs.join('\n').includes('reason=backoff'));
  s.advance(1);
  assert.equal((await s.trip('bad1')).error, 'unavailable');
  assert.equal(callsFor(f, 'bad1'), 4, 'after 60 s the trip is tried again');
  assert.equal(s.heldSize(), 1);
  s.advance(TRIP_HOLD_MS);
  await s.trip('bad2');
  assert.equal(s.heldSize(), 1, 'a hold that has run out is forgotten, not kept');
});

test('a bad reply says which kind it was and which trip, never RTD\'s text or the key; the reply message is unchanged', async () => {
  for (const [kind, reply] of Object.entries(REPLIES)) {
    const { logs, extra } = logged();
    const r = await service(mixed(reply), extra).trip('bad-x');
    assert.deepEqual(r, { type: 'trip', tripId: 'bad-x', error: 'unavailable' });
    const text = logs.join('\n');
    assert.match(text, new RegExp(`^live trip: retry detail=bad reply kind=${kind}.* trip=bad-x$`, 'm'));
    assert.match(text, new RegExp(`^live trip: failed detail=bad reply kind=${kind}.* hold=60s trip=bad-x$`, 'm'));
    assert.ok(!text.includes(KEY), kind);
    if (kind === 'graphql errors') assert.match(text, /kind=graphql errors code=INTERNAL_SERVER_ERROR hold=60s/);
  }
});

test('a GraphQL error code is logged only when it is a short identifier that is not the key', async () => {
  const logFor = async (errors) => {
    const { logs, extra } = logged();
    await service(counter(() => ({ ok: true, status: 200, json: async () => ({ errors }) })), extra).trip('bad1');
    return logs.join('\n');
  };
  assert.match(await logFor([{ message: KEY, extensions: { code: 'GRAPHQL_VALIDATION_FAILED' } }]), /kind=graphql errors code=GRAPHQL_VALIDATION_FAILED hold=60s/);
  assert.match(await logFor([{ message: 'x', extensions: { type: 'Auth:Error.v1' } }]), /code=Auth:Error\.v1/);
  for (const code of [KEY, `x ${KEY}`, 'has space', 'a'.repeat(61), '', 7, null, 'new\nline', { KEY }]) {
    const text = await logFor([{ message: KEY, extensions: { code } }]);
    assert.ok(!text.includes('code='), String(code));
    assert.ok(!text.includes(KEY), String(code));
  }
});

test('three different trips in a row ending in a bad reply start a 30 s wait for every trip; it doubles to 5 minutes; a success resets it', async () => {
  const f = mixed();
  const { logs, extra } = logged();
  const s = service(f, extra);
  const bad = (id) => s.trip(id);
  const lastFailed = () => failedLines(logs).at(-1);
  // Every trip is refused for `ms`, without a call to RTD, and the wait is over after exactly that long.
  const blockedFor = async (ms, id) => {
    s.advance(ms - 1);
    const n = f.calls.length;
    assert.equal((await s.trip(id)).error, 'unavailable');
    assert.equal(f.calls.length, n, `no call to RTD in the last ms of a ${ms / 1000} s wait`);
    s.advance(1);
  };
  await bad('bad1');
  await bad('bad2');
  assert.ok(!logs.join('\n').includes('backoff='), 'two different trips are not three');
  await bad('bad3');
  assert.match(lastFailed(), / backoff=30s trip=bad3$/);
  const refused = f.calls.length;
  assert.equal((await s.trip('good1')).error, 'unavailable', 'a good trip is refused too while the wait lasts');
  assert.equal(f.calls.length, refused);
  assert.match(logs.at(-1), /^live trip: unavailable reason=backoff wait=30s$/);
  await blockedFor(30_000, 'probe0');
  for (const [i, secs] of [[4, 60], [5, 120], [6, 240], [7, 300], [8, 300]]) {
    await bad(`bad${i}`);
    assert.match(lastFailed(), new RegExp(` backoff=${secs}s trip=bad${i}$`), `wait after bad${i}`);
    await blockedFor(secs * 1000, `probe${i}`);
  }
  assert.equal((await s.trip('good2')).stops.length, 1, 'after the wait a good trip works');
  await bad('bad9');
  await bad('bad10');
  assert.ok(!lastFailed().includes('backoff='), 'the success started the count again');
  await bad('bad11');
  assert.match(lastFailed(), / backoff=30s trip=bad11$/, 'and the wait again at 30 s');
});

test('a success between bad replies starts the count again', async () => {
  const f = mixed();
  const { logs, extra } = logged();
  const s = service(f, extra);
  await s.trip('bad1');
  await s.trip('bad2');
  assert.equal((await s.trip('good1')).stops.length, 1);
  await s.trip('bad3');
  await s.trip('bad4');
  assert.ok(!logs.join('\n').includes('backoff='));
  assert.equal((await s.trip('good2')).stops.length, 1, 'trips are still served');
});

test('the same trip asked by several sockets counts once, and trips already in flight together start one wait, not several', async () => {
  const gated = () => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    return { release, f: counter(async (init) => { await gate; return idOf(init).startsWith('bad') ? REPLIES['not json']() : ok([row(1)]); }) };
  };
  {
    const { release, f } = gated();
    const { logs, extra } = logged();
    const s = service(f, extra);
    const all = Promise.all([s.trip('bad1'), s.trip('bad1'), s.trip('bad1'), s.trip('bad2')]);
    release();
    assert.ok((await all).every((r) => r.error === 'unavailable'));
    assert.equal(callsFor(f, 'bad1'), 2, 'one request and its retry, not one per socket');
    assert.equal(failedLines(logs).filter((m) => m.endsWith('trip=bad1')).length, 1, 'one outcome');
    assert.ok(!logs.join('\n').includes('backoff='), 'bad1 counted once: two different trips, not four');
    await s.trip('bad3');
    assert.match(failedLines(logs).at(-1), / backoff=30s trip=bad3$/, 'a third different trip starts the wait');
  }
  {
    const { release, f } = gated();
    const { logs, extra } = logged();
    const s = service(f, extra);
    const all = Promise.all(['bad1', 'bad2', 'bad3', 'bad4', 'bad5'].map((id) => s.trip(id)));
    release();
    await all;
    assert.deepEqual(logs.filter((m) => m.includes(' backoff=')).map((m) => m.match(/ backoff=\S+/)[0]), [' backoff=30s'], 'one wait of 30 s, not 30, 60, 120');
    s.advance(30_000);
    assert.equal((await s.trip('good1')).stops.length, 1, 'and it ends after 30 s');
  }
});

test('401 and 403 are unchanged: every trip is refused at once for 5 minutes, doubling to 30, and three sockets on one trip count once', async () => {
  for (const status of [401, 403]) {
    const f = counter(() => ({ ok: false, status, json: async () => ({}) }));
    const { logs, extra } = logged();
    const s = service(f, extra);
    const rs = await Promise.all([s.trip('t1'), s.trip('t1'), s.trip('t1')]);
    assert.ok(rs.every((r) => r.error === 'unavailable'));
    assert.equal(f.calls.length, 1, 'no retry for the key, and one call for three sockets');
    assert.deepEqual(logs.filter((m) => m.includes(' backoff=')), [`live trip: failed detail=HTTP ${status} backoff=5min trip=t1`]);
    assert.equal(s.heldSize(), 0, 'the key is no single trip\'s fault: nothing is held');
    let wait = 5;
    for (const next of [10, 20, 30, 30]) {
      s.advance(wait * 60_000 - 1);
      const n = f.calls.length;
      assert.equal((await s.trip('other')).error, 'unavailable');
      assert.equal(f.calls.length, n, `still refused for ${wait} minutes`);
      s.advance(1);
      await s.trip(`again${next}`);
      assert.equal(logs.filter((m) => m.includes(' backoff=')).at(-1), `live trip: failed detail=HTTP ${status} backoff=${next}min trip=again${next}`);
      wait = next;
    }
  }
});

test('the memory of held trips is size-capped like the cache, oldest out first', async () => {
  const f = mixed();
  const s = service(f, { retryDelayMs: 0, max: 2 });
  for (const n of [1, 2, 3]) { await s.trip(`bad${n}`); await s.trip(`good${n}`); } // a success between each, so no shared wait starts
  assert.equal(s.heldSize(), 2);
  const [b1, b3] = [callsFor(f, 'bad1'), callsFor(f, 'bad3')];
  await s.trip('bad3');
  assert.equal(callsFor(f, 'bad3'), b3, 'bad3 is still held');
  await s.trip('bad1');
  assert.equal(callsFor(f, 'bad1'), b1 + 2, 'bad1 was forgotten, so RTD is asked again');
});

test('no log line carries the key, whatever the bad reply, hold or wait', async () => {
  const { logs, extra } = logged();
  const s = service(mixed(REPLIES['graphql errors']), extra);
  for (const id of ['bad1', 'bad1', 'bad2', 'bad3', 'bad1', 'probe']) await s.trip(id); // the second bad1 is held; after bad3 every trip waits
  for (const reply of [REPLIES['not json'], REPLIES['no data'], REPLIES['times not a list'], () => { throw new Error(KEY); }]) {
    await service(mixed(reply), extra).trip('bad4');
  }
  assert.ok(logs.length > 8);
  assert.ok(!logs.join('\n').includes(KEY));
  assert.ok(!logs.join('\n').includes('secret'));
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
