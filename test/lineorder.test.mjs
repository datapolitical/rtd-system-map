import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUS_WEIGHTS, RAIL_WEIGHTS, improveOrders, scoreOrders } from '../scripts/lib/lineorder.mjs';

// Issue #16: LOOM's idea (Bast, Brosi & Storandt 2018), reimplemented as a
// deterministic hill-climb, not LOOM's GPL code or an ILP. The benchmark
// (#15) scored orderings with same-segment crossings x4, fork crossings x1
// and separations x3 for buses, and rail must stay 0 / 0 / 1.

test('the rule flag carries the benchmark weights: buses 4/1/3, rail 0/0/1', () => {
  assert.deepEqual(BUS_WEIGHTS, { same: 4, fork: 1, separation: 3 });
  assert.deepEqual(RAIL_WEIGHTS, { same: 0, fork: 0, separation: 1 });
});

test('score: a pair that flips order between two bundles of the same lines is a same-segment crossing', () => {
  const bundles = [
    { id: 'a', order: ['A', 'B', 'C'] },
    { id: 'b', order: ['A', 'C', 'B'] },
  ];
  const handovers = [{ a: 'a', b: 'b', lines: ['A', 'B', 'C'] }];
  const score = scoreOrders(bundles, handovers, BUS_WEIGHTS);
  assert.equal(score.same, 1, 'B and C swap sides along the shared stretch');
  assert.equal(score.fork, 0);
  // A-B and A-C each lose the adjacency they had on one side of the node.
  assert.equal(score.separation, 2);
  assert.equal(score.weighted, 1 * 4 + 2 * 3);
});

test('score: steady order between bundles scores nothing', () => {
  const bundles = [
    { id: 'a', order: ['A', 'B', 'C'] },
    { id: 'b', order: ['A', 'B', 'C'] },
  ];
  const score = scoreOrders(bundles, [{ a: 'a', b: 'b', lines: ['A', 'B', 'C'] }], BUS_WEIGHTS);
  assert.deepEqual({ same: score.same, fork: score.fork, separation: score.separation }, { same: 0, fork: 0, separation: 0 });
});

test('score: a line that leaves on the far side of the pack crosses the lines still running on (fork)', () => {
  // X leaves the trunk to the right, but sits left of B in the pack.
  const bundles = [
    { id: 'a', order: ['A', 'X', 'B'] },
    { id: 'b', order: ['A', 'B'] },
  ];
  const handovers = [{ a: 'a', b: 'b', lines: ['A', 'B'], exits: [{ line: 'X', side: 1 }] }];
  const score = scoreOrders(bundles, handovers, BUS_WEIGHTS);
  assert.equal(score.fork, 1, 'X crosses B to leave right');
  assert.equal(score.same, 0);
});

test('score: a turning line mid-pack breaks the periphery (no-stubs) condition', () => {
  const bundles = [{ id: 'a', order: ['A', 'X', 'B'], terminating: ['X'] }];
  const score = scoreOrders(bundles, [], BUS_WEIGHTS);
  assert.equal(score.periphery, 1, 'a line ending at this bundle must sit at its edge');
});

test('hill-climb puts a turning line on the outside of the pack (the Federal & Colfax shape)', () => {
  // Trunk pack A D B C northward. At the node D turns east (right) while
  // A, B, C run on. Today's per-pair order leaves D mid-pack: it crosses
  // B and C to leave, and A and B are separated by it.
  const bundles = [
    { id: 'trunk', order: ['A', 'D', 'B', 'C'], terminating: ['D'] },
    { id: 'north', order: ['A', 'B', 'C'] },
  ];
  const handovers = [{ a: 'trunk', b: 'north', lines: ['A', 'B', 'C'], exits: [{ line: 'D', side: 1 }] }];
  const before = scoreOrders(bundles, handovers, BUS_WEIGHTS);
  assert.ok(before.fork >= 2 && before.separation >= 1 && before.periphery === 1, JSON.stringify(before));
  const { orders, after, moves } = improveOrders(bundles, handovers, BUS_WEIGHTS);
  assert.ok(moves >= 1);
  assert.deepEqual(orders.get('trunk'), ['A', 'B', 'C', 'D'], 'D takes the outside, on the side it leaves toward');
  assert.equal(after.fork, 0);
  assert.equal(after.separation, 0);
  assert.equal(after.periphery, 0);
  assert.ok(after.weighted < before.weighted);
});

