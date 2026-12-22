import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeImage, setPx } from '../qa/screen/pixels.mjs';
import { glyphNumbers, attach, railTextOcclusion, hiddenShare } from '../qa/screen/measure.mjs';
import { paintsControl } from '../qa/screen/inpage.mjs';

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

// #1152: a label drawn under a control is hidden even when the map-alone pass A no longer
// draws it (the page held it between the rider's picture and A); a label the rider's picture
// never draws is absent, not hidden.
function coverScene({ drawn = true, outside = true } = {}) {
  const w = 24, h = 12, G = new Uint8Array(w * h);
  const ground = [20, 20, 20, 255], card = [240, 240, 240, 255], ink = [250, 250, 250, 255];
  const rider = makeImage(w, h, ground), t2 = makeImage(w, h, ground), A = makeImage(w, h, ground);
  for (let y = 3; y <= 6; y++) for (let x = 2; x <= 7; x++) G[y * w + x] = 1;
  const cardRight = outside ? 6 : 8;
  for (let y = 0; y < 10; y++) for (let x = 2; x < cardRight; x++) setPx(rider, x, y, card);
  if (drawn) for (let y = 3; y <= 6; y++) for (let x = outside ? 6 : 2; x <= (outside ? 7 : 7); x++) if (x >= cardRight) setPx(rider, x, y, ink);
  return { A, rider, t2, G, win: [0, 0, w - 1, h - 1], ctrl: [[2, 0, cardRight, 10]], px: 24 };
}
test('a name drawn under a control is hidden even when A no longer draws it', () => {
  const s = coverScene();
  assert.ok(hiddenShare(s.A, s.rider, s.t2, s.ctrl, s.G, s.win, s.px) > 0.4);
});
test('a label the rider never sees is absent, not hidden by a control', () => {
  const held = coverScene({ drawn: false });
  assert.equal(hiddenShare(held.A, held.rider, held.t2, held.ctrl, held.G, held.win, held.px), 0);
  const underOnly = coverScene({ outside: false });
  assert.equal(hiddenShare(underOnly.A, underOnly.rider, underOnly.t2, underOnly.ctrl, underOnly.G, underOnly.win, underOnly.px), 0);
});
// #1152: a see-through wrapper (#live-controls) is not a control; the buttons inside it are.
test('a transparent wrapper paints nothing, its card does', () => {
  const base = { backgroundColor: 'rgba(0, 0, 0, 0)', backgroundImage: 'none', boxShadow: 'none', borderTopWidth: '0px', borderTopStyle: 'none', borderTopColor: 'rgba(0, 0, 0, 0)' };
  assert.equal(paintsControl(base), false);
  assert.equal(paintsControl({ ...base, backgroundColor: 'rgb(255, 255, 255)' }), true);
  assert.equal(paintsControl({ ...base, boxShadow: 'rgba(0, 0, 0, 0.28) 0px 1px 8px 0px' }), true);
  assert.equal(paintsControl({ ...base, borderTopWidth: '1px', borderTopStyle: 'solid', borderTopColor: 'rgb(10, 10, 10)' }), true);
});

test('no RTD network facts in the screen code', () => {
  for (const f of ['pixels', 'grid', 'capture', 'measure', 'inpage', 'run']) {
    const src = readFileSync(new URL(`../qa/screen/${f}.mjs`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /Union Station|Denver|Littleton|Wheat Ridge|rail-0|name-0/, f);
  }
});
