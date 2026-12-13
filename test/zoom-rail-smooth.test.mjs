import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalTracks, fitTerminalSpines } from '../scripts/lib/zoom-rail.mjs';

const sheet = { id: 1, zoom: 10 };

test('continuous rail centreline is rounded like the anchored sheets (#523)', () => {
  const pts = Array.from({ length: 41 }, (_, i) => [i, i % 2 ? 2 : -2, i >= 30 ? 1 : 0]);
  const raw = {
    joined: [{ route: 'A', color: '#ffffff' }],
    tracks: [[{ pts, track: pts.map(([x, y]) => [x, y]) }]],
    pitch: 5,
  };
  const [track] = canonicalTracks(raw, sheet);
  const wiggle = Math.max(...track.center.map(([, y]) => Math.abs(y)));
  assert.ok(wiggle < 0.5, `smoothed wiggle ${wiggle}px, raw was 2px`);
  assert.equal(track.slots[0], 0);
  assert.ok(Math.abs(track.slots.at(-1) - 1) < 0.01, `last slot ${track.slots.at(-1)}`);
});

test('a line ending a few pitches short of its bar is pulled onto it (#523)', () => {
  const track = { route: 'A', run: 0, center: [[0, 0], [10, 0], [20, 0]], slots: [0, 0, 0] };
  const lines = [{ route: 'A', paths: [[[0, 0], [20, 0]]] }];
  const marks = [{ bars: [{ ends: [26, 0], ending: [{ route: 'A' }] }] }];
  fitTerminalSpines([track], lines, marks, 5);
  const nearestEnd = Math.min(...track.center.map(([x, y]) => Math.hypot(x - 26, y)));
  assert.ok(nearestEnd < 2, `closest point to bar centre ${nearestEnd}px`);
});
