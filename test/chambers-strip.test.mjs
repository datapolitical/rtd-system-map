// Frozen RTD street/source extract from the fresh 2026-11-29 build, using
// GTFS SHA-256 a80cf0a40b2d282811d7ce9417395a01bdebc052e03791bf5058541f5acb2867.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { busStreets, nearest, sheetAt, toPx } from '../scripts/lib/sheets.mjs';

const { streets, routes } = JSON.parse(readFileSync(new URL('./fixtures/chambers-strip.json', import.meta.url)));
const sheet = sheetAt(10);
const at = (p) => toPx(p, sheet.zoom);
const north = at([-104.81034, 39.636]);
const west = at([-104.816, 39.63849]);
const branch = at([-104.816, 39.6354]);
const shared = at([-104.824, 39.63849]);
const nearestRoute = (drawn, route, point) => drawn
  .filter((s) => s.routes.split(' ').includes(route))
  .map((s) => ({ ...s, distance: nearest(s.path, point).d }))
  .sort((a, b) => a.distance - b.distance)[0];

test('a branch stays on its source rather than the two other streets', () => {
  const drawn = busStreets(streets, sheet, [], [], [], routes);
  assert.ok(nearestRoute(drawn, '135', north).distance > 2.5, '135 stays off the 153 leg');
  assert.ok(nearestRoute(drawn, '135', west).distance > 2.5, '135 stays off the 139 leg');
  const own = nearestRoute(drawn, '135', branch);
  assert.ok(own.distance < 1, '135 keeps its branch');
  assert.deepEqual([own.routes, own.cls, own.hw], ['135', 'c60', 60]);
  const oneFiftyThree = nearestRoute(drawn, '153', north);
  assert.ok(oneFiftyThree.distance < 1);
  assert.deepEqual([oneFiftyThree.routes, oneFiftyThree.cls, oneFiftyThree.hw], ['153', 'c15', 15]);
  const oneThirtyNine = nearestRoute(drawn, '139', west);
  assert.ok(oneThirtyNine.distance < 1);
  assert.deepEqual([oneThirtyNine.routes, oneThirtyNine.cls, oneThirtyNine.hw], ['139', 'c60', 60]);
  const together = nearestRoute(drawn, '135', shared);
  assert.ok(together.distance < 1);
  assert.deepEqual([together.routes.split(' ').sort(), together.cls, together.hw], [['135', '139'], 'c30', 30]);
});


test('the branch remains when its source streets are cut into more pieces', () => {
  const features = streets.features.flatMap((f) => {
    const points = f.geometry.coordinates;
    if (f.properties.routes !== '135' || points.length < 3) return [f];
    const middle = Math.floor(points.length / 2);
    return [points.slice(0, middle + 1), points.slice(middle)]
      .map((coordinates) => ({ ...f, geometry: { ...f.geometry, coordinates } }));
  });
  const drawn = busStreets({ ...streets, features }, sheet, [], [], [], routes);
  assert.ok(nearestRoute(drawn, '135', north).distance > 2.5);
  assert.ok(nearestRoute(drawn, '135', west).distance > 2.5);
  assert.ok(nearestRoute(drawn, '135', branch).distance < 2);
});

test('without a route guide the existing strip behavior remains', () => {
  const drawn = busStreets(streets, sheet);
  assert.ok(nearestRoute(drawn, '135', north).distance < 1);
  assert.ok(nearestRoute(drawn, '135', west).distance < 1);
});
