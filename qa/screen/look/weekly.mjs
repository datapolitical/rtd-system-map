// The weekly model step (stage 4c, "What is left for the model"): one whole-map critique over the
// five standard views in both themes, and journey questions with known answers, on the configured
// model (config.mjs look.model), batched. A model fault counts only when a second call agrees;
// `trace-wrong` only when the second call gives the same wrong answer. Everything else is rules
// (check:screen, zero model calls); this file runs only under --weekly.
//   node qa/screen/look/weekly.mjs RUN_DIR [--max-questions N] [--max-calls N] [--model M] [--questions-only|--critique-only] [--scratch DIR]
// The `--weekly` step of run.mjs uses runWeeklyOptional: a model that cannot run is reported as skipped, never
// fails the run (the captures and the rules are already on disk).
// --scratch DIR keeps the model cache under DIR, so a second measurement on the same captures is a real second reading, not cache hits.
// The model sees the rider's screen alone, never the record. Pictures are the map's own captures.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadRecords } from '../inputs.mjs';
import { cropFile } from './crop.mjs';
import { makeModel, BadAnswerError } from './model.mjs';
import { askAll, askBatch } from './batch.mjs';
import { rubricStatus } from './rubric.mjs';
import { CONFIG } from '../config.mjs';

export const MODEL = CONFIG.look.model;
const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const sameAnswer = (a, b) => norm(a) === norm(b);

/** The five standard views: prefer shot/district/regional/city/mid/downtown ids, else the first view of each drawing. Pure given records. */
export function critiqueViews(records, shots = []) {
  const wanted = ['district', 'regional', 'city', 'mid', 'downtown'];
  const byKey = new Map(records.map((r) => [`${r.theme}|${r.id}`, r]));
  const picked = [];
  for (const w of wanted) {
    const hit = records.find((r) => r.id.toLowerCase().includes(w) && !picked.some((p) => p.id === r.id && p.theme === r.theme));
    if (hit) picked.push(hit);
  }
  if (picked.length < 5) for (const r of records) {
    if (picked.length >= 5) break;
    if (!picked.some((p) => p.drawing === r.drawing && p.theme === r.theme)) picked.push(r);
  }
  const out = [];
  for (const p of picked.slice(0, 5)) for (const th of ['dark', 'light']) {
    const r = byKey.get(`${th}|${p.id}`) ?? p;
    if (!out.some((x) => x === r)) out.push(r);
  }
  return out;
}

const linesOf = (m) => String(m ?? '').split(/[^A-Za-z0-9]+/).filter(Boolean);
const firstWord = (s) => norm(s).split(' ')[0];

/** Name labels on screen joined to stations by the stations file, not by what is nearest. A label names a station when its first
 * word is the station's name's first word ("Union Stn" is Union Station) and that station's own mark is drawn in the view; of
 * several, the one whose mark is nearest the label. One entry per station. `lines` are the station's, never the mark's (a mark
 * carries only the lines drawn through it). Pure. */
export function namedStations(rec, stations = []) {
  const names = (rec.labels ?? []).filter((l) => l.cls === 'name' && l.text);
  const marks = new Map((rec.marks ?? []).filter((m) => m.cls === 'station' && m.id != null).map((m) => [String(m.id), m]));
  const out = new Map();
  for (const l of names) {
    let best = null, bd = Infinity;
    for (const st of stations) {
      const m = marks.get(String(st.id)); if (!m || firstWord(st.label ?? st.name) !== firstWord(l.text)) continue;
      const dx = Math.max(0, l.box[0] - (m.box[0] + m.box[2]), m.box[0] - (l.box[0] + l.box[2])), dy = Math.max(0, l.box[1] - (m.box[1] + m.box[3]), m.box[1] - (l.box[1] + l.box[3]));
      if (dx + dy < bd) { bd = dx + dy; best = { mark: m, name: l.text, station: st }; }
    }
    if (best && bd <= 80 && !out.has(String(best.station.id))) out.set(String(best.station.id), best);
  }
  return [...out.values()];
}

