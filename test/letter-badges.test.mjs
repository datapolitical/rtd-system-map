// A line letter's disc ("badge") takes the line's casing as its rim where the light theme cases the
// line, so a disc kept in RTD's pale colour still stands off the pale ground (DESIGN.md, "Quality
// floor"; CLAUDE.md, zero maintenance: the rim is derived from railInk, never a named colour).
// No RTD route, colour or letter is named here: the reference colours below are the map's
// documented range, and the rule is read from the style.
import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../public/js/evaluate.js';
import { FADE, PALETTES, mix, railInk, sheetStyle } from '../public/js/sheets/style.js';

// One colour the light theme must case (a pale hue) and one it need not (a dark hue).
const PALE = '#C4D600';
const DARK = '#552683';
const NONE = { bus: '', rail: '', busFallbackSheet: -1 };

/** The icon-halo-color (the disc's rim) each line's letter disc is painted with, per layer. */
function badgeRims(theme, color, route, state = NONE) {
  const style = sheetStyle(theme, [], [color], { continuous: true });
  const out = {};
  for (const [name, re] of [['letter', /^letter-\d/], ['letter-chip', /^letter-chip-/]]) {
    const layer = style.layers.find((l) => l.type === 'symbol' && re.test(l.id));
    assert.ok(layer, `${theme}: the ${name} layer is there`);
    out[name] = evaluate(layer.paint['icon-halo-color'], { zoom: 14, props: { kind: 'letter', route, color }, state });
  }
  return out;
}

test('a cased line\'s letter discs take the line casing as their rim; a line with no casing keeps the ground rim', () => {
  const c = PALETTES.light;
  const paleInk = railInk('light', PALE);
  const darkInk = railInk('light', DARK);
  assert.ok(paleInk.casing, `${PALE} is a colour the light theme cases`);
  assert.equal(darkInk.casing, null, `${DARK} needs no casing in the light`);
  assert.notEqual(paleInk.casing, c.ground, 'the casing is not the ground');

  const pale = badgeRims('light', PALE, 'X');
  const dark = badgeRims('light', DARK, 'Y');
  for (const name of ['letter', 'letter-chip']) {
    assert.equal(pale[name], paleInk.casing, `${name}: the pale disc is rimmed with the line casing`);
    assert.equal(dark[name], c.ground, `${name}: the dark disc keeps the ground as its rim`);
  }
});

test('in the dark theme every letter disc keeps the ground rim (nothing is cased there)', () => {
  const c = PALETTES.dark;
  assert.equal(railInk('dark', PALE).casing, null, 'the light theme\'s casing is gone in the dark');
  for (const name of ['letter', 'letter-chip']) {
    assert.equal(badgeRims('dark', PALE, 'X')[name], c.ground, `${name}: the pale disc keeps the ground rim in dark`);
    assert.equal(badgeRims('dark', DARK, 'Y')[name], c.ground, `${name}: the dark disc keeps the ground rim in dark`);
  }
});

test('the rim fades with its line off a pick, so a faded disc is not ringed at full strength', () => {
  const c = PALETTES.light;
  const casing = railInk('light', PALE).casing;
  const faded = mix(casing, c.ground, FADE.line);
  const onRail = badgeRims('light', PALE, 'Q', { ...NONE, rail: 'Q' });
  const offRail = badgeRims('light', PALE, 'Z', { ...NONE, rail: 'Q' });
  const offBus = badgeRims('light', PALE, 'Z', { ...NONE, bus: '15' });
  for (const name of ['letter', 'letter-chip']) {
    assert.equal(onRail[name], casing, `${name}: the picked line keeps the full casing`);
    assert.equal(offRail[name], faded, `${name}: another picked rail line fades the rim with its line`);
    assert.equal(offBus[name], faded, `${name}: a picked bus fades the rim with the rail lines`);
  }
});
