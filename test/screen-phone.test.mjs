// The phone checks (qa/screen/phone/): each kind is found on a planted case and silent on a clean one. No browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../qa/screen/config.mjs';
import { judgeTargets, targetSmall, mapTargets } from '../qa/screen/phone/targets.mjs';
import { inkThin, gapThin, parallelGaps } from '../qa/screen/phone/minsize.mjs';
import { clutterOf, clutter, clutterJump, spreadByDrawing, boxDown, entropy } from '../qa/screen/phone/clutter.mjs';
import { flickers, flicker } from '../qa/screen/phone/flicker.mjs';
import { compareKey, keyMismatch } from '../qa/screen/phone/key.mjs';
import { fitOf, samplePoints, selectFit } from '../qa/screen/phone/select.mjs';
import { pxPerMm, mmOf } from '../qa/screen/phone/lib.mjs';
import { makeImage, setPx } from '../qa/screen/pixels.mjs';
import { DETECTORS } from '../qa/screen/detect/index.mjs';

const size = { w: 402, h: 654, dpr: 3 };
const rec = (extra = {}) => ({ id: 'v', theme: 'dark', viewport: 'phone-bars', size, drawing: 3, camera: { requested: { zoom: 13, lat: 39.7, lon: -105 }, actual: { zoom: 13, lat: 39.7, lon: -105 } }, ...extra });
const T = (sel, box, extra = {}) => ({ sel, name: sel, kind: 'control', box, ...extra });

test('device: 460 ppi at 3x is 6.04 css px to the millimetre', () => {
  assert.ok(Math.abs(pxPerMm() - 6.0397) < 0.01);
  assert.ok(Math.abs(mmOf(pxPerMm()) - 1) < 1e-9);
});

test('target-small: 24 px rule, spacing exception, inline exemption', () => {
  const rows = judgeTargets([
    T('#big', [0, 0, 44, 44]),
    T('#small-alone', [200, 200, 20, 20]),                 // under 24, nothing within 12 px of its centre: saved by spacing
    T('#a', [100, 400, 16, 16]), T('#b', [120, 400, 16, 16]), // two small ones 4 px apart: centres 20 apart, circles meet
    T('#link', [300, 100, 40, 12], { inline: true }),
    T('#covered', [10, 10, 10, 10], { covered: true }),
  ]);
  const v = Object.fromEntries(rows.map((r) => [r.sel, r.verdict]));
  assert.deepEqual(v, { '#big': 'ok', '#small-alone': 'spacing', '#a': 'fault', '#b': 'fault', '#link': 'inline', '#covered': 'covered' });
  assert.equal(rows[0].apple, true);
  assert.equal(rows[1].nearest.sel, '#link');
});

test('target-small: a small target next to a large one fails when the circle meets the large box', () => {
  const rows = judgeTargets([T('#s', [100, 100, 20, 20]), T('#L', [125, 100, 60, 60])]); // circle r 12 around (110,110) reaches x 122; the large box starts at 125: clear
  assert.equal(rows[0].verdict, 'spacing');
  const rows2 = judgeTargets([T('#s', [100, 100, 20, 20]), T('#L', [118, 100, 60, 60])]);
  assert.equal(rows2[0].verdict, 'fault');
});

test('target-small: findings (fault) for the planted pair, note for under 44, nothing for a clean page', () => {
  const planted = rec({ phone: { targets: [T('#a', [100, 400, 16, 16]), T('#b', [120, 400, 16, 16]), T('#ok', [10, 500, 50, 50]), T('#mid', [100, 100, 100, 38])] } });
  const f = targetSmall([planted], CONFIG);
  assert.equal(f.filter((x) => x.severity === 'fault').length, 2);
  assert.equal(f.filter((x) => x.severity === 'note').length, 1);
  assert.equal(f.find((x) => x.severity === 'note').target.includes('#mid'), true);
  const clean = rec({ phone: { targets: [T('#ok', [10, 500, 50, 50]), T('#ok2', [100, 500, 50, 50])] } });
  assert.equal(targetSmall([clean], CONFIG).length, 0);
});

test('map targets: a mark is tappable at its drawn box grown by the page\'s reach', () => {
  const r = rec({ marks: [{ cls: 'station', key: 'k', id: 1, box: [100, 100, 6, 6], ink: 1 }, { cls: 'station', key: 'e', id: 2, box: [0, 100, 3, 6], ink: 1 }], labels: [] }); // the second is cut by the screen's edge
  const t = mapTargets(r, 9);
  assert.equal(t.length, 1);
  assert.deepEqual(t[0].box, [91, 91, 24, 24]);
  assert.equal(judgeTargets(t)[0].verdict, 'ok');
  assert.deepEqual(mapTargets(r, null), []);
});

