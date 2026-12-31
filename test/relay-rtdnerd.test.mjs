// rtdnerd.com's copy as the relay's first backup when GraphQL is failing (live/src/nerd.mjs, RTDNERD_BACKUP): stale data is
// not used, its vehicles get the same ids, columns and route names as GraphQL's, it is never asked while GraphQL works, and
// the fallback alert still counts the cycle.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { plainNumber } from '../public/js/realtime.js';
import { TILES, chooseVehicles, makeBackoff, tileOf, vehiclesFromTiles } from '../live/src/graphql.mjs';
import { NERD_MAX_AGE_S, NERD_URL, NerdError, makeNerdSource, nerdVehicles } from '../live/src/nerd.mjs';

registerHooks({
  resolve: (spec, ctx, next) => (spec === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject { constructor(c, e) { this.ctx = c; this.env = e; } }', shortCircuit: true } : next(spec, ctx)),
});

const NOW = 1_800_000_000_000;
const tile = TILES[2];
const lat = (tile.minLat + tile.maxLat) / 2, lng = (tile.minLng + tile.maxLng) / 2;
const nerdBody = (over = {}, vehicles = null) => ({
  as_of: NOW / 1000 - 6,
  generation: 1,
  vehicles: vehicles ?? [
    { agency_id: 'rtd-nextride', vehicle_id: '6533', lat, lon: lng, timestamp: NOW / 1000 - 8, label: '6533', trip_id: 'T1', route_id: '92', direction_id: 0, bearing: 7.0, stop_id: '22944', occupancy_status: 'MANY_SEATS_AVAILABLE' },
    { agency_id: 'rtd-nextride', vehicle_id: '20261230_A_A_3', lat: lat + 0.001, lon: lng, timestamp: NOW / 1000 - 8, label: '3', trip_id: 'T2', route_id: 'A', direction_id: 1, bearing: 180.0, stop_id: '35000' },
    { agency_id: 'rtd-nextride', vehicle_id: '20261230_117N_117N_2', lat: lat + 0.002, lon: lng, timestamp: NOW / 1000 - 8, label: '2', trip_id: 'T3', route_id: '117N', direction_id: 0, bearing: 0, stop_id: '35257' },
    { agency_id: 'rtd-nextride', vehicle_id: '6700', lat: lat + 0.003, lon: lng, timestamp: NOW / 1000 - 8, label: '6700' }, // no trip: not in list
  ],
  ...over,
});
const names = (id) => ({ '117N': 'N', BOND: 'BOUND' })[id] ?? id;

test('rtdnerd vehicles get GraphQL path ids (the label), route names, columns and occupancy numbers', () => {
  const out = nerdVehicles(nerdBody(), { nowMs: NOW, routeName: names });
  const byId = new Map(out.list.map((r) => [r[0], r]));
  const train = (number) => [...byId.values()].find((r) => plainNumber(r[0]) === number);
  assert.deepEqual([...byId.keys()].map(plainNumber).sort(), ['2', '3', '6533']);
  assert.equal(train('2')[1], 'N', '117N is named as GraphQL names it');
  assert.equal(train('3')[1], 'A');
  assert.equal(train('2')[0].startsWith('2~'), true, 'a train has its own id (train-ids decision)');
  const bus = byId.get('6533');
  assert.deepEqual(bus.slice(0, 12), ['6533', '92', 'T1', null, +lng.toFixed(5), +lat.toFixed(5), 7, NOW / 1000 - 8, 1, '22944', null, null]);
  assert.equal(out.notrip.length, 1);
  assert.equal(out.notrip[0][0], '6700');
});

test('the same vehicle through the GraphQL path and through rtdnerd is the same row (nothing jumps or duplicates)', () => {
  const g = vehiclesFromTiles([[
    { id: '6533', label: '6533', lat, lng, bearing: 7, timestamp: (NOW / 1000 - 8) * 1000, tripId: 'T1', routeId: '92', occupancyStatus: 'MildlyFull', currentStop: { id: '22944' } },
  ]], NOW);
  const n = nerdVehicles(nerdBody({}, nerdBody().vehicles.slice(0, 1)), { nowMs: NOW, routeName: names });
  assert.deepEqual(n.list, g.list);
});

test('A, B and N trains that share labels 1, 2, 3 each keep a row, as on the GraphQL path', () => {
  const v = (id, route, label) => ({ vehicle_id: id, lat, lon: lng, timestamp: NOW / 1000 - 5, label, trip_id: `T${id}`, route_id: route });
  const out = nerdVehicles(nerdBody({}, [v('2026_A_A_2', 'A', '2'), v('2026_113B_113B_2', '113B', '2'), v('2026_117N_117N_2', '117N', '2'), v('2026_A_A_3', 'A', '3')]), { nowMs: NOW, routeName: (id) => ({ '113B': 'B', '117N': 'N' })[id] ?? id });
  assert.equal(out.list.length, 4);
  assert.equal(new Set(out.list.map((r) => r[0])).size, 4);
});

test('stale as_of is refused, a fresh one used; an empty or malformed reply is refused', () => {
  assert.throws(() => nerdVehicles(nerdBody({ as_of: NOW / 1000 - NERD_MAX_AGE_S - 5 }), { nowMs: NOW }), (e) => e instanceof NerdError && /stale/.test(e.reason));
  assert.ok(nerdVehicles(nerdBody({ as_of: NOW / 1000 - NERD_MAX_AGE_S + 2 }), { nowMs: NOW }).list.length);
  assert.throws(() => nerdVehicles(nerdBody({}, []), { nowMs: NOW }), /no vehicles/);
  assert.throws(() => nerdVehicles({ vehicles: 'x' }, { nowMs: NOW }), /bad reply/);
  assert.throws(() => nerdVehicles(nerdBody({ as_of: NOW / 1000 + 600 }), { nowMs: NOW }), /future/);
});

test('the source asks once per 10 s at most, with no user agent of its own, and answers a sooner call from its last reply', async () => {
  let t = NOW, calls = 0, seen;
  const src = makeNerdSource({ now: () => t, routeName: () => names, fetchImpl: async (url, init) => { calls++; seen = { url, init }; return Response.json(nerdBody({ as_of: t / 1000 - 3 })); } });
  await src.fetch();
  t += 4_000;
  await src.fetch();
  assert.equal(calls, 1, 'second call within 10 s made no request');
  assert.equal(seen.url, NERD_URL);
  assert.equal(Object.keys(seen.init.headers).some((k) => /user-agent/i.test(k)), false);
  t += 8_000; // 12 s: past the gap, and the cached reply would now be older than the limit if it were reused
  await src.fetch();
  assert.equal(calls, 2);
  t += 3_000;
  await src.fetch(); // within 10 s again, but the cached copy is 15+ s old: still allowed (limit is 25 s)
  t += 12_000;
  assert.equal(calls, 2);
});

test('a refusal, a network error or a stale reply rejects (the public feed then serves)', async () => {
  const mk = (fetchImpl, now = NOW) => makeNerdSource({ now: () => now, fetchImpl });
  await assert.rejects(mk(async () => new Response('no', { status: 403 })).fetch(), /HTTP 403/);
  await assert.rejects(mk(async () => { throw new Error('x'); }).fetch(), /network error/);
  await assert.rejects(mk(async () => Response.json(nerdBody({ as_of: NOW / 1000 - 300 }))).fetch(), /stale/);
});

// ---- chooseVehicles ----
const pub = { at: 1, list: [['p1']] };
const quiet = () => {};
const baseArgs = (over) => ({ key: 'k', fetchPublic: async () => pub, log: quiet, backoff: makeBackoff(), ...over });

test('no request to rtdnerd while GraphQL is healthy, or when there is no key', async () => {
  let asked = 0;
  const fetchBackup = async () => { asked++; return { at: 1, list: [['n1']] }; };
  const ok = await chooseVehicles(baseArgs({ fetchBackup, fetchGraphql: async () => ({ at: 2, list: [['g1']] }) }));
  assert.equal(ok.list[0][0], 'g1');
  const none = await chooseVehicles(baseArgs({ fetchBackup, key: undefined, fetchGraphql: async () => assert.fail('no key') }));
  assert.equal(none, pub);
  assert.equal(asked, 0);
});

test('GraphQL failing: rtdnerd serves first, and the cycle still counts as a fallback cycle for the alert', async () => {
  const outcomes = [], logs = [];
  const got = await chooseVehicles(baseArgs({ fetchBackup: async () => ({ at: 1, list: [['n1']] }), fetchGraphql: async () => { throw new Error('x'); }, onOutcome: (o) => outcomes.push(o), log: (m) => logs.push(m) }));
  assert.equal(got.list[0][0], 'n1');
  assert.deepEqual(outcomes.map((o) => o.source), ['public'], 'recorded as a fallback cycle: the alert counts it');
  assert.ok(logs.some((m) => m.startsWith('live vehicles: source=rtdnerd')));
});

test('GraphQL backed off: rtdnerd serves; if it throws, the public feed does', async () => {
  const backoff = makeBackoff();
  backoff.fail('HTTP 401');
  assert.equal((await chooseVehicles(baseArgs({ backoff, fetchBackup: async () => ({ at: 1, list: [['n1']] }), fetchGraphql: async () => assert.fail('backed off') }))).list[0][0], 'n1');
  assert.equal(await chooseVehicles(baseArgs({ backoff, fetchBackup: async () => { throw new NerdError('stale 40s'); }, fetchGraphql: async () => assert.fail('backed off') })), pub);
});

test('no backup configured: exactly the old behaviour', async () => {
  assert.equal(await chooseVehicles(baseArgs({ fetchGraphql: async () => { throw new Error('x'); } })), pub);
});

// ---- the relay ----
const ENV = { POLL_IDLE_SECONDS: '30', FEEDS: 'https://rtd.test/', RTD_GRAPHQL_API_KEY: 'k' };
async function relay(env) {
  const { LiveRoom } = await import('../live/src/worker.mjs');
  const store = new Map([['state', { seq: 7, at: Date.now() - 5_000, vehicles: { at: 1, list: [] }, alerts: null, alertsAt: Date.now(), problem: null }]]);
  const storage = { get: async (k) => store.get(k), put: async (k, v) => { store.set(k, v); }, delete: async (k) => store.delete(k), setAlarm: async () => {}, getAlarm: async () => null };
  const socket = { deserializeAttachment: () => ({ seq: 7 }), serializeAttachment() {}, send() {}, close() {} };
  const r = new LiveRoom({ storage, getWebSockets: (tag) => (tag === 'viewer' ? [socket] : []), getTags: () => [], acceptWebSocket() {} }, { ...ENV, ...env });
  r.refreshDerived = async () => { r._derivedReady = true; };
  r._derivedReady = true;
  return r;
}
function stub(t, { graphql }) {
  const real = globalThis.fetch, calls = { graphql: 0, nerd: 0, feeds: 0, positions: 0 };
  t.after(() => { globalThis.fetch = real; });
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u === NERD_URL) { calls.nerd++; return Response.json(nerdBody({ as_of: Date.now() / 1000 - 4 }, [{ vehicle_id: '6533', lat, lon: lng, timestamp: Date.now() / 1000 - 6, label: '6533', trip_id: 'T1', route_id: '92' }])); }
    if (u.startsWith('https://rtd.test/')) { calls.feeds++; if (u.endsWith('VehiclePosition.pb')) calls.positions++; return new Response('down', { status: 503 }); }
    calls.graphql++;
    return graphql();
  };
  return calls;
}
const quietly = async (fn) => { const log = console.log; console.log = () => {}; try { return await fn(); } finally { console.log = log; } };
const goodTile = () => Response.json({ data: { vehiclesInBounds: { truncated: false, vehicles: [{ id: '6533', label: '6533', lat, lng, timestamp: Date.now(), tripId: 'T1', routeId: '92' }] } } });

