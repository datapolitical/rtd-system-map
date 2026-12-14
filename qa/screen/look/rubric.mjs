// The whole-view rubric judge, frozen before any model call (issue #606, part of #248 draft G).
// The ten rows are DESIGN.md's "Design review rubric"; a row below 2 fails (the rubric's own
// "no row is below 2"). This file freezes a 40-view set, writes an empty label template, runs the
// configured model over the set, and scores it against human labels only on the held-out half.
// It never invents a label and never counts "cannot tell" as right: with no labels every number is
// "unmeasured" and no row may be scored.
//
//   node qa/screen/look/rubric.mjs build [--out qa/606-rubric] [--seed rubric-606-5]
//   node qa/screen/look/rubric.mjs run [--model M] [--runs 3] [--max-calls N] [--dir DIR]
//   node qa/screen/look/rubric.mjs score [--labels F] [--dir DIR] [--out F]
//   node qa/screen/look/rubric.mjs status [--dir DIR]
//
// `run` writes answers-<model>-run<N>.json; `score` refuses to call a row calibrated unless there are
// at least three runs, held-out human labels, and the row clears every floor. The weekly report reads
// qa/606-rubric/rubric-status.json (written by `score`, kept by hand otherwise) to say which rows, if any,
// the critique may score.
import { readFileSync, existsSync } from 'node:fs';
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { hashSeed, mulberry32, shuffle } from '../grid.mjs';
import { askAll } from './batch.mjs';
import { makeModel, engineCommand } from './model.mjs';
import { CONFIG } from '../config.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const DEFAULT_DIR = `${ROOT}qa/606-rubric/`;

/** DESIGN.md "Design review rubric": the ten judged rows, with the question each asks. */
export const ROWS = [
  { id: 'useful', label: 'Useful', asks: 'Can a rider answer the question this change is for from the view alone, without a tap? Name the question.' },
  { id: 'hierarchy', label: 'Hierarchy', asks: 'Squint: rail first, then frequent buses, then stations, then the rest. Does anything new outrank what should be stronger?' },
  { id: 'association', label: 'Association', asks: 'Is every label and mark tied at a glance to one thing? Anything ambiguous is dropped, not nudged.' },
  { id: 'calm', label: 'Calm', asks: 'Room to breathe: nothing crowded, nothing repeated nearby, no wall of lines or words, no crowded areas next to empty ones.' },
  { id: 'across-zooms', label: 'Across zooms', asks: 'Changes between zooms are calm, not a jump; the same thing looks the same everywhere, and as the Key draws it.' },
  { id: 'phone', label: 'Phone', asks: 'Nothing a rider needs is under the cards or buttons; works in one hand.' },
  { id: 'drawn-on-purpose', label: 'Drawn on purpose', asks: 'Even packs, concentric corners, clean branches, flush ends; line paths straight and calm, not zigzag. No stubs, knots, jogs, beads, wobble.' },
  { id: 'coherence', label: 'Coherence', asks: 'Do the overall shape and organization of the network read clearly?' },
  { id: 'topographicity', label: 'Topographicity', asks: 'Is the map faithful enough to geography to orient by?' },
  { id: 'gorgeous', label: 'Gorgeous', asks: 'Is it appealing to look at? Would Chris screenshot it to show someone? Side by side with the Denver poster, does it hold its own?' },
];
export const ROW_IDS = ROWS.map((r) => r.id);

/** The rubric's pass line: a row below 2 fails, so a human or model score under it is a "fault" for that row. */
export const PASS_SCORE = 2;
/** The DESIGN.md "The views" scales for the current sheets; project choices, not RTD data. */
export const SCALES = [8.75, 10, 12, 14, 16];
/** The set's frozen seed (issue #606). */
export const RUBRIC_SEED = 'rubric-606-5';
/** Acceptance floors, proposed in qa/594-judgment/PLAN.md section 4 and adopted here only when a row is calibrated. */
export const FLOORS = { kappa: 0.6, recall: 0.85, falseAlarm: 0.15, cannotTell: 0.25, runs: 3, minItems: 20 };

const readJson = async (f) => JSON.parse(await readFile(f, 'utf8'));
const withSlash = (d) => (d.endsWith('/') ? d : `${d}/`);
const safe = (s) => String(s).replace(/[^A-Za-z0-9.-]+/g, '_');
const score = (v) => (v === 'cannot tell' || v == null ? null : Number(v));

/** Deterministic 50/50 split, seeded and shuffled once; half is held out and never used to tune a
 * prompt or threshold. Pure. The frozen seed gives 20 held-out views (the floors' minimum size). */
export function splitItems(items, { seed = RUBRIC_SEED } = {}) {
  const rand = mulberry32(hashSeed(`${seed}|split`));
  const list = shuffle(items.slice().sort((a, b) => a.id.localeCompare(b.id)), rand);
  const half = Math.floor(list.length / 2);
  return { train: list.slice(0, half).map((it) => it.id).sort(), heldOut: list.slice(half).map((it) => it.id).sort() };
}

