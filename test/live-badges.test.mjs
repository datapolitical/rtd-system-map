import test from 'node:test';
import assert from 'node:assert/strict';
import { applyBadges, clearBadges, TREATMENTS } from '../public/js/live-badges.js';

// A map holding the layer kinds the sheet style draws, recording what is set on them.
function fakeMap() {
  const layers = [
    { id: 'letter-3', type: 'symbol', paint: { 'text-opacity': 0.8 }, layout: { 'icon-allow-overlap': true, 'text-allow-overlap': true } },
    { id: 'letter-chip-3', type: 'symbol', paint: {}, layout: { 'icon-allow-overlap': true } },
    { id: 'letter-disc-3', type: 'circle', paint: { 'circle-opacity': 1 }, layout: {} },
    { id: 'name-3', type: 'symbol', paint: { 'text-opacity': 1 }, layout: { 'text-allow-overlap': false } },
  ];
  const byId = (id) => layers.find((l) => l.id === id);
  return {
    layers,
    getStyle: () => ({ layers }),
    getLayer: (id) => byId(id),
    setPaintProperty: (id, p, v) => { if (v === null) delete byId(id).paint[p]; else byId(id).paint[p] = v; },
    setLayoutProperty: (id, p, v) => { if (v === null) delete byId(id).layout[p]; else byId(id).layout[p] = v; },
  };
}

test('fade multiplies badge opacity and leaves names alone', () => {
  const m = fakeMap();
  applyBadges(m, 'fade');
  assert.equal(m.layers[0].paint['text-opacity'], 0.8 * TREATMENTS.fade.badge.opacity);
  assert.equal(m.layers[1].paint['icon-opacity'], TREATMENTS.fade.badge.opacity);
  assert.equal(m.layers[2].paint['circle-opacity'], TREATMENTS.fade.badge.opacity);
  assert.equal(m.layers[3].paint['text-opacity'], 1);
});

test('clear makes badges give way to trains', () => {
  const m = fakeMap();
  applyBadges(m, 'clear');
  assert.equal(m.layers[0].layout['icon-allow-overlap'], false);
  assert.equal(m.layers[3].layout['text-allow-overlap'], false); // not a badge: untouched
  assert.equal(m.layers[0].paint['text-opacity'], 0.8);
});

test('clearBadges puts every badge back exactly as drawn; none changes nothing', () => {
  const m = fakeMap();
  const before = JSON.stringify(m.layers);
  applyBadges(m, 'arrow');
  assert.notEqual(JSON.stringify(m.layers), before);
  clearBadges(m);
  assert.equal(JSON.stringify(m.layers), before);
  applyBadges(m, 'none');
  assert.equal(JSON.stringify(m.layers), before);
  applyBadges(m, 'fade');
  applyBadges(m, 'halo'); // switching treatments restores first
  assert.equal(JSON.stringify(m.layers), before);
});
