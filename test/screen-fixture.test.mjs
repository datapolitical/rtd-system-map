// Detect and score on saved records of the `pins` set (both themes), no browser and no public/data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFixture } from '../qa/screen/fixtures.mjs';
import { detectAll } from '../qa/screen/detect/index.mjs';
import { score } from '../qa/screen/score.mjs';
import { merge } from '../qa/screen/collect.mjs';

test('the saved pin records raise the pinned faults and nothing on the clean labels', async () => {
  const fixture = await loadFixture();
  assert.equal(fixture.records.length, 35); // 14 pin cameras in two themes and the five phone screenshots (dark)
  assert.deepEqual([...new Set(fixture.records.map((r) => r.theme))].sort(), ['dark', 'light']);
  const res = await score({ fixture, quiet: true });
  // not-a-fault pins are controls, not pinned faults: p02 (Denver Airport pointing name, #685)
  // is judged on fresh records, since these saved records predate the pointer-aware measure
  // that recognises its leader arrow, so the old arithmetic still flags it there.
  const bad = res.pins.filter((r) => r.status !== 'not-a-fault' && ['label-covered', 'label-far', 'label-cut', 'label-under-control'].includes(r.kind) && !['found', 'not reproduced'].includes(r.result));
  assert.deepEqual(bad, []);
  assert.equal(res.controls.raised, 0);
  assert.ok(res.summary.found >= 10);
  // #159 residue: the saved z11.9 and z12 records at Union Station show the name jumping across its mark.
  const jump = detectAll(fixture.records, fixture.config).filter((f) => f.kind === 'label-jump' && /Union Station/.test(f.target));
  assert.ok(jump.length >= 1, 'the Union Station name jump is found');
  assert.ok(jump.every((f) => f.measure.movedPx > 60));
  assert.equal(res.pins.find((r) => r.id === 'p16-name-jump-12').result, 'found');
});

test('the saved records find the line pins on their own cameras and on the phone screenshots', async () => {
  const fixture = await loadFixture();
  const res = await score({ fixture, quiet: true });
  for (const id of ['p03-N', 'p03-G', 'p03-C', 'p04']) {
    const row = res.pins.find((r) => r.id === id);
    assert.equal(row.result, 'found', `${id} on its own view`);
    // p04 (jagged edges) is not found on shot-3: its centreline excess is under the limit there; see notes/lines-run.md
    if (id !== 'p04') assert.equal(row.shotResult, 'found', `${id} on shot-3`);
  }
  assert.equal(res.pins.find((r) => r.id === 'p14-rotated').shotResult, 'found');
  assert.ok(res.summary.shot.missed <= 1, 'only p04 may be missed on its shot');
  const kinds = new Set(detectAll(fixture.records, fixture.config).map((f) => f.kind));
  for (const k of ['end-detached', 'line-wobble', 'mark-covered', 'number-rotated']) assert.ok(kinds.has(k), `${k} fires somewhere in the fixture`);
});

test('the same records give the same finding keys twice, and collect merges the themes', async () => {
  const { records, config } = await loadFixture();
  const a = detectAll(records, config).map((f) => f.key).sort(), b = detectAll(records, config).map((f) => f.key).sort();
  assert.deepEqual(a, b);
  const merged = merge(detectAll(records, config));
  assert.ok(merged.length < a.length, 'one finding per fault, not per view and theme');
  assert.equal(new Set(merged.map((f) => f.key)).size, merged.length);
});
