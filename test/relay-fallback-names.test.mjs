// When RTD's app feed (GraphQL) fails, the relay serves whole cycles from the public feed, which calls the E Line 101E, gives
// a direction as 0 or 1 and has no headsign. On 2026-12-30 one such minute put 101E on every train and took the direction off
// every vehicle. The relay learns the names while both feeds work and fills them in (live/src/names.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { TILES } from '../live/src/graphql.mjs';
import { emptyNames, fillNames, isNames, learnNames } from '../live/src/names.mjs';

registerHooks({
  resolve: (spec, ctx, next) => (spec === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject { constructor(c, e) { this.ctx = c; this.env = e; } }', shortCircuit: true } : next(spec, ctx)),
});

// Rows as each source gives them: [id, route, trip, direction, lon, lat, bearing, at, occupancy, stop, status, sequence, headsign, direction name].
const app = (id, route, trip, head, dir) => [id, route, trip, null, -104.9, 39.7, 90, 1000, null, 's', null, 1, head, dir];
const open = (id, route, trip, direction) => [id, route, trip, direction, -104.8, 39.6, 80, 1030, 1, 's2', 2, null];
const list = (...rows) => ({ at: 1000, list: rows });
const APP = list(app('31', 'E', 'TE', 'E-Line Union Station', 'Northbound'), app('15', 'C', 'TC', 'C-Line to Mineral', 'Southbound'), app('9301', '15', 'T15', 'Aurora', 'Eastbound'), app('8001', 'BOUND', 'TB', 'Moorhead', 'Southbound'));
const OPEN = list(open('20261230_101E_31', '101E', 'TE', 0), open('20261230_101C_15', '101C', 'TC', 1), open('9301', '15', 'T15', 0), open('8001', 'BOND', 'TB', 1));
const said = (v) => v.list.map((r) => [r[1], r[12] ?? null, r[13] ?? null]);
const learned = () => { const names = emptyNames(); learnNames(names, APP, OPEN); return names; };

test('both feeds in one cycle teach what GraphQL calls each route and direction', () => {
  const names = emptyNames();
  assert.equal(learnNames(names, APP, OPEN), true);
  assert.deepEqual([...names.routes], [['101E', 'E'], ['101C', 'C'], ['15', '15'], ['BOND', 'BOUND']]);
  assert.deepEqual([...names.directions], [['101E|0', 'Northbound'], ['101C|1', 'Southbound'], ['15|0', 'Eastbound'], ['BOND|1', 'Southbound']]);
  assert.equal(learnNames(names, APP, OPEN), false, 'the same again changes nothing, so nothing is written');
});

test('a fallback cycle carries the same names as the GraphQL cycle before it, and so does the next one', () => {
  const names = learned();
  const first = fillNames(names, OPEN, APP.list);
  assert.deepEqual(said(first), said(APP));
  assert.deepEqual(said(fillNames(names, OPEN, first.list)), said(APP), 'the names outlast the first fallback cycle');
});

test('only names are filled: ids, positions, times and stops stay the public feed\'s, and its rows are not altered', () => {
  const before = structuredClone(OPEN);
  const out = fillNames(learned(), OPEN, APP.list);
  assert.deepEqual(OPEN, before);
  assert.equal(out.at, OPEN.at);
  for (const [i, row] of out.list.entries()) {
    assert.equal(row.length, 14);
    for (const c of [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) assert.equal(row[c], OPEN.list[i][c]);
  }
});

test('a trip that begins during the fallback gets its route and direction name; a headsign belongs to a trip and is not borrowed', () => {
  const [row] = fillNames(learned(), list(open('20261230_101E_32', '101E', 'TE-next', 0)), APP.list).list;
  assert.deepEqual([row[1], row[12], row[13]], ['E', null, 'Northbound']);
});

test('what was never learned stays as the feed gave it', () => {
  const row = open('20261230_117N_2', '117N', 'TN', 0), other = open('9302', '15', 'T15-west', 1);
  const out = fillNames(learned(), list(row, other), APP.list).list;
  assert.equal(out[0], row);
  assert.equal(out[1], other, 'the other direction of a known route is not guessed');
  assert.equal(fillNames(emptyNames(), OPEN).list[0], OPEN.list[0]);
});

test('trips that disagree teach nothing and drop what was known; a later cycle that agrees replaces it', () => {
  const names = learned();
  const split = [list(app('1', '15', 'a', 'x', 'Eastbound'), app('2', '15', 'b', 'x', 'Westbound')), list(open('1', '15', 'a', 0), open('2', '15', 'b', 0))];
  assert.equal(learnNames(names, ...split), true);
  assert.equal(names.directions.has('15|0'), false);
  assert.equal(learnNames(names, ...split), false);
  assert.equal(names.routes.get('15'), '15');
  assert.equal(learnNames(names, list(app('1', '15', 'a', 'x', 'Outbound')), list(open('1', '15', 'a', 0))), true);
  assert.equal(names.directions.get('15|0'), 'Outbound');
});

test('"Unknown", a missing direction and vehicles with no trip teach no direction, and "Unknown" is not carried over', () => {
  const names = emptyNames();
  const gql = list(app('1', '15', 'a', 'x', 'Unknown'), app('2', '16', 'b', 'x', null), app('3', '20', null, 'x', 'Eastbound'));
  learnNames(names, gql, list(open('1', '15', 'a', 0), open('2', '16', 'b', 0), open('3', '20', '', 0)));
  assert.equal(names.directions.size, 0);
  assert.equal(fillNames(names, list(open('1', '15', 'a', 0)), gql.list).list[0][13], null);
  assert.equal(learnNames(names, gql, null), false);
});

test('rtdnerd.com is off: its copy comes from the same GraphQL', () => {
  assert.match(readFileSync(new URL('../live/wrangler.toml', import.meta.url), 'utf8'), /^RTDNERD_BACKUP = "0"$/m);
});

// ---- the relay ----
// A small protobuf writer, enough for a VehiclePosition.pb (as in gtfsrt.test.mjs).
const varint = (n) => { const out = []; while (n >= 0x80) { out.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); } return [...out, n]; };
const str = (f, s) => { const b = [...new TextEncoder().encode(s)]; return [...varint(f * 8 + 2), ...varint(b.length), ...b]; };
const int = (f, n) => [...varint(f * 8), ...varint(n)];
const float = (f, x) => { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, x, true); return [...varint(f * 8 + 5), ...b]; };
const msg = (f, ...parts) => { const b = parts.flat(); return [...varint(f * 8 + 2), ...varint(b.length), ...b]; };
const nowS = () => Math.floor(Date.now() / 1000);
const lat = (TILES[0].minLat + TILES[0].maxLat) / 2, lng = (TILES[0].minLng + TILES[0].maxLng) / 2;
const positions = (rows) => new Uint8Array([msg(1, str(1, '2.0'), int(3, nowS())), ...rows.map(([id, route, trip, direction]) =>
  msg(2, str(1, id), msg(4, msg(1, str(1, trip), str(5, route), int(6, direction)), msg(2, float(1, lat), float(2, lng)), int(5, nowS()), str(7, 's'), msg(8, str(1, id)))))].flat());

