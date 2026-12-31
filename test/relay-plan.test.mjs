// Trip planning for the iPhone app (live/src/plan.mjs, POST /plan on the relay): the request's checks, Denver time,
// RTD's answer in the app's shape, the three limits and the day's count surviving a restart, and the planner staying
// apart from the vehicle polling. Places are public ones (Union Station, the Museum of Nature & Science, Civic Center,
// the Anschutz campus); the two fixtures are RTD's own answers for them, recorded once. No key, no network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { PLAN_ALL_PER_MINUTE, PLAN_AREA, PLAN_BODY_MAX, PLAN_DAY_KEY, PLAN_PER_DAY, PLAN_PER_PERSON_PER_MINUTE, PLAN_PERSON_HEADER, PLAN_QUERY, PLAN_TIMEOUT_MS, PlanError, denverClock, fetchPlan, inPlanArea, makePlanLimits, makePlanService, parsePlanRequest, plannerTime, readCapped, tripsFrom } from '../live/src/plan.mjs';

registerHooks({
  resolve: (spec, ctx, next) => (spec === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject { constructor(c, e) { this.ctx = c; this.env = e; } }', shortCircuit: true } : next(spec, ctx)),
});

const KEY = 'test-key-not-real-0001';
const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')).data.otp2_gtfs_plan.itineraries;
const UNION_MUSEUM = fixture('plan-union-museum.json'); // a long walk, then two bus trips
const CIVIC_ANSCHUTZ = fixture('plan-civic-anschutz.json');
const UNION = { lat: 39.7527, lon: -105.0 };
const MUSEUM = { lat: 39.7475, lon: -104.9428 };
const T0 = Date.UTC(2026, 11, 31, 20, 0, 0); // 1 p.m. in Denver
const S0 = T0 / 1000;
const body = (o = {}) => JSON.stringify({ v: 1, from: UNION, to: MUSEUM, arriveBy: false, time: S0 + 600, n: 3, ...o });
const post = (text, headers = {}) => new Request('https://live-room.internal/plan', { method: 'POST', body: text, headers });
const answer = (itineraries) => new Response(JSON.stringify({ data: { otp2_gtfs_plan: { itineraries } } }), { status: 200 });
const counter = (make) => { const f = async (url, init) => { f.calls.push({ url, init }); return make(init, f.calls.length); }; f.calls = []; return f; };
const person = (i) => i.toString(16).padStart(16, '0');
const asHeader = (i) => ({ [PLAN_PERSON_HEADER]: person(i) });

function service({ fetchImpl = counter(() => answer(UNION_MUSEUM)), store = new Map(), t = { ms: T0 }, ...extra } = {}) {
  const logs = [];
  const s = makePlanService({ getKey: () => KEY, fetchImpl, now: () => t.ms, load: async () => store.get(PLAN_DAY_KEY), save: async (v) => { store.set(PLAN_DAY_KEY, v); }, log: (m) => logs.push(m), ...extra });
  return Object.assign(s, { fetchImpl, store, t, logs });
}

// ---- the request -------------------------------------------------------------------------------------------------

test('a good request is read, its coordinates rounded to 4 decimals, n and arriveBy defaulted', () => {
  const got = parsePlanRequest(JSON.stringify({ v: 1, from: { lat: 39.752749, lon: -105.000051 }, to: MUSEUM, time: S0 + 5.9 }), S0);
  assert.deepEqual(got, { plan: { from: { lat: 39.7527, lon: -105.0001 }, to: MUSEUM, arriveBy: false, time: S0 + 5, n: 3 } });
  assert.deepEqual(parsePlanRequest(body({ arriveBy: true, n: 1 }), S0).plan, { from: UNION, to: MUSEUM, arriveBy: true, time: S0 + 600, n: 1 });
});

test('anything malformed is a bad-request', () => {
  const bad = [
    'nope', '', '[]', 'null', '7', '"x"',
    body({ v: 2 }), body({ v: '1' }), JSON.stringify({ from: UNION, to: MUSEUM, time: S0 }),
    body({ from: null }), body({ to: [39.7, -104.9] }), body({ from: { lat: '39.7', lon: -104.9 } }), body({ from: { lat: 39.7 } }),
    body({ from: { lat: 91, lon: -104.9 } }), body({ to: { lat: 39.7, lon: -181 } }),
    '{"v":1,"from":{"lat":1e999,"lon":-104.9},"to":{"lat":39.7,"lon":-104.9},"time":1}',
    body({ arriveBy: 'yes' }), body({ arriveBy: 1 }),
    body({ time: '1798750000' }), body({ time: null }), JSON.stringify({ v: 1, from: UNION, to: MUSEUM }),
    body({ time: S0 - 3601 }), body({ time: S0 + 8 * 86400 + 1 }),
    body({ n: 0 }), body({ n: 4 }), body({ n: 1.5 }), body({ n: '2' }), body({ n: null }),
  ];
  for (const b of bad) assert.deepEqual(parsePlanRequest(b, S0), { error: 'bad-request' }, b.slice(0, 80));
});

test('the time may be from an hour ago to eight days ahead, edges included', () => {
  assert.ok(parsePlanRequest(body({ time: S0 - 3600 }), S0).plan);
  assert.ok(parsePlanRequest(body({ time: S0 + 8 * 86400 }), S0).plan);
});

test('a place outside RTD\'s service area is outside-area; the whole district, airport included, is inside', () => {
  const colorado = { 'Colorado Springs': [38.8339, -104.8214], 'Fort Collins': [40.5853, -105.0844], Cheyenne: [41.14, -104.8202], 'Grand Junction': [39.0639, -108.5506] };
  for (const [name, [lat, lon]] of Object.entries(colorado)) {
    assert.deepEqual(parsePlanRequest(body({ to: { lat, lon } }), S0), { error: 'outside-area' }, name);
    assert.deepEqual(parsePlanRequest(body({ from: { lat, lon } }), S0), { error: 'outside-area' }, name);
  }
  const inside = { 'Denver International Airport': [39.8561, -104.6737], Boulder: [40.0176, -105.2797], Longmont: [40.1672, -105.1019], 'Castle Rock': [39.3722, -104.8561], Evergreen: [39.6333, -105.3172], Nederland: [39.9614, -105.5108], 'Union Station': [39.7527, -105.0], Littleton: [39.6133, -105.0166] };
  for (const [name, [lat, lon]] of Object.entries(inside)) assert.ok(inPlanArea({ lat, lon }), name);
  // Malformed wins over outside-area: both are reported as the request's own fault, but a bad shape is not a place at all.
  assert.deepEqual(parsePlanRequest(body({ to: { lat: 'x', lon: 0 } }), S0), { error: 'bad-request' });
  assert.ok(PLAN_AREA.south < 39.4 && PLAN_AREA.north > 40.2 && PLAN_AREA.west < -105.5 && PLAN_AREA.east > -104.6, JSON.stringify(PLAN_AREA));
});

test('the body is capped at 1 KB, by its declared size and by what is actually read', async () => {
  assert.equal(PLAN_BODY_MAX, 1024);
  assert.equal(await readCapped(post(body())), body());
  assert.equal(await readCapped(post('x'.repeat(1025))), null);
  assert.equal(await readCapped(post('x'.repeat(1024))), 'x'.repeat(1024));
  // A body that lies about its size, or has none declared, is still stopped at the cap.
  assert.equal(await readCapped(post('x'.repeat(5000), { 'content-length': '10' })), null);
  const stream = new ReadableStream({ pull(c) { c.enqueue(new TextEncoder().encode('y'.repeat(400))); } });
  assert.equal(await readCapped(new Request('https://live-room.internal/plan', { method: 'POST', body: stream, duplex: 'half' })), null);
  assert.equal(await readCapped(post(new Uint8Array([0xff, 0xfe, 0x7b]))), null); // not UTF-8
  const s = service();
  const res = await s.handle(post(' '.repeat(2000) + body()));
  assert.equal(res.status, 400);
  assert.equal(s.fetchImpl.calls.length, 0);
});

// ---- Denver time -------------------------------------------------------------------------------------------------

const at = (iso) => Date.parse(iso) / 1000;

test('Denver date and time: winter, summer, and midnight is 00:00 and not 24:00', () => {
  assert.deepEqual(plannerTime(at('2026-12-31T20:00:00Z'), false), { date: '2026-12-31', time: '13:00' }); // MST, UTC-7
  assert.deepEqual(plannerTime(at('2027-07-01T18:00:00Z'), false), { date: '2027-07-01', time: '12:00' }); // MDT, UTC-6
  assert.deepEqual(plannerTime(at('2027-01-01T07:00:00Z'), false), { date: '2027-01-01', time: '00:00' });
  assert.deepEqual(plannerTime(at('2027-01-01T06:59:00Z'), false), { date: '2026-12-31', time: '23:59' });
  assert.equal(denverClock(at('2027-01-01T07:00:00Z')).secondsOfDay, 0);
});

test('rounding to the minute never makes the answer worse: arrive-by rounds down, leave rounds up, across midnight', () => {
  const justBeforeMidnight = at('2027-01-01T06:59:30Z'); // 23:59:30 on the 31st
  assert.deepEqual(plannerTime(justBeforeMidnight, true), { date: '2026-12-31', time: '23:59' });
  assert.deepEqual(plannerTime(justBeforeMidnight, false), { date: '2027-01-01', time: '00:00' });
  assert.deepEqual(plannerTime(at('2027-01-01T07:00:00Z'), true), { date: '2027-01-01', time: '00:00' }); // on the minute: unchanged
  assert.deepEqual(plannerTime(at('2027-01-01T07:00:00Z'), false), { date: '2027-01-01', time: '00:00' });
  assert.deepEqual(plannerTime(at('2026-12-31T20:00:01Z'), false), { date: '2026-12-31', time: '13:01' });
});

test('Denver time across the clock changes: spring forward 2027-03-14, fall back 2027-11-07', () => {
  // 2:00 a.m. MST becomes 3:00 a.m. MDT; 2:30 never happens.
  assert.deepEqual(plannerTime(at('2027-03-14T08:59:00Z'), false), { date: '2027-03-14', time: '01:59' });
  assert.deepEqual(plannerTime(at('2027-03-14T09:00:00Z'), false), { date: '2027-03-14', time: '03:00' });
  assert.deepEqual(plannerTime(at('2027-03-14T08:59:30Z'), false), { date: '2027-03-14', time: '03:00' }); // leave: rounds up over the gap
  assert.deepEqual(plannerTime(at('2027-03-14T08:59:30Z'), true), { date: '2027-03-14', time: '01:59' });
  // 2:00 a.m. MDT becomes 1:00 a.m. MST; the hour from 1:00 to 2:00 happens twice.
  assert.deepEqual(plannerTime(at('2027-11-07T06:59:00Z'), false), { date: '2027-11-07', time: '00:59' });
  assert.deepEqual(plannerTime(at('2027-11-07T07:00:00Z'), false), { date: '2027-11-07', time: '01:00' });
  assert.deepEqual(plannerTime(at('2027-11-07T08:00:00Z'), false), { date: '2027-11-07', time: '01:00' });
  assert.deepEqual(plannerTime(at('2027-11-07T09:00:00Z'), false), { date: '2027-11-07', time: '02:00' });
  // The day the clocks go back is 25 hours long; midnight to midnight still reads as dates.
  assert.deepEqual(plannerTime(at('2027-11-08T06:59:00Z'), false), { date: '2027-11-07', time: '23:59' });
  assert.deepEqual(plannerTime(at('2027-11-08T07:00:00Z'), false), { date: '2027-11-08', time: '00:00' });
});

// ---- RTD's answer, in the app's shape ---------------------------------------------------------------------------------

test('the question to RTD is the fixed query with the places and the Denver time as variables', async () => {
  const f = counter(() => answer(UNION_MUSEUM));
  const plan = { from: UNION, to: MUSEUM, arriveBy: true, time: at('2027-01-01T06:59:30Z'), n: 2 };
  await fetchPlan({ key: KEY, plan, fetchImpl: f });
  const other = { from: { lat: 39.7401, lon: -104.987 }, to: { lat: 39.7454, lon: -104.838 }, arriveBy: false, time: S0, n: 3 };
  await fetchPlan({ key: KEY, plan: other, fetchImpl: f });
  assert.equal(f.calls.length, 2, 'one try each, no retry');
  const [first, second] = f.calls.map((c) => JSON.parse(c.init.body));
  assert.equal(first.query, PLAN_QUERY);
  assert.equal(second.query, PLAN_QUERY, 'the query text does not depend on the request');
  assert.ok(!first.query.includes('39.7') && !first.query.includes('105'));
  assert.deepEqual(first.variables, { from: UNION, to: MUSEUM, date: '2026-12-31', time: '23:59', arriveBy: true, n: 3 });
  assert.deepEqual(second.variables, { from: other.from, to: other.to, date: '2026-12-31', time: '13:00', arriveBy: false, n: 4 });
  assert.equal(f.calls[0].init.method, 'POST');
  assert.equal(f.calls[0].init.headers['x-api-key'], KEY);
  assert.ok(!f.calls[0].init.body.includes(KEY), 'the key goes in a header only');
  assert.match(PLAN_QUERY, /otp2_gtfs_plan/);
  assert.doesNotMatch(PLAN_QUERY, /otpPlan/);
});

test('RTD\'s itineraries become the contract\'s trips: seconds, no feed prefix, walk-only left out', () => {
  const trips = tripsFrom(UNION_MUSEUM, 3);
  assert.equal(trips.length, 2, 'the 77-minute walk is not a transit trip');
  const t = trips[0];
  assert.deepEqual(Object.keys(t), ['start', 'end', 'duration', 'walkMeters', 'legs']);
  assert.deepEqual(Object.keys(t.legs[0]), ['mode', 'start', 'end', 'live', 'meters', 'route', 'trip', 'serviceDate', 'from', 'to']);
  assert.deepEqual(Object.keys(t.legs[0].from), ['name', 'lat', 'lon', 'stop']);
  assert.equal(t.duration, 2153);
  assert.equal(t.walkMeters, 1207);
  assert.equal(t.start, 1798749005);
  assert.equal(t.end, 1798751158);
  assert.equal(t.legs.length, 3);
  assert.deepEqual(t.legs.map((l) => l.mode), ['WALK', 'BUS', 'WALK']);
  const [walk, bus] = t.legs;
  assert.deepEqual(walk, { mode: 'WALK', start: 1798749005, end: 1798749274, live: false, meters: 317, route: null, trip: null, serviceDate: null, from: { name: 'Origin', lat: 39.7527, lon: -105, stop: null }, to: { name: '17th St & Market St', lat: walk.to.lat, lon: walk.to.lon, stop: '20745' } });
  assert.equal(bus.route, '15L');
  assert.equal(bus.trip, '116040033');
  assert.equal(bus.serviceDate, '2026-12-31');
  assert.equal(bus.live, true);
  assert.equal(bus.meters, 5541);
  assert.equal(bus.to.stop, '35543');
  assert.equal(tripsFrom(UNION_MUSEUM, 1).length, 1);
  assert.equal(tripsFrom(CIVIC_ANSCHUTZ, 3).length, 3);
  assert.equal(tripsFrom([UNION_MUSEUM[0]], 3).length, 0, 'only a walk: no transit trip');
  assert.deepEqual(tripsFrom([], 3), []);
  assert.ok(!JSON.stringify(trips).includes('"1:'), 'no feed prefix anywhere');
});

test('a reply that is not the shape asked for is an error, never "no trip"', () => {
  for (const bad of [null, {}, [null], [{ legs: [] , walkDistance: 0 }], [{ legs: [{}], walkDistance: 0 }], [{ legs: UNION_MUSEUM[1].legs }], [{ walkDistance: 1, legs: [{ ...UNION_MUSEUM[1].legs[0], distance: undefined }] }], [{ walkDistance: 1, legs: [{ ...UNION_MUSEUM[1].legs[0], from: null }] }]]) {
    assert.throws(() => tripsFrom(bad), (e) => e instanceof PlanError && e.code === 'bad-reply', JSON.stringify(bad)?.slice(0, 60));
  }
});

test('a good request is answered in the contract\'s shape and kept out of every cache', async () => {
  const s = service();
  const res = await s.handle(post(body()));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.match(res.headers.get('content-type'), /^application\/json/);
  const got = await res.json();
  assert.deepEqual(Object.keys(got), ['v', 'at', 'trips']);
  assert.equal(got.v, 1);
  assert.equal(got.at, S0);
  assert.equal(got.trips.length, 2);
  assert.ok(!JSON.stringify(got).includes(KEY));
  assert.equal(s.fetchImpl.calls.length, 1);
});

test('no transit trip is an empty list, not an error', async () => {
  const s = service({ fetchImpl: counter(() => answer([UNION_MUSEUM[0]])) });
  const res = await s.handle(post(body()));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { v: 1, at: S0, trips: [] });
});

