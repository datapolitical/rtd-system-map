// Triage sample for the steady kinds: a seeded pick of 12 findings per kind (spread across drawings, one per
// distinct target, not the worst), with the numbers a person needs to judge each, and a swatch sheet where
// colour is the point. The judging is a person's, written in notes/steady.md; this only draws the sample.
//
//   node qa/screen/steady-triage.mjs [--seed 1] [--per 12]
//
// Reads qa/.scratch/screen/steady/findings.json (a run of steady.mjs); writes triage/picks.json and
// triage/<kind>.png (colour kinds) beside it.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas } from '@napi-rs/canvas';
import { STEADY_KINDS } from './lib/steady-finding.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : d; };
const seed = +arg('--seed', 1), per = +arg('--per', 12);
const dir = path.join(ROOT, 'qa/.scratch/screen/steady');
const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** n findings, one per distinct (sub-rule, target, theme), dealt from each drawing in turn. */
function spread(list, n, rand) {
  const seen = new Set();
  const uniq = list.filter((f) => { const k = `${f.sub}|${f.target}|${f.theme}`; if (seen.has(k)) return false; seen.add(k); return true; });
  const by = new Map();
  for (const f of uniq) (by.get(f.drawing) ?? by.set(f.drawing, []).get(f.drawing)).push(f);
  const lists = [...by.values()].map((l) => l.sort(() => rand() - 0.5));
  const out = [];
  while (out.length < n && lists.some((l) => l.length)) for (const l of lists) if (l.length && out.length < n) out.push(l.pop());
  return out;
}

const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
function sheet(picks, file) {
  const W = 760, H = 56 * picks.length + 8;
  const c = createCanvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.font = '14px sans-serif'; g.textBaseline = 'middle';
  picks.forEach((p, i) => {
    const y = 8 + i * 56, e = p.finding.evidence;
    const a = e.groundHex ?? (e.fromRgb ? hex(e.fromRgb) : e.drawn ? hex(e.drawn) : '#ddd');
    const b = e.toRgb ? hex(e.toRgb) : e.feed ? `#${e.feed}` : e.groundHex ? e.groundHex : '#ddd';
    g.fillStyle = a; g.fillRect(44, y, 90, 44); g.fillStyle = b; g.fillRect(134, y, 90, 44);
    if (e.groundHex && e.id) { // the thing, as a bar over the ground
      g.fillStyle = e.groundHex; g.fillRect(44, y, 180, 44);
    }
    g.fillStyle = '#000'; g.fillText(String(p.n), 12, y + 22);
    g.font = '12px sans-serif'; g.fillText(p.finding.text.slice(0, 80), 236, y + 14); g.fillText(p.finding.text.slice(80, 160), 236, y + 32); g.font = '14px sans-serif';
  });
  return writeFile(file, c.toBuffer('image/png'));
}

const findings = JSON.parse(await readFile(path.join(dir, 'findings.json'), 'utf8'));
await mkdir(path.join(dir, 'triage'), { recursive: true });
const out = {};
for (const kind of STEADY_KINDS) {
  const list = findings.filter((f) => f.kind === kind);
  const picks = spread(list, per, rng(seed + kind.length)).map((finding, i) => ({ n: i + 1, finding }));
  out[kind] = { total: list.length, distinct: new Set(list.map((f) => `${f.sub}|${f.target}|${f.theme}`)).size, picks };
  if (['colour-ground', 'truth-colour'].includes(kind) && picks.length) await sheet(picks, path.join(dir, 'triage', `${kind}.png`));
}
await writeFile(path.join(dir, 'triage/picks.json'), JSON.stringify(out, null, 1));
for (const [k, v] of Object.entries(out)) {
  console.log(`## ${k}: ${v.total} findings, ${v.distinct} distinct, ${v.picks.length} picked`);
  for (const p of v.picks) console.log(` ${p.n}. [${p.finding.sub ?? ''} d${p.finding.drawing} ${p.finding.theme ?? ''}] ${p.finding.text}`);
}
