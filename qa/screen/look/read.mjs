// The reading test: cut the map-only capture around one label, ask a model to type what it sees (never told what the text
// should be; "cannot read" is allowed), compare with the label's real text. Used to calibrate `label-covered` and, in a
// run, to drop a `lost` finding to `struck` when the model reads the name exactly.
//   node qa/screen/look/read.mjs select GRID_RUN PINS_RUN OUT.json [--seed S]        (240 spread + 60 clean; no model)
//   node qa/screen/look/read.mjs run SELECTION.json OUT.json [--model M] [--per-call 1|10] [--max-calls N]   (defaults: config.mjs look.model, look.batch)
//   node qa/screen/look/read.mjs table OUT.json [more.json ...]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { hashSeed, mulberry32, shuffle } from '../grid.mjs';
import { loadRecords } from '../inputs.mjs';
import { cropFile } from './crop.mjs';
import { makeModel } from './model.mjs';
import { CONFIG } from '../config.mjs';

export const MODEL = CONFIG.look.model;
export const PER_CALL = CONFIG.look.batch;

export const READ_SCHEMA = { type: 'object', required: ['readings'], additionalProperties: false, properties: { readings: { type: 'array', items: { type: 'object', required: ['text', 'readable'], additionalProperties: false, properties: { text: { type: 'string' }, readable: { type: 'boolean' } } } } } };
export const readPrompt = (n) => n === 1
  ? 'The picture is a small crop of a transit map on a phone screen. It holds one text label, possibly with lines or other things drawn across it. Type the text of the label exactly as you see it, letter by letter. Do not guess a name from what would make sense; if you cannot make out the letters, set readable to false and put what you can see (or an empty string). Answer {"readings":[{"text":...,"readable":...}]} with one reading.'
  : `Each of the ${n} pictures is a small crop of a transit map on a phone screen, in the order given. Each holds one text label, possibly with lines or other things drawn across it. For each picture, in order, type the text of the label exactly as you see it, letter by letter. Do not guess a name from what would make sense; if you cannot make out the letters, set readable to false and put what you can see (or an empty string). Answer {"readings":[...]} with exactly ${n} readings, one per picture, in order.`;

// Letters and digits only: case, accents, spaces, line breaks, commas, slashes and dots are not what a reader is tested on.
const fold = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '');
export function editDistance(a, b) {
  const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}
/** 'exact' | 'one-off' (one character added, dropped or changed) | 'wrong' | 'cannot-read'. Case, accents, spaces, line breaks and punctuation are ignored. */
export function compareReading(typed, truth, readable = true) {
  if (!readable && !fold(typed)) return 'cannot-read';
  if (!readable) return fold(typed) === fold(truth) ? 'exact' : 'cannot-read';
  const a = fold(typed), b = fold(truth);
  if (!a) return 'cannot-read';
  if (a === b) return 'exact';
  return editDistance(a, b) === 1 ? 'one-off' : 'wrong';
}

export const BANDS_PX = [0, 0.02, 0.05, 0.10, 0.15, 0.20, 0.30, 0.50, 1.0001];
export const BANDS_LETTER = [0, 0.001, 0.25, 0.5, 0.75, 1.0001];
const bandOf = (v, edges) => { for (let i = 0; i < edges.length - 1; i++) if (v >= edges[i] && v < edges[i + 1]) return i; return edges.length - 2; };

