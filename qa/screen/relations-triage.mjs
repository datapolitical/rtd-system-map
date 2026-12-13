// Triage sample for any shape or relation kind: a seeded pick of findings (spread across the
// drawings, not the worst), a pair picture of each on sheets for a person to look at and judge.
//
//   node qa/screen/relations-triage.mjs --dir qa/.scratch/screen/shape --kinds shape-off,shape-join [--seed 1] [--per 12] [--out DIR]
//
// The pick is the one qa/screen/shape-triage.mjs makes (same seed, same spreading), so a rerun
// after a repair is a pick from the same kind of list. A finding may name places to ring in
// evidence.rings (lon/lat pairs); the right panel shows the real station marks for relation kinds.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHAPE_CONFIG } from './lib/shape-config.mjs';
import { buildDrawn } from './lib/shape-ctx.mjs';
import { pairPicture, sheetOf } from './lib/shape-pairs.mjs';
import { bands, loadTruth } from './shape.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : d; };
const dir = path.resolve(arg('--dir', path.join(ROOT, 'qa/.scratch/screen/shape')));
const out = path.resolve(arg('--out', path.join(dir, 'triage')));
const seed = +arg('--seed', 1), per = +arg('--per', 12);
const kinds = arg('--kinds', 'shape-off,shape-join').split(',');
const DATA = process.env.RTD_DATA_DIR ?? path.join(ROOT, 'public/data');

const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** Take `n` at random but spread: shuffle each drawing's list, then deal one from each drawing in turn. */
function spread(list, n, rand) {
  const by = new Map();
  for (const f of list) (by.get(f.drawing) ?? by.set(f.drawing, []).get(f.drawing)).push(f);
  const lists = [...by.values()].map((l) => l.sort(() => rand() - 0.5));
  const res = [];
  while (res.length < n && lists.some((l) => l.length)) for (const l of lists) if (l.length && res.length < n) res.push(l.pop());
  return res;
}

const findings = JSON.parse(await readFile(path.join(dir, 'findings.json'), 'utf8'));
const { truth, lat0 } = await loadTruth({});
const bandOf = new Map(bands().map((b) => [String(b.id), b]));
let cached = null;
const features = async (id) => { if (cached?.id !== id) cached = { id, f: JSON.parse(await readFile(path.join(DATA, `sheet-${id}.geojson`), 'utf8')).features }; return cached.f; };
await mkdir(out, { recursive: true });
const picks = [];
for (const kind of kinds) {
  const rand = rng(seed + kind.length * 7919);
  const chosen = spread(findings.filter((f) => f.kind === kind), per, rand);
  const shots = [];
  for (const [n, f] of chosen.entries()) {
    const b = bandOf.get(String(f.drawing));
    const ctx = buildDrawn({ id: f.drawing, features: await features(f.drawing), proj: truth.proj, zoom: b.top, lat0, cfg: SHAPE_CONFIG });
    const rings = (f.evidence.rings ?? []).map((p) => truth.proj.xy(p));
    const cv = pairPicture({ ctx, truth, panel: 250, box: f.evidence.box, rings, realMarks: kind.startsWith('relation') || kind.startsWith('transfer') || kind.startsWith('spacing'), title: `#${n + 1} ${kind} · drawing ${f.drawing} · ${f.target} · ${JSON.stringify(f.measure).slice(0, 70)}` });
    shots.push(cv);
    picks.push({ kind, n: n + 1, drawing: f.drawing, key: f.key, target: f.target, severity: f.severity, measure: f.measure, text: f.text });
  }
  for (let s = 0; s * 6 < shots.length; s++) await writeFile(path.join(out, `${kind}-${s + 1}.jpg`), sheetOf(shots.slice(s * 6, s * 6 + 6), 70, 2));
}
await writeFile(path.join(out, `picks-${kinds.join('+')}.json`), JSON.stringify(picks, null, 1));
console.error(`wrote ${picks.length} pictures to ${out}`);