test('errors are JSON with the contract\'s codes and statuses, and are never cached', async () => {
  const s = service();
  const cases = [
    [new Request('https://live-room.internal/plan', { method: 'GET' }), 405, 'method'],
    [new Request('https://live-room.internal/plan', { method: 'PUT', body: body() }), 405, 'method'],
    [post('garbage'), 400, 'bad-request'],
    [post(body({ n: 9 })), 400, 'bad-request'],
    [post(body({ to: { lat: 38.8339, lon: -104.8214 } })), 422, 'outside-area'],
  ];
  for (const [req, status, error] of cases) {
    const res = await s.handle(req);
    assert.equal(res.status, status, error);
    assert.deepEqual(await res.json(), { v: 1, error });
    assert.equal(res.headers.get('cache-control'), 'no-store');
  }
  assert.equal(s.fetchImpl.calls.length, 0, 'none of these asked RTD');
});

test('every planner failure is 503 planner-unavailable, tried once, and the log has a code and a count only', async () => {
  const kinds = {
    timeout: () => { throw Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }); },
    network: () => { throw new TypeError('fetch failed'); },
    'http 500': () => new Response('down', { status: 500 }),
    'not json': () => new Response('<html>', { status: 200 }),
    'graphql errors': () => new Response(JSON.stringify({ errors: [{ message: 'boom for 39.7527,-105' }], data: null }), { status: 200 }),
    'no itineraries': () => new Response(JSON.stringify({ data: { otp2_gtfs_plan: null } }), { status: 200 }),
    '401': () => new Response('no', { status: 401 }),
  };
  for (const [name, make] of Object.entries(kinds)) {
    const s = service({ fetchImpl: counter(make) });
    const res = await s.handle(post(body()));
    assert.equal(res.status, 503, name);
    assert.deepEqual(await res.json(), { v: 1, error: 'planner-unavailable' }, name);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(s.fetchImpl.calls.length, 1, `${name}: one try, no retry`);
    assert.equal(s.logs.length, 1);
    assert.match(s.logs[0], /^live plan: error code=[a-z-]+ count=1$/, name);
  }
});

