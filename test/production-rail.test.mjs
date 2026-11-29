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
