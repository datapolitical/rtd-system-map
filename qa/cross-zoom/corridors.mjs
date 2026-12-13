// Compare the corridors asserted by bus strokes with the next drawing and
// GTFS. Results are candidates: connectivity and label claims need separate
// checks, and a mismatch alone does not establish which source is correct.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as defaultStyle from '../../public/js/sheets/style.js';
import { csvRows, loadGtfs, readCsv, shapePoints } from '../../scripts/lib/gtfs.mjs';
import { SegmentIndex, addLine, pixelTolerance, project, unproject, uncoveredIntervals } from './geometry.mjs';
import { compareTopology } from './topology.mjs';
import { compareMeetings } from './meetings.mjs';

const splitRoutes = (s = '') => s.split(/,\s*/).map((r) => r.trim()).filter(Boolean);
const featureCollection = (file) => {
  const value = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (value.type !== 'FeatureCollection' || !Array.isArray(value.features)) throw new Error(`${file} is not a GeoJSON feature collection`);
  return value.features;
};

export function drawingPlan(dir, drawings = defaultStyle.DRAWINGS ?? defaultStyle.SHEETS) {
  const ids = fs.readdirSync(dir).map((name) => /^sheet-(\d+(?:\.\d+)?)\.geojson$/.exec(name)).filter(Boolean).map((m) => +m[1]);
  return ids.sort((a, b) => a - b).map((id) => {
    const exact = drawings.find((s) => s.id === id);
    if (!exact || !Number.isFinite(exact.zoom)) throw new Error(`No declared zoom for drawing ${id}; supply the style module from the build`);
    return { id, zoom: exact.zoom, file: path.join(dir, `sheet-${id}.geojson`) };
  });
}

export function busIndexes(features, size) {
  const indexes = new Map();
  for (const f of features) {
    if (f.properties?.kind !== 'bus' || f.geometry?.type !== 'LineString') continue;
    for (const route of splitRoutes(f.properties.routes)) {
      if (!indexes.has(route)) indexes.set(route, new SegmentIndex(size));
      addLine(indexes.get(route), f.geometry.coordinates);
    }
  }
  return indexes;
}

function gtfsRouteNames(text, routes) {
  const names = new Map();
  for (const f of routes) {
    const p = f.properties;
    if (p.mode !== 'bus') continue;
    for (const id of (p.gtfs ?? '').split(/\s+/).filter(Boolean)) {
      if (!names.has(id)) names.set(id, new Set());
      names.get(id).add(p.route);
    }
  }
  const routeNames = new Map();
  for (const route of readCsv(text['routes.txt'])) {
    const mapped = names.get(route.route_short_name) ?? names.get(route.route_id);
    if (mapped) routeNames.set(route.route_id, mapped);
  }
  return routeNames;
}

export function gtfsIndexes(text, routes, size) {
  const routeNames = gtfsRouteNames(text, routes);
  const shapes = new Map();
  for (const trip of readCsv(text['trips.txt'])) {
    if (!trip.shape_id || !routeNames.has(trip.route_id)) continue;
    if (!shapes.has(trip.shape_id)) shapes.set(trip.shape_id, new Set());
    for (const route of routeNames.get(trip.route_id)) shapes.get(trip.shape_id).add(route);
  }
  const indexes = new Map(), points = shapePoints(text);
  for (const [shape, routesForShape] of shapes) {
    const line = points.get(shape);
    if (!line || line.length < 2) continue;
    for (const route of routesForShape) {
      if (!indexes.has(route)) indexes.set(route, new SegmentIndex(size));
      addLine(indexes.get(route), line);
    }
  }
  return indexes;
}

