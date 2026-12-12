// (When a view folder has no A.png, the crop is cut from rider.png, the whole screen a rider sees.)
// The reading test at the size a rider sees: the 3x crop is shrunk to 1x (css pixels) and that small picture is what the
// model gets, with the instruction to read it as it appears. Stage 4a gave the model the 3x crop alone, which a person on a
// phone cannot match. Valid only if it agrees with the four names a person judged on a phone (PINNED below).
//   node qa/screen/look/read-rider.mjs select GRID_RUN PINS_RUN OUT.json [--n 120] [--clean 30] [--seed S]
//   node qa/screen/look/read-rider.mjs run SELECTION.json OUT.json [--scale 1|3] [--model sonnet] [--max-calls N] [--only pinned|spread|clean]
//   node qa/screen/look/read-rider.mjs table OUT.json [more.json]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { loadRecords } from '../inputs.mjs';
import { cropFile } from './crop.mjs';
import { makeModel } from './model.mjs';
import { READ_SCHEMA, compareReading, selectSpread, selectClean, tableBy, proposeLevels, BANDS_PX, BANDS_LETTER } from './read.mjs';

/** The names a person on a phone judged (stage 4a, pins p01): lost are the two a person could not read, read the two that read. */
export const PINNED = [
  { name: 'Eastlake', match: /eastlake/i, coveredPx: 0.208, person: 'lost' },
  { name: 'RidgeGate', match: /ridgegate/i, coveredPx: 0.243, person: 'lost' },
  { name: 'Denver Airport', match: /denver\s*airport/i, coveredPx: 0.074, person: 'read' },
  { name: 'Wheat Ridge', match: /wheat\s*ridge/i, coveredPx: 0.059, person: 'read' },
];
const NOT_COMPARABLE = new Set(['freeway', 'street-name', 'express-shield']); // the drawn text is not the record's text

export const riderPrompt = (n) => `${n === 1 ? 'The picture is' : `Each of the ${n} pictures is`} a small crop of a transit map at the size a rider sees it on a phone, in the order given. Each holds one text label, possibly with lines or other things drawn across it. For each, type the label exactly as it appears at this size, letter by letter. Read it as it appears; do not guess a name from what would make sense, and do not use what you know of the place. If you cannot make out the letters, set readable to false and put only what you can see (or an empty string). Answer {"readings":[...]} with exactly ${n} readings, one per picture, in order. The files are named by number only.`;

/** Crop the label from the 3x capture, then shrink it to css pixels (scale 1) or keep it at 3x (scale 3). */
export async function cutRider(item, dir, scale = 1) {
  // the file name must not carry the label's text (the model is shown the path): a hash of where the label is
  const base = `${dir}/p-${createHash('sha1').update(`${item.theme}|${item.view}|${item.key}`).digest('hex').slice(0, 12)}`;
  const big = await cropFile((existsSync(`${item.dir}/A.png`) ? `${item.dir}/A.png` : `${item.dir}/rider.png`), item.box, { margin: 8, dpr: item.dpr, out: `${base}-3x.png` });
  if (scale === 3) return big;
  const img = await loadImage(await readFile(big)), k = scale / item.dpr, w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
  const cv = createCanvas(w, h), cx = cv.getContext('2d');
  cx.imageSmoothingQuality = 'high'; cx.drawImage(img, 0, 0, w, h);
  const out = `${base}-${scale}x.png`;
  await writeFile(out, cv.toBuffer('image/png'));
  return out;
}

/** The four pinned labels, found in the pins run by their text. */
export function findPinned(records) {
  const out = [];
  for (const p of PINNED) {
    const hits = [];
    for (const r of records) for (const l of r.labels) if (l.stable && p.match.test(String(l.text).replace(/\s+/g, ' ')) && l.coveredPx != null) hits.push({ r, l });
    hits.sort((a, b) => Math.abs(a.l.coveredPx - p.coveredPx) - Math.abs(b.l.coveredPx - p.coveredPx));
    if (hits[0]) { const { r, l } = hits[0]; out.push({ group: 'pinned', person: p.person, pinned: p.name, dir: r.dir, theme: r.theme, view: r.id, dpr: r.size.dpr, key: l.key, cls: l.cls, text: String(l.text), box: l.box, coveredPx: l.coveredPx, covered: l.covered, ink: l.ink }); }
  }
  return out;
}