test('a request that gets no answer from RTD is given up on after the timeout', async (t) => {
  assert.equal(PLAN_TIMEOUT_MS, 8000);
  const never = counter((init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason))));
  const started = Date.now();
  const keepAlive = setTimeout(() => {}, 2000); // AbortSignal.timeout's own timer does not keep Node's event loop alive
  t.after(() => clearTimeout(keepAlive));
  await assert.rejects(fetchPlan({ key: KEY, plan: parsePlanRequest(body(), S0).plan, fetchImpl: never, timeoutMs: 40 }), (e) => e.code === 'timeout');
  assert.ok(Date.now() - started < 1000);
  assert.equal(never.calls.length, 1);
});

test('without a key the answer is 503 and RTD is not asked', async () => {
  const s = service({ getKey: () => undefined });
  const res = await s.handle(post(body()));
  assert.equal(res.status, 503);
  assert.equal(s.fetchImpl.calls.length, 0);
  assert.equal(s.logs[0], 'live plan: error code=no-key count=1');
});

test('RTD refusing the key starts the planner\'s own wait: later requests are answered 503 without asking RTD', async () => {
  const s = service({ fetchImpl: counter(() => new Response('no', { status: 403 })) });
  assert.equal((await s.handle(post(body(), asHeader(1)))).status, 503);
  assert.equal((await s.handle(post(body(), asHeader(2)))).status, 503);
  assert.equal(s.fetchImpl.calls.length, 1);
  s.t.ms += 5 * 60_000 + 1000; // the wait is over: one more try
  s.fetchImpl.calls.length = 0;
  assert.equal((await s.handle(post(body(), asHeader(3)))).status, 503);
  assert.equal(s.fetchImpl.calls.length, 1);
});

