// Judging with an answer key (stage 4d, part 5). 40 items, each a crop pair and a sentence as the audit asks it: 20 real faults
// (findings that match the owner's pins, topped up with planted faults) and 20 false claims (a clean label, a sentence of the
// kind the real faults carry). The key is written and committed before any model sees an item.
//   node qa/screen/look/judge.mjs build PINS_RUN PLANTS_RUN [--seed S]    items + key + crops into notes/look (no model)
//   node qa/screen/look/judge.mjs run --model M [--max-calls N]            one batched pass, 10 per call -> judge-answers-MODEL.json
//   node qa/screen/look/judge.mjs score [--model M]                        right / wrong / cannot tell, caught, rejected, per model
// `run` and `score` take --dir D to read and write answers in D instead of notes/look (the weekly drift check); `score` takes --out FILE for the scores.
// A premium model runs only when config look.premium lists it; OpenCode runs only a -free model (judgeCommand).
// The scored verdict is the audit's `sentence` answer: true / false / cannot tell. A real fault answered true is caught; a
// false claim answered false is rejected; "cannot tell" is never right.
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { hashSeed, mulberry32, shuffle } from '../grid.mjs';
import { loadRecords } from '../inputs.mjs';
import { recordsOfPin, targetHit } from '../score.mjs';
import { DETECTORS } from '../detect/index.mjs';
import { PLANTS } from '../plant.mjs';
import { cropPair, promptFor, AUDIT_SCHEMA } from './audit.mjs';
import { makeModel, engineCommand } from './model.mjs';
import { askAll, MAX_BATCH } from './batch.mjs';
import { CONFIG } from '../config.mjs';

export const JUDGE_SEED = 'judge-W50-5';
const DIR = fileURLToPath(new URL('../notes/look/', import.meta.url));
const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const POINT_KINDS = ['end-detached', 'line-wobble', 'line-gap', 'mark-covered', 'mark-off-line', 'number-rotated', 'number-sparse'];

/** Score one model's answers against the key. `key` maps id -> { fault: boolean }; `answers` maps id -> { sentence }. Pure.
 * A real fault answered true is right (caught); a false claim answered false is right (rejected); the other firm answer is wrong;
 * "cannot tell" is counted on its own and is never right; an item with no answer is unanswered. */
export function scoreJudge(key, answers) {
  const r = { n: 0, right: 0, wrong: 0, cannotTell: 0, unanswered: 0, caught: 0, faults: 0, rejected: 0, falseClaims: 0, accepted: 0, missed: 0 };
  for (const [id, k] of Object.entries(key)) {
    r.n++; k.fault ? r.faults++ : r.falseClaims++;
    const v = answers?.[id]?.sentence;
    if (v == null) { r.unanswered++; continue; }
    if (v === 'cannot tell') { r.cannotTell++; continue; }
    const saysFault = v === 'true';
    if (saysFault === k.fault) { r.right++; k.fault ? r.caught++ : r.rejected++; }
    else { r.wrong++; k.fault ? r.missed++ : r.accepted++; }
  }
  return r;
}

/** The sentence of a false claim: a real finding's sentence of the same kind with its quoted name swapped for a clean label's. Pure. */
export function falseSentence(template, name) {
  const t = String(template);
  return /"[^"]+"/.test(t) ? t.replace(/"[^"]+"/, `"${String(name).replace(/\s+/g, ' ')}"`) : t;
}

const touches = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
/** Labels measured clean: the clean reading controls' own rule (ink 0.95+, nothing over, under or cut, stable), a name, no finding touching it. Pure. */
export function cleanLabels(records, findings, { cls = 'name', flat = false } = {}) {
  const out = [];
  for (const rec of records) {
    const fs = findings.filter((f) => f.view.id === rec.id && f.theme === rec.theme && f.box);
    for (const lab of rec.labels ?? []) {
      if (lab.cls !== cls || !lab.text || (flat && !(Math.abs(lab.angle ?? 99) < 3 || Math.abs(Math.abs(lab.angle ?? 99) - 180) < 3)) || !lab.stable || lab.ink < 0.95 || lab.hidden > 0 || lab.cut || (lab.overlaps ?? []).length) continue;
      if ((cls === 'name' && lab.box[2] < 20) || fs.some((f) => touches(f.box, lab.box))) continue;
      out.push({ rec, lab });
    }
  }
  return out;
}

