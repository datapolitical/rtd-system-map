import test from 'node:test';
import assert from 'node:assert/strict';
import { stopBearing } from '../scripts/lib/stops.mjs';

const diag = [Math.SQRT1_2, Math.SQRT1_2]; // a street running south-east on screen

test('a stop whose trips go east on a street running south-east goes along the street', () => {
  assert.equal(stopBearing(diag, 0), 45);
  // the same street drawn the other way round gives the same way
  assert.equal(stopBearing([-diag[0], -diag[1]], 0), 45);
  assert.equal(stopBearing([-diag[0], -diag[1]], 180), 225);
});

test('a street across the way the buses go leaves their own direction', () => {
  assert.equal(stopBearing([0, 1], 0), 0);
});

test('no street, or no direction, is no arrow', () => {
  assert.equal(stopBearing(null, 90), null);
  assert.equal(stopBearing(diag, undefined), null);
  assert.equal(stopBearing(diag, null), null);
});