// ---- limits -----------------------------------------------------------------------------------------------------------

test('the limits are the ones asked for', () => {
  assert.equal(PLAN_PER_PERSON_PER_MINUTE, 10);
  assert.equal(PLAN_ALL_PER_MINUTE, 30);
  assert.equal(PLAN_PER_DAY, 3000);
});

test('one person gets 10 a minute, then 429 with Retry-After; others are not affected; the minute slides', async () => {
  const s = service();
  for (let i = 0; i < 10; i++) { assert.equal((await s.handle(post(body(), asHeader(1)))).status, 200); s.t.ms += 1000; }
  const res = await s.handle(post(body(), asHeader(1)));
  assert.equal(res.status, 429);
  const got = await res.json();
  assert.deepEqual(Object.keys(got), ['v', 'error', 'retryAfter']);
  assert.equal(got.error, 'busy');
  assert.equal(got.retryAfter, 50); // the first of the ten was 10 s ago, so its minute ends in 50 s
  assert.equal(res.headers.get('retry-after'), String(got.retryAfter));
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(s.fetchImpl.calls.length, 10, 'a refused request does not ask RTD');
  assert.equal((await s.handle(post(body(), asHeader(2)))).status, 200);
  s.t.ms += got.retryAfter * 1000;
  assert.equal((await s.handle(post(body(), asHeader(1)))).status, 200);
});

