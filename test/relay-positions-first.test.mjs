// Positions first (live/src/stop-feeds.mjs): GraphQL's positions never wait for VehiclePosition.pb and TripUpdate.pb, which
// only fill in each vehicle's next stop and stop sequence. The files download from the start of the cycle; when GraphQL
// answers, a file that has arrived is used, else the copy from an earlier cycle if it is under 45 s old, else (an object's
// first cycle) the cycle waits for it. One file failing or hanging leaves the other working; a vehicle that has started
// another trip gets nothing from its old one; no more downloads than before; the rtdnerd backup is treated the same way.
// The first half drives the real relay object over a fake network, the second half the module on its own with a fake clock.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { trainRowId } from '../public/js/realtime.js';
import { TILES } from '../live/src/graphql.mjs';
import { emptyNames } from '../live/src/names.mjs';
import { NERD_URL } from '../live/src/nerd.mjs';

registerHooks({
  resolve: (spec, ctx, next) => (spec === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject { constructor(c, e) { this.ctx = c; this.env = e; } }', shortCircuit: true } : next(spec, ctx)),
});

const unhandled = [];
process.on('unhandledRejection', (e) => unhandled.push(e));

// ---- A small protobuf writer, enough to build the two feeds for the relay's own decoder ----
const varint = (n) => {
  const out = [];
  while (n >= 0x80) { out.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); }
  out.push(n);
  return out;
};
const key = (field, type) => varint(field * 8 + type);
const str = (field, s) => { const b = [...new TextEncoder().encode(s)]; return [...key(field, 2), ...varint(b.length), ...b]; };
const int = (field, n) => [...key(field, 0), ...varint(n)];
const float = (field, f) => { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, f, true); return [...key(field, 5), ...b]; };
const msg = (field, parts) => { const b = parts.flat(); return [...key(field, 2), ...varint(b.length), ...b]; };
const bytes = (parts) => new Uint8Array(parts.flat());

const FEEDS = 'https://rtd.test/';
const tile = TILES[2];
const lat0 = (tile.minLat + tile.maxLat) / 2, lng0 = (tile.minLng + tile.maxLng) / 2;
const tripMsg = (trip, route, direction) => msg(1, [str(1, trip), str(5, route), ...(direction == null ? [] : [int(6, direction)])]);
const header = () => msg(1, [str(1, '2.0'), int(2, 0), int(3, Math.floor(Date.now() / 1000))]);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function quietly(fn) {
  const log = console.log;
  console.log = () => {};
  try { return await fn(); } finally { console.log = log; }
}

// The fake network: GraphQL, rtdnerd and the two public files, each file answering as `mode` says: 'ok', 'fail' (503),
// 'slow' (ok after `delay` ms) or 'hang' (no answer until the test ends, then 503).
function world(t) {
  const real = globalThis.fetch;
  const hung = [];
  const w = {
    mode: { vp: 'ok', tu: 'ok' },
    delay: 500,
    gen: 'P', // the public feed's stop for vehicle i is `${gen}${i}`; a later generation is a later answer
    shift: 0, // GraphQL's positions move by this much
    graphqlDown: false,
    graphqlDelay: 0, // ms GraphQL takes to answer
    fleet: [{ label: '7000', trip: 't0', route: '15' }, { label: '7001', trip: 't1', route: '15' }, { label: '7002', trip: 't2', route: '15' }],
    vpRows: null, // the public feed's rows when a test wants its own: { label, route, trip, stop, vid?, direction? }
    calls: { vp: 0, tu: 0, graphql: 0, nerd: 0 },
    inFlight: { vp: 0, tu: 0 },
    maxInFlight: { vp: 0, tu: 0 },
  };
  // A vehicle is a bus unless it has a `vid` (RTD's vehicle id of a train, 20261230_113G_113G_21): then, as in the real feeds, that is its
  // id in both, its label is the number, and its row id is the train id (`trainRowId`). `pubRoute` is the route as the public feed
  // spells it (117N) where GraphQL says `route` (N); `direction` is the public feed's 0 or 1 and `dirName` GraphQL's word for it.
  const rows = () => w.vpRows ?? w.fleet.map((f, i) => ({ ...f, route: f.pubRoute ?? f.route, stop: `${w.gen}${i}` }));
  w.vpBytes = () => bytes([header(), ...rows().map((f, i) => msg(2, [str(1, `e${i}`), msg(4, [tripMsg(f.trip, f.route, f.direction), msg(2, [float(1, lat0 + i * 0.0001), float(2, lng0)]), int(5, Math.floor(Date.now() / 1000)), str(7, f.stop), msg(8, f.vid ? [str(1, f.vid), str(2, f.label)] : [str(1, f.label)])])]))]);
  // Every trip's stops: P_i then N_i (the two generations of next stop) at sequences 5+i and 15+i, and GraphQL's own stop at 9, then any `tuStops` the vehicle brings.
  w.tuBytes = () => bytes([header(), ...w.fleet.map((f, i) => msg(2, [str(1, `u${i}`), msg(3, [tripMsg(f.trip, f.pubRoute ?? f.route), ...[[5 + i, `P${i}`], [15 + i, `N${i}`], [9, 'g-stop'], ...(f.tuStops ?? [])].map(([seq, stop]) => msg(2, [int(1, seq), str(4, stop)]))])]))]);
  w.graphqlVehicles = () => w.fleet.map((f, i) => ({ id: f.vid ?? `g${f.label}`, label: f.label, lat: lat0 + i * 0.0001 + w.shift, lng: lng0, timestamp: Date.now(), tripId: f.trip, routeId: f.route, bearing: 90, occupancyStatus: null, headsign: 'x', directionName: f.dirName ?? 'East', currentStop: { id: 'g-stop', name: 'G' } }));
  w.release = () => { while (hung.length) hung.pop()(); };
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.startsWith(FEEDS)) {
      const k = u.endsWith('VehiclePosition.pb') ? 'vp' : u.endsWith('TripUpdate.pb') ? 'tu' : null;
      if (!k) return new Response(bytes([header()]));
      w.calls[k]++;
      w.inFlight[k]++;
      w.maxInFlight[k] = Math.max(w.maxInFlight[k], w.inFlight[k]);
      try {
        const mode = w.mode[k];
        if (mode === 'hang') await new Promise((resolve) => hung.push(resolve));
        else if (mode === 'slow') await sleep(w.delay);
        if (mode === 'fail' || mode === 'hang') return new Response('down', { status: 503 });
        return new Response(k === 'vp' ? w.vpBytes() : w.tuBytes());
      } finally { w.inFlight[k]--; }
    }
    if (u === NERD_URL) {
      w.calls.nerd++;
      return Response.json({ as_of: Date.now() / 1000 - 4, generation: 1, vehicles: [{ vehicle_id: '7000', lat: lat0, lon: lng0, timestamp: Date.now() / 1000 - 6, label: '7000', trip_id: 't0', route_id: '15', stop_id: 'g-stop' }] });
    }
    w.calls.graphql++;
    if (w.graphqlDelay) await sleep(w.graphqlDelay);
    if (w.graphqlDown) return new Response('no', { status: 500 });
    return Response.json({ data: { vehiclesInBounds: { truncated: false, vehicles: w.graphqlVehicles() } } });
  };
  t.after(() => { globalThis.fetch = real; w.release(); });
  return w;
}

