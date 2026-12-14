// One finding per fault. The same label seen in overlapping views, at neighbouring zooms of one drawing, or in both
// themes is one finding with its worst instance, a count and the zoom range. Writes findings.json and a crop per
// finding (the rider's screen with the box drawn, beside the map alone). Compares with an earlier findings.json:
// new, still, gone. Pure parts are exported for tests; the crops need pictures on disk.
import { citeDecision } from './decision-kinds.mjs';
import { scopeFromRecords } from './coverage.mjs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { cropName } from './detect/common.mjs';

const LEVELS = { lost: 2, struck: 1, 'page-chosen': 2, edge: 1, 'nearer-other': 2, far: 1, merged: 2, share: 1, middle: 1 };
/** How bad one instance is, for choosing the worst of a group. */
export function badness(f) {
  const m = f.measure ?? {};
  const n = m.coveredPx ?? m.hidden ?? m.faint ?? m.share ?? (m.own != null ? m.own / 100 : null) ?? (m.toBadge != null ? m.toBadge / 100 : null) ?? (m.maxDev != null ? m.maxDev / 10 : null) ?? (m.len != null ? m.len / 1000 : null) ?? (m.angle != null ? m.angle / 100 : null) ?? (m.d != null ? m.d / 100 : null) ?? (m.ink != null ? 1 - m.ink : 0);
  return (LEVELS[f.level] ?? 0) * 10 + (f.severity === 'fault' ? 5 : 0) + (typeof n === 'number' ? n : 0) + (m.ratio != null ? (10 - m.ratio) / 10 : 0);
}

/** Merge raw findings (one per instance) into one per key. */
export function merge(raw) {
  const groups = new Map();
  for (const f of raw) (groups.get(f.key) ?? groups.set(f.key, []).get(f.key)).push(f);
  const out = [];
  for (const [key, list] of groups) {
    const worst = list.reduce((a, b) => (badness(b) > badness(a) ? b : a));
    const zs = list.map((f) => f.view.zoom).filter((z) => z != null);
    const level = list.map((f) => f.level).reduce((a, b) => ((LEVELS[b] ?? 0) > (LEVELS[a] ?? 0) ? b : a), worst.level);
    out.push({
      ...worst, key, level, severity: list.some((f) => f.severity === 'fault') ? 'fault' : 'note',
      count: list.length, views: [...new Set(list.map((f) => `${f.theme}|${f.view.id}`))].length,
      themes: [...new Set(list.map((f) => f.theme))].sort(), viewports: [...new Set(list.map((f) => f.viewport))].sort(),
      zoomRange: zs.length ? [Math.min(...zs), Math.max(...zs)] : null,
    });
  }
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

/** new, still there, gone since an earlier run (by key). */
export function compare(findings, previous) {
  const now = new Set(findings.map((f) => f.key)), then = new Set((previous ?? []).map((f) => f.key));
  return { new: [...now].filter((k) => !then.has(k)), still: [...now].filter((k) => then.has(k)), gone: [...then].filter((k) => !now.has(k)) };
}

/** Per-drawing counts of the label-cut notes (a count, not a list, on views we chose). */
export function cutCounts(findings) {
  const out = {};
  for (const f of findings) if (f.kind === 'label-cut' && f.severity === 'note') out[f.drawing] = (out[f.drawing] ?? 0) + 1;
  return out;
}

/** Per-drawing counts of the bus-number notes (rotated, sparse): counts, not lists. */
export function numberCounts(findings) {
  const out = {};
  for (const f of findings) if (f.kind === 'number-rotated' || f.kind === 'number-sparse') { const k = `${f.kind}|${f.drawing}`; out[k] = (out[k] ?? 0) + 1; }
  return out;
}

export function summarise(findings) {
  const by = (fn) => { const o = {}; for (const f of findings) { const k = fn(f); o[k] = (o[k] ?? 0) + 1; } return o; };
  return {
    total: findings.length, faults: findings.filter((f) => f.severity === 'fault').length,
    byKind: by((f) => f.kind), byDrawing: by((f) => String(f.drawing)), byTheme: by((f) => f.themes?.join('+') ?? f.theme),
    byKindDrawing: by((f) => `${f.kind}|${f.drawing}`),
  };
}

/** Draw the crop of one finding: the rider's picture with the box outlined, beside the map alone, both at 3x. */
export async function writeCrop(f, rec, file, { pad = 28 } = {}) {
  const rider = await loadImage(await readFile(`${rec.dir}/rider.png`));
  const mapFile = `${rec.dir}/map.jpg`;
  const map = existsSync(mapFile) ? await loadImage(await readFile(mapFile)) : null;
  const dpr = rec.size.dpr;
  let [x, y, w, h] = f.box ?? [0, 0, rec.size.w, rec.size.h];
  const whole = !f.box;
  const sx = Math.max(0, Math.floor((x - pad) * dpr)), sy = Math.max(0, Math.floor((y - pad) * dpr));
  const sw = Math.min(rider.width - sx, Math.ceil((w + 2 * pad) * dpr)), sh = Math.min(rider.height - sy, Math.ceil((h + 2 * pad) * dpr));
  const k = whole ? 0.5 : 1;
  const cw = Math.round(sw * k), ch = Math.round(sh * k);
  const cv = createCanvas(cw * (map ? 2 : 1) + (map ? 6 : 0), ch), cx = cv.getContext('2d');
  cx.fillStyle = '#888'; cx.fillRect(0, 0, cv.width, cv.height);
  cx.drawImage(rider, sx, sy, sw, sh, 0, 0, cw, ch);
  if (!whole) { cx.strokeStyle = '#ff2d55'; cx.lineWidth = 2; cx.strokeRect((x * dpr - sx) * k - 2, (y * dpr - sy) * k - 2, w * dpr * k + 4, h * dpr * k + 4); }
  if (map) cx.drawImage(map, sx, sy, sw, sh, cw + 6, 0, cw, ch);
  await mkdir(file.replace(/\/[^/]+$/, ''), { recursive: true });
  await writeFile(file, cv.toBuffer('image/png'));
}

/**
 * Collect a run: raw findings + records -> findings.json and crops in <out>/crops/. `previous` is an earlier findings.json path.
 */
export async function collect({ raw, records, out, previous = null }) {
  const findings = merge(raw);
  for (const f of findings) citeDecision(f);
  const recFor = new Map(records.map((r) => [`${r.theme}|${r.id}`, r]));
  let cropped = 0;
  for (const f of findings) {
    const rec = recFor.get(`${f.theme}|${f.view.id}`);
    if (!rec?.dir || !existsSync(`${rec.dir}/rider.png`)) continue;
    try { await writeCrop(f, rec, `${out}/${f.crop}`); cropped++; } catch (e) { f.cropError = String(e.message); }
  }
  const prev = previous && existsSync(previous) ? JSON.parse(await readFile(previous, 'utf8')).findings : null;
  const doc = { version: 1, made: new Date().toISOString(), summary: summarise(findings), scope: scopeFromRecords(records), cutCounts: cutCounts(findings), numberCounts: numberCounts(findings), changes: prev ? compare(findings, prev) : null, cropped, findings };
  await writeFile(`${out}/findings.json`, JSON.stringify(doc, null, 1));
  return doc;
}
export { cropName };