test('everyone together get 30 a minute, however many people and whatever the person header says', async () => {
  const s = service();
  for (let i = 0; i < 30; i++) assert.equal((await s.handle(post(body(), asHeader(i)))).status, 200, `request ${i}`);
  for (const headers of [asHeader(99), { [PLAN_PERSON_HEADER]: 'f'.repeat(16) }, {}, { [PLAN_PERSON_HEADER]: 'not a token' }, { [PLAN_PERSON_HEADER]: person(0) }]) {
    const res = await s.handle(post(body(), headers));
    assert.equal(res.status, 429);
    assert.equal((await res.json()).error, 'busy');
  }
  assert.equal(s.fetchImpl.calls.length, 30);
  s.t.ms += 61_000;
  assert.equal((await s.handle(post(body(), asHeader(1000)))).status, 200);
});

test('a missing or made-up person header shares one bucket of 10, and cannot reach past the overall limit', async () => {
  const s = service();
  for (let i = 0; i < 10; i++) assert.equal((await s.handle(post(body(), i % 2 ? {} : { [PLAN_PERSON_HEADER]: `${i}` }))).status, 200);
  assert.equal((await s.handle(post(body()))).status, 429);
});

test('invalid requests do not use up anyone\'s allowance', async () => {
  const s = service();
  for (let i = 0; i < 40; i++) await s.handle(post('garbage', asHeader(1)));
  for (let i = 0; i < 10; i++) assert.equal((await s.handle(post(body(), asHeader(1)))).status, 200);
});

