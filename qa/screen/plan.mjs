// The pre-check, no browser: from the built sheets and the lettering plan, every label's build box
// against the line strokes at that label's own zoom. It covers every label in the district and
// proposes views for the capture; it never clears a finding (README, "Pre-check").
//   node qa/screen/plan.mjs [--out FILE]   (needs public/data)
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { toPx, cellAt, VIEWPORTS } from './grid.mjs';

const DATA = new URL('../../public/data/', import.meta.url);
// Line strokes a name can land on: the network content drawn as lines (grid.mjs CONTENT, less the marks).
const LINE_KINDS = new Set(['rail', 'bus', 'bus-pair', 'bus-street']);
// A street name follows its own street by design, so it is examined but never proposed as a view.
const NOT_A_CANDIDATE = new Set(['street-name']);
const BUCKET = 128; // px

const linesOf = (g) => (g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : []);

/**
 * The label's build box in screen px at its stop's zoom: its room [w, h], turned by its angle,
 * about its anchor. An approximation (the build box is not centred on the anchor); it only ever
 * proposes a view, so a box that is a little large is the safe error.
 */
export function labelBox(stop) {
  const [x, y] = toPx(stop.anchor[0], stop.anchor[1], stop.zoom);
  const [w, h] = stop.room ?? [0, 0];
  const a = ((stop.angle ?? 0) * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const bw = w * c + h * s, bh = w * s + h * c;
  return [x - bw / 2, y - bh / 2, bw, bh];
}

/** Does the segment cross the box? Liang-Barsky. */
export function segmentHitsBox(x0, y0, x1, y1, b) {
  let t0 = 0, t1 = 1;
  const dx = x1 - x0, dy = y1 - y0;
  const p = [-dx, dx, -dy, dy], q = [x0 - b[0], b[0] + b[2] - x0, y0 - b[1], b[1] + b[3] - y0];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) { if (q[i] < 0) return false; continue; }
    const r = q[i] / p[i];
    if (p[i] < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return true;
}

/** One drawing's line strokes at one zoom, bucketed into BUCKET px squares. */
function strokes(sheet, zoom) {
  const segs = [], cells = new Map();
  const add = (i, x0, y0, x1, y1) => {
    for (let bi = Math.floor(Math.min(x0, x1) / BUCKET); bi <= Math.floor(Math.max(x0, x1) / BUCKET); bi++)
      for (let bj = Math.floor(Math.min(y0, y1) / BUCKET); bj <= Math.floor(Math.max(y0, y1) / BUCKET); bj++) {
        const k = `${bi},${bj}`;
        (cells.get(k) ?? cells.set(k, []).get(k)).push(i);
      }
  };
  for (const f of sheet?.features ?? []) {
    if (!LINE_KINDS.has(f.properties?.kind)) continue;
    for (const line of linesOf(f.geometry)) for (let i = 0; i + 1 < line.length; i++) {
      const [x0, y0] = toPx(line[i][0], line[i][1], zoom), [x1, y1] = toPx(line[i + 1][0], line[i + 1][1], zoom);
      add(segs.length, x0, y0, x1, y1); segs.push([x0, y0, x1, y1]);
    }
  }
  return { segs, cells };
}

/** Segments a box can touch, once each. */
function near(st, box) {
  const seen = new Set(), out = [];
  for (let bi = Math.floor(box[0] / BUCKET); bi <= Math.floor((box[0] + box[2]) / BUCKET); bi++)
    for (let bj = Math.floor(box[1] / BUCKET); bj <= Math.floor((box[1] + box[3]) / BUCKET); bj++)
      for (const i of st.cells.get(`${bi},${bj}`) ?? []) if (!seen.has(i)) { seen.add(i); out.push(st.segs[i]); }
  return out;
}

/**
 * Pre-check candidates: one per lattice cell where at least one label's build box crosses a line
 * stroke at the label's own zoom. `plan` is lettering-plan.json; `zooms` the page's bands.
 */
export function planCandidates({ sheets, plan, zooms, viewport = 'phone-bars' }) {
  const vp = VIEWPORTS[viewport], cache = new Map(), by = new Map();
  let stops = 0;
  for (const l of plan?.labels ?? []) for (const s of l.stops ?? []) {
    if (!s.anchor || s.zoom == null) continue;
    const sheet = sheets?.[s.sheet];
    if (!sheet) continue;
    stops++;
    if (NOT_A_CANDIDATE.has(l.kind)) continue;
    const k = `${s.sheet}|${s.zoom}`;
    let st = cache.get(k);
    if (!st) { st = strokes(sheet, s.zoom); cache.set(k, st); }
    if (!st.segs.length) continue;
    const box = labelBox(s);
    if (box[2] <= 0 || box[3] <= 0) continue;
    let hits = 0;
    for (const [x0, y0, x1, y1] of near(st, box)) if (segmentHitsBox(x0, y0, x1, y1, box)) hits++;
    if (!hits) continue;
    const c = cellAt(s.anchor[0], s.anchor[1], s.zoom, vp), key = `${s.sheet}|${s.zoom}|${c.i},${c.j}`;
    const have = by.get(key) ?? by.set(key, { drawing: s.sheet, zoom: s.zoom, lat: c.lat, lon: c.lon, hits: 0, labels: [] }).get(key);
    have.hits += hits;
    if (!have.labels.some((q) => q.id === l.id)) have.labels.push({ id: l.id, kind: l.kind, text: l.text });
  }
  const candidates = [...by.values()].sort((a, b) => b.hits - a.hits || a.drawing - b.drawing || a.zoom - b.zoom || b.lat - a.lat || b.lon - a.lon);
  const byDrawing = {};
  for (const c of candidates) byDrawing[c.drawing] = (byDrawing[c.drawing] ?? 0) + 1;
  return { candidates, summary: { stops, candidates: candidates.length, labels: new Set(candidates.flatMap((c) => c.labels.map((l) => l.id))).size, byDrawing } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), get = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
  const readJson = async (f) => JSON.parse(await readFile(new URL(f, DATA), 'utf8'));
  const { DRAWINGS, HIGHEST } = await import('../../public/js/sheets/style.js');
  const zooms = { zooms: DRAWINGS.map((d) => d.zoom), ids: DRAWINGS.map((d) => d.id), max: HIGHEST };
  const sheets = {};
  for (const id of zooms.ids) sheets[id] = await readJson(`sheet-${id}.geojson`).catch(() => null);
  const plan = await readJson('lettering-plan.json');
  const r = planCandidates({ sheets, plan, zooms, viewport: get('--viewport', 'phone-bars') });
  const out = get('--out');
  if (out) await writeFile(out, JSON.stringify(r, null, 1) + '\n');
  console.log(`pre-check: ${r.summary.stops} label stops, ${r.summary.labels} labels on a line, ${r.summary.candidates} candidate views${out ? ` -> ${out}` : ''}`);
}
