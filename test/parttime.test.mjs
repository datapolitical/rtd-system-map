import assert from 'node:assert/strict';
import { test } from 'node:test';
import { snapPartTime, SNAP, SNAP_MAX } from '../scripts/lib/parttime.mjs';

// Made-up routes near (0, 0): a kilometer east is 1/111.32 of a degree.
const KM = 1 / 111.32;
const at = ([x, y]) => [x * KM, y * KM];
const route = (name, path, tier = 'frequent') => ({
  type: 'Feature',
  geometry: { type: 'LineString', coordinates: path.map(at) },
  properties: { route: name, mode: 'bus', tier, wk: tier === 'peak' ? 0 : 15 },
});
const km = (f) => {
  const c = f.geometry.coordinates;
  let s = 0;
  for (let i = 1; i < c.length; i++) s += Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]) / KM;
  return s * 1000;
};
const maxOff = (f) => Math.max(...f.geometry.coordinates.map(([, y]) => Math.abs(y / KM) * 1000));

test('a part-time excursion off the all-day line and back is drawn along it (#82)', () => {
  // Route 2 runs all day along y = 0. Route 9 leaves it at x = 1 km, goes
  // 40 m north for 100 m and comes back at x = 1.2 km: a ~180 m excursion.
  const allDay = route('2', [[0, 0], [3, 0]]);
  const part = route('9', [[0, 0], [1, 0], [1.05, 0.04], [1.1, 0.04], [1.15, 0], [3, 0]], 'peak');
  const [after] = snapPartTime([allDay, part], { precision: 6 }).filter((f) => f.properties.route === '9');
  assert.ok(maxOff(after) <= SNAP + 0.5, `still ${maxOff(after).toFixed(1)} m off the all-day line`);
  // The part still begins and ends where it did (the snap rounds to the
  // build's precision), and is no longer than it was.
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) / KM < 1;
  assert.ok(near(after.geometry.coordinates[0], part.geometry.coordinates[0]), 'the part starts where it did');
  assert.ok(near(after.geometry.coordinates.at(-1), part.geometry.coordinates.at(-1)), 'the part ends where it did');
  assert.ok(km(after) <= km(part) + 1, `drawn ${km(after).toFixed(0)} m of a ${km(part).toFixed(0)} m part`);
});

test('a part-time departure longer than SNAP_MAX is a line of its own and stays', () => {
  // 600 m off the all-day line and back: a real branch, not a hook.
  const allDay = route('2', [[0, 0], [4, 0]]);
  const part = route('9', [[0, 0], [1, 0], [1.2, 0.3], [1.4, 0.3], [1.6, 0], [4, 0]], 'peak');
  assert.ok(km(part) > SNAP_MAX * 2);
  const [after] = snapPartTime([allDay, part], { precision: 6 }).filter((f) => f.properties.route === '9');
  assert.ok(maxOff(after) > 20, `the departure was drawn along the line (${maxOff(after).toFixed(1)} m off)`);
});