test('relay, RTDNERD_BACKUP on: GraphQL healthy means no rtdnerd request at all', async (t) => {
  const calls = stub(t, { graphql: goodTile });
  const r = await relay({ RTDNERD_BACKUP: '1' });
  await quietly(async () => { for (let i = 0; i < 3; i++) await r.alarm(); });
  assert.equal(calls.nerd, 0);
  assert.ok(calls.graphql >= TILES.length);
});

test('relay, RTDNERD_BACKUP on: GraphQL refused means rtdnerd serves, one request per 10 s, the public feed is not asked, and the alert window records it', async (t) => {
  const calls = stub(t, { graphql: () => new Response('no', { status: 500 }) });
  const r = await relay({ RTDNERD_BACKUP: '1' });
  await quietly(async () => { for (let i = 0; i < 3; i++) await r.alarm(); });
  assert.equal(calls.nerd, 1, 'three cycles inside 10 s: one request');
  assert.equal(calls.positions, 0, 'the public VehiclePosition feed is only the second choice');
  const last = r._alertState.window.at(-1);
  assert.equal(last.source, 'public');
  assert.equal(last.reason, 'graphql-failed');
});

test('relay, RTDNERD_BACKUP off or unset: the public feed serves and rtdnerd is never asked', async (t) => {
  for (const env of [{ RTDNERD_BACKUP: '0' }, {}]) {
    const calls = stub(t, { graphql: () => new Response('no', { status: 500 }) });
    const r = await relay(env);
    await quietly(() => r.alarm());
    assert.equal(calls.nerd, 0);
    assert.ok(calls.positions >= 1);
  }
});
