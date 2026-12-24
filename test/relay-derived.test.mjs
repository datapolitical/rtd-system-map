// The relay as the source of truth (DESIGN.md, "Live data"): known trips from RTD's feeds, inference in the
// first snapshot, garage flags, the FreeRide target, delays and the route table. Injected data throughout.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { serviceDayMidnightMs } from '../live/src/inference.mjs';
import { ALL_COLUMNS, annotateRows, makeInferenceService } from '../live/src/infer-run.mjs';
import { delayFor, delaysByTrip, makeFreeRideTracker, makeGarageFlagger, routeTable, targetFromHeadsign } from '../live/src/derived.mjs';
import facilities from '../live/src/facilities.json' with { type: 'json' };

const COL = Object.fromEntries(ALL_COLUMNS.map((n, i) => [n, i]));

// ---- the index and rows of test/infer-run.test.mjs, in miniature ----
const LAT0 = 39.8, LON0 = -105.0, KY = 110_540, KX = 111_320 * Math.cos((LAT0 * Math.PI) / 180);
const at = (x) => ({ lat: LAT0, lng: LON0 + x / KX });
const shape = [], profile = [];
for (let d = 0; d <= 10_000; d += 1000) { shape.push(Math.round(LAT0 * 1e5), Math.round(at(d).lng * 1e5), d); profile.push(d, d / 10); }
const NOW = Date.parse('2026-12-02T19:00:00Z'); // Wednesday noon, Denver
const MIDNIGHT = serviceDayMidnightMs(new Date(NOW));
const tripAgo = (route, agoSec, headsign) => ['S1', 0, Math.round((NOW - MIDNIGHT) / 1000 - agoSec), 'WK', route, headsign, '0', ''];
const raw = (trips) => ({
  version: 1, feedEnd: '20271231', routes: ['101E', 'E', 'BOND', 'Bound'],
  gtfsRoutes: [['E', 'E', 'E Line', 0], ['BOND', 'Bound', 'Boulder to Longmont', 3], ['FMR', 'MetroRide', 'MetroRide', 3]],
  calendar: [{ service_id: 'WK', monday: '1', tuesday: '1', wednesday: '1', thursday: '1', friday: '1', saturday: '0', sunday: '0', start_date: '20260101', end_date: '20271231' }],
  calendarDates: [], shapes: { S1: shape }, profiles: [profile], trips,
});
const row = (id, route, trip, extra = {}) => [id, route, trip, null, at(3000).lng, LAT0, 90, NOW / 1000, 1, '22022', null, null, extra.headsign ?? '', extra.direction ?? 'Unknown'];
const feed = (entities) => ({ header: { timestamp: NOW / 1000 }, entities });
const vp = (label, trip, id = label) => ({ vehicle: { trip: { trip }, vehicle: { label, id } } });
const tu = (trip, label, extra = {}) => ({ trip_update: { trip: { trip }, vehicle: { label }, stops: [], ...extra } });
const service = ({ vps = [], tus = [], trips = { E1: tripAgo('E', 600, 'Union Station'), E2: tripAgo('E', 300, 'Union Station') } } = {}) => makeInferenceService({
  loadIndex: async () => raw(trips), fetchTripUpdates: async () => feed(tus), fetchVehiclePositions: async () => feed(vps), now: () => NOW,
});

test('a no-trip bus VehiclePosition names a running trip for is KNOWN: trip, route, source', async () => {
  const out = await service({ vps: [vp('6001', 'E1')] }).run([row('6001', 'MLX', null)]);
  assert.equal(out.size, 0, 'not inferred');
  const k = out.known.get('6001');
  assert.deepEqual([k.route, k.trip, k.source], ['E', 'E1', 'vehicle-position']);
  const state = { vehicles: { list: [row('6001', 'MLX', null)] } };
  const r = annotateRows(state, { inferred: out, known: out.known }).vehicles.list[0];
  assert.deepEqual([r[COL.route], r[COL.trip], r[COL.headsign], r[COL.tripSource]], ['E', 'E1', 'Union Station', 'vehicle-position']);
  assert.equal(r[COL.inferredRouteId], null, 'no "?" guess column on a known row');
  assert.equal(r.length, ALL_COLUMNS.length);
});

test('TripUpdate names are known too (they used to be sent as inferred)', async () => {
  const out = await service({ tus: [tu('E1', '6001')] }).run([row('6001', null, null)]);
  assert.equal(out.size, 0);
  assert.equal(out.known.get('6001').source, 'trip-update');
});

