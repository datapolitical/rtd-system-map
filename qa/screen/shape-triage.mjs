// Triage sample for the shape checks' other kinds: a seeded pick of findings (spread across the
// drawings, not the worst), a pair picture of each, on sheets for a person to look at and judge.
//
//   node qa/screen/shape-triage.mjs [--seed 1] [--per 12] [--kinds shape-off,shape-join,shape-rail,shape-jump]
//
// Reads qa/.scratch/screen/shape/findings.json (a run of shape.mjs) and writes
// qa/.scratch/screen/shape/triage/<kind>-<n>.jpg and picks.json (numbered, with the finding key).
// A hand-over finding is drawn as the lower drawing against the next, both at the next's zoom.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHAPE_CONFIG } from './lib/shape-config.mjs';
import { buildDrawn } from './lib/shape-ctx.mjs';
import { pairPicture, sheetOf } from './lib/shape-pairs.mjs';
import { bands, loadTruth } from './shape.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : d; };
const seed = +arg('--seed', 1), per = +arg('--per', 12);
const kinds = arg('--kinds', 'shape-off,shape-join,shape-rail,shape-jump').split(',');
const dir = path.join(ROOT, 'qa/.scratch/screen/shape');
const DATA = process.env.RTD_DATA_DIR ?? path.join(ROOT, 'public/data');

const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** Take `n` at random but spread: shuffle each drawing's list, then deal one from each drawing in turn. */
function spread(list, n, rand) {
  const by = new Map();
  for (const f of list) (by.get(f.drawing) ?? by.set(f.drawing, []).get(f.drawing)).push(f);
  const lists = [...by.values()].map((l) => l.sort(() => rand() - 0.5));
  const out = [];
  while (out.length < n && lists.some((l) => l.length)) for (const l of lists) if (l.length && out.length < n) out.push(l.pop());
  return out;
}

const findings = JSON.parse(await readFile(path.join(dir, 'findings.json'), 'utf8'));
const { truth, lat0 } = await loadTruth({});
const bandOf = new Map(bands().map((b) => [String(b.id), b]));
const cache = new Map();
const features = async (id) => { if (!cache.has(id)) { cache.clear(); cache.set(id, JSON.parse(await readFile(path.join(DATA, `sheet-${id}.geojson`), 'utf8')).features); } return cache.get(id); };
await mkdir(path.join(dir, 'triage'), { recursive: true });
const picks = [];
for (const kind of kinds) {
  const rand = rng(seed + kind.length * 7919);
  const chosen = spread(findings.filter((f) => f.kind === kind), per, rand);
  const shots = [];
  for (const [n, f] of chosen.entries()) {
    let cv;
    if (kind === 'shape-jump') {
      const b = bandOf.get(String(f.evidence.from));
      const [lo, hi] = [String(f.evidence.from), String(f.evidence.to)];
      const zoom = bandOf.get(hi).zoom;
      const mk = async (id) => buildDrawn({ id, features: await features(id), proj: truth.proj, zoom, lat0, cfg: SHAPE_CONFIG });
      const a = await mk(lo), c = await mk(hi);
      cv = pairPicture({ ctx: a, truth, right: c, rightLabel: `drawing ${hi} (next)`, panel: 250, box: f.evidence.box, title: `#${n + 1} ${kind} · drawing ${lo} to ${hi} · ${f.target} · ${f.measure.jumpPx} px` });
    } else {
      const b = bandOf.get(String(f.drawing));
      const ctx = buildDrawn({ id: f.drawing, features: await features(f.drawing), proj: truth.proj, zoom: b.top, lat0, cfg: SHAPE_CONFIG });
      cv = pairPicture({ ctx, truth, panel: 250, box: f.evidence.box, title: `#${n + 1} ${kind} · drawing ${f.drawing} · ${f.target} · ${JSON.stringify(f.measure).slice(0, 70)}` });
    }
    shots.push(cv);
    picks.push({ kind, n: n + 1, drawing: f.drawing, key: f.key, target: f.target, measure: f.measure });
  }
  for (let s = 0; s * 6 < shots.length; s++) await writeFile(path.join(dir, 'triage', `${kind}-${s + 1}.jpg`), sheetOf(shots.slice(s * 6, s * 6 + 6), 70, 2));
}
await writeFile(path.join(dir, 'triage', 'picks.json'), JSON.stringify(picks, null, 1));
console.error(`wrote ${picks.length} pictures`);
