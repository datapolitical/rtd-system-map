// #251: a picked route's two ends are named on the map.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NEAR_END_METRES, NEAR_END_PX, nearStationNames, routeEndFeatures, routeEnd, routeEndRoom, withoutStationEnds } from '../public/js/sheets/route-ends.js';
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
    assert.deepEqual(layer.layout['text-anchor'], ['coalesce', ['get', 'side'], 'top'], 'it sits on the side the lettering plan chose (#331)');
    assert.ok(!('text-variable-anchor' in layer.layout), 'the page does not pick the side itself');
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

test('a station name near an end drops that end; both the metre and the pixel rule must hold (#331)', () => {
  const project = ([x, y]) => [x, y];
  const ends = routeEndFeatures({ goes: [
    { name: 'Union Station', at: [0, 0] },
    { name: 'Colfax Station', at: [100, 0] },
  ] }).features;
  const station = (text, x) => ({ properties: { text }, geometry: { coordinates: [x, 0] } });
  // z16: Union's station is 44 px (~81 m) away, Colfax's 363 px (~667 m).
  assert.deepEqual(nearStationNames(ends, [station('Union Station', 44), station('Colfax', 463)], project, 1.8364),
    ['Union Station']);
  // The metre rule alone would keep z12's 10 px (~294 m): that is not a crowded label.
  assert.deepEqual(nearStationNames(ends, [station('Union Station', 10)], project, 29.38), []);
  // The pixel rule alone would drop 61 px at z16 (~112 m) if it were the only test.
  assert.deepEqual(nearStationNames(ends, [station('Union Station', 61)], project, 1.8364), []);
  assert.equal(NEAR_END_METRES, 150);
  assert.ok(NEAR_END_PX >= 44, 'the pixel radius must cover Union\'s 44 px station name');
});

test('an end a drawn station already names is dropped; other ends keep their label (#331)', () => {
  const ends = routeEndFeatures({ goes: [
    { name: 'Union Station', at: [-105.000558, 39.753394] },
    { name: 'Colfax Station', at: [-104.82309, 39.740066] },
    { name: 'Downtown Boulder', at: [-105.27, 40.02] },
  ] }).features;
  assert.deepEqual(withoutStationEnds(ends, ['Union Station']).map((f) => f.properties.name),
    ['Colfax Station', 'Downtown Boulder']);
  assert.deepEqual(withoutStationEnds(ends, ['Union Station', 'Colfax Station']).map((f) => f.properties.name),
    ['Downtown Boulder']);
  assert.equal(withoutStationEnds(ends, []).length, 3);
  assert.equal(withoutStationEnds(ends, ['Aurora Metro Center']).length, 3);
});