/** Findings that match a pin, as score.mjs matches them (the pin's kind, its view's records, its targets). Pure. */
export function pinFindings(pins, records, findings) {
  const out = [];
  for (const pin of pins) {
    if (pin.status === 'not-a-fault' || !DETECTORS[pin.kind]) continue;
    const ids = new Set(recordsOfPin(pin, records).map((r) => `${r.theme}|${r.id}`));
    const mine = findings.filter((f) => f.kind === pin.kind && f.box && ids.has(`${f.theme}|${f.view.id}`));
    const hit = POINT_KINDS.includes(pin.kind) ? (pin.route ? mine.filter((f) => f.route === pin.route) : mine)
      : (pin.targets ?? []).length ? mine.filter((f) => targetHit(pin, f)) : mine.filter((f) => targetHit(pin, f));
    for (const f of hit) out.push({ f, pin: pin.id });
  }
  return out;
}

/** Take up to n, one kind after another round-robin, seeded within a kind. Pure. */
export function balanced(list, n, seed) {
  const by = new Map();
  for (const x of shuffle([...list].sort((a, b) => a.f.key.localeCompare(b.f.key)), mulberry32(hashSeed(seed)))) { if (!by.has(x.f.kind)) by.set(x.f.kind, []); by.get(x.f.kind).push(x); }
  const kinds = [...by.keys()].sort(), out = [];
  while (out.length < n && kinds.some((k) => by.get(k).length)) for (const k of kinds) if (by.get(k).length && out.length < n) out.push(by.get(k).shift());
  return out;
}

