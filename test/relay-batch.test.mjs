// Polling when RTD's batch lands (live/src/batch.mjs, BATCH_PROBE): batch detection, the hard cap, probe failure, a sparse
// probe tile, the adapted interval, and the relay itself with the var off (the old fixed 10 s cadence, no probes) and on.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { LEAD_MS, MAX_WAIT_MS, SUSPEND_AFTER, changedShare, chooseProbeTile, compareProbe, makeBatchTracker, waitForBatch } from '../live/src/batch.mjs';
import { TILES, tileOf } from '../live/src/graphql.mjs';

registerHooks({
  resolve: (spec, ctx, next) => (spec === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject { constructor(c, e) { this.ctx = c; this.env = e; } }', shortCircuit: true } : next(spec, ctx)),
});

// A fake clock: sleeping moves it.
function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, sleep: async (ms) => { t += ms; }, advance: (ms) => { t += ms; } };
}
const tile = (n, ts) => Array.from({ length: n }, (_, i) => ({ id: `id${i}`, label: String(i), timestamp: ts * 1000 }));
const held = (n, ts) => new Map(Array.from({ length: n }, (_, i) => [String(i), ts]));

test('compareProbe counts a vehicle as changed when its report time moved, and skips no-fix and unknown vehicles', () => {
  const probe = [...tile(10, 105), { id: 'x', label: 'unknown', timestamp: 999_000 }, { id: 'y', label: '3', timestamp: 4_000_000_000_000 }];
  assert.deepEqual(compareProbe(probe, held(10, 100)), { matched: 10, changed: 10 });
  assert.deepEqual(compareProbe(tile(10, 100), held(10, 100)), { matched: 10, changed: 0 });
});

test('changedShare is the share of vehicles in both lists whose report time differs', () => {
  const rows = (ts) => Array.from({ length: 10 }, (_, i) => [String(i), 'A', 't', 0, 0, 0, 0, i < 9 ? ts : 50]);
  assert.equal(changedShare(rows(100), rows(110)), 0.9);
  assert.equal(changedShare(rows(100), rows(100)), 0);
  assert.equal(changedShare(undefined, rows(100)), 0);
});

test('batch detected: waits for the start, probes about once a second, returns when most of the tile is new', async () => {
  const c = clock();
  const calls = [];
  let inFlight = 0, maxInFlight = 0;
  const probe = async () => {
    inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
    calls.push(c.now());
    await c.sleep(100); // a probe takes a moment; the next never starts before it ends
    inFlight--;
    return calls.length < 4 ? tile(20, 100) : tile(20, 111);
  };
  const plan = { startAt: c.now() + 1_500, capAt: c.now() + 14_000 };
  const r = await waitForBatch({ plan, reference: held(20, 100), probe, ...c });
  assert.equal(r.outcome, 'changed');
  assert.equal(r.probes, 4);
  assert.equal(calls[0], plan.startAt, 'nothing is probed before the start');
  for (let i = 1; i < calls.length; i++) assert.ok(calls[i] - calls[i - 1] >= 1_000, 'about once a second at most');
  assert.equal(maxInFlight, 1);
});

test('a first probe that already sees the batch is late, and returns at once', async () => {
  const c = clock();
  const r = await waitForBatch({ plan: { startAt: c.now(), capAt: c.now() + 5_000 }, reference: held(20, 100), probe: async () => tile(20, 111), ...c });
  assert.equal(r.outcome, 'late');
  assert.equal(r.probes, 1);
});

test('a majority is needed: a third of the tile changing is not the batch', async () => {
  const c = clock();
  const mixed = () => [...tile(7, 111).map((v, i) => ({ ...v, label: String(i) })), ...tile(13, 100).map((v, i) => ({ ...v, label: String(i + 7) }))];
  const r = await waitForBatch({ plan: { startAt: c.now(), capAt: c.now() + 3_500 }, reference: held(20, 100), probe: async () => mixed(), ...c });
  assert.equal(r.outcome, 'cap');
});

test('hard cap: no change by capAt ends the wait so the full fetch happens anyway', async () => {
  const c = clock();
  const start = c.now();
  const r = await waitForBatch({ plan: { startAt: start + 1_000, capAt: start + MAX_WAIT_MS }, reference: held(20, 100), probe: async () => tile(20, 100), ...c });
  assert.equal(r.outcome, 'cap');
  assert.ok(c.now() - start <= MAX_WAIT_MS + 1_000, `gave up by about the cap, at ${c.now() - start} ms`);
  assert.ok(r.probes >= 5);
});