test('VehiclePosition wins over TripUpdate; label "0", empty and an id that is not the label are no identity', async () => {
  const both = await service({ vps: [vp('6001', 'E1')], tus: [tu('E2', '6001')] }).run([row('6001', null, null)]);
  assert.equal(both.known.get('6001').trip, 'E1');
  const zero = await service({ vps: [vp('0', 'E1', '6001'), vp('', 'E2', '6001')], tus: [tu('E1', '0')] }).run([row('0', null, null), row('6001', null, null)]);
  assert.equal(zero.known.size, 0, 'a "0" label names no bus, and vehicle.id alone is never used');
});

test('a trip another bus already holds is not reused; a trip not running now is ignored', async () => {
  const held = await service({ vps: [vp('6001', 'E1')] }).run([row('6001', null, null), row('7', 'E', 'E1', { headsign: 'Union Station', direction: 'North' })]);
  assert.equal(held.known.size, 0);
  const twoBuses = await service({ vps: [vp('6001', 'E1'), vp('6002', 'E1')] }).run([row('6001', null, null), row('6002', null, null)]);
  assert.equal(twoBuses.known.size, 1, 'one trip, one bus');
  const notNow = await service({ vps: [vp('6001', 'LATER')], trips: { LATER: tripAgo('E', -4 * 3600, 'x') } }).run([row('6001', null, null)]);
  assert.equal(notNow.known.size, 0);
});

test('a bus in neither feed is still inferred as before, and keeps the "inferred" columns', async () => {
  const state = { vehicles: { list: [row('6001', 'MLX', null)] } };
  const inferred = Object.assign(new Map([['6001', ['E', 'Union Station', { source: 'movement' }, null]]]), { known: new Map() });
  const r = annotateRows(state, { inferred }).vehicles.list[0];
  assert.deepEqual([r[COL.route], r[COL.trip], r[COL.inferredRouteId], r[COL.tripSource]], ['MLX', null, 'E', null]);
});

