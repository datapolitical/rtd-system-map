// The weekly model step (stage 4c, "What is left for the model"): one whole-map critique over the
// five standard views in both themes, and journey questions with known answers, on the configured
// model (config.mjs look.model), batched. A model fault counts only when a second call agrees;
// `trace-wrong` only when the second call gives the same wrong answer. Everything else is rules
// (check:screen, zero model calls); this file runs only under --weekly.
//   node qa/screen/look/weekly.mjs RUN_DIR [--max-questions N] [--max-calls N] [--model M] [--questions-only|--critique-only]
// The model sees the rider's screen alone, never the record. Pictures are the map's own captures.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadRecords } from '../inputs.mjs';
import { cropFile } from './crop.mjs';
import { makeModel } from './model.mjs';
import { askAll, askBatch } from './batch.mjs';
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

/** Station marks joined to the name label nearest their box. Pure. */
export function namedStations(rec) {
  const names = (rec.labels ?? []).filter((l) => l.cls === 'name' && l.text);
  const near = (m) => {
    let best = null, bd = Infinity;
    for (const l of names) {
      const dx = Math.max(0, Math.max(l.box[0] - (m.box[0] + m.box[2]), m.box[0] - (l.box[0] + l.box[2])));
      const dy = Math.max(0, Math.max(l.box[1] - (m.box[1] + m.box[3]), m.box[1] - (l.box[1] + l.box[3])));
      const d = dx + dy;
      if (d < bd) { bd = d; best = l; }
    }
    return bd <= 80 ? best : null;
  };
  return (rec.marks ?? []).filter((m) => m.cls === 'station' && m.id != null && m.lines).map((m) => ({ mark: m, name: near(m)?.text ?? null })).filter((s) => s.name);
}

const linesOf = (m) => String(m.lines).split(/[^A-Za-z0-9]+/).filter(Boolean);

/** Journey questions from what one view actually draws and names. Truth comes from the record's own
 * station data (the build's stations file beside the record's data is read by the caller into
 * `stations`), never from the picture. Pure. */
export function traceQuestions(rec, stations = [], { perView = 3 } = {}) {
  const named = namedStations(rec);
  const byId = new Map(stations.map((s) => [String(s.id), s]));
  const qs = [];
  for (const s of named) {
    if (qs.length >= perView) break;
    qs.push({ type: 'lines-at', view: rec.id, theme: rec.theme, station: s.name, box: s.mark.box,
      question: `Which lines stop at ${s.name}?`, truth: linesOf(s.mark).sort().join(', ') });
  }
  // direct ride: two named stations sharing a line, or none sharing one
  outer: for (const a of named) for (const b of named) {
    if (a === b) continue;
    const shared = linesOf(a.mark).filter((l) => linesOf(b.mark).includes(l));
    qs.push({ type: 'direct', view: rec.id, theme: rec.theme, station: `${a.name} to ${b.name}`, box: a.mark.box,
      question: `Can you ride from ${a.name} to ${b.name} without changing? If not, where do you change?`,
      truth: shared.length ? `yes, direct on ${shared.sort().join(', ')}` : 'no, a change is needed' });
    break outer;
  }
  // next station along a line: stations file order along the line's tick, limited to stations named on screen
  for (const s of named) {
    if (qs.length >= perView + 1) break;
    const feat = byId.get(String(s.mark.id)); if (!feat) continue;
    const line = linesOf(s.mark)[0]; if (!line) continue;
    const onLine = stations.filter((x) => String(x.lines ?? '').split(/[^A-Za-z0-9]+/).includes(line) && x.tick != null).sort((x, y) => x.tick - y.tick);
    const i = onLine.findIndex((x) => String(x.id) === String(s.mark.id));
    const next = onLine[i + 1]; if (!next) continue;
    const namedHere = new Set(named.map((x) => x.name));
    if (![...namedHere].some((n) => norm(n) === norm(next.label ?? next.name))) continue;
    qs.push({ type: 'next-station', view: rec.id, theme: rec.theme, station: s.name, box: s.mark.box,
      question: `Follow the ${line} line from ${s.name} in the direction of increasing order along the line. What is the next station it stops at that is named on this screen?`,
      truth: String(next.label ?? next.name) });
  }
  return qs;
}