// Moves the relay's clock on without waiting (Date.now only: timers and timeouts stay real).
function clock(t) {
  const real = Date.now;
  let off = 0;
  Date.now = () => real() + off;
  t.after(() => { Date.now = real; });
  return (ms) => { off += ms; };
}

async function relay(env = {}) {
  const { LiveRoom } = await import('../live/src/worker.mjs');
  const store = new Map([['state', { seq: 7, at: Date.now() - 5_000, vehicles: { at: 1, list: [] }, alerts: null, alertsAt: Date.now(), problem: null }]]);
  const storage = { get: async (k) => store.get(k), put: async (k, v) => { store.set(k, v); }, delete: async (k) => store.delete(k), setAlarm: async () => {}, getAlarm: async () => null };
  const socket = { deserializeAttachment: () => ({ seq: 7 }), serializeAttachment() {}, send() {}, close() {} };
  const r = new LiveRoom({ storage, getWebSockets: (tag) => (tag === 'viewer' ? [socket] : []), getTags: () => [], acceptWebSocket() {} }, { POLL_IDLE_SECONDS: '30', FEEDS, RTD_GRAPHQL_API_KEY: 'test-key', ...env });
  r.refreshDerived = async () => { r._derivedReady = true; };
  r._derivedReady = true;
  const row = async (label) => (await store.get('state')).vehicles.list.find((x) => x[0] === label);
  return { r, store, row };
}

// One alarm, with a limit: a cycle that is held up reports 'late' rather than hanging the test.
async function cycle(r, limitMs = 8_000) {
  const start = performance.now();
  let timer;
  const out = await Promise.race([quietly(() => r.alarm()).then(() => 'done'), new Promise((resolve) => { timer = setTimeout(() => resolve('late'), limitMs); })]);
  clearTimeout(timer);
  return { out, ms: performance.now() - start };
}
const stops = (row) => [row[9], row[11]]; // next stop, stop sequence

test('positions go out while both downloads hang, with the stops from the cycle before', async (t) => {
  const w = world(t), later = clock(t);
  const { r, row } = await relay();
  assert.equal((await cycle(r)).out, 'done');
  assert.deepEqual(stops(await row('7000')), ['P0', 5], 'the first cycle had no copy, so it waited for both files');
  later(20_000); // past the 15 s TripUpdate memo too
  w.mode = { vp: 'hang', tu: 'hang' };
  w.shift = 0.001;
  const second = await cycle(r, 3_000);
  assert.equal(second.out, 'done', 'the cycle did not wait for the downloads');
  assert.ok(second.ms < 1_000, `took ${Math.round(second.ms)} ms`);
  const moved = await row('7000');
  assert.ok(moved[5] > lat0 + 0.0005, 'the new GraphQL position went out');
  assert.deepEqual(stops(moved), ['P0', 5], 'with the stop and sequence of the copy held from the cycle before');
  assert.equal(w.calls.vp, 2);
  assert.equal(w.calls.tu, 2);
  assert.equal(r._lastSource, 'graphql');
});

test('the copy from an earlier cycle is used while it is under 45 s old', async (t) => {
  const w = world(t), later = clock(t);
  const { r, row } = await relay();
  await cycle(r);
  later(44_000);
  w.mode = { vp: 'slow', tu: 'slow' };
  w.delay = 700;
  w.gen = 'N';
  const second = await cycle(r);
  assert.ok(second.ms < 400, `took ${Math.round(second.ms)} ms: it did not wait for the slow files`);
  assert.deepEqual(stops(await row('7000')), ['P0', 5], 'the held copy, not the answer still on its way');
  await sleep(800);
});

test('a copy older than 45 s is not used: the cycle waits for the download', async (t) => {
  const w = world(t), later = clock(t);
  const { r, row } = await relay();
  await cycle(r);
  later(46_000);
  w.mode = { vp: 'slow', tu: 'slow' };
  w.delay = 400;
  w.gen = 'N';
  const second = await cycle(r);
  assert.ok(second.ms >= 350, `took ${Math.round(second.ms)} ms`);
  assert.deepEqual(stops(await row('7000')), ['N0', 15], 'this cycle\'s own files');
});

test('an object\'s first cycle waits for both files, downloading them at once, so a first frame still has next stops', async (t) => {
  const w = world(t);
  const { r, row } = await relay();
  w.mode = { vp: 'slow', tu: 'slow' };
  w.delay = 400;
  w.gen = 'N';
  const first = await cycle(r);
  assert.ok(first.ms >= 350, `took ${Math.round(first.ms)} ms: it waited`);
  assert.ok(first.ms < 750, `took ${Math.round(first.ms)} ms: two files of 400 ms downloaded together, not one after the other`);
  assert.deepEqual(stops(await row('7000')), ['N0', 15]);
  assert.equal(w.calls.vp, 1);
  assert.equal(w.calls.tu, 1);
});

test('TripUpdate failing leaves the stops working, and the cycle is still a GraphQL cycle', async (t) => {
  const w = world(t);
  const { r, row } = await relay();
  w.mode = { vp: 'ok', tu: 'fail' };
  assert.equal((await cycle(r)).out, 'done');
  assert.deepEqual(stops(await row('7000')), ['P0', null]);
  assert.equal(r._lastSource, 'graphql');
  assert.equal(r._alertState.window.at(-1).source, 'graphql', 'a failed download is not a GraphQL failure');
  await sleep(10);
  assert.equal(unhandled.length, 0);
});

test('VehiclePosition failing leaves the sequence working: it does not drop the TripUpdate file', async (t) => {
  const w = world(t);
  const { r, row } = await relay();
  w.mode = { vp: 'fail', tu: 'ok' };
  assert.equal((await cycle(r)).out, 'done');
  assert.deepEqual(stops(await row('7000')), ['g-stop', 9], 'GraphQL\'s own stop, and its sequence from TripUpdate');
  assert.equal(r._lastSource, 'graphql');
  assert.equal(r._alertState.window.at(-1).source, 'graphql');
  await sleep(10);
  assert.equal(unhandled.length, 0);
});

