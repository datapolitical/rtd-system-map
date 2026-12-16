// #114 still-real LOW items 16, 21(edge), 33(W), 39 + item 12 residual (sheet 0):
// opening-edge letter discs dropped (21/33), close-hue rail inks told apart in the dark
// (item 12), and the express dash/shield spacing that keeps FF from reading as a fifth
// rail or as knots along US 36 (16/39). Generic rules over the data given: no place,
// route or colour is named for its own sake.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHEETS, SIZES, toPx, dropOpeningEdgeDiscs, letters } from '../scripts/lib/sheets.mjs';
import { railInk, railInks, MARKED_DASH, sheetStyle, shieldSpacing } from '../public/js/sheets/style.js';
import { toOklch } from '../public/js/color.js';

const sheet1 = SHEETS.find((s) => s.opens);
const HUB = [-105.001777, 39.754298]; // sheets.json's hub (the build's own datum)

test('opening-edge discs: a disc the opening phone would clip is dropped, its neighbours kept', () => {
  const at = (lon, lat) => toPx([lon, lat], sheet1.zoom);
  const discs = [
    { route: 'W', at: at(-105.109014, 39.736528) }, // clipped by the left edge at 402px (#114 33)
    { route: 'R', at: at(-104.888338, 39.638675) }, // clipped by the right edge at 402px (#114 21)
    { route: 'W', at: at(-105.140135, 39.724462) }, // well offscreen west: kept (panning reaches it whole)
    { route: 'G', at: at(-105.063996, 39.800997) }, // comfortably inside the opening view: kept
    { route: 'E', at: at(-104.999406, 39.72018) }, // beside the hub: kept
  ];
  const kept = dropOpeningEdgeDiscs(discs, at(HUB[0], HUB[1]), sheet1).map((d) => d.at);
  assert.ok(!kept.some((p) => p[0] === discs[0].at[0]), 'the clipped W disc is dropped, not nudged');
  assert.ok(!kept.some((p) => p[0] === discs[1].at[0]), 'the clipped R disc is dropped, not nudged');
  assert.ok(kept.some((p) => p[0] === discs[2].at[0]), 'an offscreen disc away from the edge band is kept');
  assert.ok(kept.some((p) => p[0] === discs[3].at[0]) && kept.some((p) => p[0] === discs[4].at[0]), 'interior discs are kept');
});

test('close-hue rail inks are told apart by lightness in the dark, hues kept', () => {
  // Two purples 18 degrees apart that lift to nearly the same lightness (#114 item 12).
  const pair = ['#552683', '#9F26B5'];
  const inks = railInks('dark', pair);
  const [a, b] = inks.map((x) => toOklch(x.line));
  assert.ok(Math.abs(a[0] - b[0]) >= 0.04, `lightnesses apart (${a[0].toFixed(3)} vs ${b[0].toFixed(3)})`);
  for (const [ink, raw] of inks.map((x, i) => [x, pair[i]])) {
    const [, , h0] = toOklch(railInk('dark', raw).line);
    const [, , h1] = toOklch(ink.line);
    const dh = Math.min(Math.abs(h0 - h1), 2 * Math.PI - Math.abs(h0 - h1));
    assert.ok(dh < 0.02, 'hue kept');
  }
  // Colours already apart in lightness are left alone.
  const far = railInks('dark', ['#552683', '#F6B221']);
  assert.equal(far[0].line, railInk('dark', '#552683').line);
  assert.equal(far[1].line, railInk('dark', '#F6B221').line);
  // The light theme is untouched by the pair rule.
  for (const c of pair) assert.equal(railInks('light', pair).find((x) => x.color === c).line, railInk('light', c).line);
});

test('the express dash reads at the opening sheet and its shields do not stud the overview', () => {
  assert.ok(MARKED_DASH.width(3.6) >= 0.9, 'dash at least ~1px on the opening sheet');
  assert.ok(MARKED_DASH.dasharray[0] > MARKED_DASH.dasharray[1], 'dash longer than its gap');
  const style = sheetStyle('dark', [], ['#552683'], {});
  const shield1 = style.layers.find((l) => l.id === 'express-shield-1');
  assert.ok(shield1.layout['symbol-spacing'] >= 300, `opening-sheet shield spacing ${shield1.layout['symbol-spacing']}`);
  const shield2 = style.layers.find((l) => l.id === 'express-shield-2');
  assert.ok(shield2.layout['symbol-spacing'] < shield1.layout['symbol-spacing'], 'closer sheets repeat sooner');
  // z11 (drawing id 1.5) is still an overview: straight interpolation 320->200 gave
  // 260px there, erasing most of the doubling (item 39 residual). It now holds 320.
  assert.equal(shieldSpacing(1.5), 320, 'z11 keeps the overview spacing, not the interpolated 260');
  assert.equal(shieldSpacing(1.25), 320);
  assert.equal(shieldSpacing(1.75), 260);
  const shield11 = sheetStyle('dark', [], ['#552683'], { continuous: true }).layers.find((l) => l.id === 'express-shield-1.5');
  assert.ok(shield11, 'the z11 drawing has an express-shield layer');
  assert.equal(shield11.layout['symbol-spacing'], 320, 'z11 shield spacing is the overview spacing');
});

test('letters on the opening sheet: no disc sits in the opening edge band', () => {
  const line = (route, lon0, lat0, lon1, lat1, color) => ({
    route, color, ink: '#fff', paths: [[toPx([lon0, lat0], sheet1.zoom), toPx([lon1, lat1], sheet1.zoom)]],
  });
  const lines = [line('W', -105.30, 39.72, -105.00, 39.754, '#009DAA'), line('R', -104.83, 39.66, -105.00, 39.754, '#C4D600')];
  const discs = dropOpeningEdgeDiscs(letters(lines, [], sheet1), toPx(HUB, sheet1.zoom), sheet1);
  const again = dropOpeningEdgeDiscs(discs, toPx(HUB, sheet1.zoom), sheet1);
  assert.deepEqual(again.map((d) => d.at), discs.map((d) => d.at), 'dropping is idempotent');
  assert.ok(discs.length > 0, 'both lines keep discs clear of the edge');
  assert.ok(SIZES.letterDisc[sheet1.id] > 0);
});
