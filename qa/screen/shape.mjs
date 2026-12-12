// Is each drawing an accurate simplification? The shape checks.
//
//   node qa/screen/shape.mjs [--drawings 1,1.5] [--out DIR] [--no-pictures] [--no-feed]
//
// For each drawing (public/data/sheet-<id>.geojson) at the TOP of its zoom band, in windows
// half a phone screen wide stepped by half a window, it asks whether what is drawn says
// something false about where the routes run: direction, off-street, joins, side, jump
// between drawings, rail, and (as a note) what was kept. A drawing may leave things out; it
// may not show what is not so. The thresholds are in lib/shape-config.mjs. Reads
// public/data (RTD_DATA_DIR overrides) and, if it can have it, RTD's feed shapes
// (RTD_GTFS_ZIP names a local copy). Writes findings.json, windows.json, summary.json and the
// pair pictures under qa/.scratch/screen/shape/. No browser; one core.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DRAWINGS, HIGHEST } from '../../public/js/sheets/style.js';
import { SHAPE_CONFIG } from './lib/shape-config.mjs';
import { buildDrawn, buildTruth, linesOf, names } from './lib/shape-ctx.mjs';
import { makeProj } from './lib/shape-geo.mjs';
import { loadShapes } from './lib/shape-feed.mjs';
import { pairPicture, sheetOf } from './lib/shape-pairs.mjs';
import { detectDirection } from './detect/shape-direction.mjs';
import { detectJoin, detectSide, truthJunctions } from './detect/shape-join.mjs';
import { detectJump } from './detect/shape-jump.mjs';
import { detectRail } from './detect/shape-rail.mjs';
import { detectKept } from './detect/shape-kept.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DATA = process.env.RTD_DATA_DIR ?? path.join(ROOT, 'public/data');
const read = async (n) => JSON.parse(await readFile(path.join(DATA, `${n}.geojson`), 'utf8')).features;

/** Each drawing with the top of its band: the next drawing's zoom less a little (the last: the page's highest zoom). */
export const bands = (cfg = SHAPE_CONFIG) => DRAWINGS.map((d, i) => ({ id: d.id, zoom: d.zoom, top: i + 1 < DRAWINGS.length ? DRAWINGS[i + 1].zoom - cfg.topBackoff : HIGHEST, next: DRAWINGS[i + 1] ?? null }));

export async function loadTruth({ feed = true } = {}) {
  const routeFeatures = await read('routes');
  const byRoute = new Map();
  for (const f of routeFeatures) {
    const p = f.properties;
    const key = `${p.route}|${p.mode}|${p.wk ?? ''}`;
    if (!byRoute.has(key)) byRoute.set(key, { route: String(p.route), mode: p.mode, wk: p.wk ?? null, lines: [] });
    byRoute.get(key).lines.push(...linesOf(f.geometry));
  }
  const routes = [...byRoute.values()];
  let source = 'RTD route lines (routes.geojson)';
  if (feed) {
    const have = new Set(routes.map((r) => r.route));
    const got = await loadShapes({ want: have });
    if (got.shapes) {
      for (const [route, lines] of got.shapes) {
        const own = routes.find((r) => r.route === route);
        routes.push({ route, mode: own?.mode ?? 'bus', wk: own?.wk ?? null, lines });
      }
      source += ` + feed shapes (${got.source})`;
    } else source += `; feed shapes: ${got.source}`;
  }
  const marks = [];
  for (const f of await read('stations')) marks.push({ kind: 'station', id: String(f.properties.id), p: f.geometry.coordinates, routes: names(f.properties.lines) });
  for (const f of await read('route-stops')) if (f.properties.kind === 'stop') marks.push({ kind: 'stop', id: String(f.properties.id), p: f.geometry.coordinates, routes: names(f.properties.routes) });
  const all = routes.flatMap((r) => r.lines.flat());
  const lat0 = all.reduce((a, p) => a + p[1], 0) / all.length;
  return { truth: buildTruth({ routes, marks, lat0 }), lat0, source };
}

