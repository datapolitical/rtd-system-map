// Bus lines end plainly: no drawing and no style layer puts a ring on a line's end (#309),
// while a line is still led to the stop of its routes it ends at (#117).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { drawSheet, SHEETS, termini, toLonLat, toPx } from '../scripts/lib/sheets.mjs';
import { sheetStyle } from '../public/js/sheets/style.js';

// The frozen #310 control: South Quebec near Leetsdale, a loose end beside a through stop.
const fixture = JSON.parse(fs.readFileSync(new URL('../qa/cross-zoom/fixtures/aurora-terminal.json', import.meta.url)));
const point = fixture.coarse[0].geometry.coordinates;
const all = (features) => ({ type: 'FeatureCollection', features });

function data(zoom) {
  const pixel = toPx(point, zoom);
  const start = toLonLat([pixel[0], pixel[1] - 200], zoom);
  const stop = (at, name) => ({ type: 'Feature', properties: { lines: '73 83', name }, geometry: { type: 'Point', coordinates: at } });
  const street = { type: 'Feature', properties: { mode: 'bus', cls: 'c15', routes: '73 83', n: 2, hw: 15 },
    geometry: { type: 'LineString', coordinates: [start, point] } };
  return {
    routes: all([]), stations: all([]), terminals: null,
    streets: all(['far', 'near'].map((z) => ({ ...street, properties: { ...street.properties, zoom: z } }))),
    stops: all([stop(start, 'First stop'), stop(point, 'Last stop')]),
  };
}

test('no drawing at any zoom puts a mark on the end of a bus line, and the line is still drawn', () => {
  const drawings = [
    ...SHEETS.map(({ id, zoom }) => ({ sheet: id, zoom, options: {} })),
    ...[8.75, 10, 11, 12, 13, 14, 15, 16].map((zoom) => ({ sheet: zoom, zoom, options: { continuous: true } })),
  ];
  for (const { sheet, zoom, options } of drawings) {
    const arg = options.continuous ? sheet : SHEETS[sheet];
    const { features } = drawSheet(data(zoom), arg, options);
    const label = `${options.continuous ? 'zoom' : 'sheet'} ${sheet}`;
    assert.ok(features.some((f) => f.properties.kind === 'bus'), `${label}: the street is drawn`);
    assert.deepEqual(features.filter((f) => f.properties.kind === 'bus-end'), [], `${label}: no end mark`);
  }
});

test('no style layer draws a bus end mark, and bus stops keep their ring', () => {
  for (const theme of ['light', 'dark']) for (const continuous of [false, true]) {
    const layers = sheetStyle(theme, [], [], { continuous }).layers;
    assert.deepEqual(layers.filter((l) => /bus-end/.test(JSON.stringify([l.id, l.filter ?? null]))).map((l) => l.id), []);
    assert.ok(layers.some((l) => /^stop-\d+$/.test(l.id) && l.type === 'circle'), 'bus stops are still ringed');
  }
});

test('a line ending near a stop of its routes is still led to that stop', () => {
  const sheet = { zoom: 10 }, at = toPx(point, sheet.zoom);
  const streets = [{ cls: 'c15', routes: '73 83', path: [[at[0], at[1] - 30], [at[0], at[1] - 4]] }];
  const result = termini(streets, [{ at, routes: ['73', '83'] }], 1);
  assert.equal(result.streets.length, 1);
  assert.deepEqual(result.streets[0].path.at(-1), at);
});
