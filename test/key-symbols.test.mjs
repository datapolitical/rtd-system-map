// Issue #492: the Key explains every symbol a close view uses. The key model
// (public/js/sheets/key.js) must list each transit symbol drawn at that zoom,
// with swatches taken from the same style constants the map draws with
// (public/js/sheets/style.js), never hand copies. Fail-without evidence:
// before key.js existed this file could not import its model at all.
import test from 'node:test';
import assert from 'node:assert/strict';
import { keySections } from '../public/js/sheets/key.js';
import {
  RAIL, GAP, sample, BUS_WIDTH, BUS_STEP, BUS_SPINE, busInk, busWash,
  expressInk, expressWash, airportInk, airportWash, railInk,
  PALETTES, GROUP, GROUP_INK, STOP_RING, NUMBER_SIZE, DASH,
  MARKED_DASH, PART_TIME_DASH, LIMITED_DASH, WIDTH_FLOOR, HALL_EDGE,
  LETTER_DISC, LETTER_TEXT,
  STATION_DOT_OVER, STATION_TICK, STATION_HUB_OVER, STATION_FAT, STATION_FAT_OVER,
  sheetStyle,
} from '../public/js/sheets/style.js';
import { STREET_CLASSES } from '../public/js/frequency.js';

const colors = ['#57C1E9', '#552683'];
const rail = [{ route: 'A', color: '#57C1E9', railKind: 'commuter' }, { route: 'E', color: '#552683', railKind: 'light' }];
const groupLetters = ['X', 'Y', 'Z'];
const at = (drawingId, theme = 'dark') => keySections({ theme, drawingId, colors, rail, groupLetters });
const rows = (sections) => sections.flatMap((s) => s.rows);
const byId = (sections, id) => rows(sections).find((r) => r.id === id);
const widthOf = (drawingId) => Object.fromEntries(Object.keys(BUS_STEP).map((cls) => [cls,
  sample(Object.fromEntries(Object.entries(BUS_WIDTH).map(([n, per]) => [n, per[cls]])), drawingId)]));

test('at drawing 3 (z14) every Network-mode transit symbol has a key row', () => {
  const ids = rows(at(3)).map((r) => r.id);
  for (const id of [
    'freq-busiest', 'freq-top', 'freq-mid', 'freq-quiet', // frequency, busiest first
    'rail-solid', 'rail-letter-disc', 'rail-letter-square', 'station-mark',
    'marked-dash', 'express-shield', 'airport-plane', 'bus-numbers', 'hall',
    'letter-square',
  ]) assert.ok(ids.includes(id), `missing key row ${id} at z14`);
});

test('no phantom rows: symbols not drawn at that drawing have no row', () => {
  // z14 (drawing 3): part-time streets are dashed here too (#82), and stop rings wait for sheet 4.
  const z14 = rows(at(3)).map((r) => r.id);
  assert.ok(z14.includes('part-time-peak'), 'part-time dashed streets are drawn at every drawing');
  assert.ok(z14.includes('part-time-limited'));
  assert.ok(!z14.includes('stop-ring'), 'stop rings are drawn from sheet 4 (z16) up');
  // Overview (drawing 1): part-time rows appear, stop rings and letter squares do not.
  const overview = rows(at(1)).map((r) => r.id);
  assert.ok(overview.includes('part-time-peak'));
  assert.ok(overview.includes('part-time-limited'));
  assert.ok(!overview.includes('stop-ring'));
  assert.ok(!overview.includes('bus-numbers'), 'route numbers start at sheet 2');
  assert.ok(!overview.includes('letter-square'), 'lettered-stop squares start at sheet 2');
  // Sheet 4 (z16): the stop ring joins, part-time rows are still there (#82).
  const z16 = rows(at(4)).map((r) => r.id);
  assert.ok(z16.includes('stop-ring'));
  assert.ok(z16.includes('part-time-peak'));
});

