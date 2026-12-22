import test from 'node:test';
import assert from 'node:assert/strict';
import { MarkerAtlas, markerLayer, rampAt, mercator } from './live-canvas.js';

const image = (width, height, value = 255) => ({ width, height, data: new Uint8ClampedArray(width * height * 4).fill(value) });

test('a zoom ramp is linear between its stops and flat past the last', () => {
  const ramp = [[10, 0.5], [14, 1], [16, 0.8]];
  assert.equal(rampAt(ramp, 8), 0.5);
  assert.equal(rampAt(ramp, 12), 0.75);
  assert.equal(rampAt(ramp, 14), 1);
  assert.equal(rampAt(ramp, 15), 0.9);
  assert.equal(rampAt(ramp, 20), 0.8);
  assert.equal(rampAt([[0, 0.6]], 12), 0.6);
  assert.equal(rampAt(undefined, 12), 1);
});

test('lng/lat becomes MapLibre world mercator', () => {
  assert.deepEqual(mercator([0, 0]).map((v) => Math.round(v * 1e6) / 1e6), [0.5, 0.5]);
  assert.deepEqual(mercator([-180, 0]).map((v) => Math.round(v * 1e6) / 1e6), [0, 0.5]);
  assert.deepEqual(mercator([180, 0]).map((v) => Math.round(v * 1e6) / 1e6), [1, 0.5]);
  const [x, y] = mercator([-105, 40]);
  assert.ok(x > 0.2 && x < 0.21 && y > 0.37 && y < 0.39);
});

test('the atlas packs each image once and reports only what changed', () => {
  const atlas = new MarkerAtlas(64);
  assert.equal(atlas.uv('cap'), null);
  const uv = atlas.add('cap', image(10, 6));
  assert.deepEqual(uv, [0, 0, 10 / 64, 6 / 64]);
  assert.deepEqual(atlas.add('cap', image(10, 6)), uv, 'an image already packed keeps its place');
  const rect = atlas.takeRect();
  assert.deepEqual([rect.x0, rect.y0, rect.w, rect.h], [0, 0, 10, 6]);
  assert.equal(atlas.takeRect(), null, 'nothing changed twice');
  const second = atlas.add('dot', image(4, 4, 7));
  assert.deepEqual(second, [11 / 64, 0, 15 / 64, 4 / 64], 'the next image sits beside it, one transparent pixel apart');
  const next = atlas.takeRect();
  assert.deepEqual([next.x0, next.x1], [11, 15]);
  assert.equal(atlas.data[(0 * 64 + 0) * 4], 255, 'the first image is in the atlas');
  assert.equal(atlas.data[(0 * 64 + 11) * 4], 7, 'and the second');
  assert.equal(atlas.add('wide', image(65, 2)), null, 'an image wider than the atlas is refused, not clipped');
});

test('a marker layer keeps one instance per matching feature, in draw order', () => {
  const atlas = new MarkerAtlas(64);
  atlas.add('cap-a', image(8, 4));
  atlas.add('cap-b', image(8, 4));
  const features = [
    { geometry: { coordinates: [-105, 40] }, properties: { id: 'a', pill: 'cap-a', z: -40, w: 8, h: 4 } },
    { geometry: { coordinates: [-104.99, 39.75] }, properties: { id: 'b', pill: 'cap-b', z: -39.75, w: 6, h: 3 } },
    { geometry: { coordinates: [-104.98, 39.76] }, properties: { id: 'gone', pill: null, z: -39.76, w: 6, h: 3 } },
  ];
  const spec = {
    id: 'marks', ramp: [[10, 0.5], [14, 1]],
    filter: (p) => p.pill != null,
    image: (p) => p.pill,
    size: (p) => [p.w, p.h],
    scale: () => 2,
    order: (p) => p.z,
    opacity: (p) => (p.id === 'a' ? 0.5 : 1),
  };
  const layer = markerLayer(spec, { data: () => features, atlas, map: {} });
  assert.equal(layer.id, 'marks');
  assert.equal(layer.type, 'custom');
  assert.equal(layer.renderingMode, '2d');
  assert.equal(layer.marker.count, 2, 'the feature with no image is skipped');
  assert.deepEqual(layer.marker.rows.map((r) => r.p.id), ['a', 'b'], 'sorted by the symbol order');
  assert.deepEqual([layer.marker.rows[0].hw, layer.marker.rows[0].hh], [16, 8], 'the scale is part of the instance size');
  assert.equal(layer.marker.rows[0].opacity, 0.5);
  assert.deepEqual(layer.marker.rows[1].uv, atlas.uv('cap-b'));
});

test('a layer with its own band carries it on the object', () => {
  const layer = markerLayer({ id: 'banded', minzoom: 9.75, maxzoom: 12, ramp: [], filter: () => false, image: () => null, size: () => [0, 0] },
    { data: () => [], atlas: new MarkerAtlas(8), map: {} });
  assert.equal(layer.minzoom, 9.75);
  assert.equal(layer.maxzoom, 12);
});
