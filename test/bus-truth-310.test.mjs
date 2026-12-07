// Frozen street and RTD route-guide extract from the 2026-12-06 build (GTFS
// SHA-256 bad63717cd9343504e464b37ba032302a4dc7f8c06244941686a1441f98b65d1),
// around S Chambers Rd/Pheasant Run (483) and S Monaco Pkwy/Leetsdale (11).
// Issue #310: the widest drawing must not carry a route along streets it does not take.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { busStreets, nearest, sheetAt, toPx } from '../scripts/lib/sheets.mjs';

const { streets, routes } = JSON.parse(readFileSync(new URL('./fixtures/bus-truth-310.json', import.meta.url)));
const sheet = sheetAt(8.75);
const sample = (path, step = 1) => {
  const out = [];
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let j = 0; j < n; j++) out.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
  }
  out.push(path.at(-1));
  return out;
};
const guidesOf = (route) => routes.features
  .filter((f) => f.properties.route === route)
  .flatMap((f) => (f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates]).map((l) => l.map((p) => toPx(p, sheet.zoom))));
// Samples of the route's drawn streets within `radius` px of the place that lie more than 2.5 px from its guide.
const offGuide = (drawn, route, place, radius = 40) => {
  const c = toPx(place, sheet.zoom);
  const guides = guidesOf(route);
  return drawn.filter((s) => s.routes.split(' ').includes(route))
    .flatMap((s) => sample(s.path))
    .filter((p) => Math.hypot(p[0] - c[0], p[1] - c[1]) < radius && guides.every((g) => nearest(g, p).d > 2.5)).length;
};

test('route 483 stays on its own branch at Chambers/Pheasant Run', () => {
  const drawn = busStreets(streets, sheet, [], [], [], routes);
  assert.equal(offGuide(drawn, '483', [-104.8127, 39.6354]), 0);
});

test('route 11 stays on its own street at Monaco/Leetsdale', () => {
  const drawn = busStreets(streets, sheet, [], [], [], routes);
  assert.equal(offGuide(drawn, '11', [-104.91, 39.7027]), 0);
});

// Frozen extracts of the same build: S Chambers Rd/Quincy (135, zoom 8.75: a moved corner bent the
// diagonal through itself) and S Monaco Pkwy/Leetsdale (11, zoom 10: a strip with one side on the guide).
const wide = JSON.parse(readFileSync(new URL('./fixtures/bus-truth-310-wide.json', import.meta.url)));
for (const [route, zoom, place, radius] of [['135', 8.75, [-104.8135, 39.6386], 30], ['11', 10, [-104.9095, 39.7008], 25]]) {
  test(`route ${route} stays on its own streets at zoom ${zoom}`, () => {
    const data = wide[route], at = sheetAt(zoom), c = toPx(place, zoom);
    const guides = data.routes.features.filter((f) => f.properties.route === route)
      .flatMap((f) => (f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates]).map((l) => l.map((p) => toPx(p, zoom))));
    const mine = busStreets(data.streets, at, [], [], [], data.routes).filter((s) => s.routes.split(' ').includes(route)).flatMap((s) => sample(s.path))
      .filter((p) => Math.hypot(p[0] - c[0], p[1] - c[1]) < radius);
    assert.ok(mine.length, 'the route is drawn there');
    assert.equal(mine.filter((p) => guides.every((g) => nearest(g, p).d > 2.5)).length, 0);
  });
}

test('without source guides the ordinary strip rule is unchanged', () => {
  const drawn = busStreets(streets, sheet);
  assert.ok(offGuide(drawn, '483', [-104.8127, 39.6354]) > 0, 'control: the fault is present without guides');
});
