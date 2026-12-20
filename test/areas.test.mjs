// Search's area names (#1007) are built from the base map's own districts and
// the landmarks RTD names, never from a hardcoded RTD place list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { areasFrom } from '../scripts/lib/areas.mjs';

const place = (name, cls, at) => ({ name, cls, at });
const landmark = (name) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { name } });

test('directional districts sharing a landmark name become that area with its city (#1007)', () => {
  const names = [
    place('Denver', 'city', [-104.9903, 39.7392]),
    place('Upper Downtown', 'neighbourhood', [-104.9923, 39.7471]),
    place('Lower Downtown', 'neighbourhood', [-105.0035, 39.7439]),
    place('South Park Hill', 'neighbourhood', [-104.922, 39.745]),
    place('North Park Hill', 'neighbourhood', [-104.922, 39.756]),
  ];
  const features = areasFrom(names, [landmark('Downtown Aquarium')]);
  assert.equal(features.length, 1);
  const [f] = features;
  assert.equal(f.properties.name, 'Downtown Denver');
  assert.equal(f.properties.city, 'Denver');
  assert.equal(f.properties.area, true);
  assert.deepEqual(f.properties.aliases, ['Downtown', 'Upper Downtown', 'Lower Downtown']);
  assert.equal(f.geometry.coordinates[0].toFixed(4), '-104.9979');
  assert.equal(f.geometry.coordinates[1].toFixed(4), '39.7455');
});

test('the city and shared word come from the data, not a fixed list (#1007)', () => {
  const names = [
    place('Springfield', 'city', [-89.65, 39.78]),
    place('North Downtown', 'neighbourhood', [-89.65, 39.79]),
    place('South Downtown', 'neighbourhood', [-89.66, 39.77]),
  ];
  const [f] = areasFrom(names, [landmark('Downtown Theatre')]);
  assert.equal(f.properties.name, 'Downtown Springfield');
  assert.deepEqual(f.properties.aliases, ['Downtown', 'North Downtown', 'South Downtown']);
});

test('a shared district word with no landmark of that name is not made an area (#1007)', () => {
  const names = [
    place('Denver', 'city', [-104.9903, 39.7392]),
    place('North Highland', 'neighbourhood', [-105.01, 39.766]),
    place('South Highland', 'neighbourhood', [-105.01, 39.75]),
  ];
  assert.deepEqual(areasFrom(names, [landmark('Downtown Aquarium')]), []);
});