test('the day\'s count: 3,000 a day, then 429 until Denver midnight, then a new day', async () => {
  const store = new Map();
  const t = { ms: Date.parse('2026-12-31T20:00:00Z') };
  const limits = makePlanLimits({ now: () => t.ms, load: async () => store.get(PLAN_DAY_KEY), save: async (v) => { store.set(PLAN_DAY_KEY, v); }, perDay: 3, overall: 100, perPerson: 100 });
  for (let i = 0; i < 3; i++) assert.deepEqual(await limits.admit('a'), { ok: true });
  assert.deepEqual(store.get(PLAN_DAY_KEY), { day: '2026-12-31', n: 3 });
  assert.deepEqual(await limits.admit('a'), { ok: false, retryAfter: 11 * 3600 });
  assert.equal(limits.count(), 3, 'a refused request is not counted');
  t.ms = Date.parse('2027-01-01T07:00:00Z') - 1000; // 23:59:59 in Denver
  assert.deepEqual(await limits.admit('a'), { ok: false, retryAfter: 1 });
  t.ms += 1000;
  assert.deepEqual(await limits.admit('a'), { ok: true });
  assert.deepEqual(store.get(PLAN_DAY_KEY), { day: '2027-01-01', n: 1 });
});

test('the day\'s count survives the object restarting, and a stored count is the only thing stored', async () => {
  const store = new Map();
  const t = { ms: T0 };
  const make = (extra = {}) => {
    const l = makePlanLimits({ now: () => t.ms, load: async () => store.get(PLAN_DAY_KEY), save: async (v) => { store.set(PLAN_DAY_KEY, v); }, perDay: 5, ...extra });
    return makePlanService({ getKey: () => KEY, fetchImpl: counter(() => answer(UNION_MUSEUM)), now: () => t.ms, limits: l });
  };
  const before = make();
  for (let i = 0; i < 3; i++) assert.equal((await before.handle(post(body(), asHeader(i)))).status, 200);
  assert.deepEqual([...store.keys()], [PLAN_DAY_KEY]);
  assert.deepEqual(store.get(PLAN_DAY_KEY), { day: '2026-12-31', n: 3 });
  const after = make(); // a new object over the same storage: memory (the minute's counters) is gone
  for (let i = 10; i < 12; i++) assert.equal((await after.handle(post(body(), asHeader(i)))).status, 200);
  const res = await after.handle(post(body(), asHeader(20)));
  assert.equal(res.status, 429);
  assert.ok((await res.json()).retryAfter > 3 * 3600);
  // A stored value that is not a count is ignored, not trusted.
  store.set(PLAN_DAY_KEY, { day: '2026-12-31', n: 'lots' });
  assert.equal((await make().handle(post(body(), asHeader(30)))).status, 200);
});

