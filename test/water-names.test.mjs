// #242: river and lake names lettered the way printed maps set water. A river's
// name follows its line, a lake's follows the centreline OpenMapTiles gives a
// lake big enough for one, both in italic and quiet. This covers the style's
// water lettering, the ground data it reads, and that its ink stays readable.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { featureFilter } from '@maplibre/maplibre-gl-style-spec';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { PALETTES, WATER_LETTER_SPACING, WATER_SIZE, WATER_SPACING, DRAWINGS, sample, sheetStyle } from '../public/js/sheets/style.js';
import { contrast } from '../public/js/color.js';
import { readPack } from '../scripts/lib/basemap.mjs';
import { STACKS } from '../scripts/glyphs.mjs';

const waterLayers = (theme = 'light') => sheetStyle(theme, [], [], { continuous: true }).layers
  .filter((l) => /^water-(name|lake)-/.test(l.id));
const layerNamed = (id, theme = 'light') => sheetStyle(theme, [], [], { continuous: true }).layers.find((l) => l.id === id);
const keeps = (layer, type, properties, zoom = 12) => featureFilter(layer.filter, 'filter').filter({ zoom }, { type, properties });

test('water names follow the water in italic, from the second sheet', () => {
  for (const theme of ['light', 'dark']) {
    const layers = waterLayers(theme);
    // Drawings 0, 1 and 1.5 (the overview) keep their ground unlettered: a name there is a
    // speck at the district's scale. The first water lettering is drawing 2's.
    for (const drawing of DRAWINGS.filter((d) => d.id < 2)) assert.equal(layerNamed(`water-name-${drawing.id}`, theme), undefined, `${theme}: no river names at drawing ${drawing.id}`);
    for (const drawing of DRAWINGS.filter((d) => d.id >= 2)) {
      for (const kind of ['name', 'lake']) {
        const l = layerNamed(`water-${kind}-${drawing.id}`, theme);
        assert.ok(l, `${theme}: drawing ${drawing.id} letters ${kind}s`);
        assert.equal(l.type, 'symbol');
        assert.equal(l['source-layer'], kind === 'name' ? 'waterway' : 'water_name');
        assert.equal(l.layout['symbol-placement'], 'line', `${theme}: the name runs along the water`);
        assert.deepEqual(l.layout['text-field'], ['get', 'name']);
        assert.equal(l.layout['text-keep-upright'], true, `${theme}: a name is never set upside down`);
      }
    }
  }
});

test('the water names are set in the italic face the glyphs are drawn in', () => {
  assert.ok(STACKS['Overpass Italic'], 'scripts/glyphs.mjs draws Overpass Italic');
  for (const layer of waterLayers()) assert.deepEqual(layer.layout['text-font'], ['Overpass Italic']);
});

test('a river is kept by its class and its name; a lake only on a named, lasting centreline', () => {
  const river = layerNamed('water-name-2');
  assert.equal(keeps(river, 2, { class: 'river', name: 'South Platte River' }), true, 'a named river line');
  assert.equal(keeps(river, 2, { class: 'stream', name: 'Sanderson Gulch' }), false, 'the river layer draws only rivers');
  assert.equal(keeps(river, 2, { class: 'river' }), false, 'an unnamed line has nothing to letter');

  const lake = layerNamed('water-lake-2');
  assert.equal(keeps(lake, 2, { name: 'Cherry Creek Reservoir', intermittent: 0 }), true, 'a named lake centreline');
  assert.equal(keeps(lake, 1, { name: "Sloan's Lake", intermittent: 0 }), false, 'a point name is not set yet (see the decision note)');
  assert.equal(keeps(lake, 2, { name: 'Seasonal Pond', intermittent: 1 }), false, 'an intermittent body is skipped, as the basemap rule says');
  assert.equal(keeps(lake, 2, { intermittent: 0 }), false, 'an unnamed centreline');
});

test('the ground pack holds the river and lake names', async () => {
  const pack = await readPack();
  assert.ok(pack, 'basemap/ has a ground pack');
  assert.ok(pack.layers.waterway?.includes('name'), 'the waterway layer keeps names');
  assert.ok(pack.layers.water_name?.includes('name'), 'the water_name layer is in the pack, with names');
  // The data itself: read tiles until a named river and a named lake body are found (the
  // overview tiles hold both, so this stops early rather than walking the whole pack).
  let rivers = 0;
  let lakes = 0;
  for (const [, bytes] of pack.tiles()) {
    const tile = new VectorTile(new PbfReader(bytes));
    for (const [layerName, count] of [['waterway', (n) => (rivers += n)], ['water_name', (n) => (lakes += n)]]) {
      const layer = tile.layers[layerName];
      if (!layer) continue;
      count([...Array(layer.length)].filter((_, i) => layer.feature(i).properties.name).length);
    }
    if (rivers >= 5 && lakes >= 5) break;
  }
  assert.ok(rivers >= 5, `the pack names rivers (${rivers} found)`);
  assert.ok(lakes >= 5, `the pack names lakes (${lakes} found)`);
});

test('water names grow with the sheet and repeat farther apart', () => {
  for (let id = 2; id < 4; id++) {
    assert.ok(sample(WATER_SIZE, id + 0.5) >= sample(WATER_SIZE, id), `size at drawing ${id + 0.5} does not shrink`);
    assert.ok(sample(WATER_SPACING, id + 0.5) > sample(WATER_SPACING, id), `spacing at drawing ${id + 0.5} grows`);
  }
  assert.ok(WATER_LETTER_SPACING > 0, 'water letters are spread');
});

test('water names are quiet but readable on water, land and park', () => {
  for (const theme of ['light', 'dark']) {
    const c = PALETTES[theme];
    for (const ground of [c.water, c.ground, c.park]) {
      const ratio = contrast(c.waterName, ground);
      assert.ok(ratio >= 4.5, `${theme}: water name ${c.waterName} on ${ground} is ${ratio.toFixed(2)}:1, under 4.5:1`);
    }
  }
});
