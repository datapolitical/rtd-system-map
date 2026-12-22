// #366: names keep out from under the page's controls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STEP, MARGIN, cellsFor, keepoutData, keepoutLayer, controlRects, frameRects, watchKeepout, coveredLabels, edgeLabels, letteringScale, nameChromeHeld, heldLabelPart, heldLabelEntries, heldLabelChanges, KEEPOUT_SOURCE } from '../public/js/sheets/keepout.js';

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

test('the screen frame is four thin rectangles just inside the map, and nothing for an empty box (#954)', () => {
  const frame = frameRects({ width: 390, height: 844 });
  assert.equal(frame.length, 4);
  for (const r of frame) {
    assert.ok(r.right > r.left && r.bottom > r.top);
    assert.ok(r.left >= 0 && r.top >= 0 && r.right <= 390 && r.bottom <= 844);
  }
  // Every edge is covered: a point 0.5 px inside each one lies in a frame rectangle.
  const inside = (x, y) => frame.some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
  for (const [x, y] of [[0.5, 400], [389.5, 400], [200, 0.5], [200, 843.5]]) assert.ok(inside(x, y), `${x},${y}`);
  assert.deepEqual(frameRects({ width: 0, height: 844 }), []);
  assert.deepEqual(frameRects(), []);
});

test('watchKeepout covers the screen frame by default, and can leave it out', () => {
  const sets = [];
  const map = { on() {}, getSource: () => ({ setData: (d) => sets.push(d) }), getContainer: () => ({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 390, height: 844 }) }), unproject: identity };
  watchKeepout(map, () => [])();
  assert.ok(sets[0].features.length > 0, 'the frame alone still makes marks');
  const framed = sets[0].features.length;
  watchKeepout(map, () => [], { frame: false })();
  assert.equal(sets.at(-1).features.length, 0, 'no controls and no frame: no marks');
  assert.ok(framed > 0);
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

test('a name clear at its drawing size but covered once its lettering has grown is dropped (#445)', () => {
  // Point at (100, 103): unscaled box y 59.4..92.2 clears the search bar (bottom 56).
  assert.deepEqual(coveredLabels([skyRidge], [SEARCH], at(100, 103)), []);
  // At twice the lettering size the same box reaches y 15.8..81.4, under the bar.
  assert.deepEqual(coveredLabels([skyRidge], [SEARCH], at(100, 103), 2), ['28.0']);
});

// screen-checks 2026-12-14: a name's measured box (`bx`) is typographic, in the drawing's own
// pixels at its font size. On screen the box grows only as far as the lettering grows between
// drawings (style.js interpolates text-size across a band), never by the ground's spread
// (2^(zoom - drawing.zoom), up to x2 at a band's top). Scaling by the spread dropped names
// whose glyphs clear every control: I-25 / Broadway at the shot-2 camera (z11.51, drawing 1.5).
test('letteringScale grows a name only as fast as its size grows between drawings', () => {
  // Drawing 1.5 (z11, size 11.5) to drawing 2 (z12, size 11.5): never grows.
  assert.equal(letteringScale(11, 11, 12, 11.5, 11.5), 1);
  assert.equal(letteringScale(11.5133, 11, 12, 11.5, 11.5), 1);
  assert.equal(letteringScale(11.99, 11, 12, 11.5, 11.5), 1);
  // Below the drawing's zoom and on the last drawing: the size the drawing set.
  assert.equal(letteringScale(10.5, 11, 12, 11.5, 13), 1);
  assert.equal(letteringScale(17, 16, undefined, 14.5, 14.5), 1);
  // Halfway to a larger next size: halfway grown, not ground-spread grown.
  assert.equal(letteringScale(12.5, 12, 13, 11.5, 12.25), (11.5 + 0.375) / 11.5);
});

test('I-25 / Broadway is kept at the shot-2 camera, where the ground-spread scale dropped it (screen-checks 2026-12-14)', () => {
  // Point projected to (199.1, 612.5), bx as the build writes it; theme button bottom-right.
  const i25 = { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { nid: '13.0', bx: '24.9,-6.4,112.1,6.4' } };
  const THEME = { left: 346, top: 582, right: 390, bottom: 626 };
  const scale = letteringScale(11.5133, 11, 12, 11.5, 11.5);
  assert.deepEqual(coveredLabels([i25], [THEME], at(199.1, 612.5), scale), []);
  // The old ground-spread scale (x1.42 at z11.51) pushed its box under the button.
  assert.deepEqual(coveredLabels([i25], [THEME], at(199.1, 612.5), 2 ** 0.5133), ['13.0']);
});

