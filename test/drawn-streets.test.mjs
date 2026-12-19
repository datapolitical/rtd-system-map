// Street alignment (qa/drawn/streets.mjs): a route on a street is clean, a
// route that leaves the street grid for several vertices is a fault, and a
// train in its own corridor is not judged.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { consistentStreetFaults, nearBox, nearCells, streetFaults } from '../qa/drawn/streets.mjs';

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


const zroad = (route, points) => ({ layer: 'street-strand-1', route, parts: [points] });
const zstreet = (y) => ({ parts: [[[0, y], [390, y]]] });
// The same excursion, doubled from z16 to z17: near, 2 far vertices, near.
const excursion = (route, y) => zroad(route, [[10, y], [60, y + 100], [100, y + 100], [140, y], [200, y]]);
const district = (a, b) => [
  { z: 16, frame: { lines: [a], basemap: { streets: [zstreet(100)] } } },
  { z: 17, frame: { lines: [b], basemap: { streets: [zstreet(200)] } } },
];

test('the district street pass reports a bounded excursion off every street at both z16 and z17', () => {
  const layers = district(excursion('15', 100), excursion('15', 200));
  const low = streetFaults(layers[0].frame, { minRun: 1, bounded: true });
  const high = streetFaults(layers[1].frame, { minRun: 1, bounded: true });
  assert.equal(low.length, 1, 'z16 excursion');
  assert.equal(high.length, 1, 'z17 excursion');
  const f = consistentStreetFaults(layers);
  assert.equal(f.length, 1);
  assert.equal(f[0].zoom, 17);
  assert.equal(f[0].route, '15');
});

test('the district street pass leaves out a vertex only just over the px rule at z17', () => {
  // On the street at z16; 20 px off at z17: one zoom is not enough.
  assert.deepEqual(consistentStreetFaults(district(zroad('15', [[10, 100], [100, 100], [200, 100]]), excursion('15', 200))), []);
});

test('the district street pass does not pair one route with another', () => {
  assert.deepEqual(consistentStreetFaults(district(excursion('15', 100), excursion('16', 200))), []);
});

test('the district street pass reports nothing for a line on its street at both zooms', () => {
  assert.deepEqual(consistentStreetFaults(district(zroad('15', [[10, 100], [100, 100], [200, 100]]), zroad('15', [[20, 200], [200, 200], [400, 200]]))), []);
});


test('a street just across a cell edge is kept for the vertex beside it', () => {
  // 64 px cells: the vertex at x=60 is in cell 0; the street from x=70 to
  // x=100 is in cell 1, ten px away. The vertex's own cell alone dropped it,
  // and the vertex then read as off every street.
  const near = nearCells([[[60, 10]]]);
  assert.equal(nearBox(near, 64, [70, 0, 100, 20]), true);
  assert.equal(nearBox(near, 64, [300, 0, 350, 20]), false, 'a street far away is not kept');
});

test('one vertex drawn on several layers of a route is one fault', () => {
  const a = { layer: 'street-strand-1', route: '15', parts: [[[10, 102], [100, 200], [200, 200]]] };
  const b = { layer: 'street-strand-2', route: '15', parts: [[[10, 102], [100, 200], [200, 200]]] };
  const faults = streetFaults({ lines: [a, b], basemap: { streets: [street] } });
  assert.equal(faults.length, 1);
});
