import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deltaMessage, withVehicles } from '../public/js/realtime.js';
import { prepareInferenceIndex, serviceDayMidnightMs } from '../live/src/inference.mjs';
import { makeInferenceService, withInference } from '../live/src/infer-run.mjs';
import { makeGarageFlagger } from '../live/src/derived.mjs';
import { buildTripInferenceIndex, feedRouteId } from '../scripts/lib/trip-inference-index.mjs';

// A straight 10 km east-west shape, scheduled at 10 m/s, on the same local plane the matcher uses.
const LAT0 = 39.8, LON0 = -105.0, KY = 110_540, KX = 111_320 * Math.cos((LAT0 * Math.PI) / 180);
const toLatLng = (x, y) => ({ lat: LAT0 + y / KY, lng: LON0 + x / KX });
const shape = [];
for (let d = 0; d <= 10_000; d += 1000) { const { lat, lng } = toLatLng(d, 0); shape.push(Math.round(lat * 1e5), Math.round(lng * 1e5), d); }
const profile = [];
for (let d = 0; d <= 10_000; d += 1000) profile.push(d, d / 10);

const NOW = Date.parse('2026-12-02T19:00:00Z'); // Wed 12:00 MST
const MIDNIGHT = serviceDayMidnightMs(new Date(NOW));
// A trip that started `agoSec` before NOW: [shape, profile, startSec, service, route, headsign, direction, block].
const tripAgo = (route, agoSec, headsign) => ['S1', 0, Math.round((NOW - MIDNIGHT) / 1000 - agoSec), 'WK', route, headsign, '0', ''];

const raw = (trips) => ({
  version: 1, feedEnd: '20271231',
  // RTD publishes Route E (route_id 101E) and Route 15; Loop Extra codes appear nowhere.
  routes: ['101E', 'E', '15', 'BOND', 'Bound'],
  calendar: [{ service_id: 'WK', monday: '1', tuesday: '1', wednesday: '1', thursday: '1', friday: '1', saturday: '0', sunday: '0', start_date: '20260101', end_date: '20271231' }],
  calendarDates: [], shapes: { S1: shape }, profiles: [profile], trips,
});