export async function runShape({ drawings = null, cfg = SHAPE_CONFIG, feed = true, log = () => {} } = {}) {
  const { truth, lat0, source } = await loadTruth({ feed });
  log(`truth: ${source}`);
  const proj = makeProj(lat0);
  const all = bands(cfg).filter((b) => !drawings || drawings.includes(String(b.id)));
  const out = { source, drawings: {}, order: all.map((b) => String(b.id)) };
  const wanted = new Set(truth.routeSet);
  const junctions = truthJunctions(truth, wanted);
  log(`real crossings between routes: ${junctions.length}`);
  // One drawing at a time (the finest hold millions of samples); a drawing's features are kept
  // only until the next has been compared with it.
  out.jumps = [];
  let prev = null;
  for (const b of all) {
    const t0 = Date.now();
    const features = await read(`sheet-${b.id}`);
    const ctx = buildDrawn({ id: b.id, features, proj, zoom: b.top, lat0, cfg });
    const dir = detectDirection(ctx, truth);
    const join = detectJoin(ctx, truth, junctions);
    const side = detectSide(ctx, truth);
    const rail = detectRail(ctx, truth);
    const kept = detectKept(ctx, truth);
    out.drawings[b.id] = { top: b.top, windows: dir.windows, findings: [...dir.findings, ...join.findings, ...side.findings, ...rail.findings, ...kept.findings], sideJudged: side.judged, raw: dir.raw };
    if (prev && prev.band.next?.id === b.id) {
      const lo = buildDrawn({ id: prev.band.id, features: prev.features, proj, zoom: b.zoom, lat0, cfg });
      const hi = buildDrawn({ id: b.id, features, proj, zoom: b.zoom, lat0, cfg });
      const j = detectJump(lo, hi);
      out.jumps.push({ from: lo.id, to: hi.id, findings: j.findings });
      out.drawings[prev.band.id].findings.push(...j.findings);
    }
    prev = { band: b, features };
    log(`drawing ${b.id}: zoom ${b.top.toFixed(2)}, ${dir.windows.length} windows, ${out.drawings[b.id].findings.length} findings, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
  /** A drawing's context again, for the pictures. */
  out.rebuild = async (id) => {
    const b = all.find((x) => String(x.id) === String(id));
    return buildDrawn({ id: b.id, features: await read(`sheet-${b.id}`), proj, zoom: b.top, lat0, cfg });
  };
  out.truth = truth;
  return out;
}

const DEFAULT_OUT = path.join(ROOT, 'qa/.scratch/screen/shape');
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (n) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : null; };
  const outDir = path.resolve(arg('--out') ?? DEFAULT_OUT);
  const drawings = arg('--drawings')?.split(',') ?? null;
  const t0 = Date.now();
  const r = await runShape({ drawings, feed: !process.argv.includes('--no-feed'), log: (s) => console.error(s) });
  await mkdir(path.join(outDir, 'pairs'), { recursive: true });
  const findings = Object.values(r.drawings).flatMap((d) => d.findings);
  const windows = Object.values(r.drawings).flatMap((d) => d.windows);
  const summary = Object.fromEntries(Object.entries(r.drawings).map(([id, d]) => {
    const half = d.windows.filter((w) => w.size === 'half');
    const res = half.map((w) => w.resemblance).filter((x) => x != null).sort((a, b) => a - b);
    const kinds = {};
    for (const f of d.findings) kinds[f.kind] = (kinds[f.kind] ?? 0) + 1;
    return [id, { topZoom: +d.top.toFixed(2), windows: half.length, quarterWindows: d.windows.length - half.length, findings: kinds, worstResemblance: res[0] ?? null, medianResemblance: res[Math.floor(res.length / 2)] ?? null, sideJudged: d.sideJudged }];
  }));
  await writeFile(path.join(outDir, 'findings.json'), JSON.stringify(findings, null, 1));
  await writeFile(path.join(outDir, 'windows.json'), JSON.stringify(windows.map((w) => ({ ...w, centre: w.centre.map((v) => +v.toFixed(5)) })), null, 0));
  await writeFile(path.join(outDir, 'summary.json'), JSON.stringify({ source: r.source, seconds: Math.round((Date.now() - t0) / 1000), summary }, null, 1));
  console.log(JSON.stringify(summary, null, 1));
  if (!process.argv.includes('--no-pictures')) {
    // Pair pictures: the worst 12 windows by resemblance over all drawings (neighbours thinned), then each fault's own.
    const ranked = [];
    for (const [id, d] of Object.entries(r.drawings)) for (const w of d.windows) if (w.size === 'half' && w.resemblance != null && w.judgedPx >= 100) ranked.push({ id, w });
    ranked.sort((a, b) => a.w.resemblance - b.w.resemblance);
    const worst = [];
    for (const c of ranked) {
      if (worst.length >= 12) break;
      if (worst.some((k) => k.id === c.id && Math.abs(k.w.win[0] - c.w.win[0]) <= 1 && Math.abs(k.w.win[1] - c.w.win[1]) <= 1)) continue;
      worst.push(c);
    }
    const shots = [];
    for (const { id, w } of worst) {
      const d = r.drawings[id];
      const ctx = await r.rebuild(id);
      const half = ctx.cfg.windowPx * ctx.m / 2;
      const [cx, cy] = ctx.proj.xy(w.centre);
      shots.push({ id, w, cv: pairPicture({ ctx, truth: r.truth, box: [cx - half, cy - half, cx + half, cy + half], title: `drawing ${id} at zoom ${d.top.toFixed(1)}  ·  ${w.centre[1].toFixed(4)}, ${w.centre[0].toFixed(4)}  ·  resemblance ${w.resemblance.toFixed(2)}, off-direction ${Math.round(w.share * 100)}%` }) });
    }
    for (let s = 0; s < 3; s++) {
      const part = shots.slice(s * 4, s * 4 + 4);
      if (part.length) await writeFile(path.join(outDir, `worst-${s + 1}.jpg`), sheetOf(part.map((p) => p.cv)));
    }
    await writeFile(path.join(outDir, 'worst.json'), JSON.stringify(shots.map(({ id, w }, i) => ({ n: i + 1, sheet: Math.floor(i / 4) + 1, drawing: id, centre: w.centre.map((v) => +v.toFixed(5)), resemblance: +w.resemblance.toFixed(3), share: +w.share.toFixed(3), judgedPx: Math.round(w.judgedPx) })), null, 1));
    // Each fault's own pair, the worst few per drawing and kind (the rest are in findings.json).
    const perKind = new Map();
    const ctxCache = {};
    for (const [id, d] of Object.entries(r.drawings)) {
      for (const f of d.findings) {
        const k = `${f.kind}|${f.drawing}`;
        const n = perKind.get(k) ?? 0;
        if (n >= 3) continue;
        perKind.set(k, n + 1);
        if (f.evidence.from != null) continue; // a hand-over finding has two drawings; its pair is not drawn here
        ctxCache[id] ??= await r.rebuild(id);
        const ctx = ctxCache[id];
        const cv = pairPicture({ ctx, truth: r.truth, box: f.evidence.box, title: `${f.kind} · drawing ${f.drawing} · ${f.target}` });
        await writeFile(path.join(outDir, f.crop), cv.toBuffer('image/png'));
      }
      delete ctxCache[id];
    }
  }
  // --at LAT,LON: one more sheet, the pair picture of that place in every drawing run (at.jpg).
  if (arg('--at')) {
    const [lat, lon] = arg('--at').split(',').map(Number);
    const shots = [];
    for (const id of r.order) {
      const ctx = await r.rebuild(id);
      const [cx, cy] = ctx.proj.xy([lon, lat]);
      const half = (ctx.cfg.windowPx * ctx.m) / 2;
      const near = (size) => r.drawings[id].windows.filter((x) => x.size === size).map((x) => ({ x, d: Math.hypot(...ctx.proj.xy(x.centre).map((v, i) => v - [cx, cy][i])) })).sort((a, b) => a.d - b.d)[0]?.x;
      const [w, q] = [near('half'), near('quarter')];
      shots.push(pairPicture({ ctx, truth: r.truth, box: [cx - half, cy - half, cx + half, cy + half], title: `drawing ${id} at zoom ${r.drawings[id].top.toFixed(1)} · ${lat}, ${lon}${w ? ` · nearest judged windows: half ${Math.round(w.share * 100)}%${q ? `, quarter ${Math.round(q.share * 100)}%` : ''}` : ''}` }));
    }
    await writeFile(path.join(outDir, 'at.jpg'), sheetOf(shots));
  }
  console.error(`done in ${Math.round((Date.now() - t0) / 1000)} s`);
}
