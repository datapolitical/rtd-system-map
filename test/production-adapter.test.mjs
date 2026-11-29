import test from 'node:test';
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';

const built = await access(new URL('../public/data/sheets.json', import.meta.url)).then(() => true, () => false);
test('production adapter supplies drawing candidates across the whole range', { skip: !built && 'public/data is not built' }, async () => {
  const { default: build } = await import('../qa/zoom/production.mjs');
  assert.equal(build.evidence.mode, 'candidate');
  assert.equal(build.minZoom, 8.75);
  assert.equal(build.maxZoom, 16);
  assert.ok(build.plan.labels.some((label) => label.kind === 'route-list'));
  for (const zoom of [8.75, 10.99, 12, 15.99, 16]) {
    const frame = build.frameAt(zoom);
    assert.ok(frame.strokes.some((s) => s.kind === 'rail'));
    assert.ok(frame.strokes.some((s) => s.kind === 'bar'));
    assert.ok(frame.strokes.some((s) => s.kind === 'bus'));
    assert.ok(frame.packs.length > 0);
    assert.ok(frame.ends.every((end) => end.bar));
  }
});