export async function readRider(items, { model, ask, dir, perCall = 10, scale = 1 }) {
  const out = [];
  for (let i = 0; i < items.length; i += perCall) {
    const chunk = items.slice(i, i + perCall), files = [];
    for (const it of chunk) files.push(await cutRider(it, dir, scale));
    const schema = { ...READ_SCHEMA, properties: { readings: { ...READ_SCHEMA.properties.readings, minItems: chunk.length, maxItems: chunk.length } } };
    const a = await ask({ model, images: files, prompt: riderPrompt(chunk.length), schema, tag: `read-${scale}x` });
    chunk.forEach((it, j) => out.push({ ...it, scale, typed: a.readings[j].text, readable: a.readings[j].readable, outcome: compareReading(a.readings[j].text, it.text, a.readings[j].readable) }));
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2);
  const get = (k, d) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : d; };
  const pos = rest.filter((x, i) => !x.startsWith('--') && !(i && rest[i - 1].startsWith('--')));
  const comparable = (recs) => recs.map((r) => ({ ...r, labels: r.labels.filter((l) => !NOT_COMPARABLE.has(l.cls)) }));
  if (cmd === 'select') {
    const [grid, pins, out] = pos, seed = get('--seed', 'rider-W50');
    const g = comparable(await loadRecords(grid)), p = comparable(await loadRecords(pins));
    const pinned = findPinned(p);
    const items = [...pinned, ...selectSpread(g, { n: +get('--n', 120), seed }), ...selectClean(p, { n: +get('--clean', 30), seed: `${seed}|clean` })];
    await writeFile(out, JSON.stringify(items, null, 1));
    console.log(`${items.length} labels: ${pinned.length} pinned (${pinned.map((x) => `${x.pinned} ${x.coveredPx}`).join(', ')}), ${items.filter((x) => x.group === 'spread').length} spread, ${items.filter((x) => x.group === 'clean').length} clean`);
  } else if (cmd === 'run') {
    const [sel, out] = pos, items = JSON.parse(await readFile(sel, 'utf8')), only = get('--only'), scale = +get('--scale', 1), model = get('--model', 'sonnet');
    const m = makeModel({ logFile: 'qa/.scratch/screen/model-calls.jsonl', maxCalls: +get('--max-calls', 40) });
    const use = only ? items.filter((x) => x.group === only) : items;
    await mkdir('qa/.scratch/screen/rider-crops', { recursive: true });
    const rows = await readRider(use, { model, ask: m.ask, dir: 'qa/.scratch/screen/rider-crops', perCall: +get('--per-call', 10), scale });
    await writeFile(out, JSON.stringify({ model, scale, stats: m.stats, rows }, null, 1));
    console.log(JSON.stringify(m.stats));
  } else if (cmd === 'table') {
    for (const f of pos) {
      const d = JSON.parse(await readFile(f, 'utf8')), rows = d.rows;
      console.log(`\n${f}: scale ${d.scale}x, ${d.model}`);
      for (const r of rows.filter((x) => x.group === 'pinned')) console.log(`  pinned ${r.pinned.padEnd(15)} coveredPx ${r.coveredPx}  person ${r.person}  model typed "${r.typed}" -> ${r.outcome}`);
      const clean = rows.filter((x) => x.group === 'clean'), sp = rows.filter((x) => x.group === 'spread');
      const base = clean.length ? 1 - clean.filter((r) => r.outcome === 'exact').length / clean.length : 0;
      console.log(`  clean controls exact ${clean.filter((r) => r.outcome === 'exact').length}/${clean.length}`);
      for (const [title, field, edges] of [['coveredPx', 'coveredPx', BANDS_PX], ['letter-level', 'covered', BANDS_LETTER]]) {
        console.log(`  by ${title}\n  band         n exact one-off wrong cannot not-exact`);
        for (const b of tableBy(sp, field, edges)) console.log(`  ${String(b.lo).padEnd(5)}-${String(Math.min(b.hi, 1)).padEnd(5)} ${String(b.n).padStart(3)} ${String(b.exact).padStart(5)} ${String(b['one-off']).padStart(6)} ${String(b.wrong).padStart(5)} ${String(b['cannot-read']).padStart(6)} ${b.n ? Math.round(100 * b.notExact) + '%' : '-'}`);
      }
      console.log('  proposal', JSON.stringify({ struck: proposeLevels(sp, base).struck, lost: proposeLevels(sp, base).lost }));
    }
  } else console.error('select | run | table');
}
