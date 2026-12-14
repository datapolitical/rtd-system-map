// Whole-build sheet audit: every drawing on disk against the pre-drawing
// station and route data, with no browser and no drawing helper. It is the
// same audit the browser evidence collector runs per sheet (checks.mjs), but
// here it can be pointed at a scratch build to prove the Accurate verdict
// flips when the shipped data is corrupted.
//
// A finding is gating unless it is a known diagnostic. `stray-stop` is the
// 12 CSS pixel envelope (a project choice, not a literature threshold) and
// the clean build already has a few; they need inspection before they judge
// a gate. Every other kind, including any new kind, gates: a check that has
// not been triaged is not allowed to disappear.
import fs from 'node:fs';
import path from 'node:path';
import { auditSheet } from './checks.mjs';
import { DRAWINGS } from '../../public/js/sheets/style.js';

export const DIAGNOSTIC_KINDS = new Set(['stray-stop']);
export const isGating = (kind) => !DIAGNOSTIC_KINDS.has(kind);

/** The drawings on disk, sorted by id, from their own file names. */
export function sheetFiles(dataRoot) {
  return fs.readdirSync(dataRoot)
    .map((name) => /^sheet-(\d+(?:\.\d+)?)\.geojson$/.exec(name))
    .filter(Boolean)
    .map((m) => ({ id: Number(m[1]), file: path.join(dataRoot, m[0]) }))
    .sort((a, b) => a.id - b.id);
}

/**
 * Audit every sheet in `dataRoot` against its stations and routes.
 * `allStationsFrom` is the zoom from which a drawing must show every served
 * station (the same scale the evidence collector treats as complete).
 */
export function auditData({ dataRoot, drawings = DRAWINGS, allStationsFrom = 12 }) {
  const json = (name) => JSON.parse(fs.readFileSync(path.join(dataRoot, name), 'utf8'));
  const stations = json('stations.geojson').features;
  const routes = json('routes.geojson').features;
  const sheets = [], findings = [];
  for (const { id, file } of sheetFiles(dataRoot)) {
    const zoom = drawings.find((d) => d.id === id)?.zoom;
    if (!Number.isFinite(zoom)) throw new Error(`No declared zoom for drawing ${id} in public/js/sheets/style.js`);
    const features = JSON.parse(fs.readFileSync(file, 'utf8')).features;
    const result = auditSheet({ features, stations, routes, zoom, allStations: zoom >= allStationsFrom });
    sheets.push({ id, zoom, counts: result.counts, findings: result.findings.length });
    for (const f of result.findings) findings.push({ sheet: id, zoom, ...f });
  }
  const gating = findings.filter((f) => isGating(f.kind));
  return {
    dataRoot,
    sheets,
    findings,
    gating,
    summary: { sheets: sheets.length, findings: findings.length, gating: gating.length, diagnostic: findings.length - gating.length },
    scope: 'Every input feature of every drawing; pre-drawing consistency and stop-to-own-route proximity only. Not independent GTFS truth or what a rider perceives.',
  };
}
