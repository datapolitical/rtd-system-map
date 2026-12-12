import test from 'node:test';
import assert from 'node:assert/strict';
import { makeImage, setPx, difference, colourMask, litMask, dilate, ring, components, luminance, contrast, strength, deviates, maskBox, count, median } from '../qa/screen/pixels.mjs';

const mask = (rows) => { const h = rows.length, w = rows[0].length; return { w, h, m: Uint8Array.from(rows.join('').split('').map((c) => (c === '#' ? 1 : 0))) }; };

test('difference marks changed pixels above the tolerance only', () => {
  const a = makeImage(3, 1), b = makeImage(3, 1);
  setPx(b, 1, 0, [20, 0, 0]); setPx(b, 2, 0, [5, 5, 5]);
  assert.deepEqual([...difference(a, b, 8)], [0, 1, 0]);
});

test('dilate grows by a square radius and stays in the image', () => {
  const { w, h, m } = mask(['.....', '.....', '..#..', '.....', '.....']);
  assert.equal(count(dilate(m, w, h, 1)), 9);
  assert.equal(count(dilate(m, w, h, 2)), 25);
  assert.deepEqual([...dilate(m, w, h, 0)], [...m]);
  const edge = mask(['#....', '.....']);
  assert.equal(count(dilate(edge.m, edge.w, edge.h, 1)), 4);
});

test('ring is the band between two distances and excludes the mask', () => {
  const { w, h, m } = mask(['.......', '.......', '.......', '...#...', '.......', '.......', '.......']);
  assert.equal(count(ring(m, w, h, 0, 1)), 8);
  assert.equal(count(ring(m, w, h, 1, 2)), 16);
});

test('components are 8-connected and report counts and boxes', () => {
  const { w, h, m } = mask(['##...#', '.#....', '....#.', '....##']);
  const { items, labels } = components(m, w, h);
  assert.equal(items.length, 3);
  assert.deepEqual(items.map((i) => i.count), [3, 1, 3]);
  assert.deepEqual(items[0].box, [0, 0, 1, 1]);
  assert.equal(labels[0], 1);
  assert.equal(labels[5], 2);
});

test('colourMask takes a colour at 55% or more over black and rejects other hues', () => {
  const img = makeImage(4, 1);
  setPx(img, 0, 0, [255, 0, 0]); setPx(img, 1, 0, [200, 0, 0]); setPx(img, 2, 0, [60, 0, 0]); setPx(img, 3, 0, [0, 255, 0]);
  assert.deepEqual([...colourMask(img, [255, 0, 0])], [1, 1, 0, 0]);
  assert.deepEqual([...litMask(img)], [1, 1, 1, 1]);
  assert.deepEqual([...strength(img, [255, 0, 0])].map((v) => Math.round(v * 100) / 100), [1, 0.78, 0.24, 1]);
});

test('WCAG luminance and contrast match the published values', () => {
  assert.equal(luminance(255, 255, 255), 1);
  assert.equal(luminance(0, 0, 0), 0);
  assert.ok(Math.abs(contrast(1, 0) - 21) < 1e-9);
  assert.ok(Math.abs(contrast(luminance(119, 119, 119), 1) - 4.48) < 0.01); // #777 on white
});

test('deviates finds glyph pixels where something else is painted, nearly black ink included', () => {
  // ground (30,30,30); ink (16,21,29) nearly the same; a line (200,0,0) painted over pixel 2.
  const A = makeImage(3, 1), B = makeImage(3, 1, [30, 30, 30, 255]), K = makeImage(3, 1);
  for (let i = 0; i < 3; i++) setPx(K, i, 0, [255, 255, 255]);
  setPx(A, 0, 0, [255, 255, 255]); setPx(A, 1, 0, [255, 255, 255]); setPx(A, 2, 0, [200, 0, 0]);
  const m = Uint8Array.of(1, 1, 1), s = Float32Array.of(1, 1, 1);
  assert.deepEqual([...deviates(A, B, K, m, s, 40)], [0, 0, 1]);
  // half-covered edge pixel: K = half the ink, A = ink blended with the ground.
  const A2 = makeImage(1, 1, [142, 142, 142, 255]), K2 = makeImage(1, 1, [128, 128, 128, 255]);
  assert.deepEqual([...deviates(A2, B, K2, Uint8Array.of(1), Float32Array.of(0.5), 40)], [0]);
});

test('maskBox and median', () => {
  const { w, m } = mask(['....', '.##.', '....']);
  assert.deepEqual(maskBox(m, w), [1, 1, 2, 1]);
  assert.equal(maskBox(new Uint8Array(4), 2), null);
  assert.equal(median([3, 1, 2]), 2);
  assert.ok(Number.isNaN(median([])));
});
