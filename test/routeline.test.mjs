import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routeLine, unretraced } from '../scripts/lib/routeline.mjs';
import { length, nearest } from '../scripts/lib/sheets.mjs';

const turn = (a, b, c) => {
  const u = [b[0] - a[0], b[1] - a[1]];
  const v = [c[0] - b[0], c[1] - b[1]];
  return Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])) * 180 / Math.PI;
};

test('a route line is one path through its streets: joined, bridged, stubs and a close second street dropped', () => {
  const pieces = [
    [[0, 0], [50, 0]],
    [[50, 0], [100, 0]],
    [[106, 0], [160, 0]], // a 6 px gap
    [[30, 0], [30, 3]], // a 3 px stub
    [[60, 2], [90, 2]], // the other street of a one-way pair, 2 px off
  ];
  const { paths, bridged, gaps } = routeLine(pieces, { snap: 2, stub: 6, apart: 4, bridge: 10, sigma: 3 });
  assert.equal(paths.length, 1, 'one path');
  assert.equal(gaps, 0);
  assert.equal(bridged, 1);
  assert.ok(Math.abs(length(paths[0]) - 160) < 1, 'end to end');
  assert.deepEqual([paths[0][0], paths[0].at(-1)].map((q) => q.map(Math.round)).sort((a, b) => a[0] - b[0]), [[0, 0], [160, 0]], 'its ends stay put');
});

test('a stair step between near streets is drawn as a bend, and a loop far off is kept', () => {
  const step = [[[0, 0], [40, 0], [40, 6], [80, 6]]];
  const { paths } = routeLine(step, { sigma: 3 });
  const p = paths[0];
  let sharpest = 0;
  for (let i = 1; i < p.length - 1; i++) sharpest = Math.max(sharpest, turn(p[i - 1], p[i], p[i + 1]));
  assert.ok(sharpest < 60, `no turn sharper than 60° (was ${sharpest.toFixed(0)}°)`);
  const loop = [[[0, 0], [100, 0]], [[40, 0], [40, 20], [60, 20], [60, 0]]];
  assert.equal(routeLine(loop, { apart: 4 }).paths.length, 2, 'a branch standing off the main path stays');
});

test('smoothing a loop holds the junction shared with another branch', () => {
  const junction = [300, 100];
  const pieces = [
    [[0, 0], [1000, 0]],
    [[300, 0], junction],
    [junction, [400, 100], [400, 0]],
    [junction, [250, 140]],
    [[400, 100], [450, 140]],
  ];
  const { paths } = routeLine(pieces, { sigma: 5 });
  assert.equal(paths.filter((p) => nearest(p, junction).d < 0.01).length, 3,
    'all three arms meet at their shared junction after smoothing');
});

test('a gap can follow a route guide split across several features', () => {
  const pieces = [[[0, 0], [20, 0]], [[80, 0], [100, 0]]];
  const guide = [[[20, 0], [40, 0]], [[40, 0], [60, 0]], [[60, 0], [80, 0]]];
  const { paths, gaps } = routeLine(pieces, { bridge: 5, far: 100, sigma: 0, guide });
  assert.equal(gaps, 0);
  assert.equal(paths.length, 1);
  assert.equal(length(paths[0]), 100);
  assert.equal(routeLine(pieces, { bridge: 5, far: 100, guide: [guide[0], guide[2]] }).gaps, 1,
    'a missing guide section is not invented');
});

test('a picked line that stays on its source is kept whole', () => {
  const pieces = [[[0, 0], [50, 0], [100, 0]]];
  const guide = [[[0, 0], [100, 0]]];
  const { paths, sourceFallback } = routeLine(pieces, { sigma: 0, guide, maxDrift: 2 });
  assert.equal(sourceFallback, false);
  assert.equal(paths.length, 1);
});

test('a picked line follows its street where it agrees with the source and the source where it does not', () => {
  const guide = [[[0, 0], [60, 0]]];
  const pieces = [[[0, 0], [20, 0], [20, 20], [40, 0], [60, 0]]];
  const { paths } = routeLine(pieces, { snap: 2, stub: 6, apart: 4, bridge: 10, sigma: 0, guide, maxDrift: 2 });
  const all = paths.flat();
  assert.ok(paths.some((p) => nearest(p, [30, 0]).d < 2), 'the source is drawn across the gap');
  assert.ok(all.every((p) => Math.hypot(p[0] - 20, p[1] - 20) > 4), 'the detour off the source is not drawn');
  assert.ok(all.some((p) => Math.hypot(p[0], p[1]) < 0.01) && all.some((p) => Math.hypot(p[0] - 60, p[1]) < 0.01), 'the ends stay');
});

