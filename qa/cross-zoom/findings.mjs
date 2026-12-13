// Preserve raw evidence while grouping repeated intervals and zooms. A group
// is a finding only when at least one occurrence has corroborating evidence.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { SegmentIndex, distanceToSegment, project } from './geometry.mjs';

export function candidateStatus(candidate, source) {
  const c = candidate, present = (v) => Number.isFinite(v), beyond = (v) => present(v) && v > c.toleranceM;
  if (c.claim === 'label') return 'browser-required';
  if (c.claim === 'terminal') return beyond(c.gtfsDistanceM) ? 'confirmed' : 'missing-evidence';
  if (c.claim === 'corridor') {
    if (!present(c.fineDistanceM) || !present(c.gtfsDistanceM)) return 'missing-evidence';
    if (source !== 'pickedCorridors') return 'metadata-only';
    if (beyond(c.fineDistanceM) && beyond(c.gtfsDistanceM) && present(c.fineGtfsDistanceM) && c.fineGtfsDistanceM <= c.toleranceM) return 'confirmed';
    return 'source-disagreement';
  }
  // Graph degree/cycle/component distances have different meanings from
  // corridor distances. Never promote them with the corridor decision rule.
  return 'needs-topology-evidence';
}

const statusOrder = ['confirmed', 'browser-required', 'needs-topology-evidence', 'source-disagreement', 'missing-evidence', 'metadata-only'];
const score = (c) => Math.max(c.spanM ?? 0, c.claimSpanM ?? 0, c.gtfsDistanceM ?? 0);