// screen-checks 2026-12-14: the box's air is its halo (2 px in style.js). With 3 px of air the
// 60th / Sheridan-Arvada Gold Strike box grazed the mode switch by under a pixel at the
// p05-wm camera (z11.1) while its glyphs clear the switch, and the name was dropped whole.
test('a name whose glyphs clear the mode switch by a hair is kept (screen-checks 2026-12-14)', () => {
  const sixtieth = { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { nid: '49.0', bx: '-197.6,-19.8,-6.9,-6.9' } };
  const MODE = { left: 12, top: 66, right: 213.5, bottom: 116 };
  assert.deepEqual(coveredLabels([sixtieth], [MODE], at(16.6, 127.8)), []);
});

test('a name whose glyphs truly run under the Key button is still dropped (screen-checks 2026-12-14)', () => {
  // Louisiana / Pearl at the z11.51 phone camera: glyphs reach x~342, the button starts at 314.6.
  const louisiana = { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { nid: '24.0', bx: '13.4,-4.6,104.5,8.2' } };
  const KEY = { left: 314.6, top: 746, right: 390, bottom: 790 };
  assert.deepEqual(coveredLabels([louisiana], [KEY], at(251.4, 766.4), letteringScale(11.51, 11, 12, 11.5, 11.5)), ['24.0']);
});

test('a name with no measured box, and non-point features, are never dropped by guesswork', () => {
  const noBox = { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { nid: 'x' } };
  const badBox = { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { nid: 'y', bx: 'a,b' } };
  const line = { type: 'Feature', geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] }, properties: { nid: 'z', bx: '0,0,9,9' } };
  assert.deepEqual(coveredLabels([noBox, badBox, line], [SEARCH], at(100, 30)), []);
});

