// The widest drawing of the junction in route11-monaco.json (a frozen RTD
// street/source extract round South Monaco Parkway and Leetsdale Drive), where
// route 11's own branch along Mississippi is a side of a small triangle whose
// legs are just over the slim-strip width and whose ends share no onward
// service with either leg.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { busStreets, nearest, sheetAt, toPx } from '../scripts/lib/sheets.mjs';

const { streets, routes } = JSON.parse(readFileSync(new URL('./fixtures/route11-monaco.json', import.meta.url)));
const sheet = sheetAt(8.75);
const at = (p) => toPx(p, sheet.zoom);
const monacoNorth = at([-104.9153, 39.7025]);
const monacoSouth = at([-104.9140, 39.6900]);
const leetsdale = at([-104.9090, 39.7022]);
const mississippi = at([-104.9090, 39.6983]);
const off = (drawn, route, point) => Math.min(...drawn.filter((s) => s.routes.split(' ').includes(route)).map((s) => nearest(s.path, point).d));
// Every quarter pixel of a route's RTD source line.
const samples = (route) => routes.features.filter((f) => f.properties.route === route)
  .flatMap((f) => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates))
  .flatMap((line) => line.map(at).slice(1).flatMap((b, i) => {
    const a = at(line[i]), n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 4);
    return Array.from({ length: n }, (_, j) => [a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
  }));

function check(drawn, { monaco = true } = {}) {
  assert.ok(off(drawn, '11', monacoNorth) > 2, '11 stays off Monaco');
  assert.ok(off(drawn, '11', leetsdale) > 2, '11 stays off Leetsdale');
  assert.ok(off(drawn, '11', mississippi) < 2, '11 keeps its Mississippi branch, within the two-pixel tolerance');
  if (!monaco) return;
  assert.ok(off(drawn, '65', monacoNorth) < 1, '65 stays on Monaco north of the junction');
  assert.ok(off(drawn, '65', monacoSouth) < 1, '65 stays on Monaco south of the junction');
}

test('the widest drawing keeps route 11 on Mississippi at Monaco/Leetsdale', () => {
  check(busStreets(streets, sheet, [], [], [], routes));
});

test('route 11 keeps its branch when its source streets are cut into more pieces', () => {
  const features = streets.features.flatMap((f) => {
    const points = f.geometry.coordinates;
    if (f.properties.routes !== '11' || points.length < 3) return [f];
    const middle = Math.floor(points.length / 2);
    return [points.slice(0, middle + 1), points.slice(middle)]
      .map((coordinates) => ({ ...f, geometry: { ...f.geometry, coordinates } }));
  });
  // Route 65's own place on Monaco depends on how RTD cuts these streets; the
  // rule guards route 11's branch, so only that is required here.
  check(busStreets({ ...streets, features }, sheet, [], [], [], routes), { monaco: false });
});

test('the accepted coverage exception stays just past two pixels', () => {
  // Chris accepted on 2026-12-04 that keeping 11 here may move a few
  // neighbouring source samples just past the two-pixel tolerance (at most
  // 2.16 px in the full build). Hold that bound: nothing moves farther.
  const ordinary = busStreets(streets, sheet);
  const guided = busStreets(streets, sheet, [], [], [], routes);
  for (const route of ['11', '65', '83', '10', '3', '3L', '6', '73', 'PD']) {
    const all = samples(route);
    assert.ok(all.length, `${route} has source samples`);
    const moved = all.filter((p) => off(ordinary, route, p) <= 2 && off(guided, route, p) > 2);
    assert.ok(moved.every((p) => off(guided, route, p) <= 2.2), `${route}: no covered source point moves past 2.2 px`);
    assert.ok(moved.length <= 2, `${route}: at most two covered source points move past 2 px`);
  }
});