const usable = (l) => l.stable && l.text && String(l.text).trim() && l.px >= 12 && !l.cut && !(l.hidden > 0.05);
/** Calibration sample: `n` labels spread evenly over the bands of coveredPx and round-robin over classes inside a band. Pure given a seed. */
export function selectSpread(records, { n = 240, seed = 'read', edges = BANDS_PX } = {}) {
  const rand = mulberry32(hashSeed(seed)), bands = edges.slice(0, -1).map(() => new Map());
  for (const r of records) for (const l of r.labels) {
    if (!usable(l) || l.coveredPx == null) continue;
    const b = bands[bandOf(l.coveredPx, edges)];
    (b.get(l.cls) ?? b.set(l.cls, []).get(l.cls)).push({ rec: r, l });
  }
  const per = Math.floor(n / bands.length), out = [];
  const take = (b, k) => {
    const cls = shuffle([...b.keys()], rand), lists = new Map(cls.map((c) => [c, shuffle(b.get(c), rand)]));
    const got = [];
    while (got.length < k && [...lists.values()].some((x) => x.length)) for (const c of cls) { const x = lists.get(c).shift(); if (x && got.length < k) got.push(x); }
    return got;
  };
  const left = [];
  bands.forEach((b) => { const got = take(b, per); out.push(...got); left.push(b); });
  // bands with fewer than `per` leave a shortfall: fill it from the bands that have more, nearest first by random
  if (out.length < n) {
    const have = new Set(out.map((x) => x.l.key + '|' + x.rec.id + '|' + x.rec.theme));
    const rest = shuffle(bands.flatMap((b) => [...b.values()].flat()).filter((x) => !have.has(x.l.key + '|' + x.rec.id + '|' + x.rec.theme)), rand);
    out.push(...rest.slice(0, n - out.length));
  }
  return out.map((x) => describe(x, 'spread'));
}
/** Clean controls: ink 0.95 or more, nothing over, under or cut (stage 2's rule), seeded. */
export function selectClean(records, { n = 60, seed = 'clean' } = {}) {
  const rand = mulberry32(hashSeed(seed)), pool = [];
  for (const r of records) for (const l of r.labels) if (usable(l) && l.ink >= 0.95 && l.covered === 0 && !(l.under?.length) && l.px >= 40) pool.push({ rec: r, l });
  // spread over classes
  const by = new Map(); for (const x of shuffle(pool, rand)) (by.get(x.l.cls) ?? by.set(x.l.cls, []).get(x.l.cls)).push(x);
  const out = []; while (out.length < n && [...by.values()].some((v) => v.length)) for (const v of by.values()) { const x = v.shift(); if (x && out.length < n) out.push(x); }
  return out.map((x) => describe(x, 'clean'));
}
const describe = ({ rec, l }, group) => ({ group, dir: rec.dir, theme: rec.theme, view: rec.id, dpr: rec.size.dpr, key: l.key, cls: l.cls, text: String(l.text), box: l.box, coveredPx: l.coveredPx, covered: l.covered, ink: l.ink });

/** A bank of the table: share by outcome, per band. */
export function tableBy(rows, field, edges) {
  const out = edges.slice(0, -1).map((e, i) => ({ lo: e, hi: edges[i + 1], n: 0, exact: 0, 'one-off': 0, wrong: 0, 'cannot-read': 0 }));
  for (const r of rows) { const b = out[bandOf(r[field] ?? 0, edges)]; b.n++; b[r.outcome]++; }
  return out.map((b) => ({ ...b, misread: b.n ? (b.wrong + b['cannot-read'] + b['one-off']) / b.n : null, notExact: b.n ? 1 - b.exact / b.n : null }));
}
/** Propose the levels: `struck` where the share not read exactly first exceeds the clean controls' by 15 points; `lost` where more than half are read wrong or not at all. */
export function proposeLevels(rows, baseline = 0) {
  const t = tableBy(rows, 'coveredPx', BANDS_PX).filter((b) => b.n >= 3);
  const struck = t.find((b) => b.notExact > baseline + 0.15)?.lo ?? null;
  const lost = t.find((b) => (b.wrong + b['cannot-read']) / b.n > 0.5)?.lo ?? null;
  return { struck, lost, table: t };
}

export async function cutLabel(item, dir) {
  const file = `${dir}/${item.theme}-${item.view}-${String(item.key).replace(/[^A-Za-z0-9]+/g, '_')}.png`;
  await cropFile(`${item.dir}/A.png`, item.box, { margin: 8, dpr: item.dpr, out: file });
  return file;
}