// ---- the first snapshot of a new socket: the real LiveRoom, with the platform stubbed ----
registerHooks({
  resolve: (spec, ctx, next) => (spec === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject { constructor(c, e) { this.ctx = c; this.env = e; } }', shortCircuit: true } : next(spec, ctx)),
});

test('the first snapshot a new ?all=1 socket gets already carries known and inferred rows, the garage flag, delays and the route table', async () => {
  const { LiveRoom } = await import('../live/src/worker.mjs');
  const stored = new Map();
  const sent = [];
  globalThis.WebSocketPair = function WebSocketPair() { return [{}, { send: (m) => sent.push(m), serializeAttachment() {}, deserializeAttachment() { return {}; } }]; };
  const list = [row('7', 'E', 'E2', { headsign: 'Union Station', direction: 'North' })];
  stored.set('state', { seq: 5, at: NOW / 1000, vehicles: { at: NOW / 1000, list } });
  stored.set('notrip', [row('6001', 'MLX', null), row('6002', 'MLX', null)]);
  // 6002 sits inside the Platte yard.
  const platte = facilities.find((f) => f.name === 'RTD Platte Operations Division').rings[0][3];
  stored.get('notrip')[1][5] = platte[0]; stored.get('notrip')[1][4] = platte[1];
  const ctx = { acceptWebSocket() {}, getWebSockets: () => [], getTags: () => [], storage: { get: async (k) => stored.get(k), put: async (k, v) => stored.set(k, v), getAlarm: async () => 1, setAlarm: async () => {} } };
  const room = new LiveRoom(ctx, {});
  room.inferenceService = service({ vps: [vp('6001', 'E1')] });
  room.tripUpdateFeed = async () => ({ header: { timestamp: Date.now() / 1000 }, entities: [tu('E2', '7', { stops: [{ arrival: { time: Date.now() / 1000 + 120, delay: 90 } }] })] }); // the object reads the real clock
  try { await room.connect(false, false, true); } catch { /* Node cannot build a 101 Response; the snapshot is already sent */ }
  const m = JSON.parse(sent[0]);
  assert.equal(m.kind, 'snapshot');
  const byId = new Map(m.vehicles.list.map((r) => [r[0], r]));
  assert.equal(byId.get('6001')[COL.tripSource], 'vehicle-position');
  assert.equal(byId.get('6001')[COL.trip], 'E1');
  assert.equal(byId.get('6002')[COL.atGarage], true);
  assert.equal(byId.get('6002')[COL.garageName], 'Platte');
  assert.equal(byId.get('7')[COL.delaySec], 90);
  assert.deepEqual(m.routes.columns.slice(0, 3), ['id', 'shortName', 'longName']);
  // A non-?all page is sent exactly the stored state: fourteen-column rows, no routes.
  sent.length = 0;
  try { await room.connect(false, false, false); } catch { /* as above */ }
  const plain = JSON.parse(sent[0]);
  assert.equal(plain.vehicles.list[0].length, 14);
  assert.equal(plain.routes, undefined);
});

// ---- garages (cases ported from rtd-departures test/lib.test.mjs) ----
const flag = makeGarageFlagger();
const r = (id, route, direction, p) => [id, route, null, null, p.lng, p.lat, 0, 0, null, '', null, null, '', direction];
const INSIDE_PLATTE = { lat: 39.77011816666666, lng: -104.98408116666666 };
const INSIDE_BOULDER = { lat: 40.016419, lng: -105.24779616666667 };
const INSIDE_TRANSDEV_64TH = { lat: 39.8112908, lng: -104.9896816 };
const INSIDE_TRANSDEV_COLORADO_BLVD = { lat: 39.810659666666666, lng: -104.94227033333333 };
const FAR_A = { lat: 39.65, lng: -104.95 }, FAR_B = { lat: 39.6505, lng: -104.9505 };

test('garage: a bus inside Platte is folded into the Platte count whatever its route; other yards take only out-of-service buses', () => {
  assert.deepEqual(flag(r('1', '', null, INSIDE_PLATTE)), [true, 'Platte']);
  assert.deepEqual(flag(r('2', '15', 'Northbound', INSIDE_PLATTE)), [true, 'Platte'], 'every bus inside Platte');
  assert.deepEqual(flag(r('3', '', null, INSIDE_BOULDER)), [true, null]);
  assert.deepEqual(flag(r('4', '15', 'Northbound', INSIDE_BOULDER)), [false, null], 'an in-service bus at a non-Platte yard stays on the map');
  assert.equal(flag(r('5', '', null, INSIDE_TRANSDEV_64TH))[0], true);
  assert.equal(flag(r('6', '', null, INSIDE_TRANSDEV_COLORADO_BLVD))[0], true);
});

// Where buses stood parked on the evening of 2026-12-23 (17 in Longmont, 21 in Englewood, 3 beside the Commerce City
// lot), none of them with a route, and the streets those yards are on.
test('garage: the contract operators\' yards in Longmont and Englewood, and Commerce City\'s second lot; not the streets beside them', () => {
  const parked = [[40.14914, -105.11772], [40.14908, -105.11657], [40.14917, -105.11596], [39.66593, -105.01539], [39.66752, -105.01437], [39.66682, -105.01374], [39.66577, -105.01478], [39.81101, -104.94079]];
  for (const [lat, lng] of parked) {
    assert.deepEqual(flag(r('p', '', null, { lat, lng })), [true, null], `${lat}, ${lng}`);
    assert.equal(flag(r('p', 'BOLT', 'Southbound', { lat, lng }))[0], false, 'a bus with a route stays on the map');
  }
  const passing = [[40.14904, -105.11557], [40.14869, -105.11687], [39.66665, -105.01573], [39.66665, -105.01341]]; // the middle of S Sherman St, the street south of the lot, S Zuni St, S Vallejo St
  for (const [lat, lng] of passing) assert.equal(flag(r('q', '', null, { lat, lng }))[0], false, `${lat}, ${lng}`);
});

test('garage: a parked bus that kept its route is caught by direction "Unknown"; "Unknown" alone away from a yard is not enough', () => {
  assert.equal(flag(r('free1', 'FREE', 'Unknown', INSIDE_PLATTE))[0], true);
  assert.equal(flag(r('free2', 'FREE', 'Unknown', INSIDE_BOULDER))[0], true);
  assert.equal(flag(r('lone', 'FREE', 'Unknown', FAR_A))[0], false);
});

test('garage: deadheads and crowds away from a real facility are never flagged (no density rule)', () => {
  assert.equal(flag(r('a', '', null, FAR_A))[0], false);
  assert.equal(flag(r('b', '', null, FAR_B))[0], false);
  for (let i = 0; i < 20; i += 1) assert.equal(flag(r(`c${i}`, '', null, { lat: FAR_A.lat + i * 1e-5, lng: FAR_A.lng }))[0], false);
});

test('garage: every facility is reachable at its own centroid, and the edge buffer catches GPS noise', () => {
  for (const f of facilities) {
    const ring = f.rings[0];
    const lat = ring.reduce((s, [la]) => s + la, 0) / ring.length, lng = ring.reduce((s, [, lo]) => s + lo, 0) / ring.length;
    assert.equal(flag(r('v', '', null, { lat, lng }))[0], true, `${f.name} centroid`);
  }
  const edge = facilities[0].rings[0][0]; // a vertex of Boulder's ring, nudged ~10 m outside
  assert.equal(flag(r('n', '', null, { lat: edge[0] + 0.00009, lng: edge[1] }))[0], true);
  assert.equal(flag(r('n', '', null, { lat: edge[0] + 0.0009, lng: edge[1] }))[0], false, 'a hundred metres out is out');
  assert.deepEqual(flag([ 'x', '', null, null, NaN, NaN ]), [false, null]);
});

// ---- FreeRide (ported from rtd-departures cloudflare/viewer/public/freeride.mjs) ----
const free = (id, p, headsign = '') => [id, 'FREE', 't', null, p.lng, p.lat, 0, 0, null, '', null, null, headsign, 'Unknown'];
test('FreeRide: the headsign names the target first; without one, the position history says which end it nears', () => {
  assert.equal(targetFromHeadsign('Union Station'), 'union');
  assert.equal(targetFromHeadsign('Civic Center'), 'civic');
  assert.equal(targetFromHeadsign(''), null);
  const t = makeFreeRideTracker();
  assert.equal(t.update([free('1', { lat: 39.745, lng: -104.995 }, 'Civic Center')], 0).get('1'), 'civic');
  const h = makeFreeRideTracker();
  assert.equal(h.update([free('2', { lat: 39.7450, lng: -104.9950 })], 0).get('2'), undefined, 'one fix says nothing');
  assert.equal(h.update([free('2', { lat: 39.7480, lng: -104.9970 })], 10_000).get('2'), 'union', 'moved toward Union Station');
  assert.equal(h.update([free('2', { lat: 39.7480, lng: -104.9970 })], 20_000).get('2'), 'union', 'the target is kept while it sits');
  assert.equal(h.update([row('7', 'E', 'E1')], 20_000).get('7'), undefined, 'only FREE rows');
});

// ---- delay ----
test('delay: seconds from the next call RTD gave a delay for, matched to the bus\'s own trip; null with no honest source', () => {
  const f = feed([
    tu('T1', '7', { stops: [{ arrival: { time: NOW / 1000 - 600, delay: 5 } }, { arrival: { time: NOW / 1000 + 60, delay: 120 } }] }),
    tu('T2', '8', { stops: [{ arrival: { time: NOW / 1000 + 60 } }, { arrival: { time: NOW / 1000 + 600, delay: 300 } }] }), // the next call has none: no borrowing
    tu('T3', '9', { delay: 45 }),
    tu('T4', '0', { delay: -30 }),
    { trip_update: { trip: { trip: 'T5', relationship: 3 }, stops: [], delay: 99 } },
  ]);
  const d = delaysByTrip(f, NOW);
  assert.equal(delayFor(d, '7', 'T1'), 120, 'the passed call is skipped');
  assert.equal(delayFor(d, '8', 'T2'), null);
  assert.equal(delayFor(d, '9', 'T3'), 45);
  assert.equal(delayFor(d, '1234', 'T4'), -30, 'label "0" names no other bus');
  assert.equal(delayFor(d, '7', 'T3'), null, 'a prediction naming another bus is not this bus\'s');
  assert.equal(delayFor(d, '7', null), null, 'no trip, no delay');
  assert.equal(delayFor(d, '7', 'T5'), null, 'a cancelled trip');
  assert.equal(delaysByTrip({ header: { timestamp: NOW / 1000 - 3600 }, entities: f.entities }, NOW).size, 0, 'a stale feed says nothing');
  assert.equal(delaysByTrip(null, NOW).size, 0);
});

// ---- positionUncertain, route table ----
test('positionUncertain is a column', () => {
  const out = annotateRows({ vehicles: { list: [row('a', 'E', 'E1'), row('b', 'E', 'E2')] } }, { uncertain: ['b'] }).vehicles.list;
  assert.deepEqual(out.map((x) => x[COL.positionUncertain]), [false, true]);
});

test('route table: GTFS names and types, the GraphQL short-name alias, Loop Extra labelled; no colours', () => {
  const t = routeTable(raw({}).gtfsRoutes);
  const by = new Map(t.rows.map((x) => [x[0], Object.fromEntries(t.columns.map((c, i) => [c, x[i]]))]));
  assert.deepEqual(by.get('E'), { id: 'E', shortName: 'E', longName: 'E Line', routeType: 0, mode: 'rail', kind: '', of: null });
  assert.equal(by.get('BOND').mode, 'bus');
  assert.deepEqual([by.get('BOUND').kind, by.get('BOUND').of, by.get('BOUND').longName], ['alias', 'BOND', 'Boulder to Longmont']);
  assert.deepEqual([by.get('MLX').kind, by.get('MLX').longName, by.get('MLX').mode], ['loop-extra', 'MOG Loop Extra', 'bus']);
  assert.ok(!t.columns.some((c) => /colou?r/i.test(c)));
  assert.equal(routeTable(undefined), null);
});

test('a delta between two annotated cycles carries the new columns, and only for rows that changed', async () => {
  const { deltaMessage, withVehicles } = await import('../public/js/realtime.js');
  const base = { seq: 1, at: 1, vehicles: { at: NOW / 1000, list: [row('7', 'E', 'E2'), row('8', 'E', 'E3')] } };
  const a = annotateRows(withVehicles(base, []), { delays: new Map() });
  const b = annotateRows(withVehicles({ ...base, seq: 2 }, []), { delays: new Map([['E2', { sec: 60, label: '' }]]) });
  const m = deltaMessage(a, b, { extras: true });
  assert.equal(m.changed.length, 1);
  assert.equal(m.changed[0][0], '7');
  assert.equal(m.changed[0][12 + (COL.delaySec - 12)], 60);
});

// Not an assertion of speed: prints what the added per-cycle work costs (run by hand, see the PR).
test('cost of annotating a 700-row cycle (garage flags, FreeRide, delays, columns)', { skip: !process.env.BENCH }, () => {
  const rows = Array.from({ length: 700 }, (_, i) => row(String(i), i % 9 ? 'E' : '', i % 9 ? `T${i}` : null, { direction: i % 9 ? 'North' : 'Unknown' }));
  rows.forEach((x, i) => { x[5] = 39.5 + (i % 60) * 0.01; x[4] = -105.3 + (i % 70) * 0.007; });
  const bundle = { delays: new Map(), freeRide: new Map(), known: new Map(), inferred: new Map() };
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 200; i += 1) annotateRows({ vehicles: { list: rows } }, bundle);
  console.log(`annotateRows: ${(Number(process.hrtime.bigint() - t0) / 1e6 / 200).toFixed(2)} ms per cycle`);
});