/** The set of lines an answer names: single capital letters that are lines of the network ("A, B and N lines" -> A B N). Pure. */
export function lineSet(answer, known) {
  return [...new Set(String(answer ?? '').match(/\b[A-Z0-9]{1,3}\b/g)?.filter((t) => known.has(t)) ?? [])].sort();
}

/** Journey questions from what one view actually draws and names. Truth comes from the stations file
 * (`stations`), never from the picture and never from a mark's own line list (which holds only the lines drawn through it). Pure. */
export function traceQuestions(rec, stations = [], { perView = 3 } = {}) {
  const named = namedStations(rec, stations);
  const qs = [];
  for (const s of named) {
    if (qs.length >= perView) break;
    qs.push({ type: 'lines-at', view: rec.id, theme: rec.theme, station: s.name, box: s.mark.box,
      question: `Which lines stop at ${s.name}?`, truth: linesOf(s.station.lines).sort().join(', ') });
  }
  // direct ride: two different named stations sharing a line, or none sharing one
  outer: for (const a of named) for (const b of named) {
    if (a.station.id === b.station.id) continue;
    const shared = linesOf(a.station.lines).filter((l) => linesOf(b.station.lines).includes(l));
    qs.push({ type: 'direct', view: rec.id, theme: rec.theme, station: `${a.name} to ${b.name}`, box: a.mark.box,
      question: `Can you ride from ${a.name} to ${b.name} without changing? If not, where do you change?`,
      truth: shared.length ? `yes, direct on ${shared.sort().join(', ')}` : 'no, a change is needed' });
    break outer;
  }
  // next station along a line: stations file order along the line's tick, limited to stations named on screen
  const namedIds = new Set(named.map((x) => String(x.station.id)));
  for (const s of named) {
    if (qs.length >= perView + 1) break;
    const line = linesOf(s.station.lines)[0]; if (!line) continue;
    const onLine = stations.filter((x) => linesOf(x.lines).includes(line) && x.tick != null).sort((x, y) => x.tick - y.tick);
    const next = onLine[onLine.findIndex((x) => String(x.id) === String(s.station.id)) + 1];
    if (!next || !namedIds.has(String(next.id))) continue;
    qs.push({ type: 'next-station', view: rec.id, theme: rec.theme, station: s.name, box: s.mark.box,
      question: `Follow the ${line} line from ${s.name} in the direction of increasing order along the line. What is the next station it stops at that is named on this screen?`,
      truth: named.find((x) => String(x.station.id) === String(next.id)).name });
  }
  return qs;
}

/** Is the answer right? lines-at: the same set of lines; direct: the same yes or no (and, on yes, at least one shared line named). Pure. */
export function isRight(q, answer, known) {
  if (q.type === 'lines-at') return lineSet(answer, known).join(',') === linesOf(q.truth).sort().join(',');
  if (q.type === 'direct') {
    const yes = /^\W*yes\b/i.test(answer), no = /^\W*no\b/i.test(answer), truthYes = q.truth.startsWith('yes');
    return truthYes ? yes && lineSet(answer, known).some((l) => q.truth.includes(l)) : no;
  }
  return sameAnswer(answer, q.truth);
}

export const CRITIQUE_SCHEMA = { type: 'object', required: ['works', 'doesNotWork', 'biggestFixes'], additionalProperties: false, properties: {
  works: { type: 'array', items: { type: 'string' } }, doesNotWork: { type: 'array', items: { type: 'string' } },
  biggestFixes: { type: 'array', items: { type: 'object', required: ['claim', 'view'], additionalProperties: false, properties: { claim: { type: 'string' }, view: { type: 'string' } } } } } };
export const critiquePrompt = (views) => `These ${views.length} pictures are the same transit map on a phone, five standard views in dark and light themes (in order: ${views.map((v) => `${v.theme} ${v.id}`).join('; ')}). You are a transit map designer reviewing them as a first-time rider would see them. Say what works, what does not work for a rider, and the biggest fixes in order, each tied to the view it is seen in. Do not report overlaps, cut-off text or distances: a checking program measures those. Answer JSON only.`;
export const ANSWER_SCHEMA = { type: 'object', required: ['answer'], additionalProperties: false, properties: { answer: { type: 'string' } } };
export const VERIFY_SCHEMA = { type: 'object', required: ['confirms'], additionalProperties: false, properties: { confirms: { type: 'boolean' } } };

