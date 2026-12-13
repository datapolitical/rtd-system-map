import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canonicalHeading, checkHeading, summarizeHeadings } from '../qa/go-heading.mjs';
import { bubbleData, restVehicles } from '../public/js/go.js';

test('omitted bearing is not north; known 0 is north (#494)', () => {
  assert.deepEqual(canonicalHeading({}), { known: false, bearing: null });
  assert.deepEqual(canonicalHeading({ bearing: null }), { known: false, bearing: null });
  assert.deepEqual(canonicalHeading({ bearing: 0 }), { known: true, bearing: 0 });
  assert.deepEqual(canonicalHeading({ bearing: 90 }), { known: true, bearing: 90 });
  assert.deepEqual(summarizeHeadings([{}, { bearing: 0 }, { bearing: 90 }]), { knownNorth: 1, knownNonzero: 1, omitted: 1 });
});

test('secondary markers intentionally omit pointer and pass QA as omitted, not north', () => {
  const rest = restVehicles({ vehicles: [{ id: 'a', route: '10', at: [0, 0], bearing: 180 }], taken: new Set() });
  const props = bubbleData(rest).features[0].properties;
  assert.equal('bearing' in props, false);
  assert.equal(checkHeading(props, 180, { rest: true }).ok, true);
  assert.equal(checkHeading(props, 180, { rest: true }).reason, 'omitted-secondary-expected');
});

test('known 0 and nonzero pass when matching Live; wrong known heading still fails', () => {
  assert.equal(checkHeading({ bearing: 0 }, 0).ok, true);
  assert.equal(checkHeading({ bearing: 90 }, 90).ok, true);
  const wrong = checkHeading({ bearing: 0 }, 90);
  assert.equal(wrong.ok, false); assert.equal(wrong.reason, 'known-mismatch');
  assert.equal(checkHeading({ bearing: 90 }, 0).ok, false);
  // Primary with omitted bearing while Live knows heading must fail (not silently north/pass)
  assert.equal(checkHeading({}, 90).ok, false);
  assert.equal(checkHeading({}, null).ok, true);
  // Known heading where Live unknown fails rather than inventing truth
  assert.equal(checkHeading({ bearing: 0 }, null).ok, false);
});