test('frequency rows cover every street class exactly once, busiest first', () => {
  for (const drawingId of [0, 1, 2, 3, 4]) {
    const freq = byId(at(drawingId), 'freq-busiest');
    const covered = rows(at(drawingId)).filter((r) => r.id.startsWith('freq-')).flatMap((r) => r.classes);
    assert.deepEqual([...covered].sort(), STREET_CLASSES.map((c) => c.id).sort(), `drawing ${drawingId}`);
    assert.ok(freq, `drawing ${drawingId} has a busiest-frequency row`);
  }
  const freqIds = rows(at(3)).filter((r) => r.id.startsWith('freq-')).map((r) => r.id);
  assert.deepEqual(freqIds, ['freq-busiest', 'freq-top', 'freq-mid', 'freq-quiet']);
});

test('frequency swatches equal the map widths and inks at that drawing', () => {
  for (const theme of ['light', 'dark']) {
    for (const drawingId of [1, 3, 4]) {
      const widths = widthOf(drawingId);
      const ink = busInk(theme, drawingId, colors);
      const wash = drawingId >= 2 ? busWash(theme, colors) : null;
      const sections = at(drawingId, theme);
      for (const row of rows(sections).filter((r) => r.id.startsWith('freq-'))) {
        const cls = row.classes[0];
        assert.equal(row.swatch.width, widths[cls], `${row.id} width ${theme} d${drawingId}`);
        assert.equal(row.swatch.ink ?? row.swatch.color, ink[cls], `${row.id} ink ${theme} d${drawingId}`);
        if (drawingId >= 2 && row.swatch.wash) {
          assert.equal(row.swatch.wash, wash[cls], `${row.id} wash ${theme} d${drawingId}`);
          const share = BUS_STEP[cls] === 1 ? BUS_SPINE.mid : BUS_SPINE.top;
          assert.equal(row.swatch.spine, widths[cls] * share, `${row.id} spine ${theme} d${drawingId}`);
        }
      }
    }
  }
});

test('rail swatches equal the rail layer at that drawing', () => {
  const theme = 'dark';
  const w = sample(RAIL, 3);
  const line = railInk(theme, colors[0]).line;
  const row = byId(at(3, theme), 'rail-solid');
  assert.equal(row.swatch.width, w);
  assert.equal(row.swatch.rim, sample(GAP, 3));
  assert.equal(row.swatch.color, line);
  const letter = byId(at(3, theme), 'rail-letter-square');
  assert.equal(letter.swatch.radius, sample(LETTER_DISC, 3));
  assert.equal(letter.swatch.letter, 'A', 'the bubble carries a real line letter from the data');
  const lightLetter = byId(at(3, theme), 'rail-letter-disc');
  assert.equal(lightLetter.swatch.letter, 'E');
  assert.equal(lightLetter.swatch.shape, 'disc');
  assert.equal(letter.swatch.shape, 'square');
  assert.equal(letter.swatch.textSize, sample(LETTER_DISC, 3) * LETTER_TEXT);
  // And the map's own rail layer at zoom 14 carries that same width.
  const style = sheetStyle(theme, [], colors, { continuous: true, only: [3] });
  const layer = style.layers.find((l) => l.id === 'rail-3');
  assert.ok(layer, 'rail-3 layer exists');
  const expr = layer.paint['line-width'];
  const at14 = expr[expr.indexOf(14) + 1];
  assert.equal(at14, w, 'map rail width at z14 is the key width');
});

test('station tick and dot swatches use the station mark sizes the layer uses', () => {
  const w = sample(RAIL, 3);
  const row = byId(at(3), 'station-mark');
  assert.equal(row.swatch.tick, w * STATION_TICK);
  assert.equal(row.swatch.hubTick, w * STATION_TICK * STATION_FAT + STATION_FAT_OVER);
  assert.equal(row.swatch.dot, w + STATION_DOT_OVER);
  assert.equal(row.swatch.mark, PALETTES.dark.mark);
  assert.equal(row.swatch.edge, PALETTES.dark.markEdge);
  // The hub variant is the layer's fat case: tick first, then fat over it.
  assert.equal(STATION_HUB_OVER, 2.2);
});