async function build(pinsRun, plantsRun, seed) {
  const pins = JSON.parse(await readFile(new URL('../pins.json', import.meta.url), 'utf8')).pins;
  const precs = await loadRecords(pinsRun), pfind = JSON.parse(await readFile(`${pinsRun}/findings.json`, 'utf8')).findings;
  const byRec = (recs) => new Map(recs.map((r) => [`${r.theme}|${r.id}`, r]));
  const pr = byRec(precs);
  const matched = []; const seen = new Set();
  for (const m of pinFindings(pins, precs, pfind)) if (!seen.has(m.f.key + m.f.theme + m.f.view.id)) { seen.add(m.f.key + m.f.theme + m.f.view.id); matched.push({ ...m, rec: pr.get(`${m.f.theme}|${m.f.view.id}`), source: `pin ${m.pin}` }); }
  // The answer must not hide in the kind: real faults come first from the kinds the false claims also use (a clean name, a name sentence).
  const nameKinds = ['label-covered', 'label-under-control', 'label-cut', 'label-far', 'label-faint', 'number-rotated'], isName = (x) => nameKinds.includes(x.f.kind);
  const real = [...balanced(matched.filter(isName), 20, `${seed}|real`)];
  let plantCands = null;
  const plants = async () => {
    if (plantCands) return plantCands;
    const { plantHit } = await import('../score.mjs');
    const lrecs = await loadRecords(plantsRun), lfind = JSON.parse(await readFile(`${plantsRun}/findings.json`, 'utf8')).findings, lr = byRec(lrecs);
    plantCands = [];
    for (const plant of PLANTS) {
      const rec = lrecs.find((r) => r.id === plant.id); if (!rec || !rec.plant) continue;
      const clean = new Set(lfind.filter((f) => f.view.id === (plant.cam === 'line' ? 'clean-line' : 'clean')).map((f) => f.key));
      for (const f of lfind.filter((x) => x.view.id === plant.id && x.kind === plant.kind && x.box && !clean.has(x.key))) if (plantHit(plant, rec.plant, f)) plantCands.push({ f, rec: lr.get(`${f.theme}|${f.view.id}`), source: `plant ${plant.id}` });
    }
    return plantCands;
  };
  if (real.length < 20) real.push(...balanced((await plants()).filter(isName), 20 - real.length, `${seed}|plant`));
  if (real.length < 20) real.push(...balanced(matched.filter((x) => !isName(x)), 20 - real.length, `${seed}|real2`));
  if (real.length < 20) real.push(...balanced((await plants()).filter((x) => !isName(x)), 20 - real.length, `${seed}|plant2`));
  if (real.length < 20) throw new Error(`only ${real.length} real faults`);
  // false claims: clean labels, a sentence of the kinds the real faults carry (name-quoting kinds)
  // false claims mirror the real kinds (a kind with no clean thing to claim about becomes a label-cut claim)
  const tmpl = {}; for (const k of nameKinds) tmpl[k] = [...pfind, ...(await plants())].map((x) => x.f ?? x).filter((f) => f.kind === k && /"[^"]+"/.test(f.text)).sort((a, b) => a.key.localeCompare(b.key));
  const rng = mulberry32(hashSeed(`${seed}|false`));
  const pools = { name: shuffle(cleanLabels(precs, pfind).sort((a, b) => `${a.rec.theme}${a.rec.id}${a.lab.key}`.localeCompare(`${b.rec.theme}${b.rec.id}${b.lab.key}`)), rng),
    bus: shuffle(cleanLabels(precs, pfind, { cls: 'bus-number', flat: true }).sort((a, b) => `${a.rec.theme}${a.rec.id}${a.lab.key}`.localeCompare(`${b.rec.theme}${b.rec.id}${b.lab.key}`)), rng) };
  const usedNames = new Set(), falses = [];
  for (const x of real) {
    const k = nameKinds.includes(x.f.kind) ? x.f.kind : 'label-cut', pool = pools[k === 'number-rotated' ? 'bus' : 'name'];
    const at = pool.findIndex((c) => !usedNames.has(norm(c.lab.text)));
    if (at < 0) throw new Error(`out of clean labels for ${k}`);
    const { rec, lab } = pool.splice(at, 1)[0]; usedNames.add(norm(lab.text));
    const t = tmpl[k][Math.floor(rng() * tmpl[k].length)];
    falses.push({ f: { kind: k, key: `clean|${lab.key}`, text: falseSentence(t.text, lab.text), box: lab.box, measure: { own: 0 } }, rec, source: `clean label ${rec.theme}|${rec.id}|${lab.key}` });
  }
  const all = shuffle([...real.map((x) => ({ ...x, fault: true })), ...falses.map((x) => ({ ...x, fault: false }))], mulberry32(hashSeed(`${seed}|mix`)));
  const items = [], key = {}, tmp = 'qa/.scratch/screen/judge-tmp';
  await mkdir(`${DIR}judge-crops`, { recursive: true });
  for (const [i, x] of all.entries()) {
    const id = `j${String(i + 1).padStart(2, '0')}`;
    const [rider, map] = await cropPair(x.f, x.rec, tmp);
    await copyFile(rider, `${DIR}judge-crops/${id}-rider.png`); await copyFile(map, `${DIR}judge-crops/${id}-map.png`);
    items.push({ id, sentence: x.f.text, files: [`judge-crops/${id}-rider.png`, `judge-crops/${id}-map.png`] });
    key[id] = { fault: x.fault, source: x.source, kind: x.f.kind };
  }
  await writeFile(`${DIR}judge-items.json`, JSON.stringify({ seed, items }, null, 1));
  await writeFile(`${DIR}judge-key.json`, JSON.stringify({ seed, key }, null, 1));
  console.log(`built ${items.length} items: ${real.length} real (${real.filter((x) => x.source.startsWith('pin')).length} from pins), ${falses.length} false`);
}