test('files that fail in a later cycle are replaced by the copies held from the earlier one', async (t) => {
  const w = world(t), later = clock(t);
  const { r, row } = await relay();
  await cycle(r);
  later(20_000);
  w.mode = { vp: 'fail', tu: 'fail' };
  w.gen = 'N';
  assert.equal((await cycle(r)).out, 'done');
  assert.deepEqual(stops(await row('7000')), ['P0', 5]);
  assert.equal(r._lastSource, 'graphql');
});

test('a vehicle that has started another trip gets nothing from its old trip', async (t) => {
  const w = world(t), later = clock(t);
  const { r, row } = await relay();
  await cycle(r);
  later(20_000);
  w.mode = { vp: 'hang', tu: 'hang' };
  w.fleet[0] = { label: '7000', trip: 't9', route: '15' }; // 7000 has started a new trip; the held files know only the old one
  assert.equal((await cycle(r, 3_000)).out, 'done');
  assert.deepEqual(stops(await row('7000')), ['g-stop', null], 'its own GraphQL stop, not t0\'s P0');
  assert.deepEqual(stops(await row('7001')), ['P1', 6], 'a vehicle still on its trip keeps the held stop');
  assert.deepEqual(stops(await row('7002')), ['P2', 7]);
});

test('two trains with the same number on different lines have ids of their own: the held stop is the one of the train and trip it is on', async (t) => {
  const w = world(t), later = clock(t);
  const { r, row } = await relay();
  r._storedRoutes = { rows: [['113B', 'B'], ['A', 'A']] }; // the public feed says 113B where GraphQL says B
  const trainB = { label: '3', vid: '20261230_113B_113B_3', trip: 'tB', route: 'B', pubRoute: '113B' };
  const trainA = { label: '3', vid: '20261230_A_A_3', trip: 'tA', route: 'A' };
  const [idB, idA] = [trainRowId(trainB.vid, '3'), trainRowId(trainA.vid, '3')];
  assert.notEqual(idB, idA, 'trains numbered 3 on two lines each have a row id (train-ids decision)');
  w.fleet = [trainB];
  w.vpRows = [{ label: '3', vid: trainB.vid, route: '113B', trip: 'tB', stop: 'SB' }, { label: '3', vid: trainA.vid, route: 'A', trip: 'tA', stop: 'SA' }];
  await cycle(r);
  later(20_000);
  w.mode = { vp: 'hang', tu: 'hang' };
  assert.equal((await cycle(r, 3_000)).out, 'done');
  assert.equal((await row(idB))[9], 'SB');
});

test('no more downloads than before: at most one of each file per cycle, never two in flight', async (t) => {
  const w = world(t), later = clock(t);
  const { r } = await relay();
  const cycles = 6;
  for (let i = 0; i < cycles; i++) { await cycle(r); later(10_700); }
  assert.ok(w.calls.vp <= cycles, `${w.calls.vp} VehiclePosition downloads in ${cycles} cycles`);
  assert.ok(w.calls.tu <= cycles, `${w.calls.tu} TripUpdate downloads in ${cycles} cycles`);
  assert.equal(w.maxInFlight.vp, 1);
  assert.equal(w.maxInFlight.tu, 1);
});

test('a download that is still running is the next cycle\'s download: no second one starts beside it', async (t) => {
  const w = world(t), later = clock(t);
  const { r } = await relay();
  await cycle(r);
  w.mode = { vp: 'hang', tu: 'hang' };
  for (let i = 0; i < 2; i++) { later(20_000); assert.equal((await cycle(r, 3_000)).out, 'done'); }
  assert.equal(w.calls.vp, 2, 'one in the first cycle, one that is still running through the next two');
  assert.equal(w.calls.tu, 2);
  assert.equal(w.maxInFlight.vp, 1);
  assert.equal(w.maxInFlight.tu, 1);
});

test('GraphQL failing: the public fallback uses this cycle\'s VehiclePosition download, so there is not a second one', async (t) => {
  const w = world(t), later = clock(t);
  const { r, row } = await relay();
  await cycle(r);
  const before = w.calls.vp;
  w.graphqlDown = true;
  later(10_700);
  assert.equal((await cycle(r)).out, 'done');
  assert.equal(w.calls.vp - before, 1, 'one VehiclePosition download in the cycle, as before');
  assert.equal(r._alertState.window.at(-1).source, 'public');
  assert.deepEqual(stops(await row('7000')), ['P0', null], 'the public feed\'s own rows');
});

test('rtdnerd backup: the sequence comes from a recent TripUpdate copy without waiting for the download', async (t) => {
  const w = world(t), later = clock(t);
  const { r, row } = await relay({ RTDNERD_BACKUP: '1' });
  await cycle(r); // GraphQL working: TripUpdate arrives and is kept
  later(20_000);
  w.graphqlDown = true;
  w.mode = { vp: 'ok', tu: 'hang' };
  const second = await cycle(r, 3_000);
  assert.equal(second.out, 'done', 'the backup did not wait for TripUpdate');
  assert.ok(second.ms < 1_000, `took ${Math.round(second.ms)} ms`);
  assert.equal(w.calls.nerd, 1);
  assert.equal(r._alertState.window.at(-1).reason, 'graphql-failed');
  assert.deepEqual(stops(await row('7000')), ['g-stop', 9], 'rtdnerd\'s stop, the sequence from the held feed');
});

test('rtdnerd backup with no copy yet waits for TripUpdate, as before', async (t) => {
  const w = world(t);
  const { r, row } = await relay({ RTDNERD_BACKUP: '1' });
  w.graphqlDown = true;
  w.mode = { vp: 'ok', tu: 'slow' };
  w.delay = 400;
  const first = await cycle(r);
  assert.ok(first.ms >= 350, `took ${Math.round(first.ms)} ms`);
  assert.deepEqual(stops(await row('7000')), ['g-stop', 9]);
  assert.equal(w.calls.vp, 0, 'the public VehiclePosition feed is only the second choice');
});

// ---- The file downloaded for this cycle: it can be older than GraphQL's reply (it starts before the batch wait) ----
test('a vehicle on a new trip does not get its old trip\'s stop from this cycle\'s file', async (t) => {
  const w = world(t);
  const { r, row } = await relay();
  w.fleet[0] = { label: '7000', trip: 't9', route: '15' }; // GraphQL has 7000 on a new trip ...
  w.vpRows = [{ label: '7000', route: '15', trip: 't0', stop: 'P0' }, { label: '7001', route: '15', trip: 't1', stop: 'P1' }, { label: '7002', route: '15', trip: 't2', stop: 'P2' }]; // ... the file still has it on t0
  assert.equal((await cycle(r)).out, 'done');
  assert.deepEqual(stops(await row('7000')), ['g-stop', 9], 'GraphQL\'s own stop for the new trip, not t0\'s P0');
  assert.deepEqual(stops(await row('7001')), ['P1', 6], 'a vehicle on the same trip gets its stop as before');
  assert.deepEqual(stops(await row('7002')), ['P2', 7]);
});