/** Cohen's kappa for two boolean lists, on the items both answered. Pure. Returns { n, po, pe, kappa }. */
export function cohenKappa(a, b) {
  const n = Math.min(a.length, b.length);
  if (!n) return { n: 0, po: null, pe: null, kappa: null };
  let agree = 0, aYes = 0, bYes = 0;
  for (let i = 0; i < n; i++) { if (a[i] === b[i]) agree++; if (a[i]) aYes++; if (b[i]) bYes++; }
  const po = agree / n, pa = aYes / n, pb = bYes / n, pe = pa * pb + (1 - pa) * (1 - pb);
  return { n, po, pe, kappa: pe === 1 ? null : (po - pe) / (1 - pe) };
}

/** Score one row against human labels on `ids`. human/model map item id -> score (0..3) or 'cannot tell'.
 * A model "cannot tell" is reported on its own and is never right. A gold fail is a human score below
 * PASS_SCORE; recall counts caught gold fails over all gold fails, false alarm counts model fails over
 * all gold passes, and kappa uses only items both answered. Pure. */
export function scoreRow(human, model, ids, row) {
  const r = { row, n: ids.length, examined: 0, goldFails: 0, goldPasses: 0, caught: 0, missed: 0, falseAlarms: 0, cannotTell: 0, unanswered: 0, answered: 0, exact: 0, kappa: null, kappaN: 0, recall: null, falseAlarm: null, cannotTellRate: null, exactRate: null };
  const hb = [], mb = [];
  for (const id of ids) {
    const h = human?.[id]?.[row], m = model?.[id]?.[row];
    const hs = score(h), ms = score(m);
    if (hs == null || hs < 0 || hs > 3) continue; // no human label: not measured
    r.examined++;
    if (m == null) r.unanswered++;
    else if (m === 'cannot tell') r.cannotTell++;
    const hFault = hs < PASS_SCORE;
    if (hFault) r.goldFails++; else r.goldPasses++;
    if (ms != null) {
      const mFault = ms < PASS_SCORE;
      r.answered++;
      if (ms === hs) r.exact++;
      hb.push(hFault); mb.push(mFault);
      if (mFault) { if (hFault) r.caught++; else r.falseAlarms++; }
      else if (hFault) r.missed++;
    }
  }
  if (r.goldFails) r.recall = r.caught / r.goldFails;
  if (r.goldPasses) r.falseAlarm = r.falseAlarms / r.goldPasses;
  // An unanswered item is a failure to answer, so it counts against the cannot-tell floor too.
  if (r.examined) r.cannotTellRate = (r.cannotTell + r.unanswered) / r.examined;
  if (r.answered) r.exactRate = r.exact / r.answered;
  const k = cohenKappa(hb, mb);
  r.kappa = k.kappa; r.kappaN = k.n;
  return r;
}

/** Whether a scored row clears every floor. `runs` is the list of per-run row scores. Pure. */
export function rowPasses(runs, floors = FLOORS) {
  if (!runs.length || runs.length < floors.runs) return false;
  return runs.every((r) => r.examined >= floors.minItems && r.goldFails > 0 && r.goldPasses > 0 && r.kappa != null && r.kappa >= floors.kappa
    && r.recall >= floors.recall && r.falseAlarm <= floors.falseAlarm && r.cannotTellRate <= floors.cannotTell);
}

/** Score every row over every run, on the held-out ids only. `labels` is { itemId: { rowId: score } }.
 * `runs` is [{ name, answers: { itemId: { rowId: score } } }]. Pure. */
export function scoreRubric({ labels, runs, heldOut, floors = FLOORS }) {
  const out = { rows: {}, trusted: [], runs: runs.map((r) => r.name), heldOut: heldOut.length, enoughHeldOut: heldOut.length >= floors.minItems, floors };
  for (const row of ROW_IDS) {
    const perRun = runs.map((r) => scoreRow(labels, r.answers, heldOut, row));
    const ok = out.enoughHeldOut && rowPasses(perRun, floors);
    out.rows[row] = { perRun, trusted: ok };
    if (ok) out.trusted.push(row);
  }
  return out;
}

/** The rows the weekly critique may score, from the committed status file. Never guesses: a missing or
 * uncalibrated file means no row. */
export function rubricStatus(dir = DEFAULT_DIR) {
  const f = `${withSlash(dir)}rubric-status.json`;
  try { const j = JSON.parse(readFileSync(f, 'utf8')); return { trusted: Array.isArray(j.trusted) ? j.trusted : [], calibrated: !!j.calibrated, note: j.note ?? '', set: j.set ?? null }; }
  catch { return { trusted: [], calibrated: false, note: 'uncalibrated: no held-out human labels (qa/606-rubric/REPORT.md)', set: null }; }
}

