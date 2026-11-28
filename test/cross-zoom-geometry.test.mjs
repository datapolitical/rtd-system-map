import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SegmentIndex, addLine, distanceToSegment, pixelTolerance, project, sampleLine, unproject, uncoveredIntervals } from '../qa/cross-zoom/geometry.mjs';
import { compareCorridors, compareLabels, compareTerminals, gtfsEndpoints, pickedBusFeatures, verifyKnownFinds } from '../qa/cross-zoom/corridors.mjs';
import { compareTopology } from '../qa/cross-zoom/topology.mjs';

const nearPin = (candidate, pin, zoom) => pin.points.some((point) => {
  const a = project(point), b = project([candidate.lon, candidate.lat]);
  return Math.hypot(a[0] - b[0], a[1] - b[1]) <= pixelTolerance(zoom, pin.radius_px);
});

test('all declared frozen screenshot finds are caught before a scan runs', () => {
  assert.equal(verifyKnownFinds().length, 3);
});

test('a long line is tested between vertices and finds a displaced middle', () => {
  const coarse = [[-105, 39.7], [-104.98, 39.7]];
  const finer = [[-105, 39.7], [-104.99, 39.705], [-104.98, 39.7]];
  const index = new SegmentIndex(500);
  addLine(index, finer);
  const tolerance = pixelTolerance(15, 8);
  const samples = sampleLine(coarse, tolerance / 2);
  assert.ok(index.nearest(samples[0], tolerance) < 0.01);
  assert.ok(samples.some((point) => index.nearest(point, tolerance) === Infinity));
  assert.ok(index.nearest(samples.at(-1), tolerance) < 0.01);
});

test('index searches cell boundaries, and zoom tolerance halves per level', () => {
  const index = new SegmentIndex(100);
  index.add([99, 5], [101, 5]);
  assert.equal(index.nearest([102, 6], 3), Math.SQRT2);
  assert.equal(index.nearest([102, 6], 0.5), Infinity);
  assert.equal(pixelTolerance(13, 8), 2 * pixelTolerance(14, 8));
  const point = [-104.9, 39.7];
  const back = unproject(project(point));
  assert.ok(Math.abs(back[0] - point[0]) < 1e-9 && Math.abs(back[1] - point[1]) < 1e-9);
});

test('segment coverage finds a narrow gap between supported stretches', () => {
  const index = new SegmentIndex(20);
  index.add([0, 0], [40, 0]);
  index.add([60, 0], [100, 0]);
  const gap = uncoveredIntervals([0, 0], [100, 0], index, 9.9);
  assert.equal(gap.length, 1);
  assert.ok(Math.abs(gap[0][0] - 0.499) < 1e-9 && Math.abs(gap[0][1] - 0.501) < 1e-9);
  index.add([50, 0], [50, 0]);
  assert.deepEqual(uncoveredIntervals([0, 0], [100, 0], index, 9.9), []);
});

test('segment coverage agrees with independent point distances across varied geometries', () => {
  let seed = 913;
  const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 100;
  for (let trial = 0; trial < 30; trial++) {
    const a = [random(), random()], b = [random(), random()], index = new SegmentIndex(20), segments = [];
    for (let i = 0; i < 5; i++) { const c = [random(), random()], d = [random(), random()]; segments.push([c, d]); index.add(c, d); }
    const radius = 7, gaps = uncoveredIntervals(a, b, index, radius);
    assert.equal(index.nearest(a), Math.min(...segments.map(([c, d]) => distanceToSegment(a, c, d))));
    for (let i = 1; i < 100; i++) {
      const t = i / 100, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const distance = Math.min(...segments.map(([c, d]) => distanceToSegment(p, c, d)));
      if (Math.abs(distance - radius) < 1e-7) continue;
      assert.equal(gaps.some(([lo, hi]) => t > lo && t < hi), distance > radius);
    }
  }
});

test('compares each route separately and reports missing evidence', () => {
  const line = (route, coordinates) => ({ properties: { kind: 'bus', routes: route }, geometry: { type: 'LineString', coordinates } });
  const coarse = [line('A, B', [[-105, 39.7], [-104.99, 39.7]])];
  const fine = [line('A', [[-105, 39.702], [-104.99, 39.702]])];
  const source = new SegmentIndex(500);
  addLine(source, [[-105, 39.7], [-104.99, 39.7]]);
  const result = compareCorridors(coarse, fine, new Map([['A', source]]), { zoom: 15 });
  assert.ok(result.candidates.length);
  assert.ok(result.candidates.every((candidate) => candidate.route === 'A' && candidate.gtfsDistanceM < candidate.toleranceM && candidate.fineDistanceM > candidate.toleranceM));
  assert.deepEqual(result.unknownRoutes, ['B']);
  const missingFine = compareCorridors([line('A', [[-105, 39.704], [-104.99, 39.704]])], [], new Map([['A', source]]), { zoom: 15 });
  assert.ok(missingFine.candidates.length && missingFine.candidates.every((c) => c.fineDistanceM === null && c.gtfsDistanceM > c.toleranceM));
  assert.deepEqual(missingFine.unknownRoutes, ['A']);
});