test('probe failure: two failures in a row end the wait; one failure is retried', async () => {
  const c = clock();
  let n = 0;
  const flaky = async () => { if (++n === 1) throw new Error('boom'); return tile(20, 111); };
  const r1 = await waitForBatch({ plan: { startAt: c.now(), capAt: c.now() + 9_000 }, reference: held(20, 100), probe: flaky, ...c });
  assert.equal(r1.outcome, 'changed');
  const r2 = await waitForBatch({ plan: { startAt: c.now(), capAt: c.now() + 9_000 }, reference: held(20, 100), probe: async () => { throw new Error('down'); }, ...c });
  assert.equal(r2.outcome, 'failed');
  assert.equal(r2.probes, 2);
});

test('a sparse tile (overnight) is not waited on: it ends at the first probe', async () => {
  const c = clock();
  const r = await waitForBatch({ plan: { startAt: c.now(), capAt: c.now() + 9_000 }, reference: held(3, 100), probe: async () => tile(3, 100), ...c });
  assert.equal(r.outcome, 'sparse');
  assert.equal(r.probes, 1);
});

test('an alarm well before the start (a page connected) is not waited on', async () => {
  const c = clock();
  const r = await waitForBatch({ plan: { startAt: c.now() + 6_000, capAt: c.now() + 14_000 }, reference: held(20, 100), probe: async () => { throw new Error('must not probe'); }, ...c });
  assert.equal(r.outcome, 'early');
});

test('chooseProbeTile takes the smallest tile with 30 or more vehicles, else the busiest, else none', () => {
  const rows = (name, n) => Array.from({ length: n }, () => [name]);
  const at = (r) => r[0];
  assert.equal(chooseProbeTile([...rows('a', 120), ...rows('b', 40), ...rows('c', 5)], ['a', 'b', 'c'], at).tile, 'b');
  assert.equal(chooseProbeTile([...rows('a', 12), ...rows('b', 9), ...rows('c', 5)], ['a', 'b', 'c'], at).tile, 'a');
  assert.equal(chooseProbeTile([], ['a'], at), null);
});

test('the tracker learns the interval from probe-seen batches, within bounds, and starts probing a lead before the next one', () => {
  const c = clock();
  const t = makeBatchTracker({ now: c.now });
  assert.equal(t.plan(), null, 'no phase yet: fixed cadence');
  for (let i = 0; i < 5; i++) { t.seen({ at: c.now(), first: false, probes: 3 }); c.advance(10_700); }
  c.advance(-10_700);
  assert.ok(Math.abs(t.interval() - 10_700) <= 1, `learnt ${t.interval()}`);
  c.advance(500);
  const plan = t.plan();
  assert.ok(Math.abs(plan.startAt - (c.now() - 500 - 500 + 10_700 - LEAD_MS)) < 5, 'start = last batch + interval - lead');
  assert.equal(plan.capAt - (plan.startAt + LEAD_MS - 10_700), MAX_WAIT_MS, 'cap is 14 s after the last batch');
  // a gap outside 8-14 s never becomes the interval
  const u = makeBatchTracker({ now: c.now });
  for (let i = 0; i < 6; i++) { u.seen({ at: c.now(), first: false, probes: 3 }); c.advance(30_000); }
  assert.equal(u.interval(), 10_000);
});

test('arriving late moves the next start earlier; a clean find after many probes moves it back', () => {
  const c = clock();
  const t = makeBatchTracker({ now: c.now });
  t.seen({ at: c.now(), first: true, probes: 1 });
  assert.equal(t.earlyBy(), 2_000);
  t.seen({ at: c.now(), first: true, probes: 1 });
  assert.equal(t.earlyBy(), 4_000);
  t.seen({ at: c.now(), first: false, probes: 7 });
  assert.equal(t.earlyBy(), 3_000);
});

test('probes that keep failing or hitting the cap fall back to the fixed cadence for a while, then try again', () => {
  const c = clock();
  const t = makeBatchTracker({ now: c.now });
  t.seen({ at: c.now(), first: false, probes: 2 });
  assert.ok(t.plan());
  for (let i = 0; i < SUSPEND_AFTER; i++) t.oddCycle();
  assert.equal(t.plan(), null);
  assert.equal(t.delay(), null, 'the old fixed wait');
  assert.equal(t.suspended(), true);
  c.advance(5 * 60_000 + 1);
  assert.equal(t.suspended(), false);
  t.fullFetch({ share: 0.9, at: c.now() });
  assert.ok(t.plan(), 'a full fetch that finds a batch starts a (guessed) phase again');
});

