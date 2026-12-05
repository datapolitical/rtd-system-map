import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { SegmentIndex, addLine, distanceToSegment, pixelTolerance, project, sampleLine, unproject, uncoveredIntervals } from '../qa/cross-zoom/geometry.mjs';
import { compareCorridors, compareLabels, compareTerminals, gtfsEndpoints, pickedBusFeatures, rankCandidates, verifyKnownFinds, knownPlaceCounts } from '../qa/cross-zoom/corridors.mjs';
import { compareTopology } from '../qa/cross-zoom/topology.mjs';
import { compareMeetings } from '../qa/cross-zoom/meetings.mjs';
import { drawSheet, sheetAt } from '../scripts/lib/sheets.mjs';
import { DRAWINGS } from '../public/js/sheets/style.js';
import { candidateStatus, summarizeCandidates, verifyReportInputs } from '../qa/cross-zoom/findings.mjs';

const nearPin = (candidate, pin, zoom) => pin.points.some((point) => {
  const a = project(point), b = project([candidate.lon, candidate.lat]);
  return Math.hypot(a[0] - b[0], a[1] - b[1]) <= pixelTolerance(zoom, pin.radius_px);
});

test('all declared frozen screenshot finds are caught before a scan runs', () => {
  assert.equal(verifyKnownFinds().length, 7);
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
  assert.deepEqual(index.closestPoint([102, 6]), [101, 5]);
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
  assert.ok(picked.candidates.some((candidate) => candidate.route === 'A' && candidate.fineGtfsDistanceM < 0.01));
});