test('a terminal loop in the source does not curl the picked line; its street end is kept', () => {
  // RTD's shape turns round at the terminal: a closed loop back to where it started.
  const guide = [[[0, 0], [100, 0]], [[100, 0], [100, 10], [110, 10], [110, 0], [100, 0]]];
  const pieces = [[[0, 0], [100, 0], [100, -20]]]; // the street runs on to the station past the loop
  const { paths, sourceFallback } = routeLine(pieces, { snap: 2, stub: 6, apart: 4, bridge: 10, sigma: 0, guide, maxDrift: 2, stops: [[100, -20]], stopReach: 5 });
  const all = paths.flat();
  assert.equal(sourceFallback, true);
  assert.ok(all.some((p) => Math.hypot(p[0] - 100, p[1] + 20) < 0.01), 'the street end is drawn');
  assert.ok(all.every((p) => Math.hypot(p[0] - 110, p[1] - 10) > 3), 'the source loop is not drawn');
});

test('a street stretch with no source near it keeps the street and is counted', () => {
  // RTD's guide has gaps; the street is right there, so it stands and the
  // stretch is counted rather than breaking the line.
  const guide = [[[0, 0], [10, 0]]];
  const pieces = [[[0, 0], [10, 0], [100, 0]]];
  const at = routeLine(pieces, { snap: 2, stub: 6, apart: 4, bridge: 10, sigma: 0, guide, maxDrift: 2, stops: [[100, 0]], stopReach: 5 });
  assert.equal(at.sourceGap, 1);
  assert.ok(at.paths.flat().some((p) => Math.hypot(p[0] - 100, p[1]) < 0.01), 'the street to the stop is drawn');
  const cut = routeLine(pieces, { snap: 2, stub: 6, apart: 4, bridge: 10, sigma: 0, guide, maxDrift: 2 });
  assert.equal(cut.sourceGap, 1);
  assert.ok(cut.paths.flat().some((p) => Math.hypot(p[0] - 100, p[1]) < 0.01), 'the unsourced street is kept and counted');
});

test('a secondary street part wholly off the source is dropped, not redrawn from a distant guide', () => {
  const guide = [[[0, 0], [100, 0]]];
  // One supported street path, plus a branch wholly off the guide.
  const pieces = [[[0, 0], [50, 0], [100, 0]], [[100, 200], [140, 200]]];
  const { paths } = routeLine(pieces, { snap: 2, stub: 6, apart: 4, bridge: 10, sigma: 0, guide, maxDrift: 2 });
  const all = paths.flat();
  assert.ok(all.every((p) => Math.hypot(p[0] - 100, p[1] - 200) > 20), 'the off-source branch is not drawn');
  assert.ok(all.some((p) => Math.hypot(p[0] - 50, p[1]) < 0.01), 'the on-source street stays');
});

test('a picked line wholly off its source draws the nearest source path, not the street', () => {
  const guide = [[[0, 0], [10, 0]]];
  const pieces = [[[50, 0], [60, 0]]];
  const { paths } = routeLine(pieces, { sigma: 0, guide, maxDrift: 2 });
  const all = paths.flat();
  assert.ok(all.every((p) => p[0] <= 10), 'the street 50 px off the source is not drawn');
  assert.ok(all.some((p) => Math.hypot(p[0], p[1]) < 0.01), 'the source is');
});

test('a narrow out-and-back retrace is cut, a wide loop stays', () => {
  // Out along a street and back on it: no place the line does not already reach.
  assert.deepEqual(unretraced([[0, 0], [0, 100], [2, 100], [2, 0], [100, 0]]), [[0, 0], [100, 0]]);
  // A real end loop encloses ground: it is kept.
  const wide = [[0, 0], [0, 100], [100, 100], [100, 0], [0, 0], [200, 0]];
  assert.equal(unretraced(wide).length, wide.length);
  // A short wiggle is not a retrace worth cutting.
  assert.equal(unretraced([[0, 0], [0, 4], [1, 4], [1, 0], [9, 0]]).length, 5);
});