const quietly = async (fn) => { const log = console.log; console.log = () => {}; try { return await fn(); } finally { console.log = log; } };
async function relay(store) {
  const { LiveRoom } = await import('../live/src/worker.mjs');
  const puts = [];
  const storage = { get: async (k) => structuredClone(store.get(k)), put: async (k, v) => { puts.push(k); store.set(k, structuredClone(v)); }, delete: async (k) => store.delete(k), setAlarm: async () => {}, getAlarm: async () => null };
  const r = new LiveRoom({ storage, getWebSockets: () => [], getTags: () => [], acceptWebSocket() {} }, { POLL_IDLE_SECONDS: '30', FEEDS: 'https://rtd.test/', RTD_GRAPHQL_API_KEY: 'k' });
  r.refreshDerived = async () => { r._derivedReady = true; };
  r._derivedReady = true;
  return { r, puts, rows: () => store.get('state').vehicles.list };
}
function world(t) {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  const w = { graphqlUp: true, pub: [['20261230_101E_31', '101E', 'TE', 0]] };
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.endsWith('VehiclePosition.pb')) return new Response(positions(w.pub));
    if (u.startsWith('https://rtd.test/')) return new Response('down', { status: 503 });
    if (!w.graphqlUp) throw Object.assign(new Error('slow'), { name: 'TimeoutError' });
    const { bounds } = JSON.parse(init.body).variables;
    const here = bounds.minLat === TILES[0].minLat && bounds.minLng === TILES[0].minLng;
    return Response.json({ data: { vehiclesInBounds: { truncated: false, vehicles: here ? [{ id: 'x', label: '31', lat, lng, timestamp: Date.now(), tripId: 'TE', routeId: 'E', directionName: 'Northbound', headsign: 'E-Line Union Station' }] : [] } } });
  };
  return w;
}
const emptyStore = () => new Map([['state', { seq: 7, at: Date.now() - 5_000, vehicles: { at: 1, list: [] }, alerts: null, alertsAt: Date.now(), problem: null }]]);

test('relay: GraphQL times out after a good cycle and the trains keep their letter, direction and headsign', async (t) => {
  const w = world(t), store = emptyStore();
  const { r, puts, rows } = await relay(store);
  await quietly(() => r.alarm());
  assert.deepEqual([rows()[0][0], rows()[0][1], rows()[0][13]], ['31', 'E', 'Northbound']);
  assert.ok(isNames(store.get('graphql-names')));
  await quietly(() => r.alarm());
  assert.equal(puts.filter((k) => k === 'graphql-names').length, 1, 'written when something was learned, not every cycle');
  w.graphqlUp = false;
  for (let i = 0; i < 2; i++) {
    await quietly(() => r.alarm());
    assert.deepEqual([1, 3, 12, 13].map((c) => rows()[0][c]), ['E', 0, 'E-Line Union Station', 'Northbound']);
    assert.equal(rows()[0][0], '20261230_101E_31', 'and the cycle was the public feed\'s');
  }
});

test('relay: an object that was dropped from memory still knows the names, for a trip it has never seen', async (t) => {
  const w = world(t), store = emptyStore();
  await quietly(async () => (await relay(store)).r.alarm());
  w.graphqlUp = false;
  w.pub = [['20261230_101E_32', '101E', 'TE-next', 0]];
  const { r, rows } = await relay(store);
  await quietly(() => r.alarm());
  assert.deepEqual([rows()[0][1], rows()[0][13]], ['E', 'Northbound']);
  assert.equal(r.routeNameOf()('101E'), 'E');
  assert.equal(r.routeNameOf()('999X'), '999X');
});

test('relay: junk in storage is ignored and learned over', async (t) => {
  world(t);
  for (const junk of ['x', 4, null, [], {}, { routes: {}, directions: {} }]) {
    const store = emptyStore().set('graphql-names', junk);
    const { r } = await relay(store);
    await quietly(() => r.alarm());
    assert.equal(store.get('graphql-names').routes.get('101E'), 'E');
  }
});
