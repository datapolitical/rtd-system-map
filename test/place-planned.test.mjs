// #331 stage 2 (qa/331-place-names/REPORT.md; qa/331-planned-places/REPORT.md):
// the renderer consumes the basenames plan's baked non-centre side. A place
// whose ground tile carries a baked side other than `center` stands at that
// one planned side (`place-<n>-planned`, text-anchor from the baked side —
// the hall-anchor pattern of #762, pushed immediately before the fallback
// `place-<n>` in every drawing so smoothLayer's by-index matching holds).
// Places with no baked side, or the baked `center` every planned place
// carries, keep the fallback exactly: variable anchors on the whole-district
// and area drawings, centred closer in. Stage 3: a moved centre is emitted by the bake as the
// geometry (place_moved, place_lon/place_lat) and consumed here. BAKED_PLACE_FIELDS declares the
// bake-supplied fields the committed pack can never hold.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { featureFilter } from '@maplibre/maplibre-gl-style-spec';
import { sheetStyle } from '../public/js/sheets/style.js';
import { BAKED_PLACE_FIELDS, groundNeeds } from '../scripts/lib/basemap.mjs';
import { belowLabels } from '../public/js/live-alerts.js';

const layersFor = (theme) => sheetStyle(theme, [], [], { continuous: true, routeLines: true }).layers;
const matches = (layer, zoom, properties) => featureFilter(layer.filter, layer.id).filter({ zoom }, { properties });
const placeLayers = (theme) => layersFor(theme).filter((l) => /^place-/.test(l.id));

test('every drawing has a planned place layer immediately before its fallback', () => {
  for (const theme of ['light', 'dark']) {
    const layers = layersFor(theme);
    const fallbacks = layers.filter((l) => /^place-[\d.]+$/.test(l.id));
    assert.ok(fallbacks.length >= 8, `${theme}: the continuous drawings each letter places`);
    for (const fb of fallbacks) {
      const plannedId = `${fb.id}-planned`;
      const at = layers.findIndex((l) => l.id === plannedId);
      assert.ok(at >= 0, `${theme}: ${plannedId} exists`);
      assert.equal(layers[at + 1].id, fb.id, `${theme}: ${plannedId} sits immediately before ${fb.id} in every drawing`);
      const planned = layers[at];
      assert.equal(planned['source-layer'], 'place');
      assert.deepEqual(planned.layout['text-anchor'], ['get', 'side'], `${theme}: ${plannedId} stands at the baked side`);
      assert.equal(planned.layout['text-variable-anchor'], undefined, `${theme}: ${plannedId} never re-decides the side`);
      assert.ok(planned.layout['text-radial-offset'] > 0, `${theme}: ${plannedId} gap matches a variable-anchor side`);
      assert.deepEqual(planned.paint, fb.paint, `${theme}: planned and fallback paint places alike`);
    }
  }
});

test('planned and fallback filters are disjoint and together cover today\'s places', () => {
  const layers = layersFor('light');
  const fb = layers.find((l) => l.id === 'place-0');
  const planned = layers.find((l) => l.id === 'place-0-planned');
  const town = { class: 'town', name: 'Parker', rank: 11 };
  const cases = [
    [{}, false, true, 'no baked side (an unbaked tile) keeps the fallback'],
    [{ side: 'center' }, false, true, 'a centred planned place keeps the fallback exactly'],
    [{ side: 'bottom-left' }, true, false, 'a planned side stands at that side, once'],
    [{ side: 'center', place_moved: true, place_lon: -104.9, place_lat: 39.7 }, true, false, 'a moved centre stands on its emitted planned point (place_lon/place_lat), once'],
    [{ side: 'center', place_lon: -104.9, place_lat: 39.7 }, false, true, 'place_lon/lat without the moved flag is not consumed (fallback keeps the original point)'],
    [{ side: 'top' }, true, false, 'a planned side stands at that side, once'],
  ];
  for (const [extra, inPlanned, inFallback, why] of cases) {
    const feature = { properties: { ...town, ...extra } };
    assert.equal(matches(planned, 8.75, feature.properties), inPlanned, why);
    assert.equal(matches(fb, 8.75, feature.properties), inFallback, why);
  }
  // A city on a closer drawing is centred today; a planned side there too.
  const closePlanned = layers.find((l) => l.id === 'place-2-planned');
  const close = layers.find((l) => l.id === 'place-2');
  const city = { properties: { class: 'city', name: 'Parker', rank: 11, side: 'bottom' } };
  assert.equal(matches(closePlanned, 12, city.properties), true);
  assert.equal(matches(close, 12, city.properties), false);
});

test('alert marks stay under planned names, one copy per drawing band', () => {
  // belowLabels without drawing metadata (its fallback path): the planned and
  // fallback place layers share a band, so anchoring on both would stack two
  // mark copies in one band, the second above the planned name.
  const base = [
    { id: 'place-1-planned', type: 'symbol', minzoom: 10, maxzoom: 11 },
    { id: 'place-1', type: 'symbol', minzoom: 10, maxzoom: 11 },
    { id: 'place-2-planned', type: 'symbol', minzoom: 12, maxzoom: 13 },
    { id: 'place-2', type: 'symbol', minzoom: 12, maxzoom: 13 },
  ];
  const out = belowLabels(base, { id: 'live-alert-marks', type: 'symbol' });
  assert.deepEqual(out.map((o) => o.before), ['place-1-planned', 'place-2-planned']);
});

test('the pack owes only the fields the planet tiles hold; the bake supplies the rest', () => {
  assert.deepEqual(BAKED_PLACE_FIELDS, ['side', 'place_lon', 'place_lat', 'place_moved']);
  const needs = groundNeeds();
  for (const f of BAKED_PLACE_FIELDS) {
    assert.ok(!needs.place?.includes(f), `basemap/ never holds ${f}: bakePlaces writes it at unpack (scripts/tiles.mjs)`);
  }
  // The style still reads the place fields the pack does hold.
  assert.deepEqual([...needs.place].sort(), ['class', 'name', 'rank']);
});
