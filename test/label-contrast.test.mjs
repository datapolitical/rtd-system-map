// #1127 (Legible gate): the contrast of the three label families the issue names --
// station names, route numbers and place names -- against what is drawn behind them.
// Two kinds of background exist by design:
//   - a basemap ground (land, water, park, landmark, freeway, road, street, building, hall),
//     behind text that carries a ground-coloured halo;
//   - a line's own disc, behind the route letter or number set in it, with no halo between.
// The first is checked against every ground; the second against the disc actually drawn,
// which the dark theme lifts and the light theme darkens (railInks), for the map's
// documented range of RTD line colours. DESIGN.md, "Quality floor": text meets 4.5:1 in
// both themes, each label against what it sits on.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DARK_INK, PALETTES, inkOn, railInks, sheetStyle } from '../public/js/sheets/style.js';
import { inkOn as buildInkOn } from '../scripts/lib/sheets.mjs';
import { contrast } from '../public/js/color.js';
import { evaluate } from '../public/js/evaluate.js';

const TARGET = 4.5;
const THEMES = ['light', 'dark'];
// The documented range of RTD line colours (the same set bus-tier-contrast uses):
// nothing here names a route, and the rule must hold whatever colours RTD gives.
const LINE_COLOURS = ['#57C1E9', '#4E9D2D', '#F79239', '#552683', '#F6B221', '#9F26B5', '#C4D600', '#B71318', '#009DAA'];
const groundsOf = (c) => ({
  land: c.ground, water: c.water, park: c.park, landmark: c.landmark, freeway: c.freeway,
  road: c.road, street: c.street, building: c.building, hall: c.hall,
});

test('every line\'s disc letter meets 4.5:1 against the disc drawn behind it, both themes (#1127)', () => {
  const failures = [];
  for (const theme of THEMES) {
    for (const color of LINE_COLOURS) {
      const { line, ink } = railInks(theme, [color])[0];
      const ratio = contrast(ink, line);
      if (ratio < TARGET) failures.push(`${theme} ${color}: ${ink} on the drawn disc ${line} is ${ratio.toFixed(2)}:1`);
    }
  }
  assert.equal(failures.length, 0, `${failures.length} disc letters are under ${TARGET}:1:\n${failures.join('\n')}`);
});

test('the disc ink is the better of the two, and the build and the renderer agree (#1127)', () => {
  for (const color of LINE_COLOURS) {
    const best = Math.max(contrast(color, DARK_INK), contrast(color, '#ffffff'));
    assert.equal(inkOn(color), buildInkOn(color), `${color}: the renderer and the build pick the same ink`);
    assert.ok(contrast(color, inkOn(color)) >= best - 1e-9, `${color}: ${inkOn(color)} is the better ink`);
    assert.ok(contrast(color, inkOn(color)) >= TARGET, `${color}: ${inkOn(color)} reads at ${contrast(color, inkOn(color)).toFixed(2)}:1`);
  }
});

test('station names, route numbers and place names meet 4.5:1 on every ground in both themes (#1127)', () => {
  const failures = [];
  for (const theme of THEMES) {
    const c = PALETTES[theme];
    const labels = { 'station name': c.name, 'route number': c.number, 'place name': c.place };
    for (const [label, ink] of Object.entries(labels)) {
      for (const [groundName, ground] of Object.entries(groundsOf(c))) {
        const ratio = contrast(ink, ground);
        if (ratio < TARGET) failures.push(`${theme} ${label} ${ink} on ${groundName} ${ground}: ${ratio.toFixed(2)}:1`);
      }
    }
  }
  assert.equal(failures.length, 0, `${failures.length} label/ground pairs are under ${TARGET}:1:\n${failures.join('\n')}`);
});

test('the halo behind each of the three families is the ground, at least a pixel wide (#1127)', () => {
  const families = { 'station name': /^name-\d/, 'route number': /^bus-number-\d/, 'place name': /^place-\d+-planned$/ };
  for (const theme of THEMES) {
    const c = PALETTES[theme];
    const style = sheetStyle(theme, [], [], { continuous: true });
    for (const [family, re] of Object.entries(families)) {
      const layer = style.layers.find((l) => l.type === 'symbol' && re.test(l.id));
      assert.ok(layer, `${theme}: a ${family} layer is drawn (${re})`);
      const at = { zoom: 12.5, props: {}, state: { offName: false, offLetter: false, offChip: false, offPointer: false } };
      assert.equal(evaluate(layer.paint['text-halo-color'], at), c.ground, `${theme} ${family}: the halo is the ground`);
      // The width may be a case (a narrower halo under a picked route), so every
      // number in it must clear a pixel, not just the branch this zoom takes.
      const widths = [];
      const numbers = (v) => (Array.isArray(v) ? v.forEach(numbers) : typeof v === 'number' && widths.push(v));
      numbers(layer.paint['text-halo-width']);
      assert.ok(widths.length && Math.min(...widths) >= 1, `${theme} ${family}: halo widths ${widths} are at least 1 px`);
    }
  }
});
