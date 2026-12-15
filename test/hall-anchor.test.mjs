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
  const ring = [];
  for (let k = 0; k < 16; k++) {
    const t = k * Math.PI / 8;
    ring.push([Math.cos(t) * 70, Math.sin(t) * 70]);
  }
  ring.push(ring[0]);
  assert.equal(hallAnchorFor(mid, r, 'Civic Center', size, [ring]), null);
});

test('plan records a baked hall anchor as its centre and side', () => {
  const drawing = (features) => ({ id: 3, zoom: 15, features });
  const pt = (p) => ({ type: 'Feature', properties: p, geometry: { type: 'Point', coordinates: [0, 0] } });
  const plan = letteringPlan([drawing([pt({ kind: 'hall-label', text: 'A Hall', r: 10, anchor: 'right', side: 'right' })])], { carry: true });
  const l = plan.labels.find((x) => x.kind === 'hall-label');
  assert.equal(l.stops[0].side, 'right');
  assert.ok(l.stops[0].centre[0] < 0, 'centre is left of the hall');
  // A side change across drawings without a reason is now audited for halls too.
  const plan2 = letteringPlan([
    drawing([pt({ kind: 'hall-label', text: 'A Hall', r: 10, anchor: 'left', side: 'left' })]),
    { id: 4, zoom: 16, features: [pt({ kind: 'hall-label', text: 'A Hall', r: 10, anchor: 'right', side: 'right' })] },
  ], { carry: true });
  assert.ok(sideFaults(plan2).some((f) => f.kind === 'side'), 'hall side change is faulted');
});
