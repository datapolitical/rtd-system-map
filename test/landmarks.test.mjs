import test from 'node:test';
import assert from 'node:assert/strict';
import { landmarkSet } from '../scripts/lib/landmarks.mjs';

const pt = (name, x, y) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [x, y] }, properties: { name } });
const D = 0.001; // about 100 m of longitude here

test('drops landmarks the map already names, by place or by name', () => {
  const named = [pt('Central', -105, 40)];
  const out = landmarkSet([pt('Central Station Annex', -105 + D, 40), pt('central', -104.9, 40.1), pt('Museum', -104.95, 40.05)], named, []);
  assert.deepEqual(out.map((f) => f.properties.name), ['Museum']);
});

test('keeps one of two landmarks on the same spot', () => {
  const out = landmarkSet([pt('Hall', -105, 40), pt('Hall annex', -105 + D / 4, 40), pt('Far', -105 + 5 * D, 40)], [], []);
  assert.deepEqual(out.map((f) => f.properties.name), ['Hall', 'Far']);
});

test('ranks by nearby bus stops and splits the tiers by thirds', () => {
  const lm = [pt('A', -105, 40), pt('B', -104.9, 40), pt('C', -104.8, 40)];
  const stops = [
    ...Array.from({ length: 5 }, (_, i) => pt(`s${i}`, -104.9 + (i * D) / 10, 40)),
    ...Array.from({ length: 2 }, (_, i) => pt(`t${i}`, -104.8, 40 + (i * D) / 10)),
  ];
  const out = Object.fromEntries(landmarkSet(lm, [], stops).map((f) => [f.properties.name, f.properties]));
  assert.deepEqual([out.A.rank, out.B.rank, out.C.rank], [0, 5, 2]);
  assert.deepEqual([out.B.tier, out.C.tier, out.A.tier], [1, 2, 3]);
});

test('a stop far away does not count', () => {
  const out = landmarkSet([pt('A', -105, 40)], [], [pt('s', -105 + 10 * D, 40)]);
  assert.equal(out[0].properties.rank, 0);
});
