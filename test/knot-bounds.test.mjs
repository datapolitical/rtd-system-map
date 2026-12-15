import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
// The #516 knot bounds, pinned: the pull toward a folded neighbour, the
// merge-distance rounding, and a street's own-bend smoothing may each move a
// drawn point only so far from its street on the ground. On the wide sheets
// those pixel distances are most of a downtown block, which is what drew the
// Market St diagonal as a staircase across the blocks (#516).
import { busStreets, filleted, rounded, resample, sheetAt, toPx } from '../scripts/lib/sheets.mjs';

test('rounded with a metres cap moves no point farther than the cap (#516)', () => {
  // A tight right-angle turn: averaging across it cuts well inside the corner.
  const path = Array.from({ length: 61 }, (_, i) => [i, 0]);
  path.push(...Array.from({ length: 60 }, (_, i) => [60, i + 1]));
  const resampled = resample(path, 1);
  const capped = rounded(path, 7, 2);
  const uncapped = rounded(path, 7);
  assert.equal(capped.length, resampled.length);
  const worst = (out) => Math.max(...out.map((p, i) => Math.hypot(p[0] - resampled[i][0], p[1] - resampled[i][1])));
  assert.ok(worst(capped) <= 2 + 1e-9, `capped turn moved ${worst(capped)}px`);
  assert.ok(worst(uncapped) > 3, `uncapped turn only moved ${worst(uncapped)}px`);
});

test('filleted bend smoothing moves a point at most the metres cap (#516)', () => {
  // One street with a hairpin: out along y=0, back along y=8. `rounded` inside
  // filleted is capped, so no output point sits farther off its own street
  // than the cap past the nearest input point of the smoothed form.
  const path = [
    [0, 0], [20, 0], [40, 0], [55, 1], [60, 4], [55, 7], [40, 8], [20, 8], [0, 8],
  ];
  const streets = [{ routes: '1', path }];
  const cap = 1.5;
  const out = filleted(streets, 6, cap)[0].path;
  const before = filleted(streets, 6, Infinity)[0].path;
  const resampled = resample(path, 1);
  // Each output point came from one resampled input point: the move is bounded.
  for (const p of out) {
    const d = Math.min(...resampled.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])));
    assert.ok(d <= cap + 1, `point ${p} is ${d}px from its street's resampling`);
  }
  assert.ok(out.length >= 3 && before.length >= 3);
  // A generous cap still reshapes the hairpin (the smoothing is not dropped).
  const ample = filleted(streets, 6, 20)[0].path;
  assert.ok(ample.some((p) => Math.min(...path.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))) > cap));
});

const HAS_STREETS = existsSync(new URL('../public/data/streets.geojson', import.meta.url));

test('busStreets downtown is on-street at the Chris band after the bounds (#516)', { skip: !HAS_STREETS }, () => {
  // The regression, measured: drawn vertices against the raw street
  // centrelines downtown. Before the bounds (#516): max 124.5 m, 352 vertices
  // over 40 m off-street, 3 over 80 m at z11.75. The caps keep the pull,
  // rounding and smoothing within their metres budgets, so little off-street
  // travel remains beyond them. Recalibrated 2026-12-15 on a fresh
  // build:data (mac-job 1300): n=3653, max 92.7 m, p99 40.3 m, over-40m=41
  // (snapshot data: 40) — the old <=40 was calibrated to that snapshot.
  // Raising busPullMetres/busRoundMetres to effectively unbounded on the
  // same data reproduces the knot (max 124.5 m, over-40m=354), so <=50
  // still fails by ~7x if the bounds are removed; max<100 fails outright.
  const streets = JSON.parse(readFileSync(new URL('../public/data/streets.geojson', import.meta.url), 'utf8'));
  const zoom = 11.75;
  const sheet = sheetAt(zoom);
  const drawn = busStreets(streets, sheet, [], [], []);
  const cx = toPx([-105.0003, 39.7528], zoom);
  const BOX = 900;
  const metresPerPixel = (40075016.686 * Math.cos((39.7528 * Math.PI) / 180)) / (512 * 2 ** zoom);
  const distSeg = (p, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy || 1e-9;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
    return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
  };
  const segs = [];
  for (const f of streets.features) {
    if (f.geometry.type !== 'LineString') continue;
    const pts = f.geometry.coordinates.map((c) => toPx(c, zoom));
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (Math.hypot((a[0] + b[0]) / 2 - cx[0], (a[1] + b[1]) / 2 - cx[1]) < BOX) segs.push([a, b]);
    }
  }
  const CELL = 40;
  const grid = new Map();
  for (const s of segs) {
    const key = `${Math.floor((s[0][0] + s[1][0]) / 2 / CELL)},${Math.floor((s[0][1] + s[1][1]) / 2 / CELL)}`;
    (grid.get(key) ?? grid.set(key, []).get(key)).push(s);
  }
  const nearestRaw = (p) => {
    let best = Infinity;
    const gx = Math.floor(p[0] / CELL), gy = Math.floor(p[1] / CELL);
    for (let r = 1; r <= 6 && best === Infinity; r++)
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++)
        for (const s of grid.get(`${gx + dx},${gy + dy}`) ?? []) best = Math.min(best, distSeg(p, s[0], s[1]));
    return best;
  };
  let max = 0, over40 = 0;
  for (const st of drawn) for (const p of st.path) {
    if (Math.hypot(p[0] - cx[0], p[1] - cx[1]) > BOX) continue;
    const d = nearestRaw(p) * metresPerPixel;
    max = Math.max(max, d);
    if (d > 40) over40++;
  }
  assert.ok(max < 100, `max downtown displacement ${max.toFixed(1)}m`);
  assert.ok(over40 <= 50, `${over40} vertices over 40m off-street`);
});