const readJson = async (f) => JSON.parse(await readFile(f, 'utf8'));
const safe = (model) => model.replace(/[^A-Za-z0-9.-]+/g, '_');
const answersFile = (model, dir = DIR) => `${dir}judge-answers-${safe(model)}.json`;
/** The model command of a judging run: the same rules as every model step (model.mjs). A premium name runs only when config
 * look.premium lists it, and OpenCode runs only a model whose name ends in -free. Naming a model on the command line allows nothing. */
export const judgeCommand = (engines = {}) => engineCommand({ allow: CONFIG.look.premium ?? [], engines });
const withSlash = (d) => (d.endsWith('/') ? d : `${d}/`);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2);
  const get = (k, d) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : d; };
  const pos = rest.filter((x, i) => !x.startsWith('--') && !(i && rest[i - 1].startsWith('--')));
  if (cmd === 'build') await build(pos[0], pos[1], get('--seed', JUDGE_SEED));
  else if (cmd === 'run') {
    const model = get('--model'); if (!model) throw new Error('--model M');
    const { items } = await readJson(`${DIR}judge-items.json`);
    // --dir D: answers go to D (a drift check), with a model cache of its own so a rerun is a real measurement
    const dir = get('--dir') ? withSlash(get('--dir')) : DIR;
    if (dir !== DIR) await mkdir(dir, { recursive: true });
    const file = answersFile(model, dir), answers = existsSync(file) ? await readJson(file) : {};
    const m = makeModel({ command: judgeCommand(), logFile: `qa/.scratch/screen/judge-calls-${safe(model)}.jsonl`, maxCalls: +get('--max-calls', 8), ...(dir !== DIR ? { cacheDir: `${dir}model-cache` } : {}) });
    const pending = items.filter((it) => !answers[it.id]), started = Date.now();
    const asks = pending.map((it) => ({ images: it.files.map((f) => `${DIR}${f}`), text: `Finding ${it.id}: ${promptFor(it)}` }));
    let err = null;
    try {
      // a call at a time, saved as it goes, so a stopped run keeps what it has
      for (let i = 0; i < asks.length; i += MAX_BATCH) {
        const got = await askAll(m, { model, items: asks.slice(i, i + MAX_BATCH), itemSchema: AUDIT_SCHEMA, intro: 'Each item below is one finding about one place on a transit map; the item text holds the full question.', tag: 'judge', size: MAX_BATCH });
        pending.slice(i, i + MAX_BATCH).forEach((it, j) => { answers[it.id] = got[j]; });
        await writeFile(file, JSON.stringify(answers, null, 1));
      }
    } catch (e) { err = e; }
    console.log(JSON.stringify({ model, ...m.stats, seconds: Math.round((Date.now() - started) / 1000), answered: Object.keys(answers).length, error: err?.message ?? null }));
    if (err) process.exitCode = 1;
  } else if (cmd === 'score') {
    const { key } = await readJson(`${DIR}judge-key.json`);
    const dir = get('--dir') ? withSlash(get('--dir')) : DIR;
    const files = (await readdir(dir)).filter((f) => /^judge-answers-.*\.json$/.test(f) && (!get('--model') || f === `judge-answers-${safe(get('--model'))}.json`));
    const out = {};
    for (const f of files) out[f.replace(/^judge-answers-|\.json$/g, '')] = scoreJudge(key, await readJson(`${dir}${f}`));
    console.log('| model | right | wrong | cannot tell | caught /20 | rejected /20 |\n|---|---|---|---|---|---|');
    for (const [m, r] of Object.entries(out)) console.log(`| ${m} | ${r.right} | ${r.wrong} | ${r.cannotTell}${r.unanswered ? ` (+${r.unanswered} unanswered)` : ''} | ${r.caught} | ${r.rejected} |`);
    await writeFile(`${get('--out') ?? `${dir}judge-scores.json`}`, JSON.stringify(out, null, 1));
  } else console.error('build | run | score');
}
