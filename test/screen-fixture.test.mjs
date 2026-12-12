// Detect and score on saved records of the `pins` set (both themes), no browser and no public/data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFixture } from '../qa/screen/fixtures.mjs';
import { detectAll } from '../qa/screen/detect/index.mjs';
import { score } from '../qa/screen/score.mjs';
import { merge } from '../qa/screen/collect.mjs';

test('the saved pin records raise the pinned faults and nothing on the clean labels', async () => {
  const fixture = await loadFixture();
  assert.equal(fixture.records.length, 28);
  assert.deepEqual([...new Set(fixture.records.map((r) => r.theme))].sort(), ['dark', 'light']);
  const res = await score({ fixture, quiet: true });
  const bad = res.pins.filter((r) => ['label-covered', 'label-far', 'label-cut', 'label-under-control'].includes(r.kind) && !['found', 'not reproduced'].includes(r.result));
  assert.deepEqual(bad, []);
  assert.equal(res.controls.raised, 0);
  assert.ok(res.summary.found >= 10);
});

test('the same records give the same finding keys twice, and collect merges the themes', async () => {
  const { records, config } = await loadFixture();
  const a = detectAll(records, config).map((f) => f.key).sort(), b = detectAll(records, config).map((f) => f.key).sort();
  assert.deepEqual(a, b);
  const merged = merge(detectAll(records, config));
  assert.ok(merged.length < a.length, 'one finding per fault, not per view and theme');
  assert.equal(new Set(merged.map((f) => f.key)).size, merged.length);
});