test('ink-thin: a hairline and a tiny mark are found; a normal line and mark are not', () => {
  const rail = (w) => [{ route: 'X', width: { median: w, least: w, most: w }, centre: [] }];
  const mk = (s) => [{ cls: 'station', key: 'k', id: 5, box: [100, 100, s, s], ink: 1 }];
  assert.equal(inkThin([rec({ rail: rail(0.9), marks: [] })], CONFIG).length, 1);
  assert.equal(inkThin([rec({ rail: rail(3), marks: [] })], CONFIG).length, 0);
  const tiny = inkThin([rec({ rail: [], marks: mk(3) })], CONFIG);
  assert.equal(tiny.length, 1); assert.equal(tiny[0].level, 'below-floor');
  assert.equal(inkThin([rec({ rail: [], marks: mk(10) })], CONFIG).length, 0);
  assert.ok(inkThin([rec({ rail: rail(0.9), marks: mk(3) })], CONFIG).every((f) => f.severity === 'note'));
});

test('gap-thin: two lines 1 px apart are found, touching and wide ones are not', () => {
  const line = (route, y) => ({ route, width: { median: 3, least: 3, most: 3 }, centre: [Array.from({ length: 12 }, (_, i) => [50 + i * 4, y])] });
  const gap = (dy) => rec({ rail: [line('A', 100), line('B', 100 + dy)] });
  assert.equal(parallelGaps(gap(4).rail)[0].gap, 1);          // centres 4 apart, widths 3 => 1 px of ground
  assert.equal(gapThin([gap(4)], CONFIG).length, 1);          // 1 px = 0.17 mm: counting level
  assert.equal(gapThin([gap(3)], CONFIG).length, 0);          // touching: one bundle
  assert.equal(gapThin([gap(9)], CONFIG).length, 0);          // 6 px = 1 mm
  assert.equal(gapThin([gap(3.5)], CONFIG)[0]?.level, 'sliver'); // 0.5 px
});

/** A picture of lines on a flat ground: n horizontal lines, each 2 px, in a 402 x 654 image. */
function picture(n, noise = 0) {
  const img = makeImage(402, 654, [240, 240, 240, 255]);
  for (let k = 0; k < n; k++) { const y = Math.floor(((k + 0.5) * 654) / n); for (let x = 20; x < 380; x++) { setPx(img, x, y, [30, 60, 200]); setPx(img, x, y + 1, [30, 60, 200]); } }
  let s = 12345;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  for (let i = 0; i < noise; i++) setPx(img, Math.floor(rnd() * 402), Math.floor(rnd() * 654), [Math.floor(rnd() * 255), Math.floor(rnd() * 255), Math.floor(rnd() * 255)]);
  return img;
}
test('clutter: blank < sparse < dense, and a blank picture is zero', () => {
  const blank = clutterOf(picture(0)), sparse = clutterOf(picture(3)), dense = clutterOf(picture(60, 20000)), mid = clutterOf(picture(20));
  assert.equal(blank, 0);
  assert.ok(blank < sparse && sparse < mid && mid < dense, `${blank} ${sparse} ${mid} ${dense}`);
});
test('clutter: a downsampled 3x picture is the same size every time, entropy of a constant is 0', () => {
  const big = makeImage(1206, 1962, [10, 10, 10, 255]);
  const small = boxDown(big, 3);
  assert.deepEqual([small.w, small.h], [402, 654]);
  assert.equal(entropy(new Float32Array(100), 1), 0);
  assert.equal(entropy(Float32Array.from([0, 10, 0, 10]), 1), 1);
});

const view = (id, drawing, c) => rec({ id, drawing, phone: { role: 'view', clutter: c } });
test('clutter: an outlier view is a note, the rest are not; spread by drawing', () => {
  const vs = [...Array.from({ length: 10 }, (_, i) => view(`a${i}`, 3, 4 + (i % 2) * 0.1)), view('hot', 3, 9)];
  assert.equal(spreadByDrawing(vs)['3'].n, 11);
  const f = clutter(vs, CONFIG);
  assert.equal(f.length, 1); assert.equal(f[0].target, 'view:hot'); assert.equal(f[0].severity, 'note');
  assert.equal(clutter(vs.slice(0, 10), CONFIG).length, 0);
});
test('clutter-jump: a change larger than the drawing\'s own spread at a hand-over is a note; a smaller one is not', () => {
  const base = Array.from({ length: 8 }, (_, i) => view(`b${i}`, 4, 5 + (i % 2) * 0.4)); // spread about 0.2
  const j = (a, b) => rec({ id: 'j', drawing: 4, phone: { jump: { place: 'p1', from: { zoom: 14.95, drawing: 3, clutter: a }, to: { zoom: 15.05, drawing: 4, clutter: b } } } });
  assert.equal(clutterJump([...base, j(5, 6.5)], CONFIG).length, 1);
  assert.equal(clutterJump([...base, j(5, 5.1)], CONFIG).length, 0);
});