// A vehicle row, as live/src/graphql.mjs writes them (fourteen columns).
const row = (id, route, trip, t, step, { headsign = '', direction = 'Unknown' } = {}) => {
  const { lat, lng } = toLatLng(((t - NOW) / 1000 + 600 - 120) * 10, 0); // 120 s late against a trip that started 600 s before NOW
  return [id, route, trip, null, Math.round(lng * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5, step, t / 1000, 1, '22022', null, null, headsign, direction];
};

async function drive(rows, { trips, ticks = 9, flagGarage, shared, log } = {}) {
  const clock = { t: NOW - 240_000 };
  const service = makeInferenceService({
    loadIndex: async () => shared ?? raw(trips),
    fetchTripUpdates: async () => ({ entities: [] }),
    now: () => clock.t,
    ...(flagGarage ? { flagGarage } : {}),
    ...(log ? { log } : {}),
  });
  let out = new Map();
  for (let i = 0; i < ticks; i += 1) {
    out = await service.run(rows(clock.t));
    clock.t += 30_000;
  }
  return { out, service, clock };
}

test('a Loop Extra bus (route MLX, a trip no feed knows) is matched to the live route it is running', async () => {
  const { out, service } = await drive((t) => [
    row('6322', 'MLX', '116052861', t, 90),
    row('3662', 'SOUTH', '9999', t, 0, { headsign: 'Denver', direction: 'South' }), // Bustang: a described route, not a candidate
  ], { trips: { E1: tripAgo('E', 600, 'Union Station') } });
  const [route, headsign, evidence] = out.get('6322');
  assert.equal(route, 'E', 'the id the page colours by, not the GTFS 101E');
  assert.equal(headsign, 'Union Station');
  assert.equal(evidence.source, 'movement');
  assert.equal(evidence.confidence, 'medium');
  assert.equal(evidence.tripId, 'E1');
  assert.ok(evidence.followedKm >= 0.5); // first matched once 500 m of movement was seen, kept since
  assert.equal(evidence.deviationMin, 2);
  assert.equal(out.has('3662'), false);
  assert.equal(service.stats().inferred, 1);
});

test('a no-trip row is inferred the same way, and a covered trip is left alone', async () => {
  const noTrip = (t) => row('6001', 'MLX', null, t, 0);
  const { out } = await drive((t) => [noTrip(t)], { trips: { E1: tripAgo('E', 600, 'Union Station') } });
  assert.equal(out.get('6001')[0], 'E');
  // A real bus carrying the only trip: the deadhead on its street stays unassigned.
  const { out: covered } = await drive((t) => [noTrip(t), row('7', 'E', 'E1', t, 90, { headsign: 'Union Station', direction: 'North' })], { trips: { E1: tripAgo('E', 600, 'Union Station') } });
  assert.equal(covered.size, 0);
});

test('a bus the trip feed has not been read for is never guessed at', async () => {
  const clock = { t: NOW };
  const service = makeInferenceService({ loadIndex: async () => raw({ E1: tripAgo('E', 600) }), fetchTripUpdates: async () => { throw new Error('down'); }, now: () => clock.t });
  assert.equal((await service.run([row('6322', 'MLX', '1', NOW, 90)])).size, 0);
  assert.equal(service.stats().skipped, 'stale-trip-update');
});

test('a missing or out-of-date index turns inference off without throwing', async () => {
  for (const loaded of [() => Promise.reject(new Error('no file')), async () => ({ version: 99 }), async () => ({ ...raw({ E1: tripAgo('E', 600) }), feedEnd: '20200101' })]) {
    const service = makeInferenceService({ loadIndex: loaded, fetchTripUpdates: async () => ({ entities: [] }), now: () => NOW, log: () => {} });
    assert.equal((await service.run([row('6322', 'MLX', null, NOW, 90)])).size, 0);
    assert.equal(service.stats().skipped, 'no-index');
  }
});

test('inference columns ride after the fourteen, change neither route nor trip, and reach the delta rows', () => {
  const base = row('6322', 'MLX', '116052861', NOW, 90);
  const state = { seq: 1, at: 1, vehicles: { at: 1, list: [base, row('1', 'E', 'E1', NOW, 0)] } };
  const inferred = new Map([['6322', ['E', 'Union Station', { source: 'movement', confidence: 'medium' }, '116052861']]]);
  const decorated = withInference(state, inferred);
  assert.equal(decorated.vehicles.list[0].length, 17);
  assert.deepEqual(decorated.vehicles.list[0].slice(0, 3), base.slice(0, 3));
  assert.deepEqual(decorated.vehicles.list[0].slice(14, 16), ['E', 'Union Station']);
  assert.equal(decorated.vehicles.list[1], state.vehicles.list[1], 'other rows are untouched');
  assert.equal(state.vehicles.list[0].length, 14, 'the stored state is never decorated');
  const next = { ...decorated, seq: 2 };
  const m = deltaMessage(withVehicles(state, []), next, { extras: true });
  assert.equal(m.changed.length, 1);
  assert.deepEqual(m.changed[0].slice(12, 16), ['', 'Unknown', 'E', 'Union Station']);
  // A bus that has since got a real trip is left as RTD says.
  const retripped = { ...state, vehicles: { ...state.vehicles, list: [[...base.slice(0, 2), '555', ...base.slice(3)]] } };
  assert.equal(withInference(retripped, inferred), retripped);
  // A 12-column public-feed row is padded to the page's width first.
  assert.equal(withInference({ vehicles: { list: [base.slice(0, 12)] } }, inferred).vehicles.list.length, 1);
});

test('index builder: realtime route ids, headsigns, blocks and the published-route list come from the GTFS', () => {
  const csv = (...lines) => lines.join('\n');
  const text = {
    'routes.txt': csv('route_id,route_short_name,route_long_name,route_type', '101E,E,E Line,0', 'BOND,Bound,Boulder to Longmont,3', '15,15,East Colfax,3'),
    'trips.txt': csv('route_id,service_id,trip_id,trip_headsign,direction_id,block_id,shape_id', '101E,WK,T1,Union Station,0,B1,S1', 'BOND,WK,T2,Boulder,1,B2,S1'),
    'shapes.txt': csv('shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence,shape_dist_traveled', 'S1,39.7,-105.0,1,0', 'S1,39.71,-105.0,2,1100'),
    'stop_times.txt': csv('trip_id,arrival_time,departure_time,stop_id,stop_sequence,shape_dist_traveled', 'T1,25:00:00,25:00:00,a,1,0', 'T1,25:05:00,25:05:00,b,2,1100', 'T2,08:00:00,08:00:00,a,1,0', 'T2,08:05:00,08:05:00,b,2,1100'),
    'calendar.txt': csv('service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date', 'WK,1,1,1,1,1,0,0,20260101,20271231'),
    'calendar_dates.txt': csv('service_id,date,exception_type', 'WK,20261225,2'),
  };
  const index = buildTripInferenceIndex(text);
  assert.equal(index.trips.T1[4], 'E');
  assert.equal(index.trips.T2[4], 'BOND', 'a short name that does not end the route id is not a feed id');
  assert.equal(index.trips.T1[2], 25 * 3600);
  assert.equal(index.trips.T1[5], 'Union Station');
  assert.equal(index.trips.T1[7], 'B1');
  assert.deepEqual(new Set(index.routes), new Set(['101E', 'E', 'BOND', 'Bound', '15']));
  assert.deepEqual(index.gtfsRoutes, [['E', 'E', 'E Line', 0], ['BOND', 'Bound', 'Boulder to Longmont', 3], ['15', '15', 'East Colfax', 3]]);
  assert.equal(index.feedEnd, '20271231');
  assert.deepEqual(index.calendarDates, [{ service_id: 'WK', date: '20261225', exception_type: '2' }]);
  assert.ok(prepareInferenceIndex(index), 'the matcher accepts what the builder writes');
  assert.equal(feedRouteId('113B', 'B'), 'B');
  assert.equal(feedRouteId('15', '15'), '15');
  assert.throws(() => buildTripInferenceIndex({ ...text, 'stop_times.txt': 'trip_id,arrival_time,departure_time,stop_id,stop_sequence,shape_dist_traveled' }), /empty/);
});

test('a bus at a garage is never given an inferred route; one the relay does not flag still is', async () => {
  const rows = (t) => [row('6322', 'MLX', '116052861', t, 90), row('6323', 'MLX', '116052862', t, 90)];
  const trips = { E1: tripAgo('E', 600, 'Union Station') };
  // The relay's flag says 6322 is parked in a yard; 6323 is leaving it (not flagged: it carries a route, as the garage rule says).
  const flagGarage = (r) => [String(r[0]) === '6322', null];
  const { out } = await drive(rows, { trips, flagGarage });
  assert.equal(out.has('6322'), false, 'parked bus: no inference');
  assert.equal(out.get('6323')?.[0], 'E', 'bus leaving the yard on a route can still be inferred');
  const none = await drive(rows, { trips, flagGarage: () => [false, null] });
  assert.equal(none.out.get('6322')?.[0], 'E', 'control: unflagged, the same bus is inferred');
});

test('the real garage flagger: a no-route bus inside a yard gets no inference; a routed, in-direction one there is not flagged', async () => {
  const at = (id, route, dir, t) => { const r = row(id, route, route ? '116052861' : null, t, 90, { direction: dir }); r[5] = 40.0168; r[4] = -105.2485; return r; };
  const trips = { E1: tripAgo('E', 600, 'Union Station') };
  const { out } = await drive((t) => [at('7001', '', 'Unknown', t)], { trips, ticks: 3 });
  assert.equal(out.has('7001'), false);
  assert.equal(makeGarageFlagger()(at('7001', '', 'Unknown', NOW))[0], true);
  assert.equal(makeGarageFlagger()(at('7002', 'MLX', 'South', NOW))[0], false);
});

// The bundled index module outlives a Durable Object, so a second LiveRoom in the same isolate is handed the very
// same `raw` the first one emptied. (A Node reproduction: the second logged "unrecognised index format" for good.)
test('two services given one raw index both infer and have the route table and schedule; the raw data is dropped once', async () => {
  const shared = { ...raw({ E1: tripAgo('E', 600, 'Union Station') }), gtfsRoutes: [['E', 'E', 'E Line', 0]] };
  const logs = [];
  const rows = (t) => [row('6322', 'MLX', '116052861', t, 90)];
  const first = await drive(rows, { shared, log: (m) => logs.push(m) });
  assert.deepEqual([shared.shapes, shared.profiles, shared.trips, shared.calendar, shared.calendarDates], [null, null, null, null, null], 'the raw arrays are dropped');
  const second = await drive(rows, { shared, log: (m) => logs.push(m) });
  for (const { out, service } of [first, second]) {
    assert.equal(out.get('6322')?.[0], 'E', 'infers from the shared index');
    assert.ok(service.routes().rows.some((r) => r[0] === 'E'), 'has the route table');
    assert.equal(service.scheduledAt('E1', 2), NOW - 500_000, 'has the schedule: the trip started 600 s before NOW, stop 2 is 100 s in');
  }
  assert.equal(second.service.routes(), first.service.routes(), 'one route table, not a second copy');
  assert.equal(logs.filter((m) => m.startsWith('route inference index:')).length, 2, 'each service reports its index');
  assert.ok(!logs.some((m) => m.includes('route inference off')), logs.join('\n'));
});

test('a service that starts while another is still loading shares the index too', async () => {
  const shared = { ...raw({ E1: tripAgo('E', 600, 'Union Station') }), gtfsRoutes: [['E', 'E', 'E Line', 0]] };
  const make = () => makeInferenceService({ loadIndex: async () => shared, fetchTripUpdates: async () => ({ entities: [] }), now: () => NOW, log: () => {} });
  const [a, b] = [make(), make()];
  await Promise.all([a.run([row('6322', 'MLX', null, NOW, 90)]), b.run([row('6322', 'MLX', null, NOW, 90)])]);
  for (const service of [a, b]) {
    assert.notEqual(service.stats().skipped, 'no-index');
    assert.ok(service.routes());
  }
  assert.equal(a.routes(), b.routes());
});

test('history, last trip and matcher state stay with each service: a new one starts with no history', async () => {
  const shared = raw({ E1: tripAgo('E', 600, 'Union Station') });
  const rows = (t) => [row('6322', 'MLX', '116052861', t, 90)];
  const first = await drive(rows, { shared });
  assert.equal(first.out.get('6322')?.[0], 'E');
  const fresh = makeInferenceService({ loadIndex: async () => shared, fetchTripUpdates: async () => ({ entities: [] }), now: () => first.clock.t, log: () => {} });
  assert.equal((await fresh.run(rows(first.clock.t))).size, 0, 'one fix is no movement: the first service\'s positions are not borrowed');
  assert.equal((await first.service.run(rows(first.clock.t))).get('6322')?.[0], 'E', 'and the first service still has its own');
});

test('an expired feed turns inference off in each service, including one that reuses the prepared index', async () => {
  const shared = { ...raw({ E1: tripAgo('E', 600, 'Union Station') }), feedEnd: '20261203', gtfsRoutes: [['E', 'E', 'E Line', 0]] };
  const AFTER = Date.parse('2026-12-05T19:00:00Z');
  const make = (clock, logs) => makeInferenceService({ loadIndex: async () => shared, fetchTripUpdates: async () => ({ entities: [] }), now: () => clock.t, log: (m) => logs.push(m) });
  const rows = (t) => [row('6322', 'MLX', null, t, 90)];
  const [clockA, logsA, clockB, logsB, clockC, logsC] = [{ t: NOW }, [], { t: NOW }, [], { t: AFTER }, []];
  const a = make(clockA, logsA);
  await a.run(rows(NOW)); // prepares the index and empties the raw
  assert.equal(shared.trips, null);
  assert.notEqual(a.stats().skipped, 'no-index');
  assert.ok(a.routes());
  // B starts on the same raw, still inside the feed: it works.
  const b = make(clockB, logsB);
  await b.run(rows(NOW));
  assert.notEqual(b.stats().skipped, 'no-index');
  assert.equal(b.scheduledAt('E1', 2), NOW - 500_000);
  // C starts on the same raw after the feed's last day: off, with the reason, and no route table or schedule.
  const c = make(clockC, logsC);
  await c.run(rows(AFTER));
  assert.equal(c.stats().skipped, 'no-index');
  assert.match(logsC.join('\n'), /route inference off: index feed ended 20261203/);
  assert.equal(c.routes(), null);
  assert.equal(c.scheduledAt('E1', 2), null);
  // A is still inside the feed and keeps working; once its own clock passes the end, only A turns off. B is unaffected.
  await a.run(rows(NOW));
  assert.notEqual(a.stats().skipped, 'no-index');
  clockA.t = AFTER;
  await a.run(rows(AFTER));
  assert.equal(a.stats().skipped, 'no-index');
  assert.match(logsA.join('\n'), /route inference off: index feed ended 20261203/);
  await b.run(rows(NOW));
  assert.notEqual(b.stats().skipped, 'no-index');
  assert.equal(logsB.some((m) => m.includes('route inference off')), false);
});