test('a vehicle on a new trip takes the stop of a row for its new trip when the file has one', async (t) => {
  const w = world(t);
  const { r, row } = await relay();
  w.fleet[0] = { label: '7000', trip: 't9', route: '15' };
  w.vpRows = [{ label: '7000', route: '15', trip: 't0', stop: 'P0' }, { label: '8000', route: '15', trip: 't9', stop: 'Z9' }, { label: '7001', route: '15', trip: 't1', stop: 'P1' }, { label: '7002', route: '15', trip: 't2', stop: 'P2' }];
  assert.equal((await cycle(r)).out, 'done');
  assert.deepEqual(stops(await row('7000')), ['Z9', null], 'the row for t9 (matched by trip and route, as always), not the one for t0');
});

test('the same trip with the route spelled differently (117N and N) and no route table still gets its stop and sequence', async (t) => {
  const w = world(t);
  const { r, row } = await relay();
  assert.equal(r.routesField().routes, undefined, 'no route table in this test');
  const vid = '20261230_117N_117N_2'; // a train: its id is the same in both feeds
  w.fleet = [{ label: '2', vid, trip: 'tN', route: 'N', pubRoute: '117N', tuStops: [[30, 'SN']] }];
  w.vpRows = [{ label: '2', vid, route: '117N', trip: 'tN', stop: 'SN' }];
  assert.equal((await cycle(r)).out, 'done');
  assert.deepEqual(stops(await row(trainRowId(vid, '2'))), ['SN', 30]);
});

test('a vehicle GraphQL has without a row in the file is unaffected, and so are the others', async (t) => {
  const w = world(t);
  const { r, row } = await relay();
  w.vpRows = [{ label: '7001', route: '15', trip: 't1', stop: 'P1' }, { label: '7002', route: '15', trip: 't2', stop: 'P2' }, { label: '9999', route: '15', trip: 't77', stop: 'Y' }];
  assert.equal((await cycle(r)).out, 'done');
  assert.deepEqual(stops(await row('7000')), ['g-stop', 9], 'no row in the file: GraphQL\'s own stop');
  assert.deepEqual(stops(await row('7001')), ['P1', 6]);
  assert.deepEqual(stops(await row('7002')), ['P2', 7]);
});

test('the public fallback is unaffected: GraphQL failing, every public row is kept whatever trip the last cycle had', async (t) => {
  const w = world(t);
  const { r, row } = await relay();
  await cycle(r); // GraphQL working: 7000 is on t0
  w.graphqlDown = true;
  w.vpRows = [{ label: '7000', route: '15', trip: 't9', stop: 'X0' }, { label: '7001', route: '15', trip: 't1', stop: 'P1' }];
  assert.equal((await cycle(r)).out, 'done');
  const now = await row('7000');
  assert.deepEqual([now[2], now[9]], ['t9', 'X0'], 'the public feed\'s own row for it');
  assert.equal((await row('7001'))[9], 'P1');
  assert.equal(r._alertState.window.at(-1).source, 'public');
});

// ---- GraphQL's names (live/src/names.mjs), learned beside the stops and filled in when the public feed serves ----
// A train as GraphQL names it (E, Northbound) and as the public feed does (101E, direction 0), and a bus.
const TRAIN = { label: '31', vid: '20261230_101E_101E_31', trip: 'tE', route: 'E', pubRoute: '101E', direction: 0, dirName: 'Northbound' };
const BUS = { label: '7001', trip: 't1', route: '15' };
const trainId = trainRowId(TRAIN.vid, TRAIN.label);

test('names are learned in a cycle served from this cycle\'s download, and stored', async (t) => {
  const w = world(t);
  w.fleet = [TRAIN, BUS];
  const { r, row, store } = await relay();
  assert.equal((await cycle(r)).out, 'done');
  assert.equal(r.names.routes.get('101E'), 'E');
  assert.equal(r.names.directions.get('101E|0'), 'Northbound');
  assert.equal(store.get('graphql-names')?.routes.get('101E'), 'E', 'kept for the objects that follow');
  assert.deepEqual(stops(await row(trainId)), ['P0', 5], 'and the stops are in as before');
});

test('names are learned in a cycle served from the copy held from before, from the whole file', async (t) => {
  const w = world(t), later = clock(t);
  w.fleet = [TRAIN, BUS];
  const { r, row, store } = await relay();
  await cycle(r);
  later(20_000);
  w.mode = { vp: 'hang', tu: 'hang' };
  // Nothing known: the held row of the train, public route 101E against GraphQL's E, is cut before the stops (no way yet to say they are
  // one route), and the names are still learned from the file as it was downloaded, before that cut.
  r.names = emptyNames();
  store.delete('graphql-names');
  assert.equal((await cycle(r, 3_000)).out, 'done');
  assert.equal(r.names.routes.get('101E'), 'E');
  assert.equal(r.names.directions.get('101E|0'), 'Northbound');
  assert.equal(store.get('graphql-names')?.routes.get('101E'), 'E');
  assert.deepEqual(stops(await row('7001')), ['P1', 6], 'the bus still has its held stop');
});

test('GraphQL failing right after: the public fallback, from this cycle\'s download, says E and a direction, not 101E and none; held rows stay as downloaded', async (t) => {
  const w = world(t), later = clock(t);
  w.fleet = [TRAIN, BUS];
  const { r, row } = await relay();
  await cycle(r);
  const before = w.calls.vp;
  w.graphqlDown = true;
  w.fleet = [{ ...TRAIN, trip: 'tE2' }, BUS]; // a trip that began since: only the learned names can name it
  later(10_700);
  assert.equal((await cycle(r)).out, 'done');
  assert.equal(w.calls.vp - before, 1, 'the cycle\'s own download, not a second one');
  assert.equal(r._alertState.window.at(-1).source, 'public');
  const now = await row(trainId);
  assert.deepEqual([now[1], now[2], now[3], now[13]], ['E', 'tE2', 0, 'Northbound'], 'its letter and direction name; the public feed\'s own trip and direction number');
  assert.equal(now[0], trainId);
  w.mode.vp = 'hang';
  r.stopFeeds.endCycle();
  const held = await r.stopFeeds.positions.get();
  assert.equal(held.held, true);
  const heldTrain = held.data.list.find((x) => x[0] === trainId);
  assert.deepEqual([heldTrain[1], heldTrain[12], heldTrain[13]], ['101E', undefined, undefined], 'the held rows were copied before the names went in');
});

