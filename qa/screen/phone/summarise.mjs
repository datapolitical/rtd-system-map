// The numbers of the phone run, from the records on disk (no browser): findings by kind, drawing and theme, the control table,
// clutter by drawing, the biggest hand-over jumps, the flicker list, the key and the select-fit results.
//   node qa/screen/phone/summarise.mjs RUN_DIR [--engine chromium|webkit] > summary.json
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadConfig, loadRecords } from '../inputs.mjs';
import { PHONE_DETECTORS } from './index.mjs';
import { judgeTargets, mapTargets } from './targets.mjs';
import { spreadByDrawing } from './clutter.mjs';
import { mean, r2, r3 } from './lib.mjs';

const DIRS = ['views-smoke', 'views-grid', 'states', 'key', 'select', 'jump', 'flicker'];

export async function loadRun(run, prefix = '') {
  const out = [];
  for (const d of DIRS) for (const r of await loadRecords(`${run}/${prefix}${d}`)) {
    // The map's tappable features are rebuilt from the record's marks, so a change to the rule needs no new capture.
    if (r.phone?.role === 'view') r.phone.targets = [...r.phone.targets.filter((t) => t.kind === 'control'), ...mapTargets(r, r.phone.reach)];
    out.push(r);
  }
  return out;
}
const by = (list, f) => { const m = {}; for (const x of list) { const k = f(x); m[k] = (m[k] ?? 0) + 1; } return m; };

/** Findings of every phone kind over the records. */
export function findAll(records, config) {
  return Object.entries(PHONE_DETECTORS).flatMap(([, d]) => d(records, config));
}

/** Count each kind by drawing and theme, de-duplicated by key within a theme (a control seen in many views is one finding). */
export function countKinds(findings) {
  const out = {};
  for (const f of findings) {
    const k = (out[f.kind] ??= { raw: 0, unique: new Set(), byDrawing: {}, byTheme: {}, byLevel: {}, faults: 0 });
    k.raw++;
    const u = f.kind === 'target-small' && f.level === 'under-44' ? `${f.theme}|${f.kind}|${f.target}` : `${f.theme}|${f.key}`; // a control is the same in every drawing
    if (!k.unique.has(u)) { k.unique.add(u); k.byDrawing[f.drawing] = (k.byDrawing[f.drawing] ?? 0) + 1; k.byTheme[f.theme] = (k.byTheme[f.theme] ?? 0) + 1; k.byLevel[f.level ?? '-'] = (k.byLevel[f.level ?? '-'] ?? 0) + 1; if (f.severity === 'fault') k.faults++; }
  }
  return Object.fromEntries(Object.entries(out).map(([kind, k]) => [kind, { raw: k.raw, unique: k.unique.size, faults: k.faults, byDrawing: k.byDrawing, byTheme: k.byTheme, byLevel: k.byLevel }]));
}

/** The table of the page's controls: each distinct control (selector and name) with its size, the nearest other target, and the verdict, by state. */
export function controlTable(records, config) {
  const rows = new Map();
  for (const r of records.filter((x) => x.phone?.role === 'states')) {
    const state = r.id.replace('states-', '');
    for (const t of judgeTargets(r.phone.targets, config.phone.target)) {
      const key = `${t.sel}|${t.name}`;
      const row = rows.get(key) ?? { sel: t.sel, name: t.name, w: t.w, h: t.h, inline: t.inline, states: {}, worst: 'ok' };
      const prev = row.states[state];
      row.states[state] = { verdict: t.verdict, nearest: t.nearest?.distance ?? null, with: t.nearest?.sel ?? null };
      void prev;
      rows.set(key, row);
    }
  }
  return [...rows.values()];
}

/** Map targets: the tappable marks of the map views, by class, with their sizes and verdicts. */
export function mapTable(records, config) {
  const by = {};
  for (const r of records.filter((x) => x.phone?.role === 'view')) {
    const t = r.phone.targets.filter((x) => x.kind === 'map');
    for (const row of judgeTargets(t, config.phone.target)) {
      const k = (by[row.sel] ??= { n: 0, ok: 0, spacing: 0, fault: 0, w: [], d: [] });
      k.n++; k[row.verdict] = (k[row.verdict] ?? 0) + 1; k.w.push(Math.min(row.w, row.h)); if (row.nearest) k.d.push(row.nearest.distance);
    }
  }
  return Object.fromEntries(Object.entries(by).map(([k, v]) => [k, { n: v.n, ok: v.ok, spacing: v.spacing, fault: v.fault, minSide: [Math.min(...v.w), r2(mean(v.w)), Math.max(...v.w)] }]));
}

export function clutterTable(records) {
  const out = {};
  for (const theme of ['dark', 'light']) {
    const sp = spreadByDrawing(records.filter((r) => r.theme === theme));
    for (const [d, s] of Object.entries(sp)) (out[d] ??= {})[theme] = s;
  }
  const all = spreadByDrawing(records);
  for (const [d, s] of Object.entries(all)) (out[d] ??= {}).both = s;
  return out;
}

export function jumpTable(records) {
  const sp = spreadByDrawing(records);
  return records.filter((r) => r.phone?.jump).map((r) => {
    const j = r.phone.jump, d = j.to.clutter - j.from.clutter, s = sp[String(j.to.drawing)]?.sd ?? null;
    return { id: r.id, theme: r.theme, place: j.place, placeName: j.placeName, toDrawing: j.to.drawing, from: j.from, to: j.to, delta: r3(d), spread: s, ratio: s ? r3(Math.abs(d) / s) : null };
  }).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const run = process.argv[2], prefix = process.argv.includes('--engine') && process.argv[process.argv.indexOf('--engine') + 1] === 'webkit' ? 'webkit-' : '';
  const config = await loadConfig();
  const records = await loadRun(run, prefix);
  const findings = findAll(records, config);
  const summary = { records: by(records, (r) => r.phone?.role ?? 'standard'), counts: countKinds(findings), controls: controlTable(records, config), map: mapTable(records, config), clutter: clutterTable(records), jumps: jumpTable(records).slice(0, 40), nJumps: records.filter((r) => r.phone?.jump).length };
  await writeFile(`${run}/${prefix}phone-summary.json`, JSON.stringify(summary, null, 1));
  await writeFile(`${run}/${prefix}phone-findings.json`, JSON.stringify(findings.map(({ crop, link, ...f }) => ({ ...f, dir: records.find((r) => r.id === f.view.id && r.theme === f.theme)?.dir })), null, 0));
  console.log(JSON.stringify(summary.counts, null, 1));
}