test('a storage that fails to save does not fail the request', async () => {
  const s = service({ save: async () => { throw new Error('disk'); } });
  assert.equal((await s.handle(post(body(), asHeader(1)))).status, 200);
});

// ---- the relay: the planner apart from the vehicle polling ---------------------------------------------------------------

const ENV = { POLL_IDLE_SECONDS: '30', FEEDS: 'https://rtd.test/', RTD_GRAPHQL_API_KEY: KEY };
const NOW_S = () => Math.floor(Date.now() / 1000);
const planBody = (o = {}) => body({ time: NOW_S() + 600, ...o });
const todayInDenver = () => denverClock(NOW_S()).date;

async function relay({ store = new Map(), env = ENV } = {}) {
  const { LiveRoom } = await import('../live/src/worker.mjs');
  const puts = [];
  const storage = {
    get: async (k) => store.get(k),
    put: async (k, v, options) => { puts.push({ k, v, options }); store.set(k, v); },
    delete: async (k) => store.delete(k),
    setAlarm: async () => {},
    getAlarm: async () => null,
  };
  const r = new LiveRoom({ storage, getWebSockets: () => [], getTags: () => [], acceptWebSocket() {} }, env);
  r.refreshDerived = async () => { r._derivedReady = true; };
  r._derivedReady = true;
  return { r, store, puts };
}

const planRequest = (text = planBody(), headers = asHeader(1)) => new Request('https://live-room.internal/plan', { method: 'POST', body: text, headers });
const isPlanCall = (init) => String(init?.body ?? '').includes('otp2_gtfs_plan');
const emptyTile = () => new Response(JSON.stringify({ data: { vehiclesInBounds: { pollIntervalMs: 10000, truncated: false, vehicles: [] } } }), { status: 200 });

// RTD's GraphQL, told apart by what is asked: `vehicles` and `plan` each say how they answer. The public feed is down.
function stubRtd(t, { vehicles = emptyTile, plan = () => answer(UNION_MUSEUM) } = {}) {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  const calls = { vehicles: 0, plan: 0, feeds: 0 };
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('https://rtd.test/')) { calls.feeds++; return new Response('down', { status: 503 }); }
    if (isPlanCall(init)) { calls.plan++; return plan(init, calls.plan); }
    calls.vehicles++;
    return vehicles(init, calls.vehicles);
  };
  return calls;
}

async function quietly(fn, lines = []) {
  const log = console.log;
  console.log = (...a) => { lines.push(a.join(' ')); };
  try { return await fn(); } finally { console.log = log; }
}

test('the relay answers /plan, and only POST', async (t) => {
  stubRtd(t);
  const { r } = await relay();
  const ok = await r.fetch(planRequest());
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).trips.length, 2);
  const get = await r.fetch(new Request('https://live-room.internal/plan'));
  assert.equal(get.status, 405);
  assert.deepEqual(await get.json(), { v: 1, error: 'method' });
  assert.equal((await r.fetch(new Request('https://live-room.internal/nothing'))).status, 404, 'other paths are as they were');
});

test('planner failures never set, lengthen or read the vehicle back-off, and vehicles keep being asked', async (t) => {
  for (const [name, plan] of Object.entries({
    '401': () => new Response('no', { status: 401 }),
    '403': () => new Response('no', { status: 403 }),
    '500': () => new Response('down', { status: 500 }),
    'bad reply': () => new Response('{}', { status: 200 }),
    network: () => { throw new TypeError('fetch failed'); },
  })) {
    const calls = stubRtd(t, { plan });
    const { r, puts } = await relay();
    assert.equal((await r.fetch(planRequest())).status, 503, name);
    assert.equal(r.backoff.blocked(), false, `${name}: the vehicle back-off is untouched`);
    assert.equal(r.backoff.detail(), null);
    assert.ok(!puts.some((p) => p.k === 'graphql-backoff'), `${name}: nothing stored for the vehicles`);
    await quietly(() => r.alarm());
    assert.ok(calls.vehicles >= 1, `${name}: the vehicle poll went on`);
    assert.equal(r.backoff.blocked(), false);
  }
});

