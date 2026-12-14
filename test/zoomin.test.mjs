import test from 'node:test';
import assert from 'node:assert/strict';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { sheetStyle, SHEETS, HIGHEST } from '../public/js/sheets/style.js';
import { withLandmarks, landmarkLayers, landmarkSource, directionLayer, DIRECTION_MARK } from '../public/js/sheets/zoomin.js';

const C = { ground: '#000000' };

test('a stop is marked with its direction only where the build gave it a bearing', () => {
  const layers = [];
  directionLayer(C, 'dark', (id, type, rest) => layers.push({ id, type, ...rest }), (k, ...more) => ['all', ['==', ['get', 'kind'], k], ...more]);
  const [layer] = layers;
  assert.deepEqual(layer.filter, ['all', ['==', ['get', 'kind'], 'stop'], ['has', 'bearing']]);
  assert.deepEqual(layer.layout['icon-rotate'], ['get', 'bearing']);
  // east and south sit ahead of the ring by the mark's reach (an offset is in icon sizes)
  const m = DIRECTION_MARK;
  const offsets = Object.fromEntries(layer.layout['icon-offset'].slice(2, -1).reduce((r, v, i, a) => (i % 2 ? r : [...r, [v, a[i + 1][1]]]), []));
  assert.deepEqual(offsets[0].map(Math.round), [Math.round(m.reach / m.size), 0]);
  assert.deepEqual(offsets[90].map(Math.round), [0, Math.round(m.reach / m.size)]);
});

test('the street-level styles are valid in both themes and read the landmarks the build writes', () => {
  for (const theme of ['light', 'dark']) {
    const style = sheetStyle(theme, [], [], { continuous: true });
    const name = (id) => style.layers.find((l) => l.id === id);
    // bold from the drawing that serves zoom 15; the zoom 14 drawing is as it was
    assert.deepEqual(name('street-name-3.5').layout['text-font'], ['Overpass Bold']);
    assert.deepEqual(name('street-name-4').layout['text-font'], ['Overpass Bold']);
    assert.deepEqual(name('street-name-3').layout['text-font'], ['Overpass Regular']);
    assert.equal(name('street-name-3').layout['symbol-spacing'], 420);
    assert.deepEqual(name('bus-street-3').layout['text-font'], ['Overpass Regular']);
    assert.deepEqual(name('bus-street-3.5').layout['text-font'], ['Overpass Bold']);
    assert.ok(style.layers.some((l) => l.id === 'stop-direction-4'));
    style.sources.landmarks = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } };
    style.layers.unshift(...landmarkLayers(C, theme, SHEETS.at(-1).zoom));
    assert.deepEqual(validateStyleMin(style), []);
  }
  assert.match(landmarkSource().data, /\/data\/landmarks\.geojson$/);
});

test('landmarks come in best served first: tier 1 from zoom 15, 2 from 16, 3 from the deepest sheet (16), never past the map\'s maxZoom', () => {
  const deepest = SHEETS.at(-1).zoom;
  assert.deepEqual(landmarkLayers(C, 'light', deepest).map((l) => [l.filter[2], l.minzoom]), [[1, 15], [2, 16], [3, 16]]);
  // #160 (z16+ review): tier 3 was gated at 17 while the map stops at HIGHEST (16.6), so those
  // landmarks could never appear. Every landmark tier must open at or below the deepest zoom.
  for (const l of landmarkLayers(C, 'light', deepest)) assert.ok(l.minzoom <= HIGHEST, `${l.id} minzoom ${l.minzoom} <= maxZoom ${HIGHEST}`);
  // and the page's own wiring (main.js mapStyle) passes the same deepest sheet zoom:
  // withLandmarks without it must not silently reintroduce an unreachable gate.
  assert.ok(withLandmarks(sheetStyle('light', [], [], { continuous: true }), C, 'light', deepest)
    .layers.filter((l) => /^landmark-\d+(-\d+)?$/.test(l.id)).every((l) => l.minzoom <= HIGHEST));
});

test('#581: a landmark copy in every drawing band, after that band\'s lines and before its symbols, so glyphs paint over roads yet placement still gives way', () => {
  const style = withLandmarks(sheetStyle('dark', [], [], { continuous: true }), C, 'dark', SHEETS.at(-1).zoom);
  const at = (id) => style.layers.findIndex((l) => l.id === id);
  assert.equal(style.sources.landmarks.type, 'geojson');
  const copies = style.layers.filter((l) => /^landmark-\d+-\d+$/.test(l.id));
  assert.ok(copies.length >= 3, 'at least the street-level bands carry a copy');
  const overlaps = (a, b) => (a.minzoom ?? 0) < (b.maxzoom ?? 24) && (b.minzoom ?? 0) < (a.maxzoom ?? 24);
  for (const copy of copies) {
    const i = at(copy.id);
    for (const l of style.layers) {
      if (l === copy || !overlaps(copy, l)) continue;
      if (l.type === 'line' && l.source === 'ground') assert.ok(style.layers.indexOf(l) < i, `${l.id} paints before ${copy.id} (#581 strike)`); // ground roads only: picked-route rims (bus-over-rim) paint over symbols by design
      if (l.type === 'symbol' && !l.id.startsWith('landmark-')) assert.ok(i < style.layers.indexOf(l), `${copy.id} is placed before ${l.id} in its band, so it gives way`);
    }
  }
  // the deepest band carries tier 3, gated at the deepest sheet zoom, never past maxZoom
  assert.ok(copies.some((l) => l.filter[2] === 3 && l.minzoom <= l.maxzoom && l.maxzoom > SHEETS.at(-1).zoom - 1));
});

test('landmark names keep off the express, the airport buses and the frequent lines, and only landmarks give way to those marks', () => {
  const style = withLandmarks(sheetStyle('dark', [], [], { continuous: true }), C, 'dark', SHEETS.at(-1).zoom);
  const keep = style.layers.filter((l) => l.id.startsWith('keep-off-landmark-'));
  // drawn from the drawing that serves zoom 15, for the express and airport lines as well as the frequent classes
  assert.deepEqual(keep.map((l) => l.id), ['keep-off-landmark-3.5', 'keep-off-landmark-4']);
  assert.deepEqual(keep[0].filter[1], ['in', ['get', 'kind'], ['literal', ['bus', 'bus-pair']]]);
  // the frequent buses, the express and the airport buses: lines a name must not sit on
  assert.deepEqual(keep[0].filter[2].slice(1).map((f) => JSON.stringify(f)).sort(), [JSON.stringify(['==', ['get', 'airport'], true]), JSON.stringify(['==', ['get', 'express'], true]), JSON.stringify(['in', ['get', 'cls'], ['literal', ['c15', 'c10', 'c5', 'c3']]])].sort());
  // inside its own band, after that band's lines with the landmarks (#581), before its other symbols:
  // the marks are placed before a landmark name, and only the landmark gives way to them.
  const bandOf = (l) => `${l.minzoom ?? 0}|${l.maxzoom ?? 24}`;
  for (const k of keep) {
    const same = style.layers.filter((l) => bandOf(l) === bandOf(k));
    const lm = same.filter((l) => /^landmark-\d+-\d+$/.test(l.id));
    assert.ok(lm.length && style.layers.indexOf(lm[0]) < style.layers.indexOf(k), `${k.id} sits after its band's landmark copy`);
  }
});
