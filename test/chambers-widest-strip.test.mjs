// The widest drawing of the junction in route483-strip.json (a frozen RTD
// street/source extract), where the legs of route 135's junction are too short
// to read as streets of their own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { busStreets, nearest, sheetAt, toPx } from '../scripts/lib/sheets.mjs';

const { streets, routes } = JSON.parse(readFileSync(new URL('./fixtures/route483-strip.json', import.meta.url)));
const sheet = sheetAt(8.75);
const at = (p) => toPx(p, sheet.zoom);
const alongChambers = at([-104.81256, 39.63754]);
const alongQuincy = at([-104.81429, 39.63854]);
const off = (drawn, route, point) => Math.min(...drawn.filter((s) => s.routes.split(' ').includes(route)).map((s) => nearest(s.path, point).d));
// Every quarter pixel of a route's RTD source line.
const samples = (route) => routes.features.filter((f) => f.properties.route === route)
  .flatMap((f) => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates))
  .flatMap((line) => line.map(at).slice(1).flatMap((b, i) => {
    const a = at(line[i]), n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 4);
    return Array.from({ length: n }, (_, j) => [a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
  }));

function check(drawn) {
  assert.ok(off(drawn, '135', alongChambers) > 2, '135 stays off the 153 leg');
  assert.ok(off(drawn, '135', alongQuincy) > 2, '135 stays off the 139 leg');
  assert.ok(off(drawn, '153', alongChambers) < 1, '153 keeps its leg');
  assert.ok(off(drawn, '139', alongQuincy) < 1, '139 keeps its leg');
}

test('the widest drawing keeps route 135 on its own branch at a short-legged junction', () => {
  check(busStreets(streets, sheet, [], [], [], routes));
});

test('the branch is kept when its source streets are cut into more pieces', () => {
  const features = streets.features.flatMap((f) => {
    const points = f.geometry.coordinates;
    if (f.properties.routes !== '135' || points.length < 3) return [f];
    const middle = Math.floor(points.length / 2);
    return [points.slice(0, middle + 1), points.slice(middle)]
      .map((coordinates) => ({ ...f, geometry: { ...f.geometry, coordinates } }));
  });
  check(busStreets({ ...streets, features }, sheet, [], [], [], routes));
});

test('keeping route 135 there uncovers no source point the ordinary rules covered', () => {
  const ordinary = busStreets(streets, sheet);
  const guided = busStreets(streets, sheet, [], [], [], routes);
  for (const route of ['135', '153', '483']) {
    const all = samples(route);
    assert.ok(all.length, `${route} has source samples`);
    assert.equal(all.filter((p) => off(ordinary, route, p) <= 2 && off(guided, route, p) > 2).length, 0, `${route} loses no covered source point`);
  }
});