/** Ask a batch; when the answer cannot be read as the JSON asked for (the model layer has already tried twice), ask the same batch once
 * more with a short reminder to answer only in that JSON. Returns the answers, or null when that retry fails too. A parse failure is
 * never an answer, so it is never agreement. `count` collects { asked, retried, unparsed }. */
export async function askOrNull(m, args, count) {
  count.asked++;
  try { return await askAll(m, args); } catch (e) { if (!(e instanceof BadAnswerError)) throw e; }
  count.retried++; m.stats.retries++;
  try { return await askAll(m, { ...args, intro: `${args.intro} Your last reply was not the JSON asked for. Reply with that JSON only, no other words.` }); } catch (e) { if (!(e instanceof BadAnswerError)) throw e; }
  count.unparsed++;
  return null;
}

export async function runWeekly(runDir, { model = MODEL, maxCalls = 60, maxQuestions = 24, stations = [], critiqueOnly = false, questionsOnly = false, logPrefix = 'qa/.scratch/screen', command = null } = {}) {
  const records = await loadRecords(runDir);
  const m = makeModel({ logFile: `${runDir}/model-calls.jsonl`, cacheDir: `${logPrefix}/model-cache`, maxCalls, ...(command ? { command } : {}) });
  const started = Date.now();
  // Which whole-view rubric rows, if any, the model may score. Calibration is a separate, frozen,
  // held-out measurement (#606); until a row clears its floors this says none, and the report says so.
  const report = { model, callsNote: 'see stats', rubric: rubricStatus(), critique: null, trace: [], traceWrong: [], secondLook: { asked: 0, retried: 0, unparsed: 0, wrong: 0, parsed: 0 }, stats: null, seconds: 0 };

  if (!questionsOnly) {
    const views = critiqueViews(records);
    const pics = views.map((r) => `${r.dir}/rider.png`).filter((f) => existsSync(f));
    if (pics.length) {
      const c = await m.ask({ model, images: pics, prompt: critiquePrompt(views), schema: CRITIQUE_SCHEMA, tag: 'critique' });
      // Verify: a second call sees each claimed fix's view alone and confirms or not.
      const fixes = (c.biggestFixes ?? []).slice(0, 10);
      const verified = [];
      if (fixes.length) {
        const items = fixes.map((f) => {
          const v = views.find((x) => x.id === f.view) ?? views[0];
          return { images: [`${v.dir}/rider.png`], text: `Is this claim true of the picture? "${f.claim}" Answer confirms true only if a rider would actually see this problem.` };
        });
        const got = await askAll(m, { model, items, itemSchema: VERIFY_SCHEMA, intro: 'Each item is one claim about one picture.', tag: 'critique-verify' });
        fixes.forEach((f, i) => { if (got[i].confirms) verified.push({ ...f, source: 'model', verified: true }); });
      }
      report.critique = { views: views.map((v) => `${v.theme}|${v.id}`), works: c.works, doesNotWork: c.doesNotWork, biggestFixes: fixes, verified };
    }
  }

  if (!critiqueOnly) {
    const recByKey = new Map(records.map((r) => [`${r.theme}|${r.id}`, r]));
    let qs = records.flatMap((r) => traceQuestions(r, stations));
    qs = qs.slice(0, maxQuestions);
    if (qs.length) {
      const items = qs.map((q) => ({ images: [`${recByKey.get(`${q.theme}|${q.view}`).dir}/rider.png`], text: q.question }));
      const got = await askAll(m, { model, items, itemSchema: ANSWER_SCHEMA, intro: 'Each item is one journey question about one transit map picture. Answer only from the picture.', tag: 'trace' });
      const known = new Set(stations.flatMap((x) => linesOf(x.lines)));
      const rows = qs.map((q, i) => ({ ...q, answer: got[i].answer, right: isRight(q, got[i].answer, known) }));
      // Second look at each wrong answer, on a 2x crop around the station: trace-wrong only on the same wrong answer twice.
      const wrong = rows.filter((r) => !r.right);
      for (const part of [wrong]) {
        if (!part.length) continue;
        const crops = [];
        for (const q of part) {
          const rec = recByKey.get(`${q.theme}|${q.view}`);
          const f = `${runDir}/weekly-crops/${q.theme}-${q.view}-${String(q.station).replace(/[^A-Za-z0-9]+/g, '_')}.png`;
          await cropFile(`${rec.dir}/rider.png`, q.box, { margin: 60, dpr: rec.size.dpr, out: f, outline: true });
          crops.push(f);
        }
        const again = await askOrNull(m, { model, items: part.map((q, i) => ({ images: [crops[i], `${recByKey.get(`${q.theme}|${q.view}`).dir}/rider.png`], text: `${q.question} A previous rider answered: "${q.answer}". Answer the question yourself from the pictures.` })), itemSchema: ANSWER_SCHEMA, intro: 'Each item is one journey question asked again with a close crop first.', tag: 'trace-again' }, report.secondLook);
        report.secondLook.wrong = part.length; report.secondLook.parsed = again ? part.length : 0;
        if (!again) { part.forEach((q) => { q.secondAnswer = null; q.secondParsed = false; }); continue; }
        part.forEach((q, i) => { q.secondAnswer = again[i].answer; if (!isRight(q, again[i].answer, known) && sameAnswer(again[i].answer, q.answer)) report.traceWrong.push({ kind: 'trace-wrong', source: 'model', view: q.view, theme: q.theme, question: q.question, answer: q.answer, secondAnswer: q.secondAnswer, truth: q.truth }); });
      }
      report.trace = rows.map(({ box, ...r }) => r);
    }
  }
  report.stats = m.stats; report.parseFailures = m.stats.parseFailures; report.retries = m.stats.retries;
  report.seconds = Math.round((Date.now() - started) / 1000);
  await writeFile(`${runDir}/model-report.json`, JSON.stringify(report, null, 1));
  return report;
}