test('a fetch that lands before the batch reached every tile is followed by one more soon, once', () => {
  const c = clock();
  const t = makeBatchTracker({ now: c.now });
  t.seen({ at: c.now(), first: false, probes: 2 });
  t.afterProbedFetch(0.2);
  assert.equal(t.delay(), 1_500);
  assert.equal(t.plan(), null, 'the catch-up cycle fetches at once');
  assert.ok(t.delay() > 1_500, 'and then the schedule resumes');
});

test('the next wait with a phase is shorter than 10 s once a batch has just been seen at about 10.7 s', () => {
  const c = clock();
  const t = makeBatchTracker({ now: c.now });
  for (let i = 0; i < 4; i++) { t.seen({ at: c.now(), first: false, probes: 2 }); c.advance(10_700); }
  t.seen({ at: c.now(), first: false, probes: 2 });
  c.advance(1_200); // the full fetch is done
  const d = t.delay();
  assert.ok(d > 7_000 && d < 9_500, `waits ${d} ms`);
});

// ---- The relay itself ----
const ENV_BASE = { POLL_IDLE_SECONDS: '30', FEEDS: 'https://rtd.test/', RTD_GRAPHQL_API_KEY: 'test-key' };
const probeTile = TILES.find((t) => tileOf((t.minLat + t.maxLat) / 2, (t.minLng + t.maxLng) / 2) === t);
const mid = [(probeTile.minLat + probeTile.maxLat) / 2, (probeTile.minLng + probeTile.maxLng) / 2];
const NOW_S = () => Math.floor(Date.now() / 1000);
const fleet = (ts) => Array.from({ length: 12 }, (_, i) => ({ id: `bus${i}`, label: String(7000 + i), lat: mid[0] + i * 0.0001, lng: mid[1], timestamp: ts * 1000, tripId: `t${i}`, routeId: '15', bearing: 90, occupancyStatus: null, headsign: 'x', directionName: 'East', currentStop: { id: 's1', name: 'S' } }));
const rowsOf = (ts) => fleet(ts).map((v) => [v.label, '15', v.tripId, null, mid[1], +v.lat.toFixed(5), 90, ts, null, 's1', null, null, 'x', 'East']);

async function relay(env, { sockets = 1, ts = NOW_S() - 12 } = {}) {
  const { LiveRoom } = await import('../live/src/worker.mjs');
  const store = new Map([['state', { seq: 7, at: Date.now() - 5_000, vehicles: { at: ts, list: rowsOf(ts) }, alerts: null, alertsAt: Date.now(), problem: null }]]);
  const alarms = [];
  const storage = { get: async (k) => store.get(k), put: async (k, v) => { store.set(k, v); }, delete: async (k) => store.delete(k), setAlarm: async (t) => { alarms.push(t); }, getAlarm: async () => null };
  const socket = { deserializeAttachment: () => ({ seq: 7 }), serializeAttachment() {}, send() {}, close() {} };
  const r = new LiveRoom({ storage, getWebSockets: (tag) => (tag === 'viewer' ? Array.from({ length: sockets }, () => socket) : []), getTags: () => [], acceptWebSocket() {} }, { ...ENV_BASE, ...env });
  r.refreshDerived = async () => { r._derivedReady = true; };
  r._derivedReady = true;
  return { r, store, alarms };
}

// GraphQL answers probes and full fetches from `ts()`; the public feed is down (it does not matter here).
function stubFetch(t, ts) {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  const calls = { probe: 0, full: 0, feeds: 0, probeTimes: [] };
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('https://rtd.test/')) { calls.feeds++; return new Response('down', { status: 503 }); }
    const probe = JSON.parse(init.body).query.includes('ProbeVehicles');
    if (probe) { calls.probe++; calls.probeTimes.push(Date.now()); } else calls.full++;
    return Response.json({ data: { vehiclesInBounds: { truncated: false, vehicles: fleet(ts()) } } });
  };
  return calls;
}
async function quietly(fn) {
  const log = console.log;
  console.log = () => {};
  try { return await fn(); } finally { console.log = log; }
}