/** Ask for readings, `perCall` pictures at a time. Returns the items with typed text and outcome. */
export async function readItems(items, { model, ask, dir, perCall = 1 }) {
  const out = [];
  for (let i = 0; i < items.length; i += perCall) {
    const chunk = items.slice(i, i + perCall), files = [];
    for (const it of chunk) files.push(await cutLabel(it, dir));
    const a = await ask({ model, images: files, prompt: readPrompt(chunk.length), schema: { ...READ_SCHEMA, properties: { readings: { ...READ_SCHEMA.properties.readings, minItems: chunk.length, maxItems: chunk.length } } }, tag: 'read' });
    chunk.forEach((it, j) => out.push({ ...it, typed: a.readings[j].text, readable: a.readings[j].readable, outcome: compareReading(a.readings[j].text, it.text, a.readings[j].readable) }));
  }
  return out;
}

/** In a run: each `label-covered` finding at level `lost` is read; read exactly -> `struck`. Returns the changed findings. */
export async function downgradeLost(findings, { labelFor, model, ask, dir }) {
  const changed = [];
  for (const f of findings) {
    if (f.kind !== 'label-covered' || f.level !== 'lost') continue;
    const item = labelFor(f);
    if (!item) continue;
    const [r] = await readItems([item], { model, ask, dir, perCall: 1 });
    f.read = { typed: r.typed, outcome: r.outcome };
    if (r.outcome === 'exact') { f.level = 'struck'; f.downgraded = 'read exactly by a model'; changed.push(f.key); }
  }
  return changed;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2);
  const get = (k, d) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : d; };
  const pos = rest.filter((x, i) => !x.startsWith('--') && !(i && rest[i - 1].startsWith('--')));
  if (cmd === 'select') {
    const [grid, pins, out] = pos;
    const g = await loadRecords(grid), p = await loadRecords(pins);
    const items = [...selectSpread(g, { n: +get('--n', 240), seed: get('--seed', 'read-W50') }), ...selectClean(p, { n: 60, seed: get('--seed', 'read-W50') + '|clean' })];
    await writeFile(out, JSON.stringify(items, null, 1));
    console.log(`${items.length} labels: ${items.filter((x) => x.group === 'spread').length} spread, ${items.filter((x) => x.group === 'clean').length} clean`);
  } else if (cmd === 'run') {
    const [sel, out] = pos;
    const items = JSON.parse(await readFile(sel, 'utf8'));
    const m = makeModel({ logFile: 'qa/.scratch/screen/model-calls.jsonl', maxCalls: +get('--max-calls', 100) });
    const only = get('--only'); // 'clean' | 'spread' | a count taken evenly
    const use = only ? items.filter((x) => x.group === only) : items;
    const rows = await readItems(use.slice(0, +get('--limit', use.length)), { model: get('--model', MODEL), ask: m.ask, dir: 'qa/.scratch/screen/read-crops', perCall: +get('--per-call', PER_CALL) });
    await writeFile(out, JSON.stringify({ model: get('--model', MODEL), perCall: +get('--per-call', PER_CALL), stats: m.stats, rows }, null, 1));
    console.log(JSON.stringify(m.stats));
  } else if (cmd === 'table') {
    for (const f of pos) {
      const d = JSON.parse(await readFile(f, 'utf8'));
      const clean = d.rows.filter((r) => r.group === 'clean'), sp = d.rows.filter((r) => r.group !== 'clean');
      console.log(`${f}: clean ${clean.filter((r) => r.outcome === 'exact').length}/${clean.length} exact`);
      console.log(JSON.stringify(proposeLevels(sp, clean.length ? 1 - clean.filter((r) => r.outcome === 'exact').length / clean.length : 0), null, 1));
    }
  } else console.error('select | run | table');
}
