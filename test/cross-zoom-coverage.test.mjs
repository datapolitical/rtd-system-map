import test from 'node:test';
import assert from 'node:assert/strict';
import { compareCoverage } from '../qa/cross-zoom/coverage.mjs';

const street = (route, coordinates) => ({ properties: { kind: 'bus', routes: route }, geometry: { type: 'LineString', coordinates } });
const source = (route, coordinates) => ({ properties: { mode: 'bus', route }, geometry: { type: 'LineString', coordinates } });

test('coverage detects newly lost source even when another part is recovered', () => {
  const routes = [source('A', [[-105, 39.7], [-104.99, 39.7], [-104.98, 39.7]])];
  const before = [street('A', [[-105, 39.7], [-104.99, 39.7]])];
  const after = [street('A', [[-104.99, 39.7], [-104.98, 39.7]])];
  const [row] = compareCoverage(routes, before, after, { zoom: 16 }).routes;
  assert.ok(row.newlyMissing > 0);
  assert.ok(row.recovered > 0);
  assert.equal(row.beforeMissing, row.afterMissing);
  assert.equal(row.newlyMissing, row.recovered);
});

test('a saved route 76 trial loss is measured against the source point', () => {
  // Source point and paths from the matching build and the rejected 320 m trial;
  // the trial moved this line past the two-pixel tolerance at zoom 8.75.
  const point = [-105.09562, 39.877505];
  const routes = [source('76', [[point[0] - 0.000001, point[1]], [point[0] + 0.000001, point[1]]])];
  const before = [street('76', [[-105.096248, 39.90748], [-105.095229, 39.884941], [-105.094476, 39.879977], [-105.092833, 39.876485], [-105.081695, 39.859405]])];
  const trial = [street('76', [[-105.096248, 39.90748], [-105.095229, 39.884941], [-105.09466, 39.882537], [-105.093149, 39.880385], [-105.072557, 39.858363]])];
  const [row] = compareCoverage(routes, before, trial, { zoom: 8.75 }).routes;
  assert.equal(row.samples, 1);
  assert.equal(row.newlyMissing, 1);
  assert.equal(row.recovered, 0);
  assert.equal(compareCoverage(routes, before, before, { zoom: 8.75 }).routes[0].newlyMissing, 0);
});

test('build comparison requires the same source, drawing plan and actual feed archive', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { createHash } = await import('node:crypto');
  const { compareBuilds } = await import('../qa/cross-zoom/coverage.mjs');
  const root = mkdtempSync(join(tmpdir(), 'coverage-test-'));
  try {
    const feed = join(root, 'feed.zip'), left = join(root, 'left'), right = join(root, 'right');
    mkdirSync(left); mkdirSync(right); writeFileSync(feed, 'feed');
    const digest = createHash('sha256').update('feed').digest('hex');
    const put = (dir, name, value) => writeFileSync(join(dir, name), JSON.stringify(value));
    const collection = (features) => ({ type: 'FeatureCollection', features });
    for (const dir of [left, right]) {
      put(dir, 'routes.geojson', collection([source('A', [[-105, 39.7], [-104.99, 39.7]])]));
      put(dir, 'meta.json', { sources: { gtfs: { sha256: digest } } });
      put(dir, 'sheet-0.geojson', collection([street('A', [[-105, 39.7], [-104.99, 39.7]])]));
    }
    assert.equal(compareBuilds(left, right, feed).drawings[0].routes[0].newlyMissing, 0);
    writeFileSync(feed, 'wrong');
    assert.throws(() => compareBuilds(left, right, feed), /GTFS archive/);
    writeFileSync(feed, 'feed');
    put(right, 'routes.geojson', collection([]));
    assert.throws(() => compareBuilds(left, right, feed), /Route source differs/);
    put(right, 'routes.geojson', collection([source('A', [[-105, 39.7], [-104.99, 39.7]])]));
    put(right, 'sheet-1.geojson', collection([]));
    assert.throws(() => compareBuilds(left, right, feed), /Drawing plans differ/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