test('hill-climb never puts a terminating line mid-pack, however much a crossing would fall', () => {
  // A and B both end at this bundle (at its edges) and both leave to the
  // right at the far end, while C and D run on. Only one of A, B can sit
  // at the right-hand edge, so one of them must cross C and D to leave:
  // 2 fork crossings, periphery clean. Putting the other mid-pack
  // ([C, A, D, B]) would halve the crossings, and with periphery cheap
  // (1) against crossings (10) a weighted-only pass would take it.
  // No-stubs is a hard rule, so the crossing is left standing.
  const bundles = [
    { id: 'a', order: ['A', 'C', 'D', 'B'], terminating: ['A', 'B'] },
    { id: 'b', order: ['C', 'D'] },
  ];
  const handovers = [{ a: 'a', b: 'b', lines: ['C', 'D'], exits: [{ line: 'A', side: 1 }, { line: 'B', side: 1 }] }];
  const weights = { same: 10, fork: 10, separation: 1, periphery: 1 };
  const { orders, after } = improveOrders(bundles, handovers, weights);
  const order = orders.get('a');
  assert.ok(order[0] === 'A' || order.at(-1) === 'A', `A stays at an edge: ${order.join(' ')}`);
  assert.ok(order[0] === 'B' || order.at(-1) === 'B', `B stays at an edge: ${order.join(' ')}`);
  assert.equal(after.periphery, 0, 'no terminating line is stubbed mid-pack');
  assert.equal(after.fork, 2, 'the unavoidable crossing is left, not bought off with a stub');
});

test('rail weights 0/0/1: the pass must not buy a separation with a crossing', () => {
  // B and C flip between the bundles (one same-segment crossing) and two
  // pairs are separated. Separations could fall by flipping more pairs,
  // but rail crossings carry no weight here only because they must stay
  // at zero: making one worse is not an improvement.
  const bundles = [
    { id: 'a', order: ['A', 'B', 'C'] },
    { id: 'b', order: ['A', 'C', 'B'] },
  ];
  const handovers = [{ a: 'a', b: 'b', lines: ['A', 'B', 'C'] }];
  const before = scoreOrders(bundles, handovers, RAIL_WEIGHTS);
  const { orders, after } = improveOrders(bundles, handovers, RAIL_WEIGHTS);
  assert.ok(after.same <= before.same, `same-segment crossings ${before.same} -> ${after.same}`);
  assert.ok(after.fork <= before.fork);
  assert.ok(after.weighted <= before.weighted);
  // The one clean fix aligns the first bundle with the second; every
  // cheaper-looking shuffle that raises the crossing count is refused.
  assert.deepEqual(orders.get('a'), ['A', 'C', 'B']);
  assert.deepEqual(orders.get('b'), ['A', 'C', 'B']);
});

test('the pass is deterministic: the same graph gives the same orders twice', () => {
  const bundles = [
    { id: 'trunk', order: ['A', 'D', 'B', 'C'], terminating: ['D'] },
    { id: 'north', order: ['A', 'B', 'C'] },
  ];
  const handovers = [{ a: 'trunk', b: 'north', lines: ['A', 'B', 'C'], exits: [{ line: 'D', side: 1 }] }];
  const one = improveOrders(bundles, handovers, BUS_WEIGHTS).orders;
  const two = improveOrders(bundles, handovers, BUS_WEIGHTS).orders;
  assert.deepEqual([...one.entries()], [...two.entries()]);
  assert.deepEqual(bundles[0].order, ['A', 'D', 'B', 'C'], 'the input orders are not mutated');
});

test('sense -1: comparing against a bundle drawn the other way round does not invent a crossing', () => {
  // The second bundle points back the way the first came, so its order
  // reads reversed along the lines' run. The same sides along the lines
  // are a steady order, not three crossings.
  const bundles = [
    { id: 'a', order: ['A', 'B', 'C'] },
    { id: 'b', order: ['C', 'B', 'A'] },
  ];
  const score = scoreOrders(bundles, [{ a: 'a', b: 'b', sense: -1, lines: ['A', 'B', 'C'] }], BUS_WEIGHTS);
  assert.equal(score.same, 0);
  assert.equal(score.separation, 0);
});