/** The question asked of one whole view. The pictures are the rider's screen alone. Pure. */
export function rubricPrompt(item) {
  return `This is one whole view of the same transit map on a phone (${item.theme} theme, ${item.kind}${item.drawing != null ? `, drawing ${item.drawing}` : ''}). Rate the view as a first-time rider on each row below, 0 to 3, or answer "cannot tell" when the picture does not let you judge it. 0 is broken or wrong; 1 works but looks careless; 2 is good (nothing a rider would notice as wrong); 3 is poster quality. Judge the whole view; a checking program measures overlaps, cut-off text and distances, so do not report those. Rows:\n${ROWS.map((r) => `- ${r.id}: ${r.asks}`).join('\n')}\nAnswer with one number 0-3 or "cannot tell" for every row.`;
}

const rowValue = { enum: [0, 1, 2, 3, 'cannot tell'] };
export const ITEM_SCHEMA = { type: 'object', required: ['rows'], additionalProperties: false, properties: {
  rows: { type: 'object', required: ROW_IDS, additionalProperties: false, properties: Object.fromEntries(ROW_IDS.map((id) => [id, rowValue])) } } };

/** The built views (pure): five scales at the data's hub, the busiest non-hub served station and one
 * line end, and a seeded sample of served stations, each in both themes. Nothing about RTD's network is
 * written here; the hub and station lines come from the build. */
export function buildViews({ hub, stations = [], seed = RUBRIC_SEED, sampleCount = 13 } = {}) {
  if (!hub) throw new Error('buildViews needs the data hub');
  const served = stations.filter((f) => f.properties?.served);
  const lines = (f) => String(f.properties?.lines ?? '').split(/\s+/).filter(Boolean);
  const shared = served.filter((f) => !f.properties.hub).sort((a, b) => lines(b).length - lines(a).length || String(a.properties.id).localeCompare(String(b.properties.id)))[0];
  const terminal = served.find((f) => f.properties.end && !f.properties.hub);
  if (!shared || !terminal) throw new Error('buildViews needs a shared-track station and a line end from the data');
  const rand = mulberry32(hashSeed(`${seed}|samples`));
  // The shared and terminal examples are already in the set; a seed drawing them again would duplicate a view.
  const taken = new Set([String(shared.properties.id), String(terminal.properties.id)]);
  const pool = served.filter((f) => !taken.has(String(f.properties.id))).sort((a, b) => String(a.properties.id).localeCompare(String(b.properties.id)));
  const samples = [];
  while (pool.length && samples.length < sampleCount) samples.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  const at = (station) => ({ lat: station.geometry.coordinates[1], lon: station.geometry.coordinates[0] });
  const cams = [
    ...SCALES.map((zoom) => ({ kind: 'hub', why: `hub at scale ${zoom}`, camera: { zoom, lat: hub[1], lon: hub[0] } })),
    { kind: 'shared', why: 'busiest non-hub served station', camera: { zoom: 14, ...at(shared) } },
    { kind: 'terminal', why: 'a line end', camera: { zoom: 14, ...at(terminal) } },
    ...samples.map((s) => ({ kind: 'sample', why: `seeded served station ${s.properties.id}`, camera: { zoom: 14, ...at(s) } })),
  ];
  const items = [];
  for (const [i, c] of cams.entries()) for (const theme of ['dark', 'light']) {
    const id = `v${String(i * 2 + (theme === 'light' ? 2 : 1)).padStart(2, '0')}-${theme}-${c.kind}`;
    items.push({ id, theme, kind: c.kind, why: c.why, camera: c.camera, file: `views/${id}.png` });
  }
  return items;
}

async function build(outDir, seed) {
  const dir = withSlash(outDir ?? DEFAULT_DIR);
  const dataDir = `${ROOT}public/data/`;
  const meta = await readJson(`${dataDir}sheets.json`);
  const stations = (await readJson(`${dataDir}stations.geojson`)).features;
  const items = buildViews({ hub: meta.hub, stations, seed });
  const { train, heldOut } = splitItems(items, { seed });
  const labels = Object.fromEntries(items.map((it) => [it.id, Object.fromEntries(ROW_IDS.map((r) => [r, null]))]));
  await mkdir(dir, { recursive: true });
  await writeFile(`${dir}set.json`, JSON.stringify({ seed, rows: ROWS, floors: FLOORS, passScore: PASS_SCORE, items, split: { train, heldOut } }, null, 1));
  await writeFile(`${dir}labels.template.json`, JSON.stringify({ note: 'Fill each row with 0-3 or "cannot tell". Do not fill a row you did not judge; a missing label is unmeasured, never a 2.', labels }, null, 1));
  console.log(`froze ${items.length} views (${train.length} train, ${heldOut.length} held out) into ${dir}set.json; labels are empty`);
}

