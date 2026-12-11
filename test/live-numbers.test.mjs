import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseSide, numberBox, labelLayerIds, placeNumbers } from '../public/js/live-numbers.js';

const geometry = { radius: 6 };
const overlaps = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

test('a number sits below its own pin when nothing is there, touching the pin', () => {
  assert.equal(chooseSide(100, 100, '83D', () => false, geometry), 'b');
  const box = numberBox('b', 100, 100, '83D', geometry);
  assert.ok(box[1] - 100 <= geometry.radius + 3, 'close to the pin');
  assert.ok(box[0] < 100 && box[2] > 100, 'centred on the pin');
});

test('a number moves to a free side of its pin rather than cover a label', () => {
  const label = [80, 105, 130, 125]; // a place name just below the pin
  const hits = (b) => overlaps(b, label);
  const side = chooseSide(100, 100, '83D', hits, geometry);
  assert.notEqual(side, 'b');
  assert.equal(hits(numberBox(side, 100, 100, '83D', geometry)), false);
});

test('a pin ringed by labels shows no number rather than a number on a name', () => {
  assert.equal(chooseSide(100, 100, '83D', () => true, geometry), 'x');
});

test('label layers exclude Live, the invisible keep-off layers and hidden layers', () => {
  const ids = labelLayerIds({ layers: [
    { id: 'name', type: 'symbol', layout: { 'text-field': 'x' } },
    { id: 'station', type: 'symbol', layout: { 'icon-image': 'm' } },
    { id: 'keep-off', type: 'symbol', layout: { 'text-field': 'o' }, paint: { 'text-opacity': 0 } },
    { id: 'live-bus-numbers', type: 'symbol', layout: { 'text-field': 'x' } },
    { id: 'line', type: 'line' },
    { id: 'off', type: 'symbol', layout: { 'text-field': 'x', visibility: 'none' } },
  ] });
  assert.deepEqual(ids, ['name', 'station']);
});

test('placeNumbers sets each in-view bus side from the map and skips off-screen ones', () => {
  const features = [
    { properties: { mode: 'bus', route: '83D' }, geometry: { coordinates: [1, 1] } },
    { properties: { mode: 'bus', route: '15' }, geometry: { coordinates: [9, 9] } },
    { properties: { mode: 'rail', route: 'A' }, geometry: { coordinates: [1, 1] } },
  ];
  const map = {
    getStyle: () => ({ layers: [{ id: 'name', type: 'symbol', layout: { 'text-field': 'x' } }] }),
    getCanvas: () => ({ clientWidth: 390, clientHeight: 844 }),
    project: ([x]) => ({ x: x === 1 ? 100 : 5000, y: 100 }),
    queryRenderedFeatures: ([a, b]) => (b[1] > 110 && a[1] < 130 && a[0] < 140 && b[0] > 60 ? [{}] : []),
  };
  assert.equal(placeNumbers(map, features, 6), 1);
  assert.notEqual(features[0].properties.side, 'b');
  assert.equal(features[1].properties.side, undefined);
  assert.equal(features[2].properties.side, undefined);
});

test('numbers keep off other pins and off each other', () => {
  const features = [
    { properties: { mode: 'bus', route: '15' }, geometry: { coordinates: [1, 1] } },
    { properties: { mode: 'bus', route: '15' }, geometry: { coordinates: [2, 1] } },
  ];
  // two pins 16 px apart: each number must clear the other pin and the other number
  const map = {
    getStyle: () => ({ layers: [] }),
    getCanvas: () => ({ clientWidth: 390, clientHeight: 844 }),
    project: ([x]) => ({ x: 100 + (x - 1) * 16, y: 100 }),
    queryRenderedFeatures: () => [],
  };
  placeNumbers(map, features, 6);
  const [a, b] = features.map((f) => numberBox(f.properties.side, 100 + (f === features[1] ? 16 : 0), 100, '15', { radius: 6 }));
  assert.equal(overlaps(a, b), false);
  assert.ok(features.every((f) => f.properties.side !== 'x'));
});

test('a bus ringed by neighbouring pins still gets a number; one boxed in by labels does not', () => {
  const ring = [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12], [9, 9], [-9, -9], [9, -9], [-9, 9], [22, 0], [-22, 0], [0, 22], [0, -22]];
  const features = ring.map(([dx, dy]) => ({ properties: { mode: 'bus', route: '15' }, geometry: { coordinates: [dx, dy] } }));
  const map = (hits) => ({
    getStyle: () => ({ layers: [{ id: 'name', type: 'symbol', layout: { 'text-field': 'x' } }] }),
    getCanvas: () => ({ clientWidth: 390, clientHeight: 844 }),
    project: ([x, y]) => ({ x: 200 + x, y: 200 + y }),
    queryRenderedFeatures: hits,
  });
  placeNumbers(map(() => []), features, 6);
  assert.notEqual(features[0].properties.side, 'x');
  const boxed = ring.map(([dx, dy]) => ({ properties: { mode: 'bus', route: '15' }, geometry: { coordinates: [dx, dy] } }));
  placeNumbers(map(() => [{}]), boxed, 6);
  assert.equal(boxed[0].properties.side, 'x');
});
