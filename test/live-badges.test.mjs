import test from 'node:test';
import assert from 'node:assert/strict';
import { applyBadges, clearBadges, TREATMENTS, DEFAULT_TREATMENT } from '../public/js/live-badges.js';

// A map holding the layer kinds the sheet style draws, recording what is set on them.
function fakeMap(extra = []) {
  const layers = [
    { id: 'letter-3', type: 'symbol', paint: { 'text-opacity': 0.8 }, layout: { 'icon-allow-overlap': true, 'text-allow-overlap': true } },
    { id: 'letter-chip-3', type: 'symbol', paint: {}, layout: { 'icon-allow-overlap': true } },
    { id: 'letter-disc-3', type: 'circle', paint: { 'circle-opacity': 1 }, layout: {} },
    { id: 'letter-1.5', type: 'symbol', paint: { 'text-opacity': 1 }, layout: {} },
    { id: 'letter-chip-2.5', type: 'symbol', paint: {}, layout: {} },
    { id: 'letter-disc-3.5', type: 'circle', paint: { 'circle-opacity': 1 }, layout: {} },
    { id: 'name-3', type: 'symbol', paint: { 'text-opacity': 1 }, layout: { 'text-allow-overlap': false } },
    ...extra,
  ];
  const byId = (id) => layers.find((l) => l.id === id);
  return {
    layers,
    getStyle: () => ({ layers }),
    getLayer: (id) => byId(id),
    getPaintProperty: (id, p) => byId(id).paint[p],
    setPaintProperty: (id, p, v) => { if (v === null) delete byId(id).paint[p]; else byId(id).paint[p] = v; },
    setLayoutProperty: (id, p, v) => { if (v === null) delete byId(id).layout[p]; else byId(id).layout[p] = v; },
  };
}

test('the picked treatment multiplies badge opacity and leaves names alone', () => {
  const m = fakeMap();
  applyBadges(m, 'ringfade');
  assert.equal(m.layers[0].paint['text-opacity'], 0.8 * TREATMENTS.ringfade.badge.opacity);
  assert.equal(m.layers[1].paint['icon-opacity'], undefined, 'held station chips (letter-chip) stay full (#495)');
  assert.equal(m.layers[2].paint['circle-opacity'], TREATMENTS.ringfade.badge.opacity);
  assert.equal(m.layers[3].paint['text-opacity'], TREATMENTS.ringfade.badge.opacity, 'fractional drawings (letter-1.5) fade too');
  assert.equal(m.layers[4].paint['icon-opacity'], undefined, 'letter-chip-2.5 stays full too (#495)');
  assert.equal(m.layers[5].paint['circle-opacity'], TREATMENTS.ringfade.badge.opacity, 'letter-disc-3.5 fades too');
  assert.equal(m.layers[6].paint['text-opacity'], 1);
});

test('clearBadges puts every badge back exactly as drawn; none changes nothing', () => {
  const m = fakeMap();
  const before = JSON.stringify(m.layers);
  applyBadges(m, 'ringfade');
  assert.notEqual(JSON.stringify(m.layers), before);
  clearBadges(m);
  assert.equal(JSON.stringify(m.layers), before);
  applyBadges(m, 'none');
  assert.equal(JSON.stringify(m.layers), before);
  applyBadges(m, 'ringfade');
  applyBadges(m, 'none'); // switching treatments restores first
  assert.equal(JSON.stringify(m.layers), before);
});

test('Chris\'s pick is the default: faded badges, ringed pointed train with a halo', () => {
  assert.equal(DEFAULT_TREATMENT, 'ringfade');
  assert.equal(TREATMENTS.ringfade.badge.opacity, 0.3);
  assert.deepEqual(TREATMENTS.ringfade.train, { ring: 3, halo: 6, pointy: true });
});

test('a badge whose opacity is a zoom curve keeps the curve at the top level (#1226)', () => {
  // The drawing crossfade sets a letter layer's opacity as one zoom interpolate
  // (style.js, fadeLetterLayer). MapLibre only accepts ['zoom'] as the input of a
  // top-level step/interpolate, so a plain ['*', curve, 0.3] is rejected.
  const curve = ['interpolate', ['linear'], ['zoom'], 9.5, 1, 10.5, 0];
  const stepped = ['step', ['zoom'], 1, 12, 0.5];
  const m = fakeMap([{ id: 'letter-0', type: 'symbol', paint: { 'icon-opacity': curve, 'text-opacity': stepped }, layout: {} }]);
  applyBadges(m, 'ringfade');
  const icon = m.layers.at(-1).paint['icon-opacity'];
  assert.equal(icon[0], 'interpolate', 'zoom stays the input of a top-level interpolate, never inside *');
  assert.deepEqual(icon.slice(0, 3), curve.slice(0, 3));
  assert.deepEqual(icon.filter((_, i) => i >= 3 && (i - 3) % 2 === 1), [1 * TREATMENTS.ringfade.badge.opacity, 0]);
  const text = m.layers.at(-1).paint['text-opacity'];
  assert.equal(text[0], 'step');
  assert.deepEqual(text.slice(0, 2), stepped.slice(0, 2));
  assert.deepEqual(text.filter((_, i) => i >= 2 && (i - 2) % 2 === 0), [TREATMENTS.ringfade.badge.opacity, 0.5 * TREATMENTS.ringfade.badge.opacity]);
  clearBadges(m);
  assert.deepEqual(m.layers.at(-1).paint, { 'icon-opacity': curve, 'text-opacity': stepped });
});

test('a badge opacity that is not a zoom curve still multiplies as before', () => {
  const data = ['case', ['to-boolean', ['get', 'small']], 0.5, 1];
  const m = fakeMap([{ id: 'letter-9', type: 'symbol', paint: { 'text-opacity': data }, layout: {} }]);
  applyBadges(m, 'ringfade');
  assert.deepEqual(m.layers.at(-1).paint['text-opacity'], ['*', data, TREATMENTS.ringfade.badge.opacity]);
  clearBadges(m);
  assert.deepEqual(m.layers.at(-1).paint['text-opacity'], data);
});

test('a style replaced under Live (theme change) is not overwritten with the old style\'s opacities', () => {
  const m = fakeMap();
  applyBadges(m, 'ringfade');
  // setStyle: same layer ids, the new theme's own base opacities (and the faded values are gone)
  m.layers[0].paint = { 'text-opacity': 0.5 };
  m.layers[1].paint = {};
  m.layers[2].paint = { 'circle-opacity': 0.9 };
  applyBadges(m, 'ringfade'); // install() after the style load
  assert.equal(m.layers[0].paint['text-opacity'], 0.5 * TREATMENTS.ringfade.badge.opacity, 'faded from the NEW base, not 0.8');
  clearBadges(m);
  assert.equal(m.layers[0].paint['text-opacity'], 0.5, 'Live off puts the new style\'s own value back');
  assert.equal(m.layers[2].paint['circle-opacity'], 0.9);
});