test('a picked route is checked even when ordinary strokes are correct', () => {
  const straight = [[-105, 39.7], [-104.99, 39.7]];
  const detour = [[-105, 39.7], [-104.995, 39.704], [-104.99, 39.7]];
  const feature = (kind, coordinates) => ({ properties: { kind, routes: 'A' }, geometry: { type: 'LineString', coordinates } });
  const source = new SegmentIndex(500);
  addLine(source, straight);
  const gtfs = new Map([['A', source]]);
  assert.equal(compareCorridors([feature('bus', straight)], [feature('bus', straight)], gtfs, { zoom: 15 }).candidates.length, 0);
  const picked = compareCorridors(pickedBusFeatures([feature('route-line', detour)]), pickedBusFeatures([feature('route-line', straight)]), gtfs, { zoom: 15 });
  assert.ok(picked.candidates.some((candidate) => candidate.route === 'A'));
});

test('a terminal mark is compared to trip endpoints, including short turns', () => {
  const routes = [{ properties: { mode: 'bus', route: 'A', gtfs: 'A' } }];
  const text = {
    'routes.txt': 'route_id,route_short_name\na,A\n',
    'trips.txt': 'trip_id,route_id\nt,a\n',
    'stops.txt': 'stop_id,stop_lon,stop_lat\nx,-105,39.7\ny,-104.99,39.7\n',
    'stop_times.txt': 'trip_id,stop_id,stop_sequence\nt,x,1\nt,y,2\n',
  };
  const endpoints = gtfsEndpoints(text, routes);
  const coarse = [{ properties: { kind: 'bus-end', routes: 'A' }, geometry: { type: 'Point', coordinates: [-104.995, 39.7] } }];
  const fine = [{ properties: { kind: 'bus', routes: 'A' }, geometry: { type: 'LineString', coordinates: [[-105, 39.7], [-104.99, 39.7]] } }];
  const result = compareTerminals(coarse, fine, endpoints, { zoom: 15 });
  assert.equal(result.candidates.length, 1);
  assert.ok(result.candidates[0].gtfsDistanceM > result.candidates[0].toleranceM);
  assert.ok(result.candidates[0].fineDistanceM < 0.01);
  coarse[0].geometry.coordinates = [-105, 39.7];
  assert.equal(compareTerminals(coarse, fine, endpoints, { zoom: 15 }).candidates.length, 0);
  text['stop_times.txt'] = 'trip_id,stop_id,stop_sequence\nt,missing,0\nt,x,1\nt,y,2\n';
  const incomplete = gtfsEndpoints(text, routes);
  assert.deepEqual(compareTerminals(coarse, fine, incomplete, { zoom: 15 }).unknownRoutes, ['A']);
});

test('a label only flags a route absent from its entire placement line', () => {
  const route = { properties: { kind: 'bus', routes: 'A' }, geometry: { type: 'LineString', coordinates: [[-105, 39.7], [-104.99, 39.7]] } };
  const label = { properties: { kind: 'bus-label', label: 'A' }, geometry: { type: 'LineString', coordinates: [[-105, 39.702], [-104.99, 39.702]] } };
  const source = new SegmentIndex(500);
  addLine(source, route.geometry.coordinates);
  assert.equal(compareLabels([route, label], [route], new Map([['A', source]]), { zoom: 15 }).candidates.length, 1);
  label.geometry.coordinates[1] = [-104.99, 39.7];
  assert.equal(compareLabels([route, label], [route], new Map([['A', source]]), { zoom: 15 }).candidates.length, 0);
  const absent = compareLabels([label], [route], new Map([['A', source]]), { zoom: 15 });
  assert.equal(absent.candidates.length, 1);
  assert.equal(absent.candidates[0].coarseDistanceM, null);
});

