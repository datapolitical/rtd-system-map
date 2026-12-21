import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listRoads, matchRoads, MIN_DETOUR } from '../scripts/lib/roadmatch.mjs';

// Made-up routes near (0, 0): coordinates are [x, y] metres, converted with
// the same 111320 / 110540 metre degrees geom.mjs projects with.
const round5 = (v) => Math.round(v * 1e5) / 1e5;
const at = ([x, y]) => [round5(x / 111320), round5(y / 110540)];
const route = (name, parts, props = {}) => ({
  type: 'Feature',
  geometry: parts.length === 1 ? { type: 'LineString', coordinates: parts[0].map(at) } : { type: 'MultiLineString', coordinates: parts.map((p) => p.map(at)) },
  properties: { route: name, mode: 'bus', tier: 'frequent', wk: 15, ...props },
});
const road = (paths) => listRoads(paths.flatMap((path) => path.slice(1).map((p, i) => ({ a: at(path[i]), b: at(p), cls: 'tertiary' }))));
const metres = (coords) => coords.map(([x, y]) => [x * 111320, y * 110540]);
const back = (p) => [p[0] * 111320, p[1] * 110540];
const near = (a, b, within = 2) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= within;
const run = (features, roads, opts = {}) => {
  const changes = [];
  const out = matchRoads(features, { roads, precision: 5, changes, ...opts });
  return { out, changes };
};
const partM = (feature, i = 0) => metres(feature.geometry.type === 'LineString' ? feature.geometry.coordinates : feature.geometry.coordinates[i]);
const onRoad = (p, paths, tol = 2) => paths.some((path) => path.slice(1).some((q, k) => {
  const a = path[k], b = q;
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) <= tol;
}));

// The block: route cuts straight across a park from (0, 0) to (0, 60), the
// only road way around is west along y = 0, north on x = -40, east on y = 60.
const BLOCK = [[[0, 0], [-40, 0], [-40, 60], [0, 60]]];
const blockRoute = (name = '52') => route(name, [[[0, 0], [0, 30], [0, 60]]]);

test('cutting across a block is moved onto the street between its two ends (#957)', () => {
  const input = blockRoute();
  const { out, changes } = run([input], road(BLOCK), { onRoad: 12, offRoad: 20 });
  const got = out[0];
  assert.equal(changes.length, 1);
  assert.equal(changes[0].route, '52');
  const pts = partM(got);
  assert.ok(pts.every((p) => onRoad(p, BLOCK, 2.5)), `off street: ${pts.filter((p) => !onRoad(p, BLOCK, 2.5)).map((p) => p.map(Math.round).join(',')).join(' | ')}`);
  assert.ok(pts.some((p) => near(p, [-40, 0], 3)) && pts.some((p) => near(p, [-40, 60], 3)), 'took the street around the block');
  assert.ok(!pts.some((p) => near(p, [0, 30], 2)), 'the off-street vertex is gone');
  assert.ok(near(pts[0], [0, 0], 1) && near(pts.at(-1), [0, 60], 1), 'ends stay exactly where they were');
  assert.equal(got.properties, input.properties, 'only geometry changes');
});

test('a stop the old line served keeps it on its off-street drive (#957, NB)', () => {
  const input = blockRoute('NB');
  const stop = { type: 'Feature', geometry: { type: 'Point', coordinates: at([0, 30]) }, properties: { name: 'Eldora Mountain Resort' } };
  const { out, changes } = run([input], road(BLOCK), { stops: [stop] });
  assert.equal(changes.length, 0);
  assert.deepEqual(out[0], input);
});

test('a transfer center with several stops keeps its internal loop (#957, 72)', () => {
  // Stops near the excursion ends are close to both old and road lines; only
  // the cluster test keeps the drive from being replaced by the block road.
  const input = blockRoute('72');
  const stops = [
    { type: 'Feature', geometry: { type: 'Point', coordinates: at([5, 0]) }, properties: {} },
    { type: 'Feature', geometry: { type: 'Point', coordinates: at([0, 5]) }, properties: {} },
  ];
  const { out, changes } = run([input], road(BLOCK), { stops });
  assert.equal(changes.length, 0);
  assert.deepEqual(out[0], input);
});

