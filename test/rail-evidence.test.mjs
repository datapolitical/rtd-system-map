import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { classifyRailEvidence, rasterGapBounds } from '../qa/zoom/rail-evidence.mjs';
import { measureGap, spacingFinding } from '../qa/zoom/rules.mjs';

const controls = JSON.parse(await readFile(new URL('./fixtures/zoom-rail-rendered-controls.json', import.meta.url), 'utf8'));
const pinned = JSON.parse(await readFile(new URL('../qa/recall/prototype-spacing.json', import.meta.url), 'utf8'));
test('rendered E/T gap is separated but its nominal threshold is unresolved', () => {
  const c = controls.interior;
  assert.equal(c.rgb.filter((p) => p.every((v, i) => v === [245, 243, 239][i])).length, c.background);
  const bounds = rasterGapBounds(c);
  assert.ok(bounds.lower > 0);
  assert.equal(classifyRailEvidence({ ...bounds, minimum: 0, clipped: false, occluded: false }), 'at-or-above-minimum');
  assert.equal(classifyRailEvidence({ ...bounds, minimum: c.minimum, clipped: false, occluded: false }), 'indeterminate');
  assert.ok(bounds.lower < c.minimum && bounds.upper > c.minimum);
});
test('a real endpoint-clipped junction and icon occlusion remain indeterminate', () => {
  assert.equal(classifyRailEvidence({ lower: 0, upper: 0.1, minimum: 2, clipped: controls.junction.clipped, occluded: false }), 'indeterminate');
  assert.equal(classifyRailEvidence({ lower: 0, upper: 0.1, minimum: 2, clipped: false, occluded: true }), 'indeterminate');
  assert.throws(() => classifyRailEvidence({ lower: 0, upper: 1, minimum: 2 }), /explicit/);
});
test('frozen rendered-geometry tapered-pack pin still fires', () => {
  const [a, b] = pinned.pairs[1].map((id) => pinned.paths[id]);
  const gap = measureGap(a, b, pinned.width, pinned.bounds);
  assert.ok(spacingFinding(gap, pinned.pitch - pinned.width - 0.25, pinned.zoom, pinned.pairs[1], pinned.origin));
});
