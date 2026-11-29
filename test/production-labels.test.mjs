import test from 'node:test';
import assert from 'node:assert/strict';
import { fixedStationCandidates } from '../qa/zoom/production-labels.mjs';
import { toWorld } from '../qa/drawn/mercator.mjs';

test('fixed station candidates use the drawing box and exclude conditional names', () => {
  const at = [-105, 40], origin = toWorld(at, 12);
  const feature = (extra = {}) => ({ properties: { kind: 'station', shape: 'name', id: 1, nid: '1.0', text: 'Test', bx: '-20,-10,0,10', ...extra }, geometry: { type: 'Point', coordinates: at } });
  const labels = fixedStationCandidates([feature(), feature({ alt: 'A' }), feature({ edge: 'left' })], 12, 12);
  assert.equal(labels.length, 1);
  assert.deepEqual(labels[0].room, [20, 20]);
  const center = toWorld(labels[0].at, 12);
  assert.ok(Math.abs(center[0] - origin[0] + 10) < 1e-6);
  assert.ok(Math.abs(center[1] - origin[1]) < 1e-6);
  assert.throws(() => fixedStationCandidates([feature()], 12, 13));
});

test('continuity keeps symbol offsets in pixels when zoom changes', async () => {
  const { continuityFindings } = await import('../qa/zoom/rules.mjs');
  const at = [-105, 40];
  const feature = { properties: { kind: 'station', shape: 'name', id: 1, nid: '1.0', text: 'Test', bx: '-100,-10,-80,10' }, geometry: { type: 'Point', coordinates: at } };
  const before = fixedStationCandidates([feature], 12, 12)[0];
  const after = fixedStationCandidates([feature], 12, 12.1)[0];
  // Hold the font size fixed to isolate camera scaling from actual size changes.
  after.offset = before.offset;
  assert.deepEqual(continuityFindings([before], [after], 12.1), []);
  after.offset = [before.offset[0] + 3, before.offset[1]];
  assert.equal(continuityFindings([before], [after], 12.1)[0].kind, 'label-moved');
});

test('line label candidates preserve screen offset and grow on entry', async () => {
  const { scaledLineCandidate } = await import('../qa/zoom/production-labels.mjs');
  const { toLonLat } = await import('../qa/drawn/mercator.mjs');
  const anchor = [-105, 40], origin = toWorld(anchor, 12);
  const label = { kind: 'route-list', anchor, at: toLonLat([origin[0], origin[1] - 10], 12), size: 8.5, room: [40, 10] };
  const atEntry = scaledLineCandidate(label, 12, 12);
  assert.ok(Math.abs(atEntry.offset[1] + 3.5) < 1e-6);
  const later = scaledLineCandidate(label, 12, 12.5);
  assert.ok(later.room[0] > atEntry.room[0]);
  assert.ok(Math.abs(toWorld(later.at, 12.5)[1] - toWorld(anchor, 12.5)[1] - later.offset[1]) < 1e-6);
});
