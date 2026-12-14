// #366: names keep out from under the page's controls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STEP, MARGIN, cellsFor, keepoutData, keepoutLayer, controlRects, watchKeepout, coveredLabels, edgeLabels, KEEPOUT_SOURCE } from '../public/js/sheets/keepout.js';

const identity = ([x, y]) => ({ lng: x, lat: y });

test('the marks leave no gap bigger than one cell across a control and its margin', () => {
  const rect = { left: 12, top: 12, right: 412, bottom: 56 };
  const cells = cellsFor(rect);
  const xs = [...new Set(cells.map((c) => c[0]))].sort((a, b) => a - b);
  const ys = [...new Set(cells.map((c) => c[1]))].sort((a, b) => a - b);
  assert.equal(xs[0], rect.left - MARGIN); assert.equal(xs.at(-1), rect.right + MARGIN);
  assert.equal(ys[0], rect.top - MARGIN); assert.equal(ys.at(-1), rect.bottom + MARGIN);
  for (const axis of [xs, ys]) for (let i = 1; i < axis.length; i++) assert.ok(axis[i] - axis[i - 1] <= STEP + 1e-9);
});

test('a control smaller than a cell still gets a mark on it', () => {
  const cells = cellsFor({ left: 100, top: 100, right: 102, bottom: 102 }, 0);
  assert.ok(cells.length >= 1);
  assert.ok(cells.every(([x, y]) => x >= 100 && x <= 102 && y >= 100 && y <= 102));
});

test('an empty or reversed rectangle makes no marks', () => {
  assert.deepEqual(cellsFor({ left: 5, top: 5, right: 5, bottom: 20 }, 0), []);
});

test('marks are placed where the map says those screen points are', () => {
  const data = keepoutData([{ left: 0, top: 0, right: 10, bottom: 10 }], ([x, y]) => ({ lng: x / 100, lat: -y / 100 }));
  const cells = cellsFor({ left: 0, top: 0, right: 10, bottom: 10 });
  assert.equal(data.features.length, cells.length);
  data.features.forEach((f, i) => assert.deepEqual(f.geometry.coordinates, [cells[i][0] / 100, -cells[i][1] / 100]));
});

test('the layer is invisible, always placed, and takes ground from names', () => {
  const l = keepoutLayer(['Overpass Medium']);
  assert.equal(l.paint['text-opacity'], 0);
  assert.equal(l.layout['text-allow-overlap'], true);
  assert.equal(l.layout['text-ignore-placement'], false);
  assert.equal(l.source, KEEPOUT_SOURCE);
});

test('hidden and zero-size controls leave no marks; the rest are relative to the map box', () => {
  const el = (r, hidden = false) => ({ hidden, getBoundingClientRect: () => ({ ...r, width: r.right - r.left, height: r.bottom - r.top }) });
  const rects = controlRects([el({ left: 20, top: 30, right: 60, bottom: 70 }), el({ left: 0, top: 0, right: 0, bottom: 0 }), el({ left: 1, top: 1, right: 9, bottom: 9 }, true), null], { left: 10, top: 10 });
  assert.deepEqual(rects, [{ left: 10, top: 20, right: 50, bottom: 60 }]);
});