test('dashed rows are the dashes the map draws, at the zooms it draws them', () => {
  // Marked dash down an express/airport spine (drawn at every drawing, seen at z14).
  const marked = byId(at(3), 'marked-dash');
  assert.deepEqual(marked.swatch.dasharray, MARKED_DASH.dasharray);
  assert.equal(marked.swatch.dashWidth, MARKED_DASH.width(sample(RAIL, 3)));
  assert.equal(marked.swatch.dashColor, DASH.dark);
  assert.equal(byId(at(3, 'light'), 'marked-dash').swatch.dashColor, DASH.light);
  // Part-time dashes (every drawing, #82): width is the part-time floor rule from style.js.
  const peak = byId(at(1), 'part-time-peak');
  assert.deepEqual(peak.swatch.dasharray, PART_TIME_DASH);
  assert.equal(peak.swatch.width, Math.max(widthOf(1).c15, sample(WIDTH_FLOOR, 1)));
  assert.deepEqual(byId(at(1), 'part-time-limited').swatch.dasharray, LIMITED_DASH);
  assert.equal(byId(at(4), 'part-time-peak').swatch.width, Math.max(widthOf(4).c15, sample(WIDTH_FLOOR, 4)), 'the z16 key swatch is the z16 dash width');
  // The map's part-time layers carry those same dash patterns, at the overview and at sheet 4.
  const style = sheetStyle('dark', [], colors, { continuous: true, only: [1] });
  assert.deepEqual(style.layers.find((l) => l.id === 'bus-part-time-1').paint['line-dasharray'], PART_TIME_DASH);
  assert.deepEqual(style.layers.find((l) => l.id === 'bus-limited-1').paint['line-dasharray'], LIMITED_DASH);
  const street = sheetStyle('dark', [], colors, { continuous: true, only: [4] });
  assert.deepEqual(street.layers.find((l) => l.id === 'bus-part-time-4').paint['line-dasharray'], PART_TIME_DASH);
  assert.deepEqual(street.layers.find((l) => l.id === 'bus-limited-4').paint['line-dasharray'], LIMITED_DASH);
  assert.deepEqual(style.layers.find((l) => l.id === 'marked-dash-1').paint['line-dasharray'], MARKED_DASH.dasharray);
});

test('express, airport, hall, numbers and stop swatches match their layers', () => {
  const theme = 'light';
  const ink = expressInk(theme, 3);
  const row = byId(at(3, theme), 'express-shield');
  assert.equal(row.swatch.line, ink.c15);
  assert.equal(row.swatch.wash, expressWash(theme).c15);
  const air = byId(at(3, theme), 'airport-plane');
  assert.equal(air.swatch.line, airportInk(theme, 3, colors).c15);
  assert.equal(air.swatch.wash, airportWash(theme, colors).c15);
  const hall = byId(at(3, theme), 'hall');
  assert.equal(hall.swatch.fill, PALETTES.light.hall);
  assert.equal(hall.swatch.edge, PALETTES.light.hallEdge);
  assert.equal(hall.swatch.edgeWidth, sample(HALL_EDGE, 3));
  const numbers = byId(at(3, theme), 'bus-numbers');
  assert.equal(numbers.swatch.size, sample(NUMBER_SIZE, 3));
  assert.equal(numbers.swatch.color, PALETTES.light.number);
  const ring = byId(at(4, theme), 'stop-ring');
  assert.equal(ring.swatch.radius, STOP_RING.radius);
  assert.equal(ring.swatch.stroke, STOP_RING.stroke);
  assert.equal(ring.swatch.strokeColor, PALETTES.light.stop);
});

test('lettered-stop squares use the group badge sizes and inks from the data letters', () => {
  const row = byId(at(3), 'letter-square');
  assert.equal(row.swatch.badge, GROUP.badge);
  assert.equal(row.swatch.rim, GROUP.streetRim);
  assert.equal(row.swatch.textSize, GROUP.letter);
  assert.deepEqual(row.swatch.squares, [
    { letter: 'X', ink: GROUP_INK.dark[0] },
    { letter: 'Y', ink: GROUP_INK.dark[1] },
    { letter: 'Z', ink: GROUP_INK.dark[2] },
  ]);
  const z16 = byId(at(4), 'letter-square');
  assert.equal(z16.swatch.badge, GROUP.stopBadge);
  assert.equal(z16.swatch.rim, GROUP.stopRim);
  assert.equal(z16.swatch.textSize, GROUP.stopLetter);
  // No groups in the data, no row (rows appear only when the data has the thing).
  const none = keySections({ theme: 'dark', drawingId: 3, colors, rail, groupLetters: [] });
  assert.equal(byId(none, 'letter-square'), undefined);
});