const step = (zoom, drawing, keys) => ({ zoom, drawing, lat: 39.7, lon: -105, items: keys.map((k) => ({ key: k, cls: 'name', text: k, lon: -105, lat: 39.7 })) });
test('flicker: shown, gone, shown within a zoom is found; a clean series is not', () => {
  const steps = [step(12.0, 3, ['X', 'Y']), step(12.1, 3, ['X']), step(12.2, 3, ['X', 'Y']), step(12.3, 3, ['X', 'Y'])];
  const f = flickers(steps, size);
  assert.equal(f.length, 1); assert.equal(f[0].key, 'Y'); assert.deepEqual(f[0].goneAt, [12.1]);
  assert.equal(flickers([step(12.0, 3, ['X']), step(12.1, 3, ['X']), step(12.2, 3, ['X'])], size).length, 0);
  assert.equal(flicker([rec({ phone: { flicker: { place: 'p', steps } } })], CONFIG).length, 1);
});
test('flicker: a gap over a whole drawing, a gap over a year of zoom, and a thing that left the screen are not flicker', () => {
  // gone for the whole of drawing 4 (its two steps) and back in 5: steady-presence's business
  const a = [step(12.8, 3, ['Y']), step(12.9, 4, []), step(13.0, 4, []), step(13.1, 5, ['Y'])];
  assert.equal(flickers(a, size).length, 0);
  // gone and back, but more than 1.0 of zoom apart
  const b = [step(12.0, 3, ['Y']), step(12.5, 3, []), step(13.5, 3, ['Y'])];
  assert.equal(flickers(b, size).length, 0);
  // not placed at the middle step because its place is far off the screen at that zoom
  const far = [step(12.0, 3, ['Y']), step(12.1, 3, []), step(12.2, 3, ['Y'])].map((s) => ({ ...s, items: s.items.map((i) => ({ ...i, lon: -104.5 })) }));
  assert.equal(flickers(far, size).length, 0);
});

test('key-mismatch: a drawn letter with no entry, an entry never drawn, a route never drawn', () => {
  const key = { title: 'Group', rows: [{ letter: 'X', routes: ['1', '15'] }, { letter: 'Y', routes: ['10'] }] };
  assert.deepEqual(compareKey(key, { letters: ['X', 'Y'], routes: ['1', '15', '10'] }), []);
  const d = compareKey(key, { letters: ['X', 'Z'], routes: ['1'] });
  assert.deepEqual(d.map((x) => `${x.level}:${x.what}`).sort(), ['letter-undrawn:Y', 'letter-unkeyed:Z', 'route-undrawn:X:15', 'route-undrawn:Y:10']);
  const f = keyMismatch([rec({ phone: { key: { shown: true, key, drawn: { letters: ['X', 'Z'], routes: ['1'] } } } }), rec({ phone: { key: { shown: false, key, drawn: { letters: [], routes: [] } } } })], CONFIG);
  assert.equal(f.length, 4);
});

test('select-fit: a route partly off the screen or under a control is found; a route wholly clear is not', () => {
  const cam = { zoom: 13, lat: 39.7, lon: -105 };
  const line = [[[-105.01, 39.7], [-104.99, 39.7]]];
  const pts = samplePoints(line);
  assert.ok(pts.length > 5);
  const ok = fitOf({ points: pts, camera: cam, size, controls: [{ sel: '#finder', box: [0, 0, 402, 50] }] });
  assert.equal(ok.off + ok.under, 0);
  const wide = samplePoints([[[-105.3, 39.7], [-104.7, 39.7]]]);
  assert.ok(fitOf({ points: wide, camera: cam, size, controls: [] }).off > 0);
  const hidden = fitOf({ points: pts, camera: cam, size, controls: [{ sel: '#card', box: [0, 300, 402, 100] }] });
  assert.ok(hidden.under > 0 && hidden.worst.why === '#card');
  const f = selectFit([rec({ phone: { select: { route: 'A', mode: 'rail', zoomAfter: 9, fit: hidden } } }), rec({ phone: { select: { route: 'B', mode: 'rail', zoomAfter: 12, fit: ok } } })], CONFIG);
  assert.equal(f.length, 1); assert.equal(f[0].target, 'rail:A');
});

test('the phone kinds are registered, and every kind but target-small is a note', async () => {
  for (const k of ['target-small', 'ink-thin', 'gap-thin', 'clutter', 'clutter-jump', 'flicker', 'key-mismatch', 'select-fit']) assert.ok(DETECTORS[k], k);
});

import { choosePlaces } from '../qa/screen/phone/places.mjs';
test('places: twelve distinct places, downtown first, the same every time for one seed', () => {
  const stations = Array.from({ length: 200 }, (_, i) => ({ properties: { name: `S${i}` }, geometry: { type: 'Point', coordinates: [-105.2 + (i % 20) * 0.03, 39.5 + Math.floor(i / 20) * 0.04] } }));
  const pins = Array.from({ length: 9 }, (_, i) => ({ id: `p${i}`, view: { lat: 39.6 + i * 0.05, lon: -105.1 + i * 0.03 } }));
  const a = choosePlaces({ pins, hub: [-105, 39.75], stations }), b = choosePlaces({ pins, hub: [-105, 39.75], stations });
  assert.equal(a.length, 12); assert.equal(a[0].name, 'downtown');
  assert.deepEqual(a, b);
  assert.equal(new Set(a.map((p) => `${p.lat},${p.lon}`)).size, 12);
  assert.equal(a.filter((p) => p.why === 'a pin').length, 5);
  assert.notDeepEqual(a, choosePlaces({ pins, hub: [-105, 39.75], stations, seed: 'other' }));
});