// Every actual trip endpoint, including short turns and both directions. A
// shape endpoint alone is not a trip endpoint. Missing stops remain unknown.
export function gtfsEndpoints(text, routes) {
  const routeNames = gtfsRouteNames(text, routes);
  const trips = new Map(readCsv(text['trips.txt']).filter((t) => routeNames.has(t.route_id)).map((t) => [t.trip_id, routeNames.get(t.route_id)]));
  const stops = new Map(readCsv(text['stops.txt']).filter((s) => s.stop_lat && s.stop_lon && Number.isFinite(+s.stop_lat) && Number.isFinite(+s.stop_lon)).map((s) => [s.stop_id, project([+s.stop_lon, +s.stop_lat])]));
  const rows = csvRows(text['stop_times.txt']);
  const header = rows.next().value ?? [];
  const [tripCol, stopCol, sequenceCol] = ['trip_id', 'stop_id', 'stop_sequence'].map((name) => header.indexOf(name));
  if ([tripCol, stopCol, sequenceCol].includes(-1)) throw new Error('GTFS stop_times is missing endpoint columns');
  const byTrip = new Map();
  for (const row of rows) {
    const names = trips.get(row[tripCol]), point = stops.get(row[stopCol]), seq = Number(row[sequenceCol]);
    if (!names || !row[sequenceCol] || !Number.isFinite(seq)) continue;
    const ends = byTrip.get(row[tripCol]) ?? { names, min: Infinity, max: -Infinity };
    if (seq < ends.min) { ends.min = seq; ends.first = point; }
    if (seq > ends.max) { ends.max = seq; ends.last = point; }
    byTrip.set(row[tripCol], ends);
  }
  const result = new Map(), incomplete = new Set();
  for (const [trip, names] of trips) if (!byTrip.has(trip)) for (const route of names) incomplete.add(route);
  for (const ends of byTrip.values()) for (const route of ends.names) {
    if (!result.has(route)) result.set(route, new Map());
    if (!ends.first || !ends.last) incomplete.add(route);
    for (const point of [ends.first, ends.last]) if (point) result.get(route).set(point.join(','), point);
  }
  return { points: new Map([...result].map(([route, points]) => [route, [...points.values()]])), incomplete };
}

export function compareTerminals(coarse, finer, endpoints, { zoom, pixels = 8 } = {}) {
  const tolerance = pixelTolerance(zoom, pixels), next = busIndexes(finer, Math.max(tolerance, 250));
  const candidates = [], unknownRoutes = new Set();
  for (const feature of coarse) {
    if (feature.properties?.kind !== 'bus-end' || feature.geometry?.type !== 'Point') continue;
    const point = project(feature.geometry.coordinates), [lon, lat] = feature.geometry.coordinates;
    const scale = Math.cos(lat * Math.PI / 180);
    for (const route of splitRoutes(feature.properties.routes)) {
      const ends = endpoints.points.get(route), fine = next.get(route);
      if (!ends?.length || endpoints.incomplete.has(route)) { unknownRoutes.add(route); continue; }
      if (!fine) unknownRoutes.add(route);
      let distance = Infinity;
      for (const end of ends) distance = Math.min(distance, Math.hypot(point[0] - end[0], point[1] - end[1]));
      if (distance > tolerance) candidates.push({ route, lon, lat, claim: 'terminal', gtfsDistanceM: distance * scale, fineDistanceM: fine ? fine.nearest(point) * scale : null, toleranceM: tolerance * scale });
    }
  }
  return { candidates, unknownRoutes: [...unknownRoutes].sort() };
}

