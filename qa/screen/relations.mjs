// Does each drawing keep how things relate? The relation checks.
//
//   node qa/screen/relations.mjs [--drawings 1,1.5] [--only shape-loop,spacing-off] [--out DIR] [--at LAT,LON]
//
// shape-* asks that a drawing not show what is untrue about where lines run; this asks it about how
// things relate: which station lies which way from which, what crosses what, which line is which
// inside a bundle, where you would have to change, how stations are spaced. Eight kinds:
// shape-loop, relation-position, relation-crossing, bundle-flip, bundle-join, bundle-gap,
// transfer-false, spacing-off (qa/screen/notes/relations.md has the rules, the numbers and what the judging found).
// Reads public/data (RTD_DATA_DIR overrides) and the feed shapes (RTD_GTFS_ZIP) like shape.mjs.
// Writes findings.json, summary.json (things judged, findings by kind and severity) to
// qa/.scratch/screen/relations/. Pair pictures: qa/screen/relations-triage.mjs. No browser; one core.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHAPE_CONFIG } from './lib/shape-config.mjs';
import { RELATION_CONFIG } from './lib/relation-config.mjs';
import { buildDrawn } from './lib/shape-ctx.mjs';
import { makeProj } from './lib/shape-geo.mjs';
import { bands, loadTruth } from './shape.mjs';
import { detectLoop } from './detect/shape-loop.mjs';
import { detectPosition } from './detect/relation-position.mjs';
import { detectCrossing, railJunctions } from './detect/relation-crossing.mjs';
import { detectBundle } from './detect/bundle.mjs';
import { detectTransfer } from './detect/transfer-false.mjs';
import { detectSpacing } from './detect/spacing-off.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DATA = process.env.RTD_DATA_DIR ?? path.join(ROOT, 'public/data');
const read = async (n) => JSON.parse(await readFile(path.join(DATA, `${n}.geojson`), 'utf8')).features;

export const RELATION_KINDS = ['shape-loop', 'relation-position', 'relation-crossing', 'bundle-flip', 'bundle-join', 'bundle-gap', 'transfer-false', 'spacing-off'];
export const relationCfg = (cfg = SHAPE_CONFIG) => ({ ...cfg, relation: RELATION_CONFIG });

/** All relation checks on one drawing's context. Returns { findings, judged: {kind: n} }. */
export function checkDrawing(ctx, truth, junctions, only = RELATION_KINDS) {
  const on = (k) => only.includes(k);
  const findings = [];
  const judged = {};
  const take = (kinds, r) => { findings.push(...r.findings); for (const k of kinds) judged[k] = r.judged; };
  if (on('shape-loop')) take(['shape-loop'], detectLoop(ctx, truth));
  if (on('relation-position')) take(['relation-position'], detectPosition(ctx, truth));
  if (on('relation-crossing')) take(['relation-crossing'], detectCrossing(ctx, truth, junctions));
  if (on('bundle-flip') || on('bundle-join') || on('bundle-gap')) {
    const r = detectBundle(ctx, truth);
    for (const f of r.findings) if (on(f.kind)) findings.push(f);
    judged['bundle-flip'] = judged['bundle-join'] = judged['bundle-gap'] = r.judged;
  }
  if (on('transfer-false')) take(['transfer-false'], detectTransfer(ctx, truth));
  if (on('spacing-off')) take(['spacing-off'], detectSpacing(ctx, truth));
  return { findings, judged };
}

export async function runRelations({ drawings = null, only = RELATION_KINDS, feed = true, log = () => {} } = {}) {
  const cfg = relationCfg();
  const { truth, lat0, source } = await loadTruth({ feed });
  log(`truth: ${source}`);
  const proj = makeProj(lat0);
  const junctions = railJunctions(truth, cfg.relation.crossing.angleDeg);
  log(`real transverse rail crossings: ${junctions.length}`);
  const out = { source, drawings: {}, order: [] };
  for (const b of bands(cfg).filter((x) => !drawings || drawings.includes(String(x.id)))) {
    const t0 = Date.now();
    const ctx = buildDrawn({ id: b.id, features: await read(`sheet-${b.id}`), proj, zoom: b.top, lat0, cfg });
    const r = checkDrawing(ctx, truth, junctions, only);
    out.drawings[b.id] = { top: b.top, ...r };
    out.order.push(String(b.id));
    log(`drawing ${b.id}: zoom ${b.top.toFixed(2)}, ${r.findings.length} findings, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
  out.truth = truth; out.lat0 = lat0;
  return out;
}

const DEFAULT_OUT = path.join(ROOT, 'qa/.scratch/screen/relations');
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (n) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : null; };
  const outDir = path.resolve(arg('--out') ?? DEFAULT_OUT);
  const t0 = Date.now();
  const r = await runRelations({ drawings: arg('--drawings')?.split(',') ?? null, only: arg('--only')?.split(',') ?? RELATION_KINDS, feed: !process.argv.includes('--no-feed'), log: (s) => console.error(s) });
  await mkdir(outDir, { recursive: true });
  const findings = Object.values(r.drawings).flatMap((d) => d.findings);
  const table = {};
  for (const [id, d] of Object.entries(r.drawings)) {
    table[id] = { topZoom: +d.top.toFixed(2), judged: d.judged, findings: {} };
    for (const f of d.findings) {
      const k = (table[id].findings[f.kind] ??= { note: 0, fault: 0 });
      k[f.severity]++;
    }
  }
  await writeFile(path.join(outDir, 'findings.json'), JSON.stringify(findings, null, 1));
  const ru = process.resourceUsage();
  await writeFile(path.join(outDir, 'summary.json'), JSON.stringify({ source: r.source, seconds: Math.round((Date.now() - t0) / 1000), peakRssMB: Math.round(ru.maxRSS / 1024), table }, null, 1));
  console.log(JSON.stringify(table, null, 1));
  console.error(`done in ${Math.round((Date.now() - t0) / 1000)} s, peak ${Math.round(ru.maxRSS / 1024)} MB`);
}
