import test from 'node:test';
import assert from 'node:assert/strict';
import { parityWithinNoise } from '../qa/live-parity.mjs';

test('parity noise floor admits only the documented antialiasing case', () => {
  assert.equal(parityWithinNoise({ differingPixels: 0 }), true);
  // Job 83, phone-dark z9: 1 of 263,310 pixels, 3 levels, attribution strip.
  assert.equal(parityWithinNoise({ differingPixels: 1, maxLevelDelta: 3 }), true);
  assert.equal(parityWithinNoise({ differingPixels: 1, maxLevelDelta: 4 }), false);
  assert.equal(parityWithinNoise({ differingPixels: 2, maxLevelDelta: 3 }), false);
  assert.equal(parityWithinNoise({ differingPixels: 1 }), false, 'magnitude must be reported');
});
