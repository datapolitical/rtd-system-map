// Score reading answers made by an engine that is not the CLI (agents): out-<model>-<batch>.json files against key.json.
//   node qa/screen/look/read-score.mjs READ_DIR            -> model-choice table and, for the chosen model, the calibration table
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { compareReading, proposeLevels, tableBy, BANDS_PX, BANDS_LETTER } from './read.mjs';

const dir = process.argv[2];
const key = new Map(JSON.parse(await readFile(`${dir}/key.json`, 'utf8')).map((k) => [k.id, k]));
const sets = JSON.parse(await readFile(`${dir}/sets.json`, 'utf8'));
const rows = []; // {model, batch, id, ...}
for (const f of (await readdir(dir)).filter((x) => /^out-.*\.json$/.test(x))) {
  const [, model, ...b] = f.replace(/\.json$/, '').split('-'), batch = b.join('-');
  let o; try { o = JSON.parse(await readFile(`${dir}/${f}`, 'utf8')); } catch { continue; }
  for (const [id, v] of Object.entries(o)) { const k = key.get(id); if (!k) continue; rows.push({ model, batch, ...k, typed: v.text, readable: v.readable !== false, outcome: compareReading(v.text, k.text, v.readable !== false) }); }
}
await writeFile(`${dir}/rows.json`, JSON.stringify(rows, null, 1));
const pct = (a, b) => (b ? `${a}/${b} (${Math.round((100 * a) / b)}%)` : '-');
const cell = (rs) => {
  const clean = rs.filter((r) => r.group === 'clean'), dam = rs.filter((r) => r.group2 === 'damaged');
  const ex = (l) => l.filter((r) => r.outcome === 'exact').length;
  return { n: rs.length, cleanExact: pct(ex(clean), clean.length), cleanWrong: clean.length - ex(clean), damagedExact: pct(ex(dam), dam.length), damagedWrong: dam.length - ex(dam), all: rs };
};
const out = {};
for (const model of ['haiku', 'sonnet']) for (const per of ['eval', 'single']) {
  const rs = rows.filter((r) => r.model === model && r.batch.startsWith(per)), c = cell(rs);
  out[`${model}/${per === 'eval' ? '10 per call' : '1 per call'}`] = c;
  console.log(`${model.padEnd(7)} ${per === 'eval' ? '10 per call' : '1 per call '} labels ${c.n}  clean exact ${c.cleanExact}  damaged exact ${c.damagedExact}`);
}
// the same 20 labels at ten per call, for the one-per-call comparison
for (const model of ['haiku', 'sonnet']) {
  const single = new Set(sets.single), rs = rows.filter((r) => r.model === model && r.batch.startsWith('eval') && single.has(r.id)), c = cell(rs);
  console.log(`${model.padEnd(7)} 10 per call on the same 20: clean ${c.cleanExact} damaged ${c.damagedExact}`);
}
const errs = rows.filter((r) => r.group === 'clean' && r.outcome !== 'exact' && r.batch.startsWith('eval'));
for (const r of errs) console.log('  clean not exact:', r.model, r.id, JSON.stringify(r.text), '<-', JSON.stringify(r.typed), r.outcome, r.cls);

// Calibration: every spread label read by Sonnet (ten per call): the 60 damaged of the model-choice set and the other 180.
// Not tested: classes whose drawn text is not the record's text (freeway shields draw the route number or `I-25`, street names are abbreviated):
// comparing them with the record's text measures the style, not the reader. They are also the classes label-covered skips (onLineClasses).
const NOT_COMPARABLE = new Set(['freeway', 'street-name', 'express-shield']);
const cal = rows.filter((r) => r.model === 'sonnet' && r.group === 'spread' && !r.batch.startsWith('single') && !NOT_COMPARABLE.has(r.cls));
const clean = rows.filter((r) => r.model === 'sonnet' && r.group === 'clean' && r.batch.startsWith('eval') && r.id !== 'L252');
const base = clean.length ? 1 - clean.filter((r) => r.outcome === 'exact').length / clean.length : 0;
console.log(`\ncalibration: ${cal.length} labels (of 240; freeway and street-name classes left out: drawn text differs from the record's) read by sonnet; clean baseline not-exact ${(100 * base).toFixed(1)}% of ${clean.length}`);
const show = (title, t) => { console.log(title); console.log('band            n  exact one-off wrong cannot  not-exact'); for (const b of t) console.log(`${String(b.lo).padEnd(5)}-${String(Math.min(b.hi, 1)).padEnd(6)} ${String(b.n).padStart(3)} ${String(b.exact).padStart(5)} ${String(b['one-off']).padStart(6)} ${String(b.wrong).padStart(5)} ${String(b['cannot-read']).padStart(6)}  ${b.n ? Math.round(100 * b.notExact) + '%' : '-'}`); };
show('by coveredPx', tableBy(cal, 'coveredPx', BANDS_PX));
show('by letter-level covered', tableBy(cal, 'covered', BANDS_LETTER));
const prop = proposeLevels(cal, base);
console.log('proposal', JSON.stringify({ struck: prop.struck, lost: prop.lost }));
// 2-d: wrong-or-unreadable share by coveredPx band for the short and the long names
for (const [name, f] of [['names of at most 8 letters', (r) => r.text.replace(/[^A-Za-z0-9]/g, '').length <= 8], ['longer names', (r) => r.text.replace(/[^A-Za-z0-9]/g, '').length > 8]]) show(name, tableBy(cal.filter(f), 'coveredPx', BANDS_PX));
const byCls = {}; for (const r of cal) { const c = (byCls[r.cls] ??= { n: 0, notExact: 0 }); c.n++; if (r.outcome !== 'exact') c.notExact++; }
console.log('by class', JSON.stringify(byCls));
await writeFile(`${dir}/calibration.json`, JSON.stringify({ n: cal.length, baseline: base, byPx: tableBy(cal, 'coveredPx', BANDS_PX), byLetter: tableBy(cal, 'covered', BANDS_LETTER), proposal: { struck: prop.struck, lost: prop.lost } }, null, 1));
// the damaged labels the model read exactly although the current rule calls them lost, and clean labels it did not read
const cfg = (await import('../config.mjs')).CONFIG.covered;
const isLost = (r) => r.coveredPx >= cfg.lost && r.covered >= cfg.lostLetters;
console.log(`labels the current rule calls lost: ${cal.filter(isLost).length}; read exactly anyway: ${cal.filter((r) => isLost(r) && r.outcome === 'exact').length}`);
