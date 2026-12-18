// Mark faults (qa/drawn/marks.mjs): planted duplicates, a stray stop and a
// translucent fill, on synthetic frames — no browser, no data.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { markFaults } from '../qa/drawn/marks.mjs';

const stop = (id, at, lines, name = `Stop ${id}`) => ({ layer: 'stops', at, properties: { id, name, lines } });
const station = (id, at, layer = 'stations', index = 0) => ({ layer, source: 'stations', index, at, properties: { id } });

test('one station mark is not a fault', () => {
  const frame = { marks: [station(1, [100, 100])], lines: [], areas: [] };
  assert.deepEqual(markFaults(frame), []);
});

test('two station marks for one station are a fault', () => {
  const frame = { marks: [station(1, [100, 100]), station(1, [101, 100])], lines: [], areas: [] };
  const faults = markFaults(frame);
  assert.equal(faults.filter((f) => f.kind === 'duplicate').length, 1);
});

test('a station drawn a second time 15 m away is a fault at z16/z17, where it is >3 px', () => {
  // 15 m is 16.3 px at z16 and 32.7 at z17; the plant copies the feature, so
  // the two marks share an id but come from different source features.
  for (const px of [16.3, 32.7]) {
    const frame = { marks: [station(1, [100, 100]), station(1, [100 + px, 100], 'stations-dot', 1)], lines: [], areas: [] };
    const faults = markFaults(frame);
    assert.equal(faults.filter((f) => f.kind === 'duplicate').length, 1, `at ${px} px`);
    assert.match(faults[0].msg, /from two source features/);
  }
});

test('one station feature drawn by two layers is not a duplicate', () => {
  // Same source feature index: the layers are two styles of one station, not
  // a second copy of it, however far apart the two boxes land.
  const frame = { marks: [station(1, [100, 100], 'stations-dot', 3), station(1, [120, 100], 'stations-hub', 3)], lines: [], areas: [] };
  assert.deepEqual(markFaults(frame).filter((f) => f.kind === 'duplicate'), []);
});

test('two stations with different ids are never duplicates', () => {
  const frame = { marks: [station(1, [100, 100], 'stations', 0), station(2, [100, 100], 'stations', 1)], lines: [], areas: [] };
  assert.deepEqual(markFaults(frame).filter((f) => f.kind === 'duplicate'), []);
});

test('a stop far from every line of its route is a fault', () => {
  const line = { layer: 'street', route: '15', parts: [[[0, 300], [390, 300]]] };
  const frame = { marks: [stop(7, [100, 100], '15')], lines: [line], areas: [] };
  const faults = markFaults(frame);
  assert.equal(faults.filter((f) => f.kind === 'stray-stop').length, 1);
  assert.match(faults[0].msg, /px from every line it rides/);
});

test('a stop at the curb of its line is not a fault', () => {
  const line = { layer: 'street', route: '15', parts: [[[0, 300], [390, 300]]] };
  const frame = { marks: [stop(7, [100, 290], '15')], lines: [line], areas: [] };
  assert.deepEqual(markFaults(frame), []);
});

test('a stop whose route is not drawn is not judged', () => {
  const frame = { marks: [stop(7, [100, 100], '99')], lines: [], areas: [] };
  assert.deepEqual(markFaults(frame), []);
});

test('a translucent fill over a mark is a lead', () => {
  const area = { layer: 'bus-terminal-under', opacity: 0.5, parts: [[[50, 50], [150, 50], [150, 150], [50, 150]]] };
  const frame = { marks: [station(1, [100, 100])], lines: [], areas: [area] };
  const faults = markFaults(frame);
  assert.equal(faults.filter((f) => f.kind === 'translucent').length, 1);
});