test('rtdnerd backup rows get the headsign and direction name of the cycle before', async (t) => {
  const w = world(t), later = clock(t);
  const { r, row } = await relay({ RTDNERD_BACKUP: '1' });
  await cycle(r);
  later(20_000);
  w.graphqlDown = true;
  assert.equal((await cycle(r)).out, 'done');
  assert.equal(w.calls.nerd, 1);
  const now = await row('7000');
  assert.deepEqual([now[12], now[13]], ['x', 'East']);
});

test('names that cannot be learned change nothing else: positions and next stops still go out, from either source of the file', async (t) => {
  const w = world(t), later = clock(t);
  const { r, row } = await relay();
  r.learnNames = () => { throw new Error('names broke'); };
  assert.equal((await cycle(r)).out, 'done');
  assert.deepEqual(stops(await row('7000')), ['P0', 5], 'this cycle\'s download');
  assert.equal(r._alertState.window.at(-1).source, 'graphql');
  later(20_000);
  w.mode = { vp: 'hang', tu: 'hang' };
  w.shift = 0.001;
  w.fleet[1] = { label: '7001', trip: 't9', route: '15' };
  assert.equal((await cycle(r, 3_000)).out, 'done');
  assert.ok((await row('7000'))[5] > lat0 + 0.0005, 'the new GraphQL position went out');
  assert.deepEqual(stops(await row('7000')), ['P0', 5], 'the held copy');
  assert.deepEqual(stops(await row('7001')), ['g-stop', null], 'a vehicle on a new trip, as before');
  assert.equal(r._alertState.window.at(-1).source, 'graphql');
});

// ---- A second VehiclePosition download after the batch wait ----
// RTD can publish a newer VehiclePosition.pb while the relay waits for its batch (a second to several seconds). After the wait, and
// before GraphQL's full fetch, the cycle downloads the file again; when GraphQL answers the newest copy that has finished is used,
// and the cycle never waits for the second one when its first is in. Stand-in for batchWait: it lets the first download finish (as
// a wait of seconds would), runs what happens in the world meanwhile, and moves the clock on.
function waits(r, later, { ms = 2_000, during = () => {}, outcome = 'changed' } = {}) {
  r.batchActive = () => true;
  r.batchWait = async () => { await sleep(60); during(); later(ms); return outcome; };
}
async function warmed(t, relayEnv) {
  const w = world(t), later = clock(t);
  const made = await relay(relayEnv);
  await cycle(made.r); // GraphQL serves, so the next cycle starts its downloads at its start
  later(20_000); // past the 15 s TripUpdate memo, and no held copy is fresher than the downloads
  return { w, later, ...made };
}
const counts = (w) => ({ vp: w.calls.vp, tu: w.calls.tu });

test('a file that changes during the batch wait is used in the same update; TripUpdate is downloaded once', async (t) => {
  const { w, later, r, row } = await warmed(t);
  waits(r, later, { during: () => { w.gen = 'N'; } }); // RTD publishes a newer file while the relay waits
  w.graphqlDelay = 150;
  const used = [], learn = r.learnNames.bind(r);
  r.learnNames = (gql, pub) => { used.push(pub.list[0][9]); return learn(gql, pub); };
  const before = counts(w);
  assert.equal((await cycle(r)).out, 'done');
  assert.deepEqual(stops(await row('7000')), ['N0', 15], 'the newer file\'s stop, not the one downloaded before the wait');
  assert.equal(w.calls.vp - before.vp, 2, 'VehiclePosition: the cycle\'s first download and the one after the wait');
  assert.equal(w.calls.tu - before.tu, 1, 'TripUpdate: once');
  assert.deepEqual(used, ['N0'], 'names are learned once, from the file that was used');
  assert.equal(w.maxInFlight.vp, 1, 'never two in flight');
});

test('a slow second download does not delay the update: the first copy goes out, and the late one is held for the next cycle', async (t) => {
  const { w, later, r, row } = await warmed(t);
  waits(r, later, { during: () => { w.gen = 'N'; w.mode.vp = 'slow'; w.delay = 700; } });
  const second = await cycle(r, 3_000);
  assert.equal(second.out, 'done');
  assert.ok(second.ms < 500, `took ${Math.round(second.ms)} ms: the update waited for the second download`);
  assert.deepEqual(stops(await row('7000')), ['P0', 5], 'this cycle\'s first copy; the second was not in');
  assert.equal(r._alertState.window.at(-1).source, 'graphql');
  await sleep(800); // the second one lands: it is the held copy now
  later(20_000);
  r.batchActive = () => false;
  w.mode = { vp: 'hang', tu: 'hang' };
  assert.equal((await cycle(r, 3_000)).out, 'done');
  assert.deepEqual(stops(await row('7000')), ['N0', 15], 'the late download, held');
});

test('a failed second download changes nothing: the first copy is used and GraphQL still served', async (t) => {
  const { w, later, r, row } = await warmed(t);
  waits(r, later, { during: () => { w.gen = 'N'; w.mode.vp = 'fail'; } });
  const before = counts(w);
  assert.equal((await cycle(r)).out, 'done');
  assert.equal(w.calls.vp - before.vp, 2);
  assert.deepEqual(stops(await row('7000')), ['P0', 5]);
  assert.equal(r._alertState.window.at(-1).source, 'graphql', 'a failed download is not a GraphQL failure');
});

test('a first download still running at the end of the wait means no second one', async (t) => {
  const { w, later, r, row } = await warmed(t);
  w.mode.vp = 'slow';
  w.delay = 500; // the cycle\'s first download is still running when the stand-in wait ends
  waits(r, later);
  const before = counts(w);
  assert.equal((await cycle(r)).out, 'done');
  assert.equal(w.calls.vp - before.vp, 1);
  assert.equal(w.maxInFlight.vp, 1);
  assert.deepEqual(stops(await row('7000')), ['P0', 5], 'the held copy, as before');
});

test('no wait means one download: a wait that did not run, or ended at once, adds none; nor does an object GraphQL has not served yet', async (t) => {
  const { w, later, r } = await warmed(t);
  let before = counts(w);
  r.batchActive = () => true;
  r.batchWait = async () => null; // no plan: no wait
  await cycle(r);
  assert.equal(w.calls.vp - before.vp, 1, 'batchWait did not wait');
  later(11_000);
  before = counts(w);
  r.batchWait = async () => 'sparse'; // returns at once, with the clock where it was
  await cycle(r);
  assert.equal(w.calls.vp - before.vp, 1, 'the first download began under 300 ms ago');
  // A new object: GraphQL has not served yet, so no download began at the start of the cycle and none is repeated after the wait.
  const made = await relay();
  before = counts(w);
  waits(made.r, later);
  await cycle(made.r);
  assert.equal(w.calls.vp - before.vp, 1);
});