const oneLine = (e) => String(e?.message ?? e).split('\n')[0].slice(0, 300);

/** The weekly model step as an optional step: the captures and the rules are already on disk, so a model that
 * cannot run (no `opencode` command, no route, a call cap) must not take the run down with it. It writes a report
 * with `skipped` and no faults, so the weekly file and the findings list still have something to read, and returns
 * it. A model step that runs returns its report unchanged. */
export async function runWeeklyOptional(runDir, opts = {}) {
  try { return await runWeekly(runDir, opts); } catch (e) {
    const report = { model: opts.model ?? MODEL, skipped: oneLine(e), critique: null, trace: [], traceWrong: [],
      secondLook: { asked: 0, retried: 0, unparsed: 0, wrong: 0, parsed: 0 }, stats: null, seconds: 0 };
    await writeFile(`${runDir}/model-report.json`, JSON.stringify(report, null, 1));
    return report;
  }
}

/** The one line the run prints for the weekly step, run or skipped. Pure. */
export function weeklyLine(rep) {
  if (rep.skipped) return `weekly model step skipped: ${rep.skipped}`;
  const s = rep.stats ?? {};
  return `weekly model step: ${s.calls ?? 0} calls, ${(s.input ?? 0) + (s.output ?? 0)} tokens, cost ${s.cost ?? 0}, ${rep.seconds ?? 0}s; trace-wrong ${(rep.traceWrong ?? []).length}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [run, ...rest] = process.argv.slice(2);
  const get = (k, d) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : d; };
  const stations = JSON.parse(await readFile(new URL('../../../public/data/stations.geojson', import.meta.url), 'utf8')).features.map((f) => f.properties);
  const rep = await runWeekly(run, { model: get('--model', MODEL), maxCalls: +get('--max-calls', 60), maxQuestions: +get('--max-questions', 24), stations, ...(get('--scratch') ? { logPrefix: get('--scratch') } : {}), critiqueOnly: rest.includes('--critique-only'), questionsOnly: rest.includes('--questions-only') });
  console.log(JSON.stringify({ stats: rep.stats, seconds: rep.seconds, traceWrong: rep.traceWrong.length, trace: rep.trace.length, right: rep.trace.filter((r) => r.right).length }, null, 1));
}