test('BATCH_PROBE off: a cycle fetches at once, sends no probe, and the next alarm is the old fixed 10 s away', async (t) => {
  const old = NOW_S() - 12;
  const calls = stubFetch(t, () => old + 11);
  const { r, alarms } = await relay({ BATCH_PROBE: '0' });
  r._lastSource = 'graphql';
  r.batch.seen({ at: Date.now() - 9_500, first: false, probes: 2 }); // a phase exists, and is ignored
  const before = Date.now();
  await quietly(() => r.alarm());
  assert.equal(calls.probe, 0);
  assert.equal(calls.full, TILES.length);
  assert.ok(Math.abs(alarms.at(-1) - (before + 10_000)) < 500, `next alarm ${alarms.at(-1) - before} ms away`);
  assert.ok(Date.now() - before < 1_500, 'no waiting');
});

test('BATCH_PROBE unset behaves as off', async (t) => {
  const old = NOW_S() - 12;
  const calls = stubFetch(t, () => old + 11);
  const { r, alarms } = await relay({});
  r._lastSource = 'graphql';
  r.batch.seen({ at: Date.now() - 9_500, first: false, probes: 2 });
  const before = Date.now();
  await quietly(() => r.alarm());
  assert.equal(calls.probe, 0);
  assert.ok(Math.abs(alarms.at(-1) - (before + 10_000)) < 500);
});

test('BATCH_PROBE on: probes the tile until it changes, then fetches everything once, and the next alarm follows the batch', async (t) => {
  const old = NOW_S() - 12;
  let calls;
  calls = stubFetch(t, () => (calls.probe >= 2 ? old + 11 : old)); // the second probe is the first to see the batch
  const { r, alarms } = await relay({ BATCH_PROBE: '1' }, { ts: old });
  r._lastSource = 'graphql';
  r.batch.seen({ at: Date.now() - 9_500, first: false, probes: 2 }); // the next batch is due now
  const before = Date.now();
  await quietly(() => r.alarm());
  assert.equal(calls.probe, 2, 'one unchanged probe, then the one that saw the batch');
  assert.ok(calls.probeTimes[1] - calls.probeTimes[0] >= 950, 'about a second apart');
  assert.equal(calls.full, TILES.length, 'one full fetch, after the probes');
  const next = alarms.at(-1) - Date.now();
  assert.ok(next > 6_000 && next < 10_000, `next alarm ${next} ms away, shorter than the fixed 10 s`);
  assert.ok(Date.now() - before >= 950);
});

test('BATCH_PROBE on but GraphQL has not been serving (first cycle, or on a backup): no probe and the fixed cadence', async (t) => {
  const old = NOW_S() - 12;
  const calls = stubFetch(t, () => old + 11);
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => (String(url).startsWith('https://rtd.test/') ? real(url, init) : (calls.full++, new Response('no', { status: 500 }))); // GraphQL is failing: the cycle is on the public feed
  const { r, alarms } = await relay({ BATCH_PROBE: '1' });
  r.batch.seen({ at: Date.now() - 9_500, first: false, probes: 2 });
  r._lastSource = 'public';
  const before = Date.now();
  await quietly(() => r.alarm());
  assert.equal(calls.probe, 0);
  assert.ok(Math.abs(alarms.at(-1) - (before + 10_000)) < 500);
});

test('BATCH_PROBE on with nobody connected: no probe, and the idle 30 s cadence', async (t) => {
  const old = NOW_S() - 12;
  const calls = stubFetch(t, () => old + 11);
  const { r, alarms } = await relay({ BATCH_PROBE: '1' }, { sockets: 0 });
  r._lastSource = 'graphql';
  r.batch.seen({ at: Date.now() - 9_500, first: false, probes: 2 });
  const before = Date.now();
  await quietly(() => r.alarm());
  assert.equal(calls.probe, 0);
  assert.ok(Math.abs(alarms.at(-1) - (before + 30_000)) < 500);
});

test('BATCH_PROBE on with probes failing: the cycle still fetches everything', async (t) => {
  const old = NOW_S() - 12;
  const calls = stubFetch(t, () => old + 11);
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => (JSON.parse(init?.body ?? '{}').query?.includes('ProbeVehicles') ? (calls.probe++, new Response('no', { status: 500 })) : real(url, init));
  const { r } = await relay({ BATCH_PROBE: '1' }, { ts: old });
  r._lastSource = 'graphql';
  r.batch.seen({ at: Date.now() - 9_500, first: false, probes: 2 });
  await quietly(() => r.alarm());
  assert.equal(calls.probe, 2, 'two failures in a row, then it stops probing');
  assert.equal(calls.full, TILES.length, 'and fetches everything');
});