test('GraphQL failing after a wait: the public fallback takes the newest download of the cycle', async (t) => {
  const { w, later, r, row } = await warmed(t);
  waits(r, later, { during: () => { w.gen = 'N'; } });
  w.graphqlDown = true;
  const before = counts(w);
  assert.equal((await cycle(r)).out, 'done');
  assert.equal(w.calls.vp - before.vp, 2, 'no third download for the fallback');
  assert.equal(r._alertState.window.at(-1).source, 'public');
  assert.deepEqual(stops(await row('7000')), ['N0', null], 'the second download\'s rows');
});

test('GraphQL failing after a wait with the second download failed: the fallback takes the first, which is young enough', async (t) => {
  const { w, later, r, row } = await warmed(t);
  waits(r, later, { during: () => { w.gen = 'N'; w.mode.vp = 'fail'; } });
  w.graphqlDown = true;
  const before = counts(w);
  assert.equal((await cycle(r)).out, 'done');
  assert.equal(w.calls.vp - before.vp, 2);
  assert.equal(r._alertState.window.at(-1).source, 'public');
  assert.deepEqual(stops(await row('7000')), ['P0', null], 'the first download\'s rows, 2 s old');
});

// ---- The module on its own, with a fake clock ----
const stopFeeds = () => import('../live/src/stop-feeds.mjs');
// A download the test answers by hand.
function manual() {
  const asked = [];
  return { asked, fetch: () => new Promise((resolve, reject) => asked.push({ resolve, reject })) };
}
const settled = async (p) => { let done = false; p.then(() => { done = true; }, () => { done = true; }); await sleep(5); return done; };

test('slot: the copy from before is used under 45 s and not at 45 s or over', async () => {
  const { makeFeedSlot } = await stopFeeds();
  let t = 1_000_000;
  const d = manual();
  const slot = makeFeedSlot({ fetch: d.fetch, now: () => t });
  slot.start();
  const first = slot.get();
  assert.equal(await settled(first), false, 'no copy at all: it waits');
  d.asked[0].resolve({ data: 'A' });
  assert.deepEqual(await first, { data: 'A', at: 1_000_000, held: false });
  slot.endCycle();

  t += 44_999;
  slot.start(); // a new download, which never answers in this test
  assert.equal(d.asked.length, 2);
  assert.deepEqual(await slot.get(), { data: 'A', at: 1_000_000, held: true }, '44.999 s old: used');
  slot.endCycle();

  t += 1; // 45.000 s
  slot.start(); // the download of the cycle before is still running and is taken over
  assert.equal(d.asked.length, 2, 'no second download beside the running one');
  const wait = slot.get();
  assert.equal(await settled(wait), false, '45 s old: not used, the cycle waits');
  d.asked[1].resolve({ data: 'B' });
  assert.deepEqual(await wait, { data: 'B', at: 1_045_000, held: false });
});

test('slot: the cycle\'s own download is used once it has finished, whatever the age of the copy before', async () => {
  const { makeFeedSlot } = await stopFeeds();
  let t = 5_000;
  const d = manual();
  const slot = makeFeedSlot({ fetch: d.fetch, now: () => t });
  slot.start();
  d.asked[0].resolve({ data: 'A', at: 4_000 });
  await sleep(5);
  t += 100_000;
  assert.equal((await slot.get()).data, 'A');
  assert.equal((await slot.get()).held, false);
});

test('slot: start() twice in a cycle is one download; the next cycle starts a new one once the last has finished', async () => {
  const { makeFeedSlot } = await stopFeeds();
  const d = manual();
  const slot = makeFeedSlot({ fetch: d.fetch, now: () => 1 });
  slot.start();
  slot.start();
  assert.equal(d.asked.length, 1);
  d.asked[0].resolve({ data: 'A' });
  await sleep(5);
  slot.endCycle();
  slot.start();
  assert.equal(d.asked.length, 2);
});

test('slot: a download that fails, throws at once, or never answers never rejects or throws, and leaves the copy alone', async () => {
  const { makeFeedSlot } = await stopFeeds();
  let t = 0, mode = 'ok';
  const slot = makeFeedSlot({ now: () => t, fetch: () => { if (mode === 'throw') throw new Error('sync'); return mode === 'ok' ? Promise.resolve({ data: 'A' }) : Promise.reject(new Error('down')); } });
  assert.equal((await slot.get()).data, 'A');
  slot.endCycle();
  for (const m of ['reject', 'throw']) {
    mode = m;
    t += 10_000;
    const got = await slot.get();
    assert.deepEqual([got.data, got.held], ['A', true], `${m}: the copy held from before`);
    slot.endCycle();
  }
  t += 60_000;
  assert.equal(await slot.get(), null, 'a failed download and a copy over 45 s old: nothing, and no waiting');
  await sleep(10);
  assert.equal(unhandled.length, 0);
});

test('feeds: each file is used on its own: one hanging, failing or late changes nothing about the other', async () => {
  const { makeStopFeeds } = await stopFeeds();
  let t = 0;
  const pos = manual(), trip = manual();
  const seen = [];
  const feeds = makeStopFeeds({ now: () => t, fetchPositions: pos.fetch, fetchTripUpdates: trip.fetch, enrichStops: (p, pub) => seen.push(['stops', pub]), enrichSequence: (p, feed) => seen.push(['sequence', feed]) });
  const rows = { at: 1, list: [['7', '15', 't1']] };
  // cycle 1: positions arrive, TripUpdate fails
  feeds.start();
  const one = feeds.enrich(rows);
  pos.asked[0].resolve({ data: { at: 1, list: [['7', '15', 't1', null, 0, 0, 0, 0, null, 'S1']] } });
  trip.asked[0].reject(new Error('down'));
  await one;
  assert.deepEqual(seen.map((s) => s[0]), ['stops'], 'the sequence needs a feed; there was none, and the stops were not held back');
  feeds.endCycle();
  // cycle 2: positions hang (the copy from cycle 1 is used), TripUpdate arrives
  t += 10_000;
  seen.length = 0;
  feeds.start();
  const two = feeds.enrich(rows);
  trip.asked[1].resolve({ data: { entities: [] } });
  await two;
  assert.deepEqual(seen.map((s) => s[0]), ['stops', 'sequence']);
  assert.equal(seen[0][1].list.length, 1, 'the held positions, for a vehicle still on its trip');
  assert.equal(pos.asked.length, 2);
});