// A line label can be placed anywhere on its eligible line. Report unsupported
// portions as possible placements, not as proof the label was actually drawn:
// collision placement/visibility is not available from build geometry alone.
export function compareLabels(coarse, finer, gtfs, { zoom, pixels = 8 } = {}) {
  const tolerance = pixelTolerance(zoom, pixels), size = Math.max(tolerance, 250);
  const current = busIndexes(coarse, size), next = busIndexes(finer, size);
  const candidates = [], unknownRoutes = new Set();
  for (const feature of coarse) {
    const { kind, label } = feature.properties ?? {};
    if (!['bus-label', 'bus-stack'].includes(kind) || !label) continue;
    const geometry = feature.geometry;
    const points = geometry?.type === 'LineString' ? geometry.coordinates.map(project)
      : geometry?.type === 'Point' ? [project(geometry.coordinates)] : [];
    if (!points.length) continue;
    for (const route of splitRoutes(label)) {
      const drawn = current.get(route), fine = next.get(route), source = gtfs.get(route);
      if (!fine || !source) unknownRoutes.add(route);
      const emit = (point, path, mismatch) => {
        const [lon, lat] = unproject(point), scale = Math.cos(lat * Math.PI / 180);
        candidates.push({ route, lon, lat, claim: 'label', placement: 'unverified', mismatch, path: path.map(unproject), coarseDistanceM: drawn ? drawn.nearest(point) * scale : null, fineDistanceM: fine ? fine.nearest(point) * scale : null, gtfsDistanceM: source ? source.nearest(point) * scale : null, toleranceM: tolerance * scale });
      };
      if (points.length === 1) {
        const mismatch = [['coarse', drawn], ['fine', fine], ['gtfs', source]].filter(([, index]) => index && index.nearest(points[0], tolerance) === Infinity).map(([name]) => name);
        if (!drawn) mismatch.push('coarse');
        if (mismatch.length) emit(points[0], points, mismatch);
        continue;
      }
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        const gaps = [['coarse', drawn], ['fine', fine], ['gtfs', source]].map(([name, index]) => [name, index ? uncoveredIntervals(a, b, index, tolerance) : name === 'coarse' ? [[0, 1]] : []]);
        const boundaries = [...new Set([0, 1, ...gaps.flatMap(([, intervals]) => intervals.flat())])].sort((a, b) => a - b);
        for (let j = 1; j < boundaries.length; j++) {
          const start = boundaries[j - 1], end = boundaries[j], t = (start + end) / 2;
          const mismatch = gaps.filter(([, intervals]) => intervals.some(([lo, hi]) => t > lo && t < hi)).map(([name]) => name);
          if (!mismatch.length || end - start < 1e-10) continue;
          const first = [a[0] + (b[0] - a[0]) * start, a[1] + (b[1] - a[1]) * start];
          const last = [a[0] + (b[0] - a[0]) * end, a[1] + (b[1] - a[1]) * end];
          emit([(first[0] + last[0]) / 2, (first[1] + last[1]) / 2], [first, last], mismatch);
        }
      }
    }
  }
  return { candidates, unknownRoutes: [...unknownRoutes].sort() };
}

export function compareCorridors(coarse, finer, gtfs, { zoom, pixels = 2 } = {}) {
  const tolerance = pixelTolerance(zoom, pixels);
  const next = busIndexes(finer, Math.max(tolerance, 250));
  const candidates = [];
  const unknownRoutes = new Set();
  for (const f of coarse) {
    if (f.properties?.kind !== 'bus' || f.geometry?.type !== 'LineString') continue;
    const points = f.geometry.coordinates.map(project);
    for (const route of splitRoutes(f.properties.routes)) {
      const fine = next.get(route), source = gtfs.get(route);
      if (!fine || !source) unknownRoutes.add(route);
      if (!fine && !source) continue;
      let group = null;
      const flush = () => {
        if (!group) return;
        let longest = null, total = 0;
        for (let i = 1; i < group.points.length; i++) {
          const a = group.points[i - 1], b = group.points[i], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
          total += length;
          if (!longest || length > longest.length) longest = { a, b, length };
        }
        if (longest) {
          const midpoint = [(longest.a[0] + longest.b[0]) / 2, (longest.a[1] + longest.b[1]) / 2];
          const [lon, lat] = unproject(midpoint), scale = Math.cos(lat * Math.PI / 180);
          const finePoint = fine && source ? fine.closestPoint(midpoint) : null;
          candidates.push({ route, lon, lat, claim: 'corridor', mismatch: group.mismatch, fineDistanceM: fine ? fine.nearest(midpoint) * scale : null, gtfsDistanceM: source ? source.nearest(midpoint) * scale : null, fineGtfsDistanceM: finePoint ? source.nearest(finePoint) * scale : null, toleranceM: tolerance * scale, spanM: total * scale, path: group.points.map(unproject) });
        }
        group = null;
      };
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (!length) continue;
        const missingFine = fine ? uncoveredIntervals(a, b, fine, tolerance) : [];
        const missingGtfs = source ? uncoveredIntervals(a, b, source, tolerance) : [];
        const boundaries = [...new Set([0, 1, ...missingFine.flat(), ...missingGtfs.flat()])].sort((x, y) => x - y);
        for (let k = 1; k < boundaries.length; k++) {
          const start = boundaries[k - 1], end = boundaries[k], t = (start + end) / 2;
          if (end - start <= 1e-10) continue;
          const mismatch = [];
          if (missingFine.some(([lo, hi]) => t > lo - 1e-10 && t < hi + 1e-10)) mismatch.push('fine');
          if (missingGtfs.some(([lo, hi]) => t > lo - 1e-10 && t < hi + 1e-10)) mismatch.push('gtfs');
          if (!mismatch.length) { flush(); continue; }
          const first = [a[0] + (b[0] - a[0]) * start, a[1] + (b[1] - a[1]) * start];
          const last = [a[0] + (b[0] - a[0]) * end, a[1] + (b[1] - a[1]) * end];
          const prior = group?.points.at(-1);
          if (group && (group.mismatch.join(',') !== mismatch.join(',') || Math.hypot(first[0] - prior[0], first[1] - prior[1]) > 1e-6)) flush();
          if (!group) group = { mismatch, points: [first] };
          group.points.push(last);
        }
      }
      flush();
    }
  }
  return { candidates, unknownRoutes: [...unknownRoutes].sort() };
}