export const CRITIQUE_SCHEMA = { type: 'object', required: ['works', 'doesNotWork', 'biggestFixes'], additionalProperties: false, properties: {
  works: { type: 'array', items: { type: 'string' } }, doesNotWork: { type: 'array', items: { type: 'string' } },
  biggestFixes: { type: 'array', items: { type: 'object', required: ['claim', 'view'], additionalProperties: false, properties: { claim: { type: 'string' }, view: { type: 'string' } } } } } };
export const critiquePrompt = (views) => `These ${views.length} pictures are the same transit map on a phone, five standard views in dark and light themes (in order: ${views.map((v) => `${v.theme} ${v.id}`).join('; ')}). You are a transit map designer reviewing them as a first-time rider would see them. Say what works, what does not work for a rider, and the biggest fixes in order, each tied to the view it is seen in. Do not report overlaps, cut-off text or distances: a checking program measures those. Answer JSON only.`;
export const ANSWER_SCHEMA = { type: 'object', required: ['answer'], additionalProperties: false, properties: { answer: { type: 'string' } } };
export const VERIFY_SCHEMA = { type: 'object', required: ['confirms'], additionalProperties: false, properties: { confirms: { type: 'boolean' } } };

export async function runWeekly(runDir, { model = MODEL, maxCalls = 60, maxQuestions = 24, stations = [], critiqueOnly = false, questionsOnly = false, logPrefix = 'qa/.scratch/screen' } = {}) {
  const records = await loadRecords(runDir);
  const m = makeModel({ logFile: `${runDir}/model-calls.jsonl`, cacheDir: `${logPrefix}/model-cache`, maxCalls });
  const started = Date.now();
  const report = { model, callsNote: 'see stats', critique: null, trace: [], traceWrong: [], stats: null, seconds: 0 };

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
      const rows = qs.map((q, i) => ({ ...q, answer: got[i].answer, right: sameAnswer(got[i].answer, q.truth) || (q.type === 'direct' ? norm(got[i].answer).startsWith(norm(q.truth).split(',')[0]) || (q.truth.startsWith('no') && norm(got[i].answer).startsWith('no')) : sameAnswer(got[i].answer, q.truth)) }));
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
        const again = await askAll(m, { model, items: part.map((q, i) => ({ images: [crops[i], `${recByKey.get(`${q.theme}|${q.view}`).dir}/rider.png`], text: `${q.question} A previous rider answered: "${q.answer}". Answer the question yourself from the pictures.` })), itemSchema: ANSWER_SCHEMA, intro: 'Each item is one journey question asked again with a close crop first.', tag: 'trace-again' });
        part.forEach((q, i) => { q.secondAnswer = again[i].answer; if (sameAnswer(again[i].answer, q.answer)) report.traceWrong.push({ kind: 'trace-wrong', source: 'model', view: q.view, theme: q.theme, question: q.question, answer: q.answer, secondAnswer: q.secondAnswer, truth: q.truth }); });
      }
      report.trace = rows.map(({ box, ...r }) => r);
    }
  }
  report.stats = m.stats;
  report.seconds = Math.round((Date.now() - started) / 1000);
  await writeFile(`${runDir}/model-report.json`, JSON.stringify(report, null, 1));
  return report;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [run, ...rest] = process.argv.slice(2);
  const get = (k, d) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : d; };
  const stations = JSON.parse(await readFile(new URL('../../public/data/stations.geojson', import.meta.url), 'utf8')).features.map((f) => f.properties);
  const rep = await runWeekly(run, { model: get('--model', MODEL), maxCalls: +get('--max-calls', 60), maxQuestions: +get('--max-questions', 24), stations, critiqueOnly: rest.includes('--critique-only'), questionsOnly: rest.includes('--questions-only') });
  console.log(JSON.stringify({ stats: rep.stats, seconds: rep.seconds, traceWrong: rep.traceWrong.length, trace: rep.trace.length, right: rep.trace.filter((r) => r.right).length }, null, 1));
}