test('a divided highway carriageway offset is not moved onto the mapped side (BOLT)', () => {
  // Old line runs 25 m beside a straight road for most of a kilometre, touching
  // it at both ends: its length is under MIN_DETOUR times the road's.
  const old = [[0, 0], [50, 25], [150, 25], [200, 0]];
  const straight = [[[0, 0], [200, 0]]];
  const input = route('BOLT', [old]);
  const { out, changes } = run([input], road(straight), { stops: [] });
  assert.equal(changes.length, 0);
  assert.deepEqual(out[0], input);
  assert.ok(MIN_DETOUR > 1 && MIN_DETOUR < 1.2);
});

test('a station or terminal area keeps its approach line', () => {
  const input = blockRoute('X');
  const station = { type: 'Feature', geometry: { type: 'Point', coordinates: at([100, 100]) }, properties: {} };
  const { out, changes } = run([input], road(BLOCK), { places: [station] });
  assert.equal(changes.length, 0);
  assert.deepEqual(out[0], input);
});

test('a ramp shortcut is replaced and the cut end vertex does not leave a spur (#957, 169L)', () => {
  // Old line cuts diagonally from the ramp at (-50, 50) to a vertex 5 m off the
  // road at (5, 5), then crosses west to (-5, 0) and on east. The road path
  // runs down x = -50 and east along y = 0 to (5, 0); keeping the 5 m-off
  // vertex would make a spur east and back.
  const paths = [[[-80, 50], [-50, 50], [-50, 0], [100, 0]]];
  const old = [[-80, 50], [-50, 50], [-30, 35], [-5, 25], [5, 5], [-5, 0], [100, 0]];
  const input = route('169L', [old]);
  const { out, changes } = run([input], road(paths));
  assert.equal(changes.length, 1);
  const pts = partM(out[0]);
  assert.ok(pts.every((p) => onRoad(p, paths, 2.5)), `off street: ${pts.filter((p) => !onRoad(p, paths, 2.5)).map((p) => p.map(Math.round).join(',')).join(' | ')}`);
  assert.ok(!pts.some((p) => near(p, [5, 5], 2)), 'the off-road cut end was dropped');
  assert.ok(near(pts[0], [-80, 50], 1), 'start stays');
  assert.ok(near(pts.at(-1), [100, 0], 1), 'end stays');
});

test('when a cut reaches a part end, the next part still meets it exactly', () => {
  const paths = [[[0, 0], [-40, 0], [-40, 60], [0, 60], [0, 100]]];
  const first = [[0, 0], [0, 30], [0, 60]];
  const second = [[0, 60], [0, 100]];
  const input = route('E', [first, second]);
  const { out, changes } = run([input], road(paths));
  assert.equal(changes.length, 1);
  const a = out[0].geometry.coordinates[0].at(-1);
  const b = out[0].geometry.coordinates[1][0];
  assert.deepEqual(a, b);
  assert.ok(near(back(a), [0, 60], 1));
});

test('two features of one route are tracked by feature index, not route code', () => {
  const first = route('169L', [[[200, 0], [200, 10]]]);
  const second = route('169L', [[[0, 0], [0, 30], [0, 60]]]);
  const { out, changes } = run([first, second], road(BLOCK));
  assert.equal(changes.length, 1);
  assert.equal(changes[0].route, '169L');
  assert.equal(changes[0].feature, 1);
  assert.deepEqual(out[0], first);
  assert.notDeepEqual(out[1], second);
});

test('rail features are left alone', () => {
  const rail = route('A', [[[0, 0], [0, 30], [0, 60]]], { mode: 'rail' });
  const { out, changes } = run([rail], road(BLOCK));
  assert.equal(changes.length, 0);
  assert.deepEqual(out[0], rail);
});