// Selected routes are drawn from a separate source. Do not assume that a
// route attached to an unlabelled ordinary stroke is what the pick displays.
export function pickedBusFeatures(features) {
  return features.filter((f) => f.properties?.kind === 'route-line' && f.geometry?.type === 'LineString')
    .map((f) => ({ ...f, properties: { ...f.properties, kind: 'bus' } }));
}

export function addNearestStops(result, stops) {
  const points = stops.filter((f) => f.geometry?.type === 'Point' && f.properties?.name)
    .map((f) => ({ name: f.properties.name, point: project(f.geometry.coordinates) }));
  for (const finding of result.candidates) {
    const at = project([finding.lon, finding.lat]);
    let nearest = null, distance = Infinity;
    for (const stop of points) {
      const d = Math.hypot(at[0] - stop.point[0], at[1] - stop.point[1]);
      if (d < distance) { nearest = stop; distance = d; }
    }
    if (nearest) finding.nearestStop = { name: nearest.name, distanceM: distance * Math.cos(finding.lat * Math.PI / 180) };
  }
}

// Suggested review order, not a finding verdict. Visible end marks and
// selected-route corridors receive priority; metadata-only and unplaced label
// candidates need additional evidence before a rider claim is established.
export function rankCandidates(pairs) {
  const ranking = [];
  for (const pair of pairs) for (const source of ['terminals', 'pickedCorridors', 'pickedTopology', 'labels', 'corridors', 'topology', 'meetings']) {
    for (let index = 0; index < (pair[source]?.candidates.length ?? 0); index++) {
      const c = pair[source].candidates[index];
      const both = c.mismatch?.includes('fine') && c.mismatch?.includes('gtfs');
      const agreement = c.fineGtfsDistanceM != null && c.fineGtfsDistanceM <= c.toleranceM;
      const tier = source === 'terminals' ? 0 : source === 'pickedCorridors' && both && agreement ? 1
        : source === 'pickedTopology' ? 2 : source === 'pickedCorridors' ? 3
          : source === 'labels' ? 4 : source === 'corridors' && both ? 5 : 6;
      const impactDistanceM = Math.max(c.spanM ?? 0, c.claimSpanM ?? 0, c.gtfsDistanceM ?? 0, c.fineDistanceM ?? 0);
      ranking.push({ tier, impactDistanceM, zooms: [pair.coarse.zoom, pair.finer.zoom], source, index, route: c.route, claim: c.claim,
        place: c.nearestStop?.name ?? null, lon: c.lon, lat: c.lat });
    }
  }
  return ranking.sort((a, b) => a.tier - b.tier || b.impactDistanceM - a.impactDistanceM || a.zooms[0] - b.zooms[0] || a.route.localeCompare(b.route));
}

