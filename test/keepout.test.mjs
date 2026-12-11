// #366: names keep out from under the page's controls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STEP, MARGIN, cellsFor, keepoutData, keepoutLayer, controlRects, watchKeepout, KEEPOUT_SOURCE } from '../public/js/sheets/keepout.js';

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
  const data = keepoutData([{ left: 0, top: 0, right: 10, bottom: 10 }], ([x, y]) => ({ lng: x / 100, lat: y / 100 }));
  assert.ok(data.features.length > 0);
  for (const f of data.features) assert.deepEqual(f.geometry.coordinates.map((v) => Math.round(v * 100)), f.geometry.coordinates.map((v) => Math.round(v * 100)));
  assert.ok(data.features.every((f) => f.geometry.coordinates[0] <= (10 + MARGIN) / 100 + 1e-9));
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
  for (const sel of ["'#finder .bar'", "'#steps'", "'#theme-toggle'", "'#locate-toggle'", "'#live-button'"]) assert.ok(main.includes(`document.querySelector(${sel})`), sel);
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