test('feeds: onPositions is given the whole file before any row is cut, and a throw in it leaves the stops and sequences in', async () => {
  const { makeStopFeeds } = await stopFeeds();
  const file = { at: 1, list: [['7', '15', 't1', null, 0, 0, 0, 0, null, 'S1'], ['8', '15', 't2', null, 0, 0, 0, 0, null, 'S2']] };
  const seen = [];
  const feeds = makeStopFeeds({ fetchPositions: async () => ({ data: file }), fetchTripUpdates: async () => ({ data: {} }), enrichStops: (p, pub) => seen.push(['stops', pub.list.map((r) => r[0])]), enrichSequence: () => seen.push(['sequence']) });
  feeds.start();
  // Vehicle 7 is on a new trip, so its row is cut from what the stops see; vehicle 8 is not GraphQL's.
  await feeds.enrich({ at: 1, list: [['7', '15', 't9']] }, { onPositions: (pub) => { seen.push(['names', pub.list.map((r) => r[0])]); throw new Error('x'); } });
  assert.deepEqual(seen, [['names', ['7', '8']], ['stops', ['8']], ['sequence']]);
});

test('feeds: enrich never throws, even when the matching does', async () => {
  const { makeStopFeeds } = await stopFeeds();
  const feeds = makeStopFeeds({ fetchPositions: async () => ({ data: { at: 1, list: [] } }), fetchTripUpdates: async () => ({ data: {} }), enrichStops: () => { throw new Error('x'); }, enrichSequence: () => { throw new Error('y'); } });
  const rows = { at: 1, list: [] };
  assert.equal(await feeds.enrich(rows), rows);
});

test('onlyUnchangedTrips: a held row stays only for the vehicle still on that trip of that route', async () => {
  const { onlyUnchangedTrips } = await stopFeeds();
  const held = (id, route, trip, stop) => [id, route, trip, null, 0, 0, 0, 0, null, stop];
  const keep = (pub, rows, same) => onlyUnchangedTrips({ at: 1, list: pub }, rows, same).list.map((r) => r[9]);
  const gql = (id, route, trip) => [id, route, trip];
  assert.deepEqual(keep([held('5', 'A', 'a1', 'x')], [gql('5', 'A', 'a1')]), ['x'], 'same vehicle, route and trip');
  assert.deepEqual(keep([held('5', 'A', 'a1', 'x')], [gql('5', 'A', 'a2')]), [], 'the vehicle has started another trip');
  assert.deepEqual(keep([held('5', 'A', 'a1', 'x')], [gql('5', 'A', 'a2'), gql('7', 'A', 'a1')]), [], 'another vehicle on the old trip does not bring the stop back to vehicle 5');
  assert.deepEqual(keep([held('5', 'A', 'a1', 'x')], [gql('5', 'B', 'b1')]), [], 'the same vehicle on another line');
  // Trains numbered 3 on two lines have ids of their own (3~tag, realtime.js trainRowId), the same in both feeds.
  assert.deepEqual(keep([held('3~bbbbb', 'B', 'b1', 'SB'), held('3~aaaaa', 'A', 'a1', 'SA')], [gql('3~bbbbb', 'B', 'b1')]), ['SB'], 'two trains numbered 3: the one on its trip');
  assert.deepEqual(keep([held('3~bbbbb', 'B', 'b1', 'SB'), held('3~aaaaa', 'A', 'a1', 'SA')], [gql('3~aaaaa', 'A', 'b1')]), [], 'a trip id on the wrong route is not that trip');
  assert.deepEqual(keep([held('3~bbbbb', 'B', 'b1', 'SB')], [gql('3~aaaaa', 'B', 'b1')]), ['SB'], 'another train on the same trip of the same route still gets the trip\'s stop, as the matching by route and trip always gave it');
  assert.deepEqual(keep([held('3~bbbbb', 'B', 'b1', 'SB')], [gql('3~bbbbb', 'B', 'b2'), gql('3~aaaaa', 'B', 'b1')]), [], 'but not a row of a train that has itself moved to another trip');
  assert.deepEqual(keep([held('5', 'A', '', 'x'), held('6', '', 't', 'y')], [gql('5', 'A', ''), gql('6', '', 't')]), [], 'a row with no trip or no route cannot be checked');
  assert.deepEqual(keep([held('5', '113B', 'b1', 'x')], [gql('5', 'B', 'b1')], (h, g) => ({ '113B': 'B' })[h] === g || h === g), ['x'], 'the route named as GraphQL names it');
  const before = [held('5', 'A', 'a1', 'x')];
  keep(before, [gql('5', 'A', 'a2')]);
  assert.equal(before.length, 1, 'the held rows are not changed');
});

test('slot: reuse gives the cycle\'s download only when it began a moment ago, and rejects when that download failed', async () => {
  const { makeFeedSlot } = await stopFeeds();
  let t = 0;
  const d = manual();
  const slot = makeFeedSlot({ fetch: d.fetch, now: () => t });
  assert.equal(slot.reuse(5_000), null, 'nothing begun');
  slot.start();
  t += 4_000;
  const same = slot.reuse(5_000);
  d.asked[0].resolve({ data: 'A' });
  assert.equal(await same, 'A');
  t += 2_000;
  assert.equal(slot.reuse(5_000), null, 'begun 6 s ago: ask again');
  slot.endCycle();
  slot.start();
  const failing = slot.reuse(5_000);
  d.asked[1].reject(new Error('down'));
  await assert.rejects(failing, /down/);
});

test('dropRowsOnOtherTrips: a row goes only when GraphQL has that vehicle on a different trip; trip ids only, never route names', async () => {
  const { dropRowsOnOtherTrips } = await stopFeeds();
  const pub = (id, route, trip, stop) => [id, route, trip, null, 0, 0, 0, 0, null, stop];
  const gql = (id, route, trip) => [id, route, trip];
  const keep = (rows, gqlRows) => dropRowsOnOtherTrips({ at: 1, list: rows }, gqlRows).list.map((r) => r[9]);
  assert.deepEqual(keep([pub('5', 'A', 'a1', 'x')], [gql('5', 'A', 'a1')]), ['x'], 'same vehicle, same trip');
  assert.deepEqual(keep([pub('5', 'A', 'a1', 'x')], [gql('5', 'A', 'a2')]), [], 'the vehicle is on another trip');
  assert.deepEqual(keep([pub('5', '117N', 'n1', 'x')], [gql('5', 'N', 'n1')]), ['x'], 'a route spelled differently is not a reason to drop');
  assert.deepEqual(keep([pub('5', 'A', 'a1', 'x')], [gql('6', 'A', 'a2')]), ['x'], 'a vehicle GraphQL does not have passes');
  assert.deepEqual(keep([pub('5', 'A', 'a1', 'x')], []), ['x'], 'no GraphQL rows at all');
  assert.deepEqual(keep([pub('5', 'A', 'a1', 'x'), pub('6', 'A', 'a2', 'y')], [gql('5', 'A', 'a1'), gql('6', 'A', 'a9')]), ['x'], 'each row on its own');
  assert.deepEqual(keep([pub('5', 'A', 'a1', 'x'), pub('7', 'A', 'a1', 'z')], [gql('5', 'A', 'a2'), gql('7', 'A', 'a1')]), ['z'], 'the old trip\'s row stays for the vehicle that is on it');
  assert.deepEqual(keep([pub('3~aaaaa', 'A', 'a1', 'x'), pub('3~bbbbb', 'B', 'b1', 'y')], [gql('3~aaaaa', 'A', 'a2'), gql('3~bbbbb', 'B', 'b1')]), ['y'], 'trains with the same number are told apart by their ids');
  const rows = [pub('5', 'A', 'a1', 'x')];
  const out = dropRowsOnOtherTrips({ at: 9, list: rows }, [gql('5', 'A', 'a2')]);
  assert.equal(rows.length, 1, 'the rows given are not changed');
  assert.equal(out.at, 9);
  assert.deepEqual(dropRowsOnOtherTrips(undefined, [gql('5', 'A', 'a1')]).list, []);
});