// Run the same checks over the small preserved extracts for each known find.
// The manifest contains evidence-specific route names; the detector itself
// never assumes a particular network.
export function verifyKnownFinds() {
  const dir = fileURLToPath(new URL('./fixtures/', import.meta.url));
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'known.json'), 'utf8'));
  const finds = JSON.parse(fs.readFileSync(new URL('../recall/finds.json', import.meta.url), 'utf8')).finds;
  const ids = new Set(manifest.map((item) => item.pin));
  if (ids.size !== manifest.length) throw new Error('Duplicate known-find manifest entry');
  for (const pin of finds.filter((f) => f.id.startsWith('cross-zoom-'))) {
    if (!ids.has(pin.id)) throw new Error(`Known find ${pin.id} has no regression fixture`);
  }
  const results = [];
  for (const item of manifest) {
    const pin = finds.find((f) => f.id === item.pin);
    const fixture = JSON.parse(fs.readFileSync(path.join(dir, item.fixture), 'utf8'));
    if (!pin || !pin.seen_on.includes(fixture.drawing) || !pin.caught_by.includes(item.claim)) throw new Error(`Known find ${item.pin} does not match its fixture`);
    let source;
    if (item.claim === 'terminal') {
      source = { points: new Map(Object.entries(fixture.endpoints).map(([r, points]) => [r, points.map(project)])), incomplete: new Set(fixture.incomplete) };
    } else if (item.claim === 'corridor') {
      const index = new SegmentIndex(500);
      for (const line of fixture.sourceSegments) addLine(index, line);
      source = new Map(item.routes.map((route) => [route, index]));
    } else throw new Error(`Unknown known-find claim ${item.claim}`);
    for (const c of item.cases) {
      const zoom = fixture.zooms[c.zoom];
      const checked = item.claim === 'terminal' ? compareTerminals(fixture[c.coarse], fixture[c.finer], source, { zoom })
        : compareCorridors(fixture[c.coarse], fixture[c.finer], source, { zoom });
      for (const route of item.routes) {
        const caught = checked.candidates.some((candidate) => {
          if (candidate.route !== route || !c.evidence.every((e) => candidate[`${e}DistanceM`] > candidate.toleranceM)) return false;
          const p = project([candidate.lon, candidate.lat]);
          return pin.points.some((point) => {
            const q = project(point);
            return Math.hypot(p[0] - q[0], p[1] - q[1]) <= pixelTolerance(zoom, pin.radius_px);
          });
        });
        if (!caught) throw new Error(`Known find ${item.pin}, ${route}, zoom ${zoom} was missed`);
      }
    }
    results.push({ id: item.pin, cases: item.cases.length, routes: item.routes });
  }
  return results;
}

// Current-build observations are separate from frozen recall: a repaired
// place must be clean while the original bad fixture must stay detectable.
export function knownPlaceCounts(pairs) {
  const manifest = JSON.parse(fs.readFileSync(new URL('./fixtures/known.json', import.meta.url), 'utf8'));
  const finds = JSON.parse(fs.readFileSync(new URL('../recall/finds.json', import.meta.url), 'utf8')).finds;
  return manifest.map((item) => {
    const pin = finds.find((f) => f.id === item.pin);
    const source = item.claim === 'terminal' ? 'terminals' : item.fixture.startsWith('selected-') ? 'pickedCorridors' : 'corridors';
    const zooms = pairs.map((pair) => {
      const candidates = (pair[source]?.candidates ?? []).filter((c) => item.routes.includes(c.route) && c.gtfsDistanceM != null && c.gtfsDistanceM > c.toleranceM && pin.points.some((point) => {
        const p = project(point), q = project([c.lon, c.lat]);
        return Math.hypot(p[0] - q[0], p[1] - q[1]) <= pixelTolerance(pair.coarse.zoom, pin.radius_px);
      }));
      return { zooms: [pair.coarse.zoom, pair.finer.zoom], count: candidates.length, unknownRoutes: (pair[source]?.unknownRoutes ?? []).filter((route) => item.routes.includes(route)) };
    });
    const count = zooms.reduce((n, z) => n + z.count, 0);
    return { id: item.pin, routes: item.routes, source, count, status: count ? 'contradiction' : zooms.some((z) => z.unknownRoutes.length) ? 'incomplete' : 'clean', zooms, scope: 'GTFS-contradicting geometry near recovered anchor; visibility unmeasured' };
  });
}