test('the recovered preview flags both routes at the pinned terminal circle', () => {
  const fixture = JSON.parse(fs.readFileSync(new URL('../qa/cross-zoom/fixtures/aurora-terminal.json', import.meta.url)));
  const finds = JSON.parse(fs.readFileSync(new URL('../qa/recall/finds.json', import.meta.url))).finds;
  const pin = finds.find((f) => f.id === 'cross-zoom-quebec-terminal');
  assert.ok(pin && pin.seen_on.includes(fixture.drawing));
  const endpoints = { points: new Map(Object.entries(fixture.endpoints).map(([route, points]) => [route, points.map(project)])), incomplete: new Set(fixture.incomplete) };
  const result = compareTerminals(fixture.coarse, fixture.finer, endpoints, { zoom: fixture.zooms[0] });
  assert.deepEqual(result.candidates.map((f) => f.route).sort(), ['73', '83']);
  assert.ok(result.candidates.every((f) => pin.points.some(([lon, lat]) => Math.abs(lon - f.lon) < 1e-8 && Math.abs(lat - f.lat) < 1e-8)));
});

test('the recovered preview flags route 11 on the Monaco detour', () => {
  const fixture = JSON.parse(fs.readFileSync(new URL('../qa/cross-zoom/fixtures/monaco-route11.json', import.meta.url)));
  const finds = JSON.parse(fs.readFileSync(new URL('../qa/recall/finds.json', import.meta.url))).finds;
  const pin = finds.find((f) => f.id === 'cross-zoom-11-monaco-detour');
  assert.ok(pin && pin.seen_on.includes(fixture.drawing));
  const source = new SegmentIndex(500);
  for (const line of fixture.sourceSegments) addLine(source, line);
  const result = compareCorridors(fixture.coarse, fixture.finer, new Map([['11', source]]), { zoom: fixture.zooms[0] });
  assert.ok(result.candidates.some((c) => c.route === '11' && nearPin(c, pin, fixture.zooms[0])
    && c.fineDistanceM > c.toleranceM && c.gtfsDistanceM > c.toleranceM));
});

test('the recovered preview flags route 135 on the Chambers detour', () => {
  const fixture = JSON.parse(fs.readFileSync(new URL('../qa/cross-zoom/fixtures/route135-chambers.json', import.meta.url)));
  const finds = JSON.parse(fs.readFileSync(new URL('../qa/recall/finds.json', import.meta.url))).finds;
  const pin = finds.find((f) => f.id === 'cross-zoom-135-chambers-detour');
  assert.ok(pin && pin.seen_on.includes(fixture.drawing));
  const source = new SegmentIndex(500);
  for (const line of fixture.sourceSegments) addLine(source, line);
  const wide = compareCorridors(fixture.coarse, fixture.finer, new Map([['135', source]]), { zoom: fixture.zooms[1] });
  assert.ok(wide.candidates.some((c) => c.route === '135' && nearPin(c, pin, fixture.zooms[1])
    && c.fineDistanceM > c.toleranceM && c.gtfsDistanceM > c.toleranceM));
  const widest = compareCorridors(fixture.widest, fixture.wide, new Map([['135', source]]), { zoom: fixture.zooms[0] });
  assert.ok(widest.candidates.some((c) => c.route === '135' && nearPin(c, pin, fixture.zooms[0]) && c.gtfsDistanceM > c.toleranceM));
});

test('a loop shown by the coarse drawing is checked against finer and GTFS paths', () => {
  const loop = [[-105, 39.7], [-104.995, 39.7], [-104.9975, 39.704], [-105, 39.7]];
  const straight = [[-105, 39.7], [-104.995, 39.7]];
  const feature = (coordinates) => ({ properties: { kind: 'bus', routes: 'A' }, geometry: { type: 'LineString', coordinates } });
  const source = new SegmentIndex(500);
  addLine(source, straight);
  const mismatch = compareTopology([feature(loop)], [feature(straight)], new Map([['A', source]]), { zoom: 15 });
  assert.ok(mismatch.candidates.some((c) => c.claim === 'loop' && c.route === 'A'));
  const loopSource = new SegmentIndex(500);
  addLine(loopSource, loop);
  const matched = compareTopology([feature(loop)], [feature(loop)], new Map([['A', loopSource]]), { zoom: 15 });
  assert.equal(matched.candidates.filter((c) => c.claim === 'loop').length, 0);
  // Gaps shorter than the coarse tolerance between directional paths do not
  // establish that the loop is absent from GTFS.
  const splitSource = new SegmentIndex(500);
  for (let i = 1; i < loop.length; i++) {
    const a = loop[i - 1], b = loop[i];
    addLine(splitSource, [[a[0] + (b[0] - a[0]) * 0.01, a[1] + (b[1] - a[1]) * 0.01], [a[0] + (b[0] - a[0]) * 0.99, a[1] + (b[1] - a[1]) * 0.99]]);
  }
  const split = compareTopology([feature(loop)], [feature(loop)], new Map([['A', splitSource]]), { zoom: 15 });
  assert.equal(split.candidates.filter((c) => c.claim === 'loop').length, 0);
});