async function run(dir, model, runs, maxCalls) {
  const d = withSlash(dir ?? DEFAULT_DIR);
  const { items } = await readJson(`${d}set.json`);
  const wanted = items.filter((it) => existsSync(`${d}${it.file}`));
  if (!wanted.length) throw new Error(`no view pictures in ${d}views; capture them first (qa/606-rubric/capture.mjs)`);
  // A run is a real second reading, not a cache hit: each run gets its own cache folder (the judge's --dir precedent).
  for (let n = 1; n <= runs; n++) {
    const file = `${d}answers-${safe(model)}-run${n}.json`, answers = existsSync(file) ? await readJson(file) : {};
    const m = makeModel({ command: engineCommand({ allow: CONFIG.look.premium ?? [] }), cacheDir: `qa/.scratch/screen/rubric-cache-${safe(model)}-${n}`, logFile: `qa/.scratch/screen/rubric-calls-${safe(model)}.jsonl`, maxCalls });
    const pending = wanted.filter((it) => !answers[it.id]);
    const asks = pending.map((it) => ({ images: [`${d}${it.file}`], text: rubricPrompt(it) }));
    const got = await askAll(m, { model, items: asks, itemSchema: ITEM_SCHEMA, intro: 'Each item is one whole transit-map view on a phone.', tag: 'rubric', size: Math.max(1, CONFIG.look.batch ?? 10) });
    pending.forEach((it, i) => { answers[it.id] = got[i]?.rows ?? null; });
    await writeFile(file, JSON.stringify(answers, null, 1));
    console.log(`${file}: ${Object.keys(answers).length} views; calls ${m.stats.calls}`);
  }
}

async function scoreCommand(dir, labelsFile, outFile) {
  const d = withSlash(dir ?? DEFAULT_DIR);
  const { items, split } = await readJson(`${d}set.json`);
  const labels = labelsFile ? await readJson(labelsFile) : (existsSync(`${d}labels.json`) ? await readJson(`${d}labels.json`) : null);
  if (!labels) throw new Error(`no labels file (${labelsFile ?? `${d}labels.json`}); refusing to invent labels or report unmeasured numbers as agreement`);
  const list = (await readdir(d).catch(() => [])).filter((f) => /^answers-.*-run\d+\.json$/.test(f));
  const runs = [];
  for (const f of list.sort()) runs.push({ name: f.replace(/^answers-|\.json$/g, ''), answers: await readJson(`${d}${f}`) });
  const result = scoreRubric({ labels: labels.labels ?? labels, runs, heldOut: split.heldOut });
  const out = outFile ?? `${d}calibration.json`;
  await writeFile(out, JSON.stringify(result, null, 1));
  console.log(`| row | runs | kappa (each run) | recall | false alarm | cannot tell / unanswered | trusted |\n|---|---|---|---|---|---|---|`);
  for (const row of ROW_IDS) {
    const r = result.rows[row], last = r.perRun.at(-1) ?? {};
    const frac = (a, b) => (b ? `${a}/${b}` : '-');
    const notAnswered = (last.cannotTell ?? 0) + (last.unanswered ?? 0);
    console.log(`| ${row} | ${r.perRun.length} | ${r.perRun.map((x) => x.kappa?.toFixed(2) ?? '-').join(' / ')} | ${frac(last.caught, last.goldFails)} | ${frac(last.falseAlarms, last.goldPasses)} | ${frac(notAnswered, last.examined)} | ${r.trusted ? 'yes' : 'no'} |`);
  }
  await writeFile(`${d}rubric-status.json`, JSON.stringify({ calibrated: result.trusted.length > 0, rows: result.rows, trusted: result.trusted, note: result.trusted.length ? 'held-out rows clearing the floors' : 'uncalibrated: no row cleared every floor; see calibration.json and qa/606-rubric/REPORT.md', set: `${d}set.json`, updated: new Date().toISOString() }, null, 1));
  console.log(`wrote ${out}; trusted rows: ${result.trusted.length ? result.trusted.join(', ') : 'none'}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2);
  const get = (k, d) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : d; };
  const dir = get('--dir', null);
  if (cmd === 'build') await build(get('--out', DEFAULT_DIR), get('--seed', RUBRIC_SEED));
  else if (cmd === 'run') await run(dir, get('--model', CONFIG.look.model), +get('--runs', 3), +get('--max-calls', 40));
  else if (cmd === 'score') await scoreCommand(dir, get('--labels', null), get('--out', null));
  else if (cmd === 'status') {
    const s = rubricStatus(dir ? withSlash(dir) : DEFAULT_DIR);
    console.log(JSON.stringify(s, null, 1));
  } else console.error('build | run | score | status');
}
