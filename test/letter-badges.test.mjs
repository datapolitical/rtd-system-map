// A line letter's disc ("badge") takes the line's casing as its rim where the light theme cases the
// line, so a disc kept in RTD's pale colour still stands off the pale ground (DESIGN.md, "Quality
// floor"; CLAUDE.md, zero maintenance: the rim is derived from railInk, never a named colour).
// No RTD route, colour or letter is named here: the reference colours below are the map's
// documented range, and the rule is read from the style.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { evaluate } from '../public/js/evaluate.js';
import { contrast } from '../public/js/color.js';
import { BADGE_CASING_RIM, BADGE_RIM, FADE, LETTER_FADE, PALETTES, fadeLetterLayer, mix, railInk, sheetStyle } from '../public/js/sheets/style.js';

// One colour the light theme must case (a pale hue) and one it need not (a dark hue).
const PALE = '#C4D600';
const DARK = '#552683';
const NONE = { bus: '', rail: '', busFallbackSheet: -1 };
/** MapLibre's own rule (the browser's, not our evaluator's): an expression may hold
 * only one zoom-based "step"/"interpolate" subexpression. A product of two zoom curves
 * passes our evaluator but makes MapLibre drop the layer. */
function zoomFaults(expr, prop, label) {
  const style = {
    version: 8,
    sources: { probe: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } },
    layers: [{ id: 'probe', type: 'symbol', source: 'probe', paint: { [prop]: expr } }],
  };
  return validateStyleMin(style).filter((e) => /zoom-based/.test(e.message)).map((e) => `${label}: ${e.message}`);
}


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

test('a cased line\'s letter discs take the line casing as their rim; a line with no casing keeps the adjusted ground rim (badgeRim)', () => {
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
    assert.equal(dark[name], c.badgeRim, `${name}: the dark disc keeps the adjusted ground rim (badgeRim)`);
  }
});