test('delay from the schedule: RTD gives predicted times only, so it is the prediction minus the indexed schedule', async () => {
  const svc = service();
  await svc.run([row('6001', 'MLX', null)]); // loads the index
  const call = (sequence, ms, extra = {}) => ({ sequence, arrival: { time: ms / 1000 }, ...extra });
  const f = { header: { timestamp: NOW / 1000 }, entities: [{ trip_update: { trip: { trip: 'E1', start_date: '20261202' }, vehicle: { label: '6001' }, stops: [call(2, NOW + 60_000)] } }] };
  const plan = svc.scheduledAt('E1', 2, '20261202');
  assert.equal(plan, MIDNIGHT + (tripAgo('E', 600).at(2) + 100) * 1000);
  const d = delaysByTrip(f, NOW, (t, q, sd) => svc.scheduledAt(t, q, sd));
  assert.equal(d.get('E1').sec, Math.round((NOW + 60_000 - plan) / 1000));
  assert.equal(delaysByTrip(f, NOW, () => null).size, 0, 'no schedule, no delay figure: nothing is guessed');
  assert.equal(delaysByTrip(f, NOW, () => plan - 12 * 3600_000).size, 0, 'hours apart means a mismatched day');
  assert.equal(svc.scheduledAt('NOPE', 2), null);
  assert.equal(svc.scheduledAt('E1', 99, '20261202'), null);
});