test('main.js puts the layer last among the sheet layers, before Live and locate, and watches the controls', () => {
  const main = readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
  assert.match(main, /style\.layers\.push\(keepoutLayer\(/);
  assert.ok(main.indexOf('keepoutLayer(') < main.indexOf('const live = liveView?.styleParts'));
  for (const sel of ["'#finder .bar'", "'#steps'", "'#theme-toggle'", "'#locate-toggle'", "'#mode-control'"]) assert.ok(main.includes(`document.querySelector(${sel})`), sel);
  assert.match(main, /watchKeepout\(map,/);
});

test('watchKeepout redraws after a move and skips identical marks', async () => {
  const handlers = {}; const sets = [];
  const map = { on: (n, f) => { handlers[n] = f; }, getSource: () => ({ setData: (d) => sets.push(d) }), getContainer: () => ({ getBoundingClientRect: () => ({ left: 0, top: 0 }) }), unproject: identity };
  const control = { hidden: false, getBoundingClientRect: () => ({ left: 0, top: 0, right: 40, bottom: 40, width: 40, height: 40 }) };
  watchKeepout(map, () => [control]);
  handlers.moveend();
  handlers.moveend();
  assert.equal(sets.length, 1);
  assert.ok(sets[0].features.length > 0);
});

test('a control that resizes or shows while the map is still moves its marks (observers)', async () => {
  const seen = [];
  globalThis.ResizeObserver = class { constructor(f) { seen.push(['resize', f]); } observe() {} };
  globalThis.MutationObserver = class { constructor(f) { seen.push(['mutation', f]); } observe() {} };
  try {
    const sets = [];
    let width = 40;
    const map = { on() {}, getSource: () => ({ setData: (d) => sets.push(d) }), getContainer: () => ({ getBoundingClientRect: () => ({ left: 0, top: 0 }) }), unproject: identity };
    const control = { hidden: false, getBoundingClientRect: () => ({ left: 0, top: 0, right: width, bottom: 40, width, height: 40 }) };
    const draw = watchKeepout(map, () => [control], { every: 0 });
    assert.deepEqual(seen.map((s) => s[0]).sort(), ['mutation', 'resize']);
    draw(); width = 200;
    seen[0][1]();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(sets.length, 2);
  } finally { delete globalThis.ResizeObserver; delete globalThis.MutationObserver; }
});

// #435: station names (the `name` layer) allow overlap in the style, so the keepout marks
// cannot stop them: a name whose measured box (`bx`, px from its point, as the build writes
// it) runs under a control is dropped by filter instead. Shapes below mirror the build's
// real features (Sky Ridge: point projected to (100, 100), bx '10.8,-43.6,70.9,-10.8').
const at = (x, y) => () => ({ x, y });
const skyRidge = { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { nid: '28.0', bx: '10.8,-43.6,70.9,-10.8' } };
const SEARCH = { left: 12, top: 12, right: 378, bottom: 56 };

test('a station name whose box runs under the search bar is covered', () => {
  // Point at (100, 100): box y 56.4..89.2 before the halo pad, so its top is under the bar.
  assert.deepEqual(coveredLabels([skyRidge], [SEARCH], at(100, 100)), ['28.0']);
});

test('a station name clear of every control is kept', () => {
  // Point lower on the screen: box y 156.4..189.2, well below the bar.
  assert.deepEqual(coveredLabels([skyRidge], [SEARCH], at(100, 200)), []);
});

test('a name under the theme button (bottom right) is covered, one under open map kept', () => {
  const ridgeGate = { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { nid: '4.0', bx: '-77.2,-14.6,-14.9,32.8' } };
  const THEME = { left: 334, top: 756, right: 378, bottom: 800 };
  // Point at (360, 760): box x 282.8..345.1 crosses the button's left edge.
  assert.deepEqual(coveredLabels([ridgeGate], [THEME], at(360, 760)), ['4.0']);
  assert.deepEqual(coveredLabels([ridgeGate], [THEME], at(100, 760)), []);
});

test('only the covered names come back when several are on screen', () => {
  const eastlake = { type: 'Feature', geometry: { type: 'Point', coordinates: [1, 1] }, properties: { nid: '9.0', bx: '-30.6,-36.9,30.6,-7.8' } };
  const project = ([x]) => (x === 0 ? { x: 100, y: 200 } : { x: 195, y: 80 });
  assert.deepEqual(coveredLabels([skyRidge, eastlake], [SEARCH], project), ['9.0']);
});

test('a name clear at its drawing zoom but covered once the ground has spread is dropped (#445)', () => {
  // Point at (100, 103): unscaled box y 59.4..92.2 clears the search bar (bottom 56).
  assert.deepEqual(coveredLabels([skyRidge], [SEARCH], at(100, 103)), []);
  // At scale 2 (one zoom past the drawing) the same box reaches y 15.8..81.4, under the bar.
  assert.deepEqual(coveredLabels([skyRidge], [SEARCH], at(100, 103), 2), ['28.0']);
});

test('a name with no measured box, and non-point features, are never dropped by guesswork', () => {
  const noBox = { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { nid: 'x' } };
  const badBox = { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { nid: 'y', bx: 'a,b' } };
  const line = { type: 'Feature', geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] }, properties: { nid: 'z', bx: '0,0,9,9' } };
  assert.deepEqual(coveredLabels([noBox, badBox, line], [SEARCH], at(100, 30)), []);
});

test('main.js drops covered station names (and their letters) off the map controls', () => {
  const main = readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
  assert.match(main, /coveredLabels\(/);
  assert.match(main, /#live-button/, 'the Live button is chrome a station name must keep off');
  assert.match(main, /map\.on\('moveend', namesOffChrome\)/);
  assert.match(main, /map\.on\('idle', namesOffChrome\)/);
  assert.ok(main.includes('`name-${n}`'), 'the station-name layer is filtered');
  assert.ok(main.includes(`['get', 'nid']`), 'the clause matches the build nid');
});

test('main.js also keeps names off the key, the credit and the status pills', () => {
  const main = readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
  for (const sel of ["'#key'", "'#credit'", "'#locate-status'", "'#live-status'"]) assert.ok(main.includes(`document.querySelector(${sel})`), sel);
});

// #579: a far end named where its line leaves the whole-district frame (a `pointer`
// name, not a station name at its station) is whole or nothing at the screen edge,
// like a town's name on that drawing (townsOnScreen): at the next zooms its fixed
// place runs off a phone's screen and half a word showed ("Denv…"). Shapes mirror
// the build's real pointer name: point projected, `bx` px from its point.
const PHONE = { width: 390, height: 844 };
const pointerName = { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { nid: '5.0', bx: '-104.4,-6.2,-6.5,21.5' } };

test('a pointing name whose box runs past the screen edge is dropped whole', () => {
  // Point at (429, 280), as at zoom 9.5 from the opening centre: box right 422.5 + pad, past 390.
  assert.deepEqual(edgeLabels([pointerName], PHONE, at(429, 280)), ['5.0']);
  // Past the left, top and bottom edges the same.
  assert.deepEqual(edgeLabels([pointerName], PHONE, at(80, 280)), ['5.0']);
  assert.deepEqual(edgeLabels([pointerName], PHONE, at(300, 4)), ['5.0']);
  assert.deepEqual(edgeLabels([pointerName], PHONE, at(300, 838)), ['5.0']);
});

test('a pointing name whole on the screen is kept', () => {
  // Point at (329, 300): box x 224.6..322.5, y 293.8..321.5, inside a 390x844 phone.
  assert.deepEqual(edgeLabels([pointerName], PHONE, at(329, 300)), []);
  // No measured box: never dropped by guesswork.
  const noBox = { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { nid: 'x' } };
  assert.deepEqual(edgeLabels([noBox], PHONE, at(0, 0)), []);
});

test('main.js drops a pointing name whole at the screen edge, arrow and letters with it', () => {
  const main = readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
  assert.match(main, /edgeLabels\(/, 'the edge drop is wired into namesOffChrome');
  assert.match(main, /\['==', \['get', 'kind'\], 'pointer'\]/, 'only pointer (far-end) names are edge-dropped, by their build kind');
  assert.ok(main.includes('`pointer-${n}`'), 'the arrow layer is filtered by the same nid clause');
});