// ---- The second download in the slot, with a fake clock ----
async function twice() {
  const { makeFeedSlot } = await stopFeeds();
  let t = 0;
  const d = manual();
  const slot = makeFeedSlot({ fetch: d.fetch, now: () => t });
  return { slot, d, at: (ms) => { t = ms; } };
}

test('slot refresh: a second download only once the first has finished, began 300 ms ago or more, and there is no second yet', async () => {
  const { REFRESH_MIN_AGE_MS } = await stopFeeds();
  assert.equal(REFRESH_MIN_AGE_MS, 300);
  const { slot, d, at } = await twice();
  assert.equal(slot.refresh(), false, 'a cycle that began no download has none to repeat');
  slot.start();
  at(5_000);
  assert.equal(slot.refresh(), false, 'the first is still running: never two in flight');
  assert.equal(d.asked.length, 1);
  d.asked[0].resolve({ data: 'first' });
  await sleep(5);
  at(299);
  assert.equal(slot.refresh(), false, 'the first began under 300 ms ago');
  at(5_000);
  assert.equal(slot.refresh(), true);
  assert.equal(slot.refresh(), false, 'one second download in a cycle');
  assert.equal(d.asked.length, 2);
  slot.endCycle();
  d.asked[1].resolve({ data: 'second' });
  await sleep(5);
  slot.start(); // the next cycle
  at(6_000);
  assert.equal(slot.refresh(), false, 'a new cycle has a download of its own running');
  assert.equal(d.asked.length, 3);
});

test('slot get: the newest download of the cycle that has finished, and never a wait for the second when the first is in', async () => {
  const { slot, d, at } = await twice();
  slot.start();
  d.asked[0].resolve({ data: 'first' });
  await sleep(5);
  at(2_000);
  slot.refresh();
  const first = await slot.get(); // the second is still running
  assert.deepEqual([first.data, first.held], ['first', false], 'this cycle\'s own copy, so it goes through the lighter cut');
  d.asked[1].resolve({ data: 'second' });
  await sleep(5);
  assert.deepEqual([(await slot.get()).data, (await slot.get()).held], ['second', false]);
});

test('slot get: a failed second download leaves the first; a second that lands late becomes the held copy', async () => {
  let { slot, d, at } = await twice();
  slot.start();
  d.asked[0].resolve({ data: 'first' });
  await sleep(5);
  at(2_000);
  slot.refresh();
  d.asked[1].reject(new Error('down'));
  await sleep(5);
  assert.equal((await slot.get()).data, 'first');
  // Late: the first copy goes out, the cycle ends, then the second lands.
  ({ slot, d, at } = await twice());
  slot.start();
  d.asked[0].resolve({ data: 'first' });
  await sleep(5);
  at(2_000);
  slot.refresh();
  assert.equal((await slot.get()).data, 'first');
  slot.endCycle();
  at(3_000);
  d.asked[1].resolve({ data: 'second' });
  await sleep(5);
  at(10_000);
  slot.start(); // the next cycle: its own download is running, and the held copy is the late one
  const next = await slot.get();
  assert.deepEqual([next.data, next.held], ['second', true]);
});

test('slot reuse: the newest download of the cycle; the first when the second failed and the first is young enough', async () => {
  let { slot, d, at } = await twice();
  slot.start();
  d.asked[0].resolve({ data: 'first' });
  await sleep(5);
  at(3_000);
  slot.refresh();
  at(4_000);
  const newest = slot.reuse(5_000);
  d.asked[1].resolve({ data: 'second' });
  assert.equal(await newest, 'second');
  // The second failed: the first began 4 s ago, no more than 5 s.
  ({ slot, d, at } = await twice());
  slot.start();
  d.asked[0].resolve({ data: 'first' });
  await sleep(5);
  at(3_000);
  slot.refresh();
  at(4_000);
  const failed = slot.reuse(5_000);
  d.asked[1].reject(new Error('down'));
  assert.equal(await failed, 'first');
  // The same, with the first older than 5 s: nothing to reuse that is good, so the failure is the answer.
  ({ slot, d, at } = await twice());
  slot.start();
  d.asked[0].resolve({ data: 'first' });
  await sleep(5);
  at(5_500);
  slot.refresh();
  at(6_000);
  const old = slot.reuse(5_000);
  d.asked[1].reject(new Error('down'));
  await assert.rejects(old, /down/);
  // A second download that began more than 5 s ago is not reused either.
  at(20_000);
  assert.equal(slot.reuse(5_000), null);
});

test('feeds: refreshPositions downloads the positions again and never TripUpdate; enrich uses the newer file and gives names that one', async () => {
  const { makeStopFeeds } = await stopFeeds();
  let t = 0;
  const pos = manual(), trip = manual();
  const seen = [], named = [];
  const feeds = makeStopFeeds({ now: () => t, fetchPositions: pos.fetch, fetchTripUpdates: trip.fetch, enrichStops: (p, pub) => seen.push(pub.list.map((r) => r[9])), enrichSequence: () => {} });
  const file = (stop) => ({ at: 1, list: [['7', '15', 't1', null, 0, 0, 0, 0, null, stop]] });
  feeds.start();
  pos.asked[0].resolve({ data: file('S-before') });
  trip.asked[0].resolve({ data: {} });
  await sleep(5);
  t = 2_000;
  assert.equal(feeds.refreshPositions(), true);
  assert.equal(pos.asked.length, 2);
  assert.equal(trip.asked.length, 1, 'TripUpdate is downloaded once per cycle');
  pos.asked[1].resolve({ data: file('S-after') });
  await sleep(5);
  await feeds.enrich({ at: 1, list: [['7', '15', 't1']] }, { onPositions: (pub) => named.push(pub.list[0][9]) });
  assert.deepEqual(seen, [['S-after']]);
  assert.deepEqual(named, ['S-after'], 'once, with the whole file that was used');
});
