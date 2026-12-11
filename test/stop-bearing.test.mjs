import test from 'node:test';
import assert from 'node:assert/strict';
import { stopBearing } from '../scripts/lib/stops.mjs';

test('with no street, the compass point stands', () => {
  assert.equal(stopBearing(null, 'Eastbound'), 0);
  assert.equal(stopBearing(null, 'Southbound'), 90);
  assert.equal(stopBearing(null, 'Westbound'), 180);
  assert.equal(stopBearing(null, 'Northbound'), 270);
  assert.equal(stopBearing(null, 'Southeast-bound'), 45);
});

test('an eastbound stop on a street running south-east goes along the street, south-east', () => {
  const t = [Math.SQRT1_2, Math.SQRT1_2];
  assert.equal(stopBearing(t, 'Eastbound'), 45);
  // the same street drawn the other way round still gives the bus's way
  assert.equal(stopBearing([-t[0], -t[1]], 'Eastbound'), 45);
  assert.equal(stopBearing([-t[0], -t[1]], 'Westbound'), 225);
});

test('a street across the heading leaves the compass point', () => {
  assert.equal(stopBearing([0, 1], 'Eastbound'), 0);
});

test('no heading, no bearing', () => {
  assert.equal(stopBearing([1, 0], ''), null);
  assert.equal(stopBearing([1, 0], null), null);
});