async function main() {
  const knownFinds = verifyKnownFinds();
  const dir = process.argv[2] ?? 'public/data';
  const zip = process.argv[3] ?? process.env.RTD_GTFS_ZIP;
  if (!zip || !fs.existsSync(zip)) throw new Error('Provide the GTFS zip used for the build as the second argument or RTD_GTFS_ZIP');
  const styleFile = process.argv[4] ? path.resolve(process.argv[4]) : fileURLToPath(new URL('../../public/js/sheets/style.js', import.meta.url));
  const style = process.argv[4] ? await import(pathToFileURL(styleFile).href) : defaultStyle;
  const sourceRoot = path.resolve(path.dirname(styleFile), '../../..');
  const fingerprint = await import(pathToFileURL(path.join(sourceRoot, 'scripts/lib/fingerprint.mjs')).href);
  const built = JSON.parse(fs.readFileSync(path.join(dir, 'sheets.json'), 'utf8'));
  const actualCode = await fingerprint.sheetsCode();
  if (!built.code || built.code !== actualCode) throw new Error(`Drawing code fingerprint mismatch (expected ${built.code ?? 'missing'}, got ${actualCode})`);
  const plan = drawingPlan(dir, style.DRAWINGS ?? style.SHEETS);
  if (plan.length < 2) throw new Error('At least two built drawing files are required');
  const inputFiles = ['meta.json', 'sheets.json', 'routes.geojson', 'stops.geojson', ...plan.flatMap((p) => [`sheet-${p.id}.geojson`, `sheet-${p.id}-routes.geojson`])].sort();
  const inputHashes = Object.fromEntries(inputFiles.map((name) => [name, createHash('sha256').update(fs.readFileSync(path.join(dir, name))).digest('hex')]));
  const inputFingerprint = createHash('sha256').update(inputFiles.map((name) => `${name}\0${inputHashes[name]}\n`).join('')).digest('hex');
  const { text, sha256 } = await loadGtfs('', zip);
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
  const expected = meta.sources?.gtfs?.sha256;
  if (!expected || expected !== sha256) throw new Error(`GTFS archive does not match the drawing's recorded feed hash (expected ${expected ?? 'missing'}, got ${sha256})`);
  const routes = featureCollection(path.join(dir, 'routes.geojson'));
  const stops = featureCollection(path.join(dir, 'stops.geojson'));
  const gtfs = gtfsIndexes(text, routes, 500);
  const endpoints = gtfsEndpoints(text, routes);
  const pairs = [];
  for (let i = 0; i + 1 < plan.length; i++) {
    const a = plan[i], b = plan[i + 1];
    console.error(`Checking zoom ${a.zoom} → ${b.zoom}…`);
    const coarse = featureCollection(a.file), finer = featureCollection(b.file);
    const corridors = compareCorridors(coarse, finer, gtfs, { zoom: a.zoom });
    const pickedCoarse = pickedBusFeatures(featureCollection(path.join(dir, `sheet-${a.id}-routes.geojson`)));
    const pickedFine = pickedBusFeatures(featureCollection(path.join(dir, `sheet-${b.id}-routes.geojson`)));
    const pickedCorridors = compareCorridors(pickedCoarse, pickedFine, gtfs, { zoom: a.zoom });
    const terminals = compareTerminals(coarse, finer, endpoints, { zoom: a.zoom });
    const labels = compareLabels(coarse, finer, gtfs, { zoom: a.zoom });
    const topology = compareTopology(coarse, finer, gtfs, { zoom: a.zoom });
    const pickedTopology = compareTopology(pickedCoarse, pickedFine, gtfs, { zoom: a.zoom });
    const meetings = compareMeetings(coarse, finer, gtfs, { zoom: a.zoom });
    for (const result of [corridors, pickedCorridors, terminals, labels, topology, pickedTopology, meetings]) addNearestStops(result, stops);
    pairs.push({ coarse: a, finer: b, corridors, pickedCorridors, terminals, labels, topology, pickedTopology, meetings });
  }
  const { summarizeCandidates } = await import('./findings.mjs');
  console.log(JSON.stringify({ drawing: built.drawing, drawingCode: built.code, inputFingerprint, inputHashes, gtfsSha256: sha256, knownFinds, places: knownPlaceCounts(pairs), summary: summarizeCandidates(pairs), ranking: rankCandidates(pairs), pairs }));
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch((error) => { console.error(error.message); process.exitCode = 1; });
