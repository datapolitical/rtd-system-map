// The Live relay forgets everything in memory soon after the last page leaves, and at every deploy. What route
// inference learned from watching (last trips, positions) is stored, so the next page's buses have their routes.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { serviceDayMidnightMs } from '../live/src/inference.mjs';
import { makeInferenceService } from '../live/src/infer-run.mjs';

registerHooks({
  resolve: (spec, ctx, next) => (spec === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject { constructor(c, e) { this.ctx = c; this.env = e; } }', shortCircuit: true } : next(spec, ctx)),
});

// A 10 km street driven at 10 m/s, as in test/infer-run.test.mjs, which then turns north for 5 km (so a bus can be off
// the street and still inside the box around it), and one 5 km north of it.
const LAT0 = 39.8, LON0 = -105.0, KY = 110_540, KX = 111_320 * Math.cos((LAT0 * Math.PI) / 180);
const street = (y) => { const s = []; for (let d = 0; d <= 10_000; d += 1000) s.push(Math.round((LAT0 + y / KY) * 1e5), Math.round((LON0 + d / KX) * 1e5), d); return s; };
const corner = street(0);
for (let d = 1000; d <= 5000; d += 1000) corner.push(Math.round((LAT0 + d / KY) * 1e5), Math.round((LON0 + 10_000 / KX) * 1e5), 10_000 + d);
const profile = [];
for (let d = 0; d <= 10_000; d += 1000) profile.push(d, d / 10);
const NOW = Date.parse('2026-12-02T19:00:00Z'); // Wednesday noon, Denver
const MIDNIGHT = serviceDayMidnightMs(new Date(NOW));
const startsAt = (ms) => Math.round((ms - MIDNIGHT) / 1000);
const MIN = 60_000;
const trip = (shape, startMs, route, block) => [shape, 0, startsAt(startMs), 'WK', route, 'Union Station', '0', block];
const raw = () => ({
  version: 1, feedEnd: '20271231', routes: ['E', '15'],
  calendar: [{ service_id: 'WK', monday: '1', tuesday: '1', wednesday: '1', thursday: '1', friday: '1', saturday: '0', sunday: '0', start_date: '20260101', end_date: '20271231' }],
  calendarDates: [], shapes: { S1: corner, S2: street(5000) }, profiles: [profile],
  trips: {
    E1: trip('S1', NOW, 'E', 'B1'), // the bus followed by its movement runs this one
    F1: trip('S2', NOW - 15 * MIN, '15', 'B2'), F2: trip('S2', NOW + 20 * MIN, '15', 'B2'), // one bus, one trip after the other
  },
});
const row = (id, route, tripId, t, x, y = 0) => [id, route, tripId, null, LON0 + x / KX, LAT0 + y / KY, 90, t / 1000, 1, '22022', null, null, '', 'Unknown'];
const moving = (t, y = 0) => row('6001', '', null, t, ((t - NOW) / 1000) * 10, y); // on time on E1, RTD gives it no trip
const onTrip = (t) => row('6002', '15', 'F1', t, 4000, 5000); // RTD gives this one its trip...
const lost = (t, y = 5000) => row('6002', '', null, t, 200, y); // ...and here no longer does: it waits where F2 starts

const service = (clock, loadMemory) => makeInferenceService({ loadIndex: async () => raw(), fetchTripUpdates: async () => ({ entities: [] }), now: () => clock.t, loadMemory });
// Five minutes of watching, then what is left of it.
async function watched() {
  const clock = { t: NOW };
  const s = service(clock);
  for (; clock.t <= NOW + 5 * MIN; clock.t += 30_000) await s.run([moving(clock.t), onTrip(clock.t)]);
  return JSON.parse(JSON.stringify(s.memory()));
}

test('after a quiet spell a bus followed by its movement has its route on the first look; without the memory it does not', async () => {
  const saved = await watched();
  const clock = { t: NOW + 13 * MIN };
  const rows = () => [moving(clock.t)];
  assert.equal((await service(clock, async () => saved).run(rows())).get('6001')?.[0], 'E');
  assert.equal((await service(clock, async () => undefined).run(rows())).size, 0);
});

test('a bus RTD has since stopped naming a trip for gets the next one of its block, within the hour and not after', async () => {
  const saved = await watched();
  const clock = { t: NOW + 12 * MIN };
  const found = (await service(clock, async () => saved).run([lost(clock.t)])).get('6002');
  assert.equal(found?.[0], '15');
  assert.deepEqual([found[2].source, found[2].tripId], ['gtfs-block', 'F2']);
  assert.equal((await service(clock, async () => undefined).run([lost(clock.t)])).size, 0);
  const old = { ...saved, trips: saved.trips.map(([id, tripId, at]) => [id, tripId, at - 60 * MIN]) };
  assert.equal((await service(clock, async () => old).run([lost(clock.t)])).size, 0);
});

test('a bus that left the street during the quiet spell is not given the route it had', async () => {
  const saved = await watched();
  for (const quiet of [3, 8]) {
    const clock = { t: NOW + (5 + quiet) * MIN };
    assert.equal((await service(clock, async () => saved).run([moving(clock.t, 2500), lost(clock.t, 2500)])).size, 0, `${quiet} minutes later`);
  }
});

test('the first pass is given the stored rows: a trip in them counts from the bus\'s own report, not from now', async () => {
  const clock = { t: NOW + 90 * MIN };
  const s = service(clock);
  await s.run([onTrip(NOW)]);
  assert.deepEqual(s.memory().trips, [], 'an hour and a half old: too old to go by');
  const recent = service(clock);
  await recent.run([onTrip(clock.t - 20 * MIN)]);
  assert.deepEqual(recent.memory().trips, [['6002', 'F1', clock.t - 20 * MIN]]);
});

test('a memory that cannot be read, or is of another version, leaves the relay as it was: it starts with nothing', async () => {
  const clock = { t: NOW };
  for (const load of [async () => { throw new Error('storage'); }, async () => ({ v: 99 }), async () => ({ v: 1 }), async () => ({ v: 1, trips: [['6001']], fixes: null }), async () => null]) {
    assert.equal((await service(clock, load).run([moving(clock.t)])).size, 0);
  }
});

test('the object stores it once a minute, once more when the last page leaves, and a new object goes on from it', async () => {
  const { LiveRoom } = await import('../live/src/worker.mjs');
  const store = new Map([['state', { seq: 1, at: Date.now(), vehicles: { at: 0, list: [] }, alerts: null, alertsAt: Date.now(), problem: null }]]);
  let sockets = [{ deserializeAttachment: () => ({}), serializeAttachment() {}, send() {} }];
  const writes = [];
  const storage = { get: async (k) => store.get(k), put: async (k, v) => { store.set(k, structuredClone(v)); if (k === 'inference-memory') writes.push(v); }, setAlarm: async () => {}, getAlarm: async () => null };
  const open = () => {
    const room = new LiveRoom({ storage, getWebSockets: (tag) => (tag === 'viewer' ? sockets : []) }, {});
    room.vehicles = async () => ({ at: Date.now(), list: [] });
    room.fetchFeed = async () => { throw new Error('no feed in this test'); };
    room.trackAlert = async () => {};
    return room;
  };
  const room = open();
  let learned = 0;
  room.inferenceService = { run: async () => { learned++; return Object.assign(new Map(), { known: new Map() }); }, memory: () => ({ v: 1, trips: [['6002', `F${learned}`, Date.now()]], fixes: [] }), routes: () => null, scheduledAt: () => null, tripWindow: () => null };
  await room.alarm();
  await room.alarm();
  assert.equal(writes.length, 1, 'not every cycle');
  sockets = [];
  await room.alarm();
  assert.equal(writes.length, 2, 'the last page left: what the second cycle taught is kept');
  await room.alarm();
  assert.equal(writes.length, 2, 'nothing new, nothing written');
  assert.equal((await open().ctx.storage.get('inference-memory')).trips[0][1], 'F2');

  const broken = open();
  sockets = [{ deserializeAttachment: () => ({}), serializeAttachment() {}, send() {} }];
  broken.inferenceService = room.inferenceService;
  const put = storage.put;
  storage.put = async (k, v) => { if (k === 'inference-memory') throw new Error('full'); return put(k, v); };
  await broken.alarm(); // a write that fails never fails the cycle
});