test('main.js drops covered station names (and their letters) off the map controls', () => {
  const main = readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
  assert.match(main, /nameChromeHeld\(/);
  assert.match(main, /letteringScale\(/, 'the box scales by lettering growth, not by the ground spread (screen-checks 2026-12-14)');
  assert.doesNotMatch(main, /2 \*\* \(map\.getZoom\(\) - activeDrawing\(\)\.zoom\)/, 'no ground-spread scale (screen-checks 2026-12-14)');
  assert.match(main, /#live-button/, 'the Live button is chrome a station name must keep off');
  assert.match(main, /map\.on\('moveend', namesOffChrome\)/);
  // Every drawing the handoff keeps drawn is judged, not only the active one: the
  // outgoing drawing's names are still on screen during a handoff (and querying the
  // other drawings' sources was most of the settling cost, #979).
  assert.match(main, /const ids = \[\.\.\.new Set\(\[activeDrawing\(\)\.id, \.\.\.handoff\.needed\(\)\]\)\]/);
  assert.match(main, /enqueueSettle\(\(\) => namesOffChromeFor\(drawing, rects, box\)/);
  assert.match(main, /map\.on\('idle', namesOffChrome\)/);
  assert.match(main, /nameChromeHeld\(/, 'the held set is gathered once per drawing');
  assert.match(main, /map\.setFeatureState\(/, 'the held set reaches the layers as feature-state (#1076)');
  assert.doesNotMatch(main, /enqueueSettle\(\(\) => map\.setFilter/, 'no filter (and tile reload) per name layer (#1076)');
  assert.doesNotMatch(main, /nameBase/, 'no per-layer filter base is kept any more');
});

test('a camera move re-applies the held names at once, before the settling queue (#1152)', () => {
  const main = readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
  assert.match(main, /map\.on\('moveend', holdNamesNow\)/);
  const now = main.slice(main.indexOf('function holdNamesNow('), main.indexOf("map.on('moveend', holdNamesNow)"));
  assert.match(now, /controlRects\(chromeElements\(\), box\)/, 'the controls are read at the new camera');
  assert.match(now, /holdNamesFor\(drawing, names, rects, box\)/, 'the names are judged in the same task');
  assert.match(now, /const names = namesOf\(drawing\)/, 'one source query, kept for the settling step');
  assert.match(now, /flushNameChrome\(\)/, 'the states are applied before the next frame');
  assert.doesNotMatch(now, /enqueueSettle/, 'no idle wait in the moveend handler');
  // The idle pass shares the judging, so the two can never disagree about what is held.
  assert.match(main, /function namesOffChromeFor\([^)]*\) \{[\s\S]*?holdNamesFor\(drawing, read && read\.view === settleView/);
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

// #1076: a name wholly off the screen shows nothing there, so there is no half word to
// keep whole and no reason to change its layer's filter on every pan. Old code dropped it
// (its box is "not whole on the screen"), which reloaded the drawing's tiles each gesture.
test('a name wholly off the screen is not dropped, only one that reaches an edge', () => {
  // Point at (600, 280): box left 493.6, right 595.5, both past 390, nothing of it on screen.
  assert.deepEqual(edgeLabels([pointerName], PHONE, at(600, 280)), []);
  // Just reaching the screen with a sliver: box left 322.6, right 424.5, so it is cut and dropped.
  assert.deepEqual(edgeLabels([pointerName], PHONE, at(429, 280)), ['5.0']);
  // Fully above or below the screen, too.
  assert.deepEqual(edgeLabels([pointerName], PHONE, at(300, -100)), []);
  assert.deepEqual(edgeLabels([pointerName], PHONE, at(300, 950)), []);
});

// #947: Union Station at the z14 hub. Its words fit, but its row of seven terminus
// letters runs 2 px past the right edge, and the name was dropped whole for it.
const union = { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { nid: '0.0', bx: '32.6,-10,170,22.8', tx: '32.6,-10,115,22.8' } };
const PHONE390 = { width: 390, height: 844 };

test('a station name is judged by its words for the edge, its letters by the whole box (#947)', () => {
  // Point at (228, 442): the whole box reaches 398, past 390; the words reach 343.
  assert.deepEqual(edgeLabels([union], PHONE390, at(228, 442)), ['0.0']);
  assert.deepEqual(edgeLabels([union], PHONE390, at(228, 442), 1, 'tx'), []);
});

test('a feature without the words\' box is judged by the whole box, as before', () => {
  const noText = { ...union, properties: { nid: '0.0', bx: union.properties.bx } };
  assert.deepEqual(edgeLabels([noText], PHONE390, at(228, 442), 1, 'tx'), ['0.0']);
});

test('a pointing name clear at its drawing size but past the edge once its lettering has grown is dropped (#685)', () => {
  // Same box as coveredLabels (#445): `bx` is in the drawing's own pixels, so the edge box
  // grows by the lettering scale about the point, never by the ground's spread. Unscaled,
  // point (110, 300) leaves the box's left at 110 - 104.4 - 2 = 3.6, on screen; at twice
  // the lettering size it runs off the left edge and the name must drop whole, not show a sliver.
  assert.deepEqual(edgeLabels([pointerName], PHONE, at(110, 300)), []);
  assert.deepEqual(edgeLabels([pointerName], PHONE, at(110, 300), 2), ['5.0']);
});

test('a pointing name whole on the screen is kept', () => {
  // Point at (329, 300): box x 224.6..322.5, y 293.8..321.5, inside a 390x844 phone.
  assert.deepEqual(edgeLabels([pointerName], PHONE, at(329, 300)), []);
  // No measured box: never dropped by guesswork.
  const noBox = { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { nid: 'x' } };
  assert.deepEqual(edgeLabels([noBox], PHONE, at(0, 0)), []);
});

test('the held set judges any name whole at the screen edge, arrow and letters with it', () => {
  const keepout = readFileSync(new URL('../public/js/sheets/keepout.js', import.meta.url), 'utf8');
  // PR709 evidence (residuals 19 and 40): station names are judged at the edge as well as
  // far-end pointer names, so a name cut by the screen is held whole, not half a word.
  assert.match(keepout, /offText = new Set\(edgeLabels\(features,[^)]*'tx'\)\)/, 'a name is judged by its words');
  assert.match(keepout, /off = new Set\(edgeLabels\(features,/, 'letters keep the whole box');
  // The arrow shares its name's nid, so the same state holds it.
  assert.match(keepout, /offPointer: covered\.has\(nid\) \|\| off\.has\(nid\)/);
});

// #1137: route numbers and rail letters allow overlap, so the keepout marks cannot hold
// them back; their feature id (the build's `fid`) carries the held state instead.
test('route numbers and loose letters are held by feature id, names are not', () => {
  assert.equal(heldLabelPart('bus-number-2'), 'label');
  assert.equal(heldLabelPart('bus-number-homeless-2'), 'label');
  assert.equal(heldLabelPart('bus-stack-1.5'), 'label');
  assert.equal(heldLabelPart('picked-number-3'), 'label');
  assert.equal(heldLabelPart('letter-2'), 'letter');
  assert.equal(heldLabelPart('letter-chip-2'), 'letter');
  assert.equal(heldLabelPart('letter-square-1.5'), 'letter');
  assert.equal(heldLabelPart('name-2'), null);
  assert.equal(heldLabelPart('rail-2'), null);

  const tile = (id, layer, geometry) => ({ source: 'sheet-2', sourceLayer: 'x', id, layer: { id: layer }, geometry });
  const entries = heldLabelEntries([
    tile('f1', 'bus-number-2', { type: 'LineString', coordinates: [[0, 0], [1, 1]] }),
    tile('f2', 'letter-2', { type: 'Point', coordinates: [0, 0] }),
    tile('f3', 'rail-2', { type: 'LineString', coordinates: [[0, 0], [1, 1]] }),
    { ...tile(null, 'bus-stack-2', { type: 'Point', coordinates: [0, 0] }) },
    { ...tile('f4', 'bus-stack-2', { type: 'Point', coordinates: [0, 0] }), source: null },
  ]);
  assert.deepEqual([...entries.keys()].sort(), ['sheet-2\u0000label\u0000f1', 'sheet-2\u0000letter\u0000f2']);

  const before = new Map([['sheet-2\u0000label\u0000f0', { source: 'sheet-2', sourceLayer: 'x', id: 'f0', part: 'label' }],
    ['sheet-2\u0000letter\u0000f2', { source: 'sheet-2', sourceLayer: 'x', id: 'f2', part: 'letter' }]]);
  const { set, clear } = heldLabelChanges(before, entries);
  assert.deepEqual(set.map(([t, s]) => [t.id, s]), [['f1', { offLabel: true }]]);
  assert.deepEqual(clear.map(([t, s]) => [t.id, s]), [['f0', { offLabel: false }]]);
});

test('style.js hides route numbers by the held label state, and main.js asks each control box', () => {
  const style = readFileSync(new URL('../public/js/sheets/style.js', import.meta.url), 'utf8');
  assert.match(style, /'bus-number': \['offLabel'\]/);
  assert.match(style, /'bus-stack': \['offLabel'\]/);
  assert.match(style, /letter: \['offLetter', 'offLabel'\]/, 'a letter reads the held label state beside its name state');
  const main = readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
  assert.match(main, /function labelsOffChromeFor\(/);
  assert.match(main, /map\.queryRenderedFeatures\(\[\[r\.left, r\.top\], \[r\.right, r\.bottom\]\], \{ layers \}\)/);
  assert.match(main, /enqueueSettle\(\(\) => labelsOffChromeFor\(drawing, rects\)/);
});

// #1076: one state per station, read by every part of its name, instead of one filter per
// layer (each of which reloaded the drawing's tiles and forced a placement pass).
test('the held set is one state per station, shared by its name, letters, chips and arrow', () => {
  const search = { left: 0, top: 0, right: 390, bottom: 56 };
  const under = { type: 'Feature', geometry: { type: 'Point', coordinates: [100, 30] }, properties: { nid: '7.0', bx: '-20,-20,20,20', tx: '-20,-20,20,20' } };
  const clear = { type: 'Feature', geometry: { type: 'Point', coordinates: [100, 500] }, properties: { nid: '8.0', bx: '-20,-20,20,20', tx: '-20,-20,20,20' } };
  const held = nameChromeHeld([under, clear], [search], PHONE, ([x, y]) => ({ x, y }));
  assert.deepEqual(held.get('7.0'), { offName: true, offLetter: true, offChip: true, offPointer: true });
  assert.deepEqual(held.get('8.0'), { offName: false, offLetter: false, offChip: false, offPointer: false });
});

test('a few px of control jitter makes the same marks, and snapping only grows a rect (#1086)', async () => {
  const { snapRect } = await import('../public/js/sheets/keepout.js');
  assert.deepEqual(snapRect({ left: 12, top: 70, right: 226, bottom: 104 }), snapRect({ left: 12, top: 70, right: 223, bottom: 104 }));
  const s = snapRect({ left: 5, top: 7, right: 8, bottom: 9 });
  assert.ok(s.left <= 5 && s.top <= 7 && s.right >= 8 && s.bottom >= 9, 'grown outward, never shrunk');
  assert.deepEqual(keepoutData([snapRect({ left: 12, top: 70, right: 226, bottom: 104 })], identity),
    keepoutData([snapRect({ left: 12, top: 70, right: 223, bottom: 104 })], identity));
});
