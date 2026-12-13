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
  // rounded() keeps ends put; the wiggle that reads as jagged is the interior.
  const wiggle = Math.max(...track.center.slice(3, -3).map(([, y]) => Math.abs(y)));
  assert.ok(wiggle < 0.5, `smoothed interior wiggle ${wiggle}px, raw was 2px`);
  assert.equal(track.slots[0], 0);
  assert.ok(Math.abs(track.slots.at(-1) - 1) < 0.01, `last slot ${track.slots.at(-1)}`);
});

test('lines ending a few pitches short of their bar are pulled together onto it (#523)', () => {
  const mk = (route, y) => ({ route, run: 0, center: [[0, y], [16, y]], slots: [0, 0] });
  const tracks = [mk('A', 0), mk('B', 4)];
  const lines = tracks.map((t) => ({ route: t.route, paths: [[...t.center]] }));
  // bar.ends is the bar's own segment; both drawn ends sit 8px from it (pitch 5).
  const marks = [{ bars: [{ ends: [[24, -3], [24, 7]], ending: [{ route: 'A' }, { route: 'B' }] }] }];
  fitTerminalSpines(tracks, lines, marks, 5);
  for (const t of tracks) {
    const nearestCentre = Math.min(...t.center.map(([x, y]) => Math.hypot(x - 16, y - 2)));
    assert.ok(nearestCentre < 2, `${t.route} closest to shared bar centre ${nearestCentre}px`);
  }
});
