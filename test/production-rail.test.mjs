import test from 'node:test';
import assert from 'node:assert/strict';
import { productionDrawing, productionRail, railInk } from '../qa/zoom/production-rail.mjs';
import { toLonLat, toWorld } from '../qa/drawn/mercator.mjs';

test('production rail selects the drawing at each boundary and interpolates ink', () => {
  assert.equal(productionDrawing(10.99).id, 1);
  assert.equal(productionDrawing(11).id, 1.5);
  assert.deepEqual(railInk(12), { width: 4.4, gap: 1.6, pitch: 6 });
  assert.ok(Math.abs(railInk(13).pitch - 6.8) < 1e-10);
  assert.throws(() => productionDrawing(16.1));
});

test('production rail applies signed slot offsets in screen pixels', () => {
  const zoom = 12, origin = toWorld([-105, 40], zoom);
  const point = (x, y) => toLonLat([origin[0] + x, origin[1] + y], zoom);
  const feature = (slot) => ({ properties: { kind: 'rail', route: 'A', slot }, geometry: { type: 'LineString', coordinates: [point(0, 0), point(100, 0)] } });
  const rails = productionRail([feature(-0.5), feature(0.5)], zoom);
  const ys = rails.map((r) => toWorld(r.path[0], zoom)[1] - origin[1]);
  assert.ok(Math.abs(ys[0] + 3) < 1e-6);
  assert.ok(Math.abs(ys[1] - 3) < 1e-6);
  assert.throws(() => productionRail([feature(undefined)], zoom));
});

test('production track reconstruction joins slot pieces but keeps separate runs', async () => {
  const { productionTracks } = await import('../qa/zoom/production-rail.mjs');
  const feature = (route, slot, coordinates) => ({ properties: { kind: 'rail', route, slot }, geometry: { type: 'LineString', coordinates } });
  const p = [[-105, 40], [-104.999, 40], [-104.998, 40], [-104.9, 40]];
  const tracks = productionTracks([feature('A', 0, p.slice(0, 2)), feature('A', 0.5, p.slice(1, 3)), feature('A', 0, p.slice(2, 4)), feature('B', 1, p.slice(0, 2))], 12);
  assert.equal(tracks.length, 2);
  assert.equal(tracks[0].pieces.length, 3);
  assert.equal(tracks[1].route, 'B');
  const separate = productionTracks([feature('A', 0, p.slice(0, 2)), feature('A', 0, p.slice(2, 4))], 12);
  assert.deepEqual(separate.map((t) => t.run), [0, 1]);
});

test('bounded shared-track search preserves threshold decisions', async () => {
  const { nearestInGrid, segmentGrid, sharedPairs } = await import('../scripts/lib/widezoom.mjs');
  const grid = segmentGrid([[[0, 0], [100, 0]]]);
  for (const p of [[50, 1], [50, 2], [0, -1], [500, 500]]) {
    assert.equal(nearestInGrid(grid, p, 1.5) <= 1.5, nearestInGrid(grid, p) <= 1.5);
  }
  const center = (y) => Array.from({ length: 30 }, (_, x) => [x, y]);
  const tracks = [{ route: 'A', run: 0, center: center(0) }, { route: 'B', run: 0, center: center(1) }, { route: 'C', run: 0, center: center(4) }];
  assert.deepEqual(sharedPairs({ tracks }).map(({ a, b }) => [a, b]), [['A', 'B']]);
});

test('shared stretches retain separated overlaps while legacy pairs keep the longest', async () => {
  const { sharedStretches, sharedPairs } = await import('../scripts/lib/widezoom.mjs');
  const a = Array.from({ length: 100 }, (_, x) => [x, 0]);
  const b = [...Array.from({ length: 30 }, (_, x) => [x, 0]), ...Array.from({ length: 30 }, (_, x) => [x + 60, 0])];
  // Use a detour to make the two shared portions disconnected.
  b.splice(30, 0, [29, 20], [60, 20]);
  const reference = { tracks: [{ route: 'A', run: 0, center: a }, { route: 'B', run: 0, center: b }] };
  const stretches = sharedStretches(reference);
  assert.equal(stretches.length, 2);
  assert.equal(sharedPairs(reference).length, 1);
  assert.ok(stretches[0].to < stretches[1].from);
});
