// Compare source-route coverage point by point. A net count alone can hide a
// newly lost portion when a different portion of the same route is recovered.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { busIndexes, drawingPlan } from './corridors.mjs';
import { pixelTolerance, project } from './geometry.mjs';

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const read = (dir, name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));

export function compareCoverage(routes, before, after, { zoom, spacing = 150, pixels = 2 } = {}) {
  if (!Number.isFinite(zoom) || !(spacing > 0) || !(pixels > 0)) throw new Error('Invalid coverage parameters');
  const indexes = [busIndexes(before, 500), busIndexes(after, 500)];
  const tolerance = pixelTolerance(zoom, pixels), byRoute = new Map();
  for (const f of routes) {
    if (f.properties?.mode !== 'bus' || !f.properties.route) continue;
    const route = f.properties.route;
    const lines = f.geometry?.type === 'LineString' ? [f.geometry.coordinates] : f.geometry?.type === 'MultiLineString' ? f.geometry.coordinates : [];
    const row = byRoute.get(route) ?? { route, samples: 0, beforeMissing: 0, afterMissing: 0, newlyMissing: 0, recovered: 0 };
    byRoute.set(route, row);
    for (const line of lines) for (let i = 1; i < line.length; i++) {
      const a = project(line[i - 1]), b = project(line[i]);
      const count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / spacing);
      for (let j = 0; j < count; j++) {
        const t = (j + 0.5) / count, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        const missing = indexes.map((map) => {
          const index = map.get(route);
          return !index?.segments.length || index.nearest(p, tolerance) === Infinity;
        });
        row.samples++;
        if (missing[0]) row.beforeMissing++;
        if (missing[1]) row.afterMissing++;
        if (!missing[0] && missing[1]) row.newlyMissing++;
        if (missing[0] && !missing[1]) row.recovered++;
      }
    }
  }
  return { zoom, spacingM: spacing, toleranceM: tolerance, routes: [...byRoute.values()].sort((a, b) => a.route.localeCompare(b.route, 'en', { numeric: true })) };
}

export function compareBuilds(beforeDir, afterDir, feedFile) {
  const source = fs.readFileSync(path.join(beforeDir, 'routes.geojson'));
  if (hash(source) !== hash(fs.readFileSync(path.join(afterDir, 'routes.geojson')))) throw new Error('Route source differs between builds');
  const beforeMeta = read(beforeDir, 'meta.json'), afterMeta = read(afterDir, 'meta.json');
  const beforeFeed = beforeMeta.sources?.gtfs?.sha256, afterFeed = afterMeta.sources?.gtfs?.sha256;
  if (!beforeFeed || beforeFeed !== afterFeed || hash(fs.readFileSync(feedFile)) !== beforeFeed) throw new Error('Matching GTFS archive and build fingerprints are required');
  const a = drawingPlan(beforeDir), b = drawingPlan(afterDir);
  if (!a.length || JSON.stringify(a.map(({ id, zoom }) => [id, zoom])) !== JSON.stringify(b.map(({ id, zoom }) => [id, zoom]))) throw new Error('Drawing plans differ');
  const routes = JSON.parse(source).features;
  return { sourceSha256: hash(source), gtfsSha256: beforeFeed, drawings: a.map(({ id, zoom }) => ({ id, ...compareCoverage(routes, read(beforeDir, `sheet-${id}.geojson`).features, read(afterDir, `sheet-${id}.geojson`).features, { zoom }) })) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 5) throw new Error('Usage: node qa/cross-zoom/coverage.mjs <before-data> <after-data> <matching-gtfs.zip>');
  console.log(JSON.stringify(compareBuilds(process.argv[2], process.argv[3], process.argv[4]), null, 2));
}