test('trouble with the vehicles does not stop planning, unless RTD is refusing the key itself', async (t) => {
  // A bad reply, a server error and a timeout in the vehicle poll: the planner is not stopped.
  for (const [name, vehicles] of Object.entries({ 'bad reply': () => new Response('{}', { status: 200 }), 'server error': () => new Response('down', { status: 500 }), network: () => { throw new TypeError('fetch failed'); } })) {
    const calls = stubRtd(t, { vehicles });
    const { r } = await relay();
    await quietly(() => r.alarm());
    assert.ok(calls.vehicles >= 1);
    assert.equal((await r.fetch(planRequest())).status, 200, name);
    assert.equal(calls.plan, 1, `${name}: the planner asked RTD`);
  }
  // 401 or 403 for the vehicles: the key is refused, so planning waits too, without asking.
  for (const status of [401, 403]) {
    const calls = stubRtd(t, { vehicles: () => new Response('no', { status }) });
    const { r } = await relay();
    await quietly(() => r.alarm());
    assert.equal(r.backoff.blocked(), true, `${status}: the vehicles are in back-off`);
    const res = await r.fetch(planRequest());
    assert.equal(res.status, 503, String(status));
    assert.deepEqual(await res.json(), { v: 1, error: 'planner-unavailable' });
    assert.equal(calls.plan, 0, `${status}: RTD was not asked`);
  }
});

test('a plan request that RTD is slow to answer does not hold up the vehicle poll', async (t) => {
  let release;
  const slow = new Promise((resolve) => { release = resolve; });
  const calls = stubRtd(t, { plan: async () => { await slow; return answer(UNION_MUSEUM); } });
  const { r } = await relay();
  const pending = r.fetch(planRequest());
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(calls.plan, 1, 'the plan request is waiting on RTD');
  const started = Date.now();
  await quietly(() => r.alarm()); // the poll runs and finishes while the plan request waits
  assert.ok(calls.vehicles >= 1);
  assert.ok(Date.now() - started < 2000);
  release();
  assert.equal((await pending).status, 200);
});

test('the day\'s count is kept in the relay\'s storage without holding the object\'s output, and survives a restart', async (t) => {
  stubRtd(t);
  const first = await relay({ store: new Map([[PLAN_DAY_KEY, { day: todayInDenver(), n: PLAN_PER_DAY - 1 }]]) });
  assert.equal((await first.r.fetch(planRequest())).status, 200);
  assert.equal(first.puts.length, 1);
  assert.equal(first.puts[0].k, PLAN_DAY_KEY);
  assert.deepEqual(first.puts[0].v, { day: todayInDenver(), n: PLAN_PER_DAY });
  assert.deepEqual(first.puts[0].options, { allowUnconfirmed: true });
  const restarted = await relay({ store: first.store }); // a new object over the same storage
  const res = await restarted.r.fetch(planRequest(planBody(), asHeader(2)));
  assert.equal(res.status, 429);
  assert.ok((await res.json()).retryAfter >= 1);
});

test('nothing about a request is logged or stored: not coordinates, names, the body, the answer or the person', async (t) => {
  const noisy = new Response(JSON.stringify({ errors: [{ message: 'no route from 39.7527,-105 Origin to Destination' }] }), { status: 200 });
  const secret = { lat: 39.7611, lon: -104.9876 };
  const lines = [];
  const stubs = [() => answer(UNION_MUSEUM), () => noisy.clone(), () => new Response('x', { status: 500 }), () => { throw new TypeError('fetch failed for 39.7611'); }];
  const { r, puts } = await relay();
  for (const plan of stubs) {
    stubRtd(t, { plan });
    await quietly(async () => {
      await r.fetch(planRequest(planBody({ from: secret }), { [PLAN_PERSON_HEADER]: 'abcdef0123456789' }));
      await r.fetch(planRequest('{"v":1,"from":{"lat":39.7611,"lon":-104.9876}', { [PLAN_PERSON_HEADER]: 'abcdef0123456789' }));
      await r.fetch(planRequest(planBody({ to: { lat: 38.8339, lon: -104.8214 } })));
    }, lines);
  }
  const everything = JSON.stringify([lines, puts]);
  for (const needle of ['39.7611', '104.9876', '39.7527', 'Origin', 'Destination', '17th St', 'abcdef0123456789', KEY, 'lat', 'time']) {
    assert.ok(!everything.includes(needle), `"${needle}" reached a log line or storage`);
  }
  for (const line of lines) assert.match(line, /^live plan: error code=[a-z-]+ count=\d+$/);
  assert.ok(puts.every((p) => p.k === PLAN_DAY_KEY && Object.keys(p.v).join() === 'day,n'));
});
