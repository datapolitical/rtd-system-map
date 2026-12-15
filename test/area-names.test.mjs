// #242: areas and rivers lettered the way printed maps do. Rivers and lakes
// are covered by test/water-names.test.mjs; this covers the areas. A
// neighbourhood or district is lettered across its ground in sentence case,
// not set as a point label in capitals, and its letters spread as the sheet
// gets closer. Cities and towns keep their letter-spaced capitals.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AREA_MAX_WIDTH, AREA_SPACING, sample, sheetStyle } from '../public/js/sheets/style.js';
import { placeNameBox } from '../public/js/sheets/key-slot.js';

const layer = (zoom) => sheetStyle('light', [], [], { continuous: true }).layers.find((l) => l.id === `place-${zoom}`);

test('neighbourhood names are lettered across their area, in sentence case', () => {
  for (const zoom of [2.5, 3, 3.5, 4]) {
    const l = layer(zoom);
    assert.ok(l, `drawing ${zoom} has a place layer`);
    assert.match(JSON.stringify(l.filter), /"suburb","quarter","neighbourhood"/, `drawing ${zoom} draws areas`);
    assert.deepEqual(l.layout['text-field'], ['case',
      ['in', ['get', 'class'], ['literal', ['suburb', 'quarter', 'neighbourhood']]],
      ['get', 'name'], ['upcase', ['get', 'name']]],
    `${zoom}: an area's name is set as written, cities and towns in capitals`);
    assert.deepEqual(l.layout['text-max-width'], ['case',
      ['in', ['get', 'class'], ['literal', ['suburb', 'quarter', 'neighbourhood']]],
      AREA_MAX_WIDTH, 8], `${zoom}: an area may read across a wider line than a town`);
  }
});

test('area letters spread with the sheet, more than a town point label', () => {
  for (const zoom of [2.5, 3, 3.5, 4]) {
    const spacing = sample(AREA_SPACING, zoom);
    assert.ok(spacing > 0.22, `drawing ${zoom} spreads area letters (${spacing} em)`);
    const text = JSON.stringify(layer(zoom).layout['text-letter-spacing']);
    assert.ok(text.includes(String(spacing)), `drawing ${zoom} sets its area spacing ${spacing}`);
  }
});

test('the key keeps an area box in sentence case, measured at its wider wrap', () => {
  const point = { x: 100, y: 100 };
  const upper = placeNameBox({ name: 'Lower Downtown' }, point, { size: 10, spacing: 0.22 });
  const area = placeNameBox({ name: 'Lower Downtown' }, point, { size: 10, spacing: AREA_SPACING[3], upper: false, maxEm: AREA_MAX_WIDTH });
  // The area's sentence case is shorter than the town's capitals before spacing, and its
  // letters stand farther apart: the box still measures the width the page sets.
  assert.ok(area.right - area.left > 0, 'the area has a width');
  assert.notDeepEqual(area, upper, 'an area is not measured as a town');
});
