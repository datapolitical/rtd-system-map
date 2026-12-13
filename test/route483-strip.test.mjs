// Frozen RTD street/source extract from the fresh 2026-11-29 build, using
// GTFS SHA-256 a80cf0a40b2d282811d7ce9417395a01bdebc052e03791bf5058541f5acb2867.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { busStreets, nearest, sheetAt, toPx } from '../scripts/lib/sheets.mjs';

const { streets, routes } = JSON.parse(readFileSync(new URL('./fixtures/route483-strip.json', import.meta.url)));
const sheet = sheetAt(8.75);
const at = (p) => toPx(p, sheet.zoom);
const falseCorridor = at([-104.812654, 39.635414]);
const trueCorridor = at([-104.823, 39.625]);
const source153 = at([-104.81057, 39.619755]);
const nearestRoute = (drawn, route, point) => drawn
  .filter((s) => s.routes.split(' ').includes(route))
  .map((s) => ({ ...s, distance: nearest(s.path, point).d }))
  .sort((a, b) => a.distance - b.distance)[0];

test('the 483 branch is kept without losing nearby route 153 source coverage', () => {
  const drawn = busStreets(streets, sheet, [], [], [], routes);
  assert.ok(nearestRoute(drawn, '483', falseCorridor).distance > 2.5, '483 stays off the unsupported corridor');
  const branch = nearestRoute(drawn, '483', trueCorridor);
  assert.ok(branch.distance < 2, '483 follows its own branch');
  assert.deepEqual([branch.routes, branch.cls, branch.hw], ['483', 'c60', 60]);
  assert.ok(nearestRoute(drawn, '153', source153).distance < 2, '153 still covers its source');
});


test('the branch remains when its source streets are cut into more pieces', () => {
  const features = streets.features.flatMap((f) => {
    const points = f.geometry.coordinates;
    if (f.properties.routes !== '483' || points.length < 3) return [f];
    const middle = Math.floor(points.length / 2);
    return [points.slice(0, middle + 1), points.slice(middle)]
      .map((coordinates) => ({ ...f, geometry: { ...f.geometry, coordinates } }));
  });
  const drawn = busStreets({ ...streets, features }, sheet, [], [], [], routes);
  assert.ok(nearestRoute(drawn, '483', falseCorridor).distance > 2.5);
  assert.ok(nearestRoute(drawn, '483', trueCorridor).distance < 2.5);
  assert.ok(nearestRoute(drawn, '153', source153).distance < 2);
});

test('missing source guidance leaves the original strip rule in force', () => {
  const drawn = busStreets(streets, sheet);
  assert.ok(nearestRoute(drawn, '483', falseCorridor).distance < 1);
});

test('keeping the branch uncovers no source point the ordinary rule covered', () => {
  const ordinary = busStreets(streets, sheet);
  const guided = busStreets(streets, sheet, [], [], [], routes);
  for (const route of ['135', '153', '483']) {
    // Every quarter pixel of the route's RTD source line.
    const samples = routes.features.filter((f) => f.properties.route === route)
      .flatMap((f) => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates))
      .flatMap((line) => line.map(at).slice(1).flatMap((b, i) => {
        const a = at(line[i]), n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 4);
        return Array.from({ length: n }, (_, j) => [a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
      }));
    const covered = (drawn, p) => drawn.some((s) => s.routes.split(' ').includes(route) && nearest(s.path, p).d <= 2);
    const lost = samples.filter((p) => covered(ordinary, p) && !covered(guided, p));
    assert.ok(samples.length, `${route} has source samples`);
    assert.equal(lost.length, 0, `${route} loses no covered source point`);
  }
});