test('the suggested review order distinguishes visible marks and selected routes from metadata', () => {
  const item = (route, extra = {}) => ({ route, claim: 'corridor', lon: 0, lat: 0, ...extra });
  const pair = { coarse: { zoom: 10 }, finer: { zoom: 11 }, terminals: { candidates: [item('A', { claim: 'terminal', gtfsDistanceM: 500 })] },
    pickedCorridors: { candidates: [item('B', { mismatch: ['fine', 'gtfs'], spanM: 800, fineGtfsDistanceM: 1, toleranceM: 10 })] },
    pickedTopology: { candidates: [] }, labels: { candidates: [] }, corridors: { candidates: [item('C', { mismatch: ['fine', 'gtfs'], spanM: 3000 })] }, topology: { candidates: [] } };
  assert.deepEqual(rankCandidates([pair]).map((entry) => entry.route), ['A', 'B', 'C']);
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

test('a label reports unsupported placement portions without claiming actual visibility', () => {
  const route = { properties: { kind: 'bus', routes: 'A' }, geometry: { type: 'LineString', coordinates: [[-105, 39.7], [-104.99, 39.7]] } };
  const label = { properties: { kind: 'bus-label', label: 'A' }, geometry: { type: 'LineString', coordinates: [[-105, 39.702], [-104.99, 39.702]] } };
  const source = new SegmentIndex(500);
  addLine(source, route.geometry.coordinates);
  const wrong = compareLabels([route, label], [route], new Map([['A', source]]), { zoom: 15 });
  assert.ok(wrong.candidates.length && wrong.candidates.every((c) => c.placement === 'unverified'));
  label.geometry.coordinates[1] = [-104.99, 39.7];
  assert.ok(compareLabels([route, label], [route], new Map([['A', source]]), { zoom: 15 }).candidates.length);
  label.geometry.coordinates = route.geometry.coordinates;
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

test('a coarse connection is flagged when both endpoint components are disconnected', () => {
  const feature = (coordinates) => ({ properties: { kind: 'bus', routes: 'A' }, geometry: { type: 'LineString', coordinates } });
  const coarse = [feature([[-105, 39.7], [-104.99, 39.7]])];
  const parts = [feature([[-105, 39.7], [-104.997, 39.7]]), feature([[-104.993, 39.7], [-104.99, 39.7]])];
  const source = new SegmentIndex(500);
  for (const part of parts) addLine(source, part.geometry.coordinates);
  const disconnected = compareTopology(coarse, parts, new Map([['A', source]]), { zoom: 15 });
  assert.ok(disconnected.candidates.some((c) => c.claim === 'connection' && c.mismatch.includes('fine') && c.mismatch.includes('gtfs')));
  const connectedSource = new SegmentIndex(500);
  addLine(connectedSource, coarse[0].geometry.coordinates);
  assert.equal(compareTopology(coarse, coarse, new Map([['A', connectedSource]]), { zoom: 15 }).candidates.filter((c) => c.claim === 'connection').length, 0);
});

test('a drawn route meeting is checked geometrically without asserting a transfer', () => {
  const feature = (route, coordinates) => ({ properties: { kind: 'bus', routes: route }, geometry: { type: 'LineString', coordinates } });
  const a = feature('A', [[-105, 39.7], [-104.995, 39.7]]);
  const b = feature('B', [[-104.995, 39.7], [-104.995, 39.705]]);
  const shifted = feature('B', [[-104.993, 39.7], [-104.993, 39.705]]);
  const ia = new SegmentIndex(500), ib = new SegmentIndex(500);
  addLine(ia, a.geometry.coordinates); addLine(ib, shifted.geometry.coordinates);
  const bad = compareMeetings([a, b], [a, shifted], new Map([['A', ia], ['B', ib]]), { zoom: 15 });
  assert.ok(bad.candidates.some((c) => c.claim === 'meeting' && c.transfer === 'not-inferred' && c.mismatch.includes('fine') && c.mismatch.includes('gtfs')));
  const correct = new SegmentIndex(500); addLine(correct, b.geometry.coordinates);
  assert.equal(compareMeetings([a, b], [a, b], new Map([['A', ia], ['B', correct]]), { zoom: 15 }).candidates.length, 0);
});

test('a junction on the middle of a through-line is connected without noding bare crossings', () => {
  const feature = (route, coordinates) => ({ properties: { kind: 'bus', routes: route }, geometry: { type: 'LineString', coordinates } });
  const through = feature('A', [[-105, 39.7], [-104.99, 39.7]]);
  const spur = feature('B', [[-104.995, 39.7], [-104.995, 39.71]]);
  const shifted = feature('B', [[-104.99, 39.705], [-104.99, 39.71]]);
  const a = new SegmentIndex(100), b = new SegmentIndex(100);
  addLine(a, through.geometry.coordinates); addLine(b, shifted.geometry.coordinates);
  const mismatch = compareMeetings([through, spur], [through, shifted], new Map([['A', a], ['B', b]]), { zoom: 16 });
  assert.ok(mismatch.candidates.some((c) => c.mismatch.length === 2));
  const crossing = feature('B', [[-104.995, 39.69], [-104.995, 39.71]]);
  assert.equal(compareMeetings([through, crossing], [through, shifted], new Map([['A', a], ['B', b]]), { zoom: 16 }).candidates.length, 0);
  const source = new SegmentIndex(100);
  addLine(source, through.geometry.coordinates); addLine(source, spur.geometry.coordinates);
  const coarse = feature('A', [[-105, 39.7], [-104.995, 39.7], [-104.995, 39.71]]);
  const fine = [through, { ...spur, properties: { kind: 'bus', routes: 'A' } }];
  assert.equal(compareTopology([coarse], fine, new Map([['A', source]]), { zoom: 16 }).candidates.filter((c) => c.claim === 'connection').length, 0);
});

test('a label attached to its coarse route still checks the closer drawing and GTFS', () => {
  const line = (kind, y) => ({ properties: { kind, routes: 'A', label: 'A' }, geometry: { type: 'LineString', coordinates: [[-105, y], [-104.99, y]] } });
  const source = new SegmentIndex(100); addLine(source, line('bus', 39.71).geometry.coordinates);
  const result = compareLabels([line('bus', 39.7), line('bus-label', 39.7)], [line('bus', 39.71)], new Map([['A', source]]), { zoom: 16 });
  assert.ok(result.candidates.some((c) => c.mismatch.includes('fine') && c.mismatch.includes('gtfs')));
  assert.ok(result.candidates.every((c) => c.placement === 'unverified'));
});

test('deduplication retains every occurrence and ranks corroborated selected geometry', () => {
  const c = { claim: 'corridor', route: 'A', lon: -105, lat: 39.7, path: [[-105, 39.7], [-104.999, 39.7]], fineDistanceM: 100, gtfsDistanceM: 100, fineGtfsDistanceM: 1, toleranceM: 10, spanM: 80 };
  const pair = { coarse: { zoom: 14 }, finer: { zoom: 15 }, pickedCorridors: { candidates: [c, { ...c }] }, corridors: { candidates: [{ ...c }] } };
  const report = summarizeCandidates([pair, { ...pair, coarse: { zoom: 15 }, finer: { zoom: 16 } }]);
  assert.equal(report.rawCandidates, 6); assert.equal(report.groups, 1); assert.equal(report.duplicateOccurrences, 5);
  assert.equal(report.findings[0].occurrences.length, 6); assert.equal(report.findings[0].status, 'confirmed');
  assert.equal(report.findings[0].impactDistanceM, 100);
  assert.equal(candidateStatus({ ...c, fineGtfsDistanceM: 50 }, 'pickedCorridors'), 'source-disagreement');
  assert.equal(candidateStatus({ ...c, gtfsDistanceM: null }, 'pickedCorridors'), 'missing-evidence');
  assert.equal(candidateStatus({ ...c, claim: 'branch' }, 'pickedTopology'), 'needs-topology-evidence');
  assert.equal(candidateStatus({ ...c, claim: 'label' }, 'labels'), 'browser-required');
  const separate = summarizeCandidates([{ ...pair, pickedCorridors: { candidates: [c, { ...c, lon: -104.98, path: [[-104.98, 39.7], [-104.979, 39.7]] }] }, corridors: { candidates: [] } }]);
  assert.equal(separate.groups, 2);
});

test('archived grouping rejects changed inputs and changed combined provenance', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cross-zoom-inputs-'));
  try {
    fs.writeFileSync(path.join(dir, 'input.json'), '{}');
    const hash = createHash('sha256').update('{}').digest('hex');
    const combined = createHash('sha256').update(`input.json\0${hash}\n`).digest('hex');
    const report = { inputHashes: { 'input.json': hash }, inputFingerprint: combined };
    assert.equal(verifyReportInputs(report, dir), combined);
    assert.throws(() => verifyReportInputs({ ...report, inputFingerprint: 'wrong' }, dir), /Combined/);
    fs.writeFileSync(path.join(dir, 'input.json'), '{"changed":true}');
    assert.throws(() => verifyReportInputs(report, dir), /Input hash mismatch/);
  } finally { fs.rmSync(dir, { recursive: true }); }
});

for (const item of JSON.parse(fs.readFileSync(new URL('../qa/cross-zoom/fixtures/known.json', import.meta.url))).filter((item) => item.fixture.startsWith('selected-'))) {
  test(`the build keeps ${item.pin} on its source corridor at every drawing scale`, () => {
    const fixture = JSON.parse(fs.readFileSync(new URL(`../qa/cross-zoom/fixtures/${item.fixture}`, import.meta.url)));
    const route = item.routes[0], all = (features) => ({ type: 'FeatureCollection', features });
    const guide = { type: 'Feature', properties: { mode: 'bus', route }, geometry: { type: 'MultiLineString', coordinates: fixture.sourceSegments } };
    const source = new SegmentIndex(500);
    for (const line of fixture.sourceSegments) addLine(source, line);
    const fine = fixture.sourceSegments.map((coordinates) => ({ properties: { kind: 'bus', routes: route }, geometry: { type: 'LineString', coordinates } }));
    for (const { zoom } of DRAWINGS.slice(0, -1)) {
      const sheet = sheetAt(zoom);
      const streets = all(fixture.coarse.map((f) => ({ ...f, properties: { cls: 'c30', routes: route, n: 1, hw: 30, zoom: sheet.streets } })));
      const drawn = drawSheet({ routes: all([guide]), streets, stations: all([]), stops: all([]), terminals: null }, sheet);
      const picked = pickedBusFeatures(drawn.features);
      assert.ok(picked.length, `route remains drawn at ${zoom}`);
      const result = compareCorridors(picked, fine, new Map([[route, source]]), { zoom });
      assert.equal(result.candidates.length, 0, `${route} source corridor at zoom ${zoom}`);
    }
  });
}

test('current-place counts catch the original fault and preserve missing evidence', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('../qa/cross-zoom/fixtures/known.json', import.meta.url)));
  const item = manifest.find((item) => item.fixture.startsWith('selected-'));
  const fixture = JSON.parse(fs.readFileSync(new URL(`../qa/cross-zoom/fixtures/${item.fixture}`, import.meta.url)));
  const source = new SegmentIndex(500); for (const line of fixture.sourceSegments) addLine(source, line);
  const result = compareCorridors(fixture.coarse, fixture.finer, new Map([[item.routes[0], source]]), { zoom: fixture.zooms[0] });
  const pair = { coarse: { zoom: fixture.zooms[0] }, finer: { zoom: fixture.zooms[1] }, pickedCorridors: result };
  const find = (p) => knownPlaceCounts([p]).find((f) => f.id === item.pin);
  assert.ok(find(pair).count > 0); assert.equal(find(pair).status, 'contradiction');
  assert.equal(find({ ...pair, pickedCorridors: { candidates: [], unknownRoutes: [] } }).status, 'clean');
  assert.equal(find({ ...pair, pickedCorridors: { candidates: [], unknownRoutes: item.routes } }).status, 'incomplete');
});
