// Street alignment (qa/drawn/streets.mjs): a route on a street is clean, a
// route that leaves the street grid for several vertices is a fault, and a
// train in its own corridor is not judged.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { consistentStreetFaults, streetFaults } from '../qa/drawn/streets.mjs';

const street = { parts: [[[0, 100], [390, 100]]] };
const frame = (line) => ({ lines: [line], basemap: { streets: [street] } });

test('a route on a street is not a fault', () => {
  const line = { layer: 'street-strand-1', route: '15', parts: [[[10, 102], [200, 102], [380, 102]]] };
  assert.deepEqual(streetFaults(frame(line)), []);
});

test('a route that leaves the street grid is a fault', () => {
  const line = { layer: 'street-strand-1', route: '15', parts: [[[10, 102], [100, 200], [200, 200], [300, 200]]] };
  const faults = streetFaults(frame(line));
  assert.equal(faults.length, 1);
  assert.equal(faults[0].kind, 'off-street');
  assert.equal(faults[0].route, '15');
});

test('one stray vertex is not a fault', () => {
  const line = { layer: 'street-strand-1', route: '15', parts: [[[10, 102], [200, 102], [380, 102], [380, 400]]] };
  assert.deepEqual(streetFaults(frame(line)), []);
});

test('a train in its own corridor is not judged', () => {
  const line = { layer: 'rail', route: 'A', parts: [[[10, 300], [100, 300], [200, 300]]] };
  assert.deepEqual(streetFaults(frame(line)), []);
});


const zroad = (route, y) => ({ layer: 'street-strand-1', route, parts: [[[10, y], [100, y], [200, y]]] });
const zstreet = (y) => ({ parts: [[[0, y], [390, y]]] });
const district = (route16, y16, route17, y17) => [
  { z: 16, frame: { lines: [zroad(route16, y16)], basemap: { streets: [zstreet(100)] } } },
  { z: 17, frame: { lines: [zroad(route17, y17)], basemap: { streets: [zstreet(200)] } } },
];

test('the district street pass reports a route vertex off every street at both z16 and z17', () => {
  const f = consistentStreetFaults(district('15', 200, '15', 400));
  assert.equal(f.length, 1);
  assert.equal(f[0].zoom, 17);
  assert.equal(f[0].route, '15');
});

test('the district street pass may report one vertex when it is off at both zooms', () => {
  const layers = [
    { z: 16, frame: { lines: [{ layer: 'street-strand-1', route: '15', parts: [[[10, 100], [100, 200], [200, 100]]] }], basemap: { streets: [zstreet(100)] } } },
    { z: 17, frame: { lines: [{ layer: 'street-strand-1', route: '15', parts: [[[20, 200], [200, 400], [400, 200]]] }], basemap: { streets: [zstreet(200)] } } },
  ];
  assert.equal(streetFaults(layers[0].frame).length, 0);
  const f = consistentStreetFaults(layers);
  assert.equal(f.length, 1);
  assert.equal(f[0].zoom, 17);
});

test('the district street pass leaves out a vertex only just over the px rule at z17', () => {
  // 10 px off at z16 (under 12) and 20 at z17: the same marginal ground offset.
  assert.deepEqual(consistentStreetFaults(district('15', 110, '15', 220)), []);
});

test('the district street pass does not pair one route with another', () => {
  assert.deepEqual(consistentStreetFaults(district('15', 200, '16', 400)), []);
});

test('the district street pass reports nothing for a line on its street at both zooms', () => {
  assert.deepEqual(consistentStreetFaults(district('15', 100, '15', 200)), []);
});
