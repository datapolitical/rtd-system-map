import assert from 'node:assert/strict';
import test from 'node:test';
import { hallAnchorFor } from '../scripts/lib/sheets.mjs';
import { letteringPlan, sideFaults } from '../scripts/lib/lettering-plan.mjs';

const size = 12, mid = [0, 0], r = 20;

test('hall anchor: clear right room bakes the plan place (left)', () => {
  assert.equal(hallAnchorFor(mid, r, 'Civic Center', size, []), 'left');
});

test('hall anchor: ink on the right moves the name to the clear side', () => {
  // A vertical street just right of the hall, spanning the name's height.
  const paths = [[[45, -40], [45, 40]]];
  const a = hallAnchorFor(mid, r, 'Civic Center', size, paths);
  assert.notEqual(a, 'left');
  assert.ok(a, 'a corner or far side is found');
});

test('hall anchor: ink on every side returns null, keeping variable behaviour', () => {
  const paths = [
    [[45, -60], [45, 60]], [[-45, -60], [-45, 60]],
    [[-70, -14], [70, -14]], [[-70, 14], [70, 14]],
  ];
  assert.equal(hallAnchorFor(mid, r, 'Civic Center', size, paths), null);
});

test('plan records a baked hall anchor as its centre and side', () => {
  const drawing = (features) => ({ id: 3, zoom: 15, features });
  const pt = (p) => ({ type: 'Feature', properties: p, geometry: { type: 'Point', coordinates: [0, 0] } });
  const plan = letteringPlan([drawing([pt({ kind: 'hall-label', text: 'A Hall', r: 10, anchor: 'right', side: 'right' })])], { carry: true });
  const l = plan.labels.find((x) => x.kind === 'hall-label');
  assert.equal(l.stops[0].side, 'right');
  assert.ok(l.stops[0].at[0] < l.stops[0].anchor[0], 'centre is left (west) of the hall anchor');
  // A side change across drawings without a reason is now audited for halls too.
  const plan2 = { labels: [{ kind: 'hall-label', id: 1, stops: [{ zoom: 15, side: 'left' }, { zoom: 16, side: 'right' }] }] };
  assert.ok(sideFaults(plan2).some((f) => f.kind === 'side'), 'hall side change is faulted');
});
