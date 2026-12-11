import test from 'node:test';
import assert from 'node:assert/strict';
import { travelDirections } from '../scripts/lib/travel.mjs';

const at = (id) => ({ a: [-105, 40], b: [-104.99, 40], c: [-104.98, 40], d: [-104.98, 40.01], o: [-104.99, 40], n: [-104.99, 40.01], s: [-104.99, 39.99], e: [-104.98, 40], w: [-105, 40] })[id] ?? null;

test('a stop goes the way its trips go from the stop before to the stop after', () => {
  const out = travelDirections([['a', 'b', 'c'], ['a', 'b', 'c']], at);
  assert.equal(out.get('b'), 0); // east
  assert.equal(out.get('a'), 0);
  assert.equal(out.get('c'), 0);
});

test('north is up the screen: 270 degrees', () => {
  assert.equal(travelDirections([['c', 'd']], at).get('c'), 270);
});

test('a stop trips cross both ways has no direction', () => {
  const out = travelDirections([['a', 'b', 'c'], ['c', 'b', 'a']], at);
  assert.equal(out.has('b'), false);
});

test('a loop terminal, where trips leave a stop every which way, has none', () => {
  const out = travelDirections([['o', 'n'], ['o', 's'], ['o', 'e'], ['o', 'w']], at);
  assert.equal(out.has('o'), false);
});

test('a stop with no known position is skipped, not drawn wrong', () => {
  assert.equal(travelDirections([['a', 'lost', 'c']], at).has('lost'), false);
});