export function summarizeCandidates(pairs) {
  const records = [], buckets = new Map();
  for (let pair = 0; pair < pairs.length; pair++) for (const [source, result] of Object.entries(pairs[pair])) {
    if (!Array.isArray(result?.candidates)) continue;
    result.candidates.forEach((candidate, index) => {
      const id = records.length, status = candidateStatus(candidate, source);
      records.push({ candidate, source, pair, index, status });
      const key = `${candidate.claim}\0${candidate.route}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(id);
    });
  }
  const parents = records.map((_, i) => i);
  const root = (i) => { while (parents[i] !== i) { parents[i] = parents[parents[i]]; i = parents[i]; } return i; };
  const join = (a, b) => { a = root(a); b = root(b); if (a !== b) parents[Math.max(a, b)] = Math.min(a, b); };
  // 20 ground metres is a deduplication cap, never a truth tolerance. At
  // closer zooms use the smaller claim tolerance. This cannot suppress a
  // candidate: all original references and classifications survive.
  const radius = (id) => Math.min(20, records[id].candidate.toleranceM) / Math.cos(records[id].candidate.lat * Math.PI / 180);
  for (const ids of buckets.values()) {
    const index = new SegmentIndex(100), owners = new Map();
    for (const id of ids) {
      const c = records[id].candidate, points = (c.path?.length ? c.path : [[c.lon, c.lat]]).map(project), reach = radius(id);
      const segments = points.length > 1 ? points.slice(1).map((p, i) => [points[i], p]) : [[points[0], points[0]]];
      for (const [a, b] of segments) for (const old of index.nearSegment(a, b, reach)) {
        const other = owners.get(old), limit = Math.min(reach, radius(other));
        const gap = Math.min(distanceToSegment(a, ...old), distanceToSegment(b, ...old), distanceToSegment(old[0], a, b), distanceToSegment(old[1], a, b));
        if (gap <= limit) join(id, other);
      }
      for (const [a, b] of segments) { index.add(a, b); owners.set(index.segments.at(-1), id); }
    }
  }
  const grouped = new Map();
  records.forEach((record, id) => { const key = root(id); if (!grouped.has(key)) grouped.set(key, []); grouped.get(key).push(record); });
  const findings = [...grouped.values()].map((members) => {
    members.sort((a, b) => statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status) || score(b.candidate) - score(a.candidate) || a.pair - b.pair || a.index - b.index);
    const { candidate: c, status } = members[0], classifications = {};
    for (const m of members) classifications[m.status] = (classifications[m.status] ?? 0) + 1;
    const occurrences = members.map(({ pair, source, index, status }) => ({ zooms: [pairs[pair].coarse.zoom, pairs[pair].finer.zoom], source, index, status }));
    const key = `${c.claim}\0${c.route}\0${members.map((m) => `${m.pair}/${m.source}/${m.index}`).sort().join('\0')}`;
    return { id: createHash('sha256').update(key).digest('hex').slice(0, 16), status, claim: c.claim, route: c.route,
      place: c.nearestStop?.name ?? null, lon: c.lon, lat: c.lat,
      // Max, not sum: overlapping zoom intervals must not inflate harm.
      impactDistanceM: score(c), classifications, occurrences,
      evidence: { fineDistanceM: c.fineDistanceM ?? null, gtfsDistanceM: c.gtfsDistanceM ?? null, fineGtfsDistanceM: c.fineGtfsDistanceM ?? null, toleranceM: c.toleranceM },
      scope: status === 'confirmed' ? c.claim === 'terminal' ? 'GTFS trip endpoint contradiction' : 'selected corridor interval; closer/source agreement at representative point' : 'requires additional evidence' };
  }).sort((a, b) => statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status) || b.impactDistanceM - a.impactDistanceM || a.route.localeCompare(b.route) || a.id.localeCompare(b.id));
  const byStatus = Object.fromEntries(statusOrder.map((s) => [s, findings.filter((f) => f.status === s).length]));
  return { rawCandidates: records.length, groups: findings.length, duplicateOccurrences: records.length - findings.length, byStatus, findings };
}

export function verifyReportInputs(report, dir) {
  if (!report.inputHashes || !report.inputFingerprint) throw new Error('Report has no input provenance');
  const names = Object.keys(report.inputHashes).sort();
  for (const name of names) {
    if (path.basename(name) !== name) throw new Error('Input path must be a file name');
    const hash = createHash('sha256').update(fs.readFileSync(path.join(dir, name))).digest('hex');
    if (hash !== report.inputHashes[name]) throw new Error(`Input hash mismatch: ${name}`);
  }
  const hash = createHash('sha256').update(names.map((name) => `${name}\0${report.inputHashes[name]}\n`).join('')).digest('hex');
  if (hash !== report.inputFingerprint) throw new Error('Combined input fingerprint mismatch');
  return hash;
}

// Independently remeasure the observations used for confirmation. This lets
// archived raw candidates be triaged without trusting their stored distances.
export async function recheckConfirmations(report, dir, archive) {
  const { loadGtfs } = await import('../../scripts/lib/gtfs.mjs');
  const { busIndexes, gtfsIndexes, gtfsEndpoints, pickedBusFeatures } = await import('./corridors.mjs');
  const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')).features;
  const { text, sha256 } = await loadGtfs('', archive);
  if (sha256 !== report.gtfsSha256) throw new Error('GTFS archive hash mismatch');
  const routes = read('routes.geojson'), gtfs = gtfsIndexes(text, routes, 500), ends = gtfsEndpoints(text, routes);
  let checked = 0;
  for (const pair of report.pairs) {
    const coarse = read(`sheet-${pair.coarse.id}.geojson`);
    const coarsePicked = busIndexes(pickedBusFeatures(read(`sheet-${pair.coarse.id}-routes.geojson`)), 500);
    const fine = busIndexes(pickedBusFeatures(read(`sheet-${pair.finer.id}-routes.geojson`)), 500);
    for (const [source, result] of Object.entries(pair)) for (const c of result?.candidates ?? []) {
      if (candidateStatus(c, source) !== 'confirmed') continue;
      const point = project([c.lon, c.lat]), scale = Math.cos(c.lat * Math.PI / 180);
      const check = (name, value) => {
        if (!Number.isFinite(value) || Math.abs(value - c[name]) > 0.05) throw new Error(`Stored ${name} disagrees with inputs: ${c.route} z${pair.coarse.zoom}`);
      };
      if (c.claim === 'terminal') {
        if (ends.incomplete.has(c.route) || !ends.points.has(c.route)) throw new Error(`Incomplete trip endpoint evidence: ${c.route}`);
        if (!coarse.some((f) => f.properties.kind === 'bus-end' && f.properties.routes.split(/,\s*/).includes(c.route) && Math.hypot(...project(f.geometry.coordinates).map((x, i) => x - point[i])) < 0.001)) throw new Error('Terminal observation is not a built mark');
        check('gtfsDistanceM', Math.min(...ends.points.get(c.route).map((p) => Math.hypot(p[0] - point[0], p[1] - point[1]))) * scale);
      } else {
        const drawn = coarsePicked.get(c.route), closer = fine.get(c.route), service = gtfs.get(c.route);
        if (!drawn || !closer || !service || drawn.nearest(point) > 0.001) throw new Error('Corridor observation is not on its selected route');
        check('fineDistanceM', closer.nearest(point) * scale);
        check('gtfsDistanceM', service.nearest(point) * scale);
        check('fineGtfsDistanceM', service.nearest(closer.closestPoint(point)) * scale);
      }
      c.validation = 'remeasured against hashed drawing and matching GTFS';
      checked++;
    }
  }
  return { observationsRemeasured: checked, gtfsSha256: sha256 };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const inputFingerprint = verifyReportInputs(report, process.argv[3]);
  if (!process.argv[4]) throw new Error('Provide the matching GTFS archive to validate confirmations');
  const validation = await recheckConfirmations(report, process.argv[3], process.argv[4]);
  console.log(JSON.stringify({ inputFingerprint, drawing: report.drawing, validation, gtfsSha256: report.gtfsSha256, ...summarizeCandidates(report.pairs) }));
}
