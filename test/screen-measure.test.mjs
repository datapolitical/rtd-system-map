import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeImage, setPx } from '../qa/screen/pixels.mjs';
import { glyphNumbers, attach, railTextOcclusion } from '../qa/screen/measure.mjs';

test('rail visibility distinguishes a touched edge from an erased core', () => {
  const T = makeImage(30, 40, [240, 240, 240, 255]);
  const R = makeImage(30, 40);
  for (let y = 2; y < 38; y++) for (let x = 10; x < 20; x++) {
    setPx(T, x, y, [30, 130, 200]);
    setPx(R, x, y, [255, 0, 0]);
  }
  const A = { ...T, data: T.data.slice() };
  for (let y = 12; y < 18; y++) {
    setPx(A, 10, y, [240, 240, 240]);
    setPx(A, 11, y, [240, 240, 240]);
    for (let x = 13; x < 17; x++) setPx(A, x, y, [50, 145, 215]);
  }
  const contacts = railTextOcclusion(A, T, R, { line: '#ff0000' }, { line: '#1e82c8' });
  assert.equal(contacts.mask.reduce((sum, v) => sum + v, 0), 0, 'the core still has the line ink despite edge/halo blending');
  for (let y = 12; y < 18; y++) for (let x = 10; x < 20; x++) setPx(A, x, y, [240, 240, 240]);
  const hidden = railTextOcclusion(A, T, R, { line: '#ff0000' }, { line: '#1e82c8' });
  assert.ok(hidden.mask.reduce((sum, v) => sum + v, 0) > 0, 'a real interruption across the core is detected');
});

// A 30x8 image: two "letters" (4x6 blocks) of glyph. `landed` marks which glyph pixels show.
function scene({ hitSecond = 0 }) {
  const w = 30, h = 8, A = makeImage(w, h, [20, 20, 20, 255]);
  const mask = new Uint8Array(w * h), landed = new Uint8Array(w * h);
  for (const x0 of [3, 12]) for (let y = 1; y <= 6; y++) for (let x = x0; x < x0 + 4; x++) { mask[y * w + x] = 1; landed[y * w + x] = 1; setPx(A, x, y, [250, 250, 250]); }
  for (let k = 0; k < hitSecond; k++) landed[(1 + k) * w + 12] = 0;
  const comp = { labels: Int32Array.from(mask) }; // the two letters are one label
  return { A, mask, landed, comp, win: [0, 0, w - 1, h - 1] };
}

test('a clean label has ink 1', () => {
  const s = scene({});
  const g = glyphNumbers(s.A, s.landed, s.mask, s.comp.labels, 1, s.win);
  assert.equal(g.px, 48);
  assert.deepEqual([g.covered, g.faint, g.ink], [0, 0, 1]);
});

test('a letter with a line across it is lost whole, and counted half as much again', () => {
  // 3 of the second letter's 24 pixels (12.5%) are painted over: the letter is lost: 24 * 1.5 / 48 = 0.75.
  const s = scene({ hitSecond: 3 });
  const g = glyphNumbers(s.A, s.landed, s.mask, s.comp.labels, 1, s.win);
  assert.equal(g.coveredPx, 0.063);
  assert.equal(g.covered, 0.75);
  assert.equal(g.ink, 0.25);
  // 2 of 24 (8%) is under the letter threshold: not lost.
  const s2 = scene({ hitSecond: 2 });
  assert.equal(glyphNumbers(s2.A, s2.landed, s2.mask, s2.comp.labels, 1, s2.win).covered, 0);
});

test('low contrast against the ground makes landed pixels faint', () => {
  const s = scene({});
  for (let y = 0; y < 8; y++) for (let x = 0; x < 30; x++) setPx(s.A, x, y, s.mask[y * 30 + x] ? [60, 60, 60] : [50, 50, 50]);
  const g = glyphNumbers(s.A, s.landed, s.mask, s.comp.labels, 1, s.win);
  assert.equal(g.faint, 1);
  assert.equal(g.ink, 0);
});

test('attach picks the feature of the same class whose build box overlaps, else its anchor', () => {
  const features = [
    { cls: 'name', text: 'A', anchor: [50, 50], props: { bx: '-20,-5,20,5' } },
    { cls: 'name', text: 'B', anchor: [200, 50], props: { bx: '-20,-5,20,5' } },
    { cls: 'place', text: 'P', anchor: [100, 100], props: {} },
  ];
  const taken = new Set();
  assert.equal(attach([32, 46, 36, 8], 'name', features, taken).text, 'A');
  assert.equal(attach([90, 95, 20, 10], 'place', features, taken).text, 'P');
  assert.equal(attach([500, 500, 5, 5], 'name', features, taken), null);
  assert.equal(taken.size, 2);
});

test('no RTD network facts in the screen code', () => {
  for (const f of ['pixels', 'grid', 'capture', 'measure', 'inpage', 'run']) {
    const src = readFileSync(new URL(`../qa/screen/${f}.mjs`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /Union Station|Denver|Littleton|Wheat Ridge|rail-0|name-0/, f);
  }
});
