// #251: a picked route's two ends are named on the map.
import test from 'node:test';
import assert from 'node:assert/strict';
import { routeEndFeatures, routeEnd, routeEndRoom, withoutStationEnds } from '../public/js/sheets/route-ends.js';
import { routeEndLayers, PALETTES } from '../public/js/sheets/style.js';

test('a route\'s directory entry gives one end label at each end, in RTD\'s own name', () => {
  const ends = routeEndFeatures({ goes: [
    { name: 'Union Station', at: [-105.000558, 39.753394] },
    { name: 'Colfax Station', at: [-104.82309, 39.740066] },
  ] });
  assert.deepEqual(ends, { type: 'FeatureCollection', features: [
    { type: 'Feature', properties: { kind: 'end', name: 'Union Station' }, geometry: { type: 'Point', coordinates: [-105.000558, 39.753394] } },
    { type: 'Feature', properties: { kind: 'end', name: 'Colfax Station' }, geometry: { type: 'Point', coordinates: [-104.82309, 39.740066] } },
  ] });
  assert.equal(routeEnd('Aurora Metro Center Station'), 'Aurora Metro Center');
  assert.equal(routeEnd('Union Station'), 'Union Station', 'the hub keeps its whole name');
});

test('ends without a place or a name are left out, and a loop\'s one end is one label', () => {
  assert.deepEqual(routeEndFeatures({ goes: [{ name: 'Union Station', at: [-105, 39] }, { name: 'Downtown Boulder', at: null }] }).features.length, 1);
  assert.deepEqual(routeEndFeatures({ goes: [{ name: '', at: [-105, 39] }, { name: 'End', at: [NaN, 39] }] }).features, []);
  assert.deepEqual(routeEndFeatures(null), { type: 'FeatureCollection', features: [] });
  const loop = routeEndFeatures({ goes: [{ name: 'Downtown Boulder', at: [-105.27, 40.02] }] });
  assert.equal(loop.features.length, 1);
});

test('the end labels claim their space in both themes, over the map\'s other names', () => {
  for (const theme of ['light', 'dark']) {
    const [layer] = routeEndLayers(PALETTES[theme]);
    assert.equal(layer.id, 'route-ends');
    assert.equal(layer.type, 'symbol');
    assert.equal(layer.source, 'route-ends');
    assert.deepEqual(layer.filter, ['==', ['get', 'kind'], 'end']);
    assert.deepEqual(layer.layout['text-field'], ['get', 'name']);
    assert.equal(layer.layout['text-overlap'], 'cooperative', 'it claims space, so a name beneath gives way');
    assert.ok(layer.layout['text-variable-anchor'].length > 1, 'it sits where there is room around the end');
    assert.ok(!layer.layout['text-variable-anchor'].includes('center'), 'not over the line\'s own end');
    assert.equal(layer.paint['text-color'], PALETTES[theme].name);
    assert.equal(layer.paint['text-halo-color'], PALETTES[theme].ground);
  }
});

test('the fit leaves room for the longest end label, and none for a route with no ends', () => {
  assert.equal(routeEndRoom(null), 16);
  assert.equal(routeEndRoom({ goes: [{ name: '', at: [-105, 39] }] }), 16);
  const short = routeEndRoom({ goes: [{ name: 'Colfax Station', at: [-105, 39] }] });
  const long = routeEndRoom({ goes: [{ name: 'Aurora Metro Center Station', at: [-105, 39] }] });
  assert.ok(short > 50 && short < long, 'a label is measured by its name');
  assert.ok(long <= 126, 'a wrapped label needs at most its 9em width and gap');
  assert.equal(routeEndRoom({ goes: [{ name: 'Union Station', at: [-105, 39] }, { name: 'Colfax Station', at: [-104, 39] }] }), 108);
});

test('an end a drawn station already names is dropped; other ends keep their label (#331)', () => {
  const ends = routeEndFeatures({ goes: [
    { name: 'Union Station', at: [-105.000558, 39.753394] },
    { name: 'Colfax Station', at: [-104.82309, 39.740066] },
    { name: 'Downtown Boulder', at: [-105.27, 40.02] },
  ] }).features;
  // Union: the station name in the drawing already says it; the concourse copy would repeat it.
  assert.deepEqual(withoutStationEnds(ends, ['Union Station']).map((f) => f.properties.name),
    ['Colfax Station', 'Downtown Boulder']);
  // Colfax: end and station name meet on the shortened card form.
  assert.deepEqual(withoutStationEnds(ends, ['Union Station', 'Colfax Station']).map((f) => f.properties.name),
    ['Downtown Boulder']);
  // No drawn station names (or none matching): every end keeps its label.
  assert.equal(withoutStationEnds(ends, []).length, 3);
  assert.equal(withoutStationEnds(ends, ['Aurora Metro Center']).length, 3);
});
