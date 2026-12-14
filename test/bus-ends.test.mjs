// Bus lines end plainly: no drawing and no style layer puts a ring on a line's end (#309),
// while a line is still led to the stop of its routes it ends at (#117).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { drawSheet, SHEETS, termini, toLonLat, toPx, toStations } from '../scripts/lib/sheets.mjs';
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

// A street that turns round at a rail station is led on to the station's mark
// (toStations). Where the street reaches the mark past its end — its nearest
// point on the bar is the bar's own tip, as the 483's road does west of
// Lincoln's capsule — stopping at the tip leaves the drawn line short of the
// capsule as the map zooms past the drawing (the geometry overzooms, the
// capsule icon does not). The end is led inside the bar, half a pitch in, to
// the outer line the bar crosses, so the line meets the mark at every zoom of
// the drawing's band. The distance from the drawn end to the bar's nearer end
// is that half pitch, not zero.
test('toStations: a street reaching past a bar end ends inside the mark, not at its tip', () => {
  const bar = [[100, 100], [160, 100]];
  const marks = [{ id: 1, ends: bar }];
  const pitch = 20;
  // From the south-west, past the bar's west end (the Lincoln shape): the
  // street's own terminal stop sits on it, on the way to the mark.
  const street = { cls: 'c60', routes: '483', path: [[40, 200], [80, 130], [90, 110]] };
  const [out] = toStations([street], marks, 50, [], pitch);
  const end = out.path.at(-1);
  assert.deepEqual(end, [110, 100]);
  // Line-end to station (bar) distance: half a pitch inside the nearer end,
  // a pitch and a half from the bar's centre, and on the mark.
  assert.equal(Math.hypot(end[0] - bar[0][0], end[1] - bar[0][1]), pitch / 2);
  assert.equal(Math.hypot(end[0] - 130, end[1] - 100), pitch);
  // From the east, past the other end, symmetrically.
  const east = { cls: 'c60', routes: '483', path: [[220, 200], [170, 110]] };
  const [outEast] = toStations([east], marks, 50, [], pitch);
  assert.deepEqual(outEast.path.at(-1), [150, 100]);
});

test('toStations: a street meeting a bar in its middle still ends where it meets it', () => {
  const marks = [{ id: 1, ends: [[100, 100], [160, 100]] }];
  const street = { cls: 'c60', routes: '483', path: [[130, 200], [130, 120]] };
  const [out] = toStations([street], marks, 50, [], 20);
  assert.deepEqual(out.path.at(-1), [130, 100]);
});

test('toStations: a one-line mark (a dot) is not overshot', () => {
  const marks = [{ id: 1, ends: [[100, 100], [100, 100]] }];
  const street = { cls: 'c60', routes: '483', path: [[40, 200], [95, 110]] };
  const [out] = toStations([street], marks, 50, [], 20);
  assert.deepEqual(out.path.at(-1), [100, 100]);
});
