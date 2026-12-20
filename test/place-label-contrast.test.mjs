// #948 (Legible gate): place words and the BUS CONCOURSE label measured under
// the 4.5:1 text contrast target of DESIGN.md ("Text meets 4.5:1 in both
// themes, each label against what it sits on (land, road, water, park,
// shield)"). Place words, city names, ground street names, bus street names,
// water names and landmark names are checked against every ground the basemap
// draws them on, and the hall's length label against the hall fill. Transit
// station names must stay clearer than the place words they sit among
// (DESIGN.md, "Basemap": place words stay quieter than transit, but readable).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PALETTES, sheetStyle } from '../public/js/sheets/style.js';
import { LANDMARK_INK } from '../public/js/sheets/zoomin.js';
import { contrast } from '../public/js/color.js';

const TARGET = 4.5;
const THEMES = ['light', 'dark'];
const hexColors = (v, out = new Set()) => {
  if (Array.isArray(v)) v.forEach((child) => hexColors(child, out));
  else if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) out.add(v);
  return out;
};
const groundsOf = (c) => ({
  land: c.ground, water: c.water, park: c.park, landmark: c.landmark, freeway: c.freeway,
  road: c.road, street: c.street, building: c.building, hall: c.hall,
});

test('every basemap label meets 4.5:1 on every ground in both themes (#948)', () => {
  const failures = [];
  for (const theme of THEMES) {
    const c = PALETTES[theme];
    const labels = {
      place: c.place, city: c.city, streetName: c.streetName, busStreetName: c.busStreetName,
      waterName: c.waterName, landmark: LANDMARK_INK[theme],
    };
    for (const [label, ink] of Object.entries(labels)) {
      for (const [groundName, ground] of Object.entries(groundsOf(c))) {
        const ratio = contrast(ink, ground);
        if (ratio < TARGET) failures.push(`${theme} ${label} ${ink} on ${groundName} ${ground}: ${ratio.toFixed(2)}:1`);
      }
    }
  }
  assert.equal(failures.length, 0, `${failures.length} label/ground pairs are under ${TARGET}:1:\n${failures.join('\n')}`);
});

test('place words stay quieter than transit and cities stay a step above the other place words (#948)', () => {
  for (const theme of THEMES) {
    const c = PALETTES[theme];
    const [station, number, city, place, street, bus] = [c.name, c.number, c.city, c.place, c.streetName, c.busStreetName]
      .map((ink) => contrast(ink, c.ground));
    assert.ok(city > place, `${theme}: city (${city.toFixed(2)}) should be clearer than place words (${place.toFixed(2)})`);
    assert.ok(city > street, `${theme}: city (${city.toFixed(2)}) should be clearer than street names (${street.toFixed(2)})`);
    assert.ok(city > bus, `${theme}: city (${city.toFixed(2)}) should be clearer than bus street names (${bus.toFixed(2)})`);
    assert.ok(station > number && station > city && station > place && station > street, `${theme}: station names must stay the strongest text`);
    assert.ok(number > place && number > street && number > bus, `${theme}: transit route numbers (${number.toFixed(2)}) must stay clearer than place words and street names`);
  }
});

test('the BUS CONCOURSE hall label meets 4.5:1 against the hall fill and grounds in both themes (#948)', () => {
  const failures = [];
  for (const theme of THEMES) {
    const c = PALETTES[theme];
    const layer = sheetStyle(theme, [], [], { continuous: true }).layers.find((l) => /^hall-name(?:-\d+)?$/.test(l.id));
    assert.ok(layer, `${theme}: the hall-name layer exists`);
    const inks = hexColors(layer.paint['text-color']);
    assert.equal(inks.size, 1, `${theme}: hall-name has one ink color (${[...inks].join(', ')})`);
    const [ink] = inks;
    for (const [groundName, ground] of Object.entries({ ...groundsOf(c), hall: c.hall })) {
      const ratio = contrast(ink, ground);
      if (ratio < TARGET) failures.push(`${theme} hall-name ${ink} on ${groundName} ${ground}: ${ratio.toFixed(2)}:1`);
    }
  }
  assert.equal(failures.length, 0, `${failures.length} hall-name pairs are under ${TARGET}:1:\n${failures.join('\n')}`);
});