test('in the dark theme every letter disc keeps the adjusted ground rim (badgeRim) (nothing is cased there)', () => {
  const c = PALETTES.dark;
  assert.equal(railInk('dark', PALE).casing, null, 'the light theme\'s casing is gone in the dark');
  for (const name of ['letter', 'letter-chip']) {
    assert.equal(badgeRims('dark', PALE, 'X')[name], c.badgeRim, `${name}: the pale disc keeps the badgeRim in dark`);
    assert.equal(badgeRims('dark', DARK, 'Y')[name], c.badgeRim, `${name}: the dark disc keeps the badgeRim in dark`);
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

/** The icon-halo-width (or circle-stroke-width) each disc layer is painted with. */
function badgeRimWidths(theme, color, route) {
  const cont = sheetStyle(theme, [], [color], { continuous: true });
  const out = {};
  for (const [name, re, prop] of [['letter', /^letter-\d/, 'icon-halo-width'], ['letter-chip', /^letter-chip-/, 'icon-halo-width']]) {
    const layer = cont.layers.find((l) => l.type === 'symbol' && re.test(l.id));
    assert.ok(layer, `${theme}: the ${name} layer is there`);
    out[name] = evaluate(layer.paint[prop], { zoom: 14, props: { kind: 'letter', route, color }, state: NONE });
  }
  const flat = sheetStyle(theme, [], [color], { continuous: false });
  for (const [name, id, prop] of [['letter-square', 'letter-square-2', 'icon-halo-width'], ['letter-disc', 'letter-disc-2', 'circle-stroke-width']]) {
    const layer = flat.layers.find((l) => l.id === id);
    assert.ok(layer, `${theme}: the ${name} layer is there`);
    out[name] = evaluate(layer.paint[prop], { zoom: 14, props: { kind: 'letter', route, color }, state: NONE });
  }
  return out;
}

test('a cased disc rim is wide enough to stay solid: the casing band survives antialiasing', () => {
  // The SDF feather eats about a pixel at each edge of the halo, so a 1.5 px halo left
  // a one-device-pixel blended edge on the small chips (under 3:1 against every light
  // ground, caught on rendered pixels at Union Station). The casing rim must therefore
  // be wider than the ground rim, by enough that a solid band of the casing colour --
  // itself 3:1 or better against every light ground -- remains.
  assert.ok(BADGE_CASING_RIM >= BADGE_RIM + 1, `casing rim ${BADGE_CASING_RIM} leaves a solid band past the ${BADGE_RIM} px ground rim`);
  const c = PALETTES.light;
  const grounds = [c.ground, c.water, c.park, c.landmark, c.freeway, c.road, c.street, c.building, c.hall];
  const casing = railInk('light', PALE).casing;
  for (const g of grounds) assert.ok(contrast(casing, g) >= 3, `the casing ${casing} stands 3:1 against ${g}`);
  const pale = badgeRimWidths('light', PALE, 'X');
  const dark = badgeRimWidths('light', DARK, 'Y');
  for (const name of ['letter', 'letter-chip', 'letter-square', 'letter-disc']) {
    assert.equal(pale[name], BADGE_CASING_RIM, `${name}: a cased disc takes the wide casing rim`);
    assert.equal(dark[name], BADGE_RIM, `${name}: an uncased disc keeps the ground rim`);
  }
});

test('in the dark theme no disc takes the wide rim (nothing is cased there)', () => {
  for (const name of ['letter', 'letter-chip', 'letter-square', 'letter-disc']) {
    assert.equal(badgeRimWidths('dark', PALE, 'X')[name], BADGE_RIM, `${name}: dark keeps the ground rim`);
  }
});

test('the disc distance field has room for the widest halo, so the rim is not clipped', () => {
  // discImage (main.js) rasterises the SDF at twice screen size with padding around
  // the edge; a canvas that ends inside the halo clips the rim to a blended edge.
  const main = readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
  const m = /const side = Math\.ceil\(2 \* r \+ (\d+)\)/.exec(main);
  assert.ok(m, 'the disc canvas padding is in main.js');
  const padCss = Number(m[1]) / 2 / 2; // image px at 2x, half each side, in CSS px
  assert.ok(padCss >= BADGE_CASING_RIM, `the canvas leaves ${padCss} CSS px of field past the edge, enough for the ${BADGE_CASING_RIM} px rim`);
});

test('#331: a single-drawing line letter crossfades at the band edge instead of popping', () => {
  const prev = { zoom: 10 }, drawing = { zoom: 11 }, next = { zoom: 12 };
  const layer = { id: 'letter-2', type: 'symbol', paint: {} };
  const faded = fadeLetterLayer(layer, drawing, prev, next);
  assert.equal(faded.minzoom, drawing.zoom - LETTER_FADE);
  assert.equal(faded.maxzoom, next.zoom + LETTER_FADE);
  const at = (z) => evaluate(faded.paint['icon-opacity'], { zoom: z, props: {}, state: NONE });
  assert.equal(at(drawing.zoom - LETTER_FADE), 0, 'invisible where the fade in starts');
  assert.equal(at(drawing.zoom), 0.5, 'half-way at its own edge');
  assert.equal(at(drawing.zoom + LETTER_FADE), 1, 'full once inside its band');
  assert.equal(at(next.zoom - LETTER_FADE), 1);
  assert.equal(at(next.zoom), 0.5, 'half-way at the next edge');
  assert.equal(at(next.zoom + LETTER_FADE), 0);
  assert.deepEqual(zoomFaults(faded.paint['icon-opacity'], 'icon-opacity', 'letter-2'), [], 'one zoom curve, as MapLibre requires');
  // Non-letter layers, and the end drawings with one neighbour, are untouched / single-sided.
  assert.equal(fadeLetterLayer({ id: 'street-2', paint: {} }, drawing, prev, next).paint['icon-opacity'], undefined);
  const first = fadeLetterLayer(layer, { zoom: 8.75 }, null, { zoom: 10 });
  assert.equal(first.minzoom, undefined);
  assert.equal(evaluate(first.paint['text-opacity'], { zoom: 10, props: {}, state: NONE }), 0.5);
  // The continuous style carries the fade on letter layers only, overlapping at each edge.
  const style = sheetStyle('light', [], [], { continuous: true });
  const letters = style.layers.filter((l) => /^letter(-\d|-\d+-chip|-chip-)/.test(l.id) || /^letter-\d/.test(l.id));
  assert.ok(letters.length, 'letter layers are there');
  assert.ok(letters.every((l) => JSON.stringify(l.paint?.['icon-opacity'] ?? '').includes('zoom')), 'every letter layer fades with zoom');
  assert.ok(style.layers.filter((l) => !/^(letter|bus-number|bus-stack|picked-number|picked-stack|name|hall-label)/.test(l.id)).every((l) => l.id === fadeLetterLayer(l, {zoom:11}, {zoom:10}, {zoom:12}).id && fadeLetterLayer(l, {zoom:11}, {zoom:10}, {zoom:12}) === l), 'no other layer kind is marked');
});

test('#331: station names crossfade at band edges; bus lists do not (#921)', () => {
  const prev = { zoom: 10 }, drawing = { zoom: 11 }, next = { zoom: 12 };
  for (const base of ['picked-number', 'picked-stack', 'name', 'hall-label', 'hall-label-var']) {
    const faded = fadeLetterLayer({ id: `${base}-2`, type: 'symbol', paint: {} }, drawing, prev, next);
    assert.equal(faded.minzoom, drawing.zoom - LETTER_FADE, base);
    assert.equal(faded.maxzoom, next.zoom + LETTER_FADE, base);
    const at = (z) => evaluate(faded.paint['text-opacity'], { zoom: z, props: {}, state: NONE });
    assert.equal(at(drawing.zoom - LETTER_FADE), 0, base);
    assert.equal(at(drawing.zoom), 0.5, base);
    assert.equal(at(next.zoom), 0.5, base);
    assert.equal(at(next.zoom + LETTER_FADE), 0, base);
    assert.deepEqual(zoomFaults(faded.paint['text-opacity'], 'text-opacity', base), [], 'one zoom curve, as MapLibre requires');
  }
  // A pre-existing opacity (e.g. a picked-state fade) is multiplied, not replaced.
  const layered = fadeLetterLayer({ id: 'name-2', paint: { 'text-opacity': 0.4 } }, drawing, prev, next);
  assert.equal(evaluate(layered.paint['text-opacity'], { zoom: drawing.zoom, props: {}, state: NONE }), 0.2);
  assert.deepEqual(zoomFaults(layered.paint['text-opacity'], 'text-opacity', 'layered'), [], 'a constant prior stays one zoom curve');
  // The continuous style carries the fade on exactly these layers, overlapping at each edge.
  const style = sheetStyle('light', [], [], { continuous: true });
  const fadeRe = /^(letter|letter-chip|picked-number|picked-stack|name|hall-label|hall-label-var)-\d/;
  const fadedLayers = style.layers.filter((l) => fadeRe.test(l.id));
  assert.ok(fadedLayers.length, 'fading layers are there');
  assert.ok(fadedLayers.every((l) => JSON.stringify(l.paint?.['text-opacity'] ?? '').includes('zoom')), 'every name layer fades with zoom');
  // A bus list is not faded at a band edge: it draws once, at full contrast (#921).
  for (const base of ['bus-number', 'bus-stack', 'bus-number-homeless', 'bus-stack-homeless']) {
    assert.equal(fadeLetterLayer({ id: `${base}-2`, type: 'symbol', paint: {} }, drawing, prev, next).paint['text-opacity'], undefined, base);
  }
  const busNames = fadedLayers.filter((l) => /^(bus-number|bus-stack|picked-number|picked-stack|name|hall-label)/.test(l.id));
  assert.ok(busNames.some((l) => l.maxzoom !== undefined) || busNames.some((l) => l.minzoom !== undefined), 'bands overlap into the fade');
  for (const l of fadedLayers) for (const prop of ['icon-opacity', 'text-opacity']) {
    if (l.paint?.[prop] !== undefined) assert.deepEqual(zoomFaults(l.paint[prop], prop, l.id), [], 'every built fade is one zoom curve');
  }
  // Non-continuous style is untouched: no zoom-driven opacity on these layers.
  const still = sheetStyle('light', [], [], {});
  assert.ok(still.layers.filter((l) => fadeRe.test(l.id)).every((l) => !JSON.stringify(l.paint?.['text-opacity'] ?? '').includes('interpolate')), 'discrete sheets keep hard band edges');
});
