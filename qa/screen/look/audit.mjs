// A second opinion on every rule kind. For each kind, 25 findings drawn at random (seeded), and for each a model that sees only
// the crop pair (the rider's screen with the box outlined, and the map alone, both at 3x) and the finding's sentence says whether
// the sentence is true of the picture (true, false, cannot tell), whether a rider would see a fault there, and whether the
// words describe what the picture shows. Report: per kind the share true, false, cannot tell; the findings the builder called real
// and the model false, and the reverse; kinds whose sentences misdescribe.
//   node qa/screen/look/audit.mjs sample RUN_DIR OUT_DIR [--n 25] [--seed S] [--kind a,b]   (crop pairs + index.json; no model)
//   node qa/screen/look/audit.mjs run OUT_DIR [--model M] [--per-call 1|10] [--max-calls N] [--part i/n] [--per-kind N]   (defaults: config.mjs look.model, look.batch)
//   node qa/screen/look/audit.mjs report OUT_DIR [--mine mine.json] [--known known.json]
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { hashSeed, mulberry32, shuffle } from '../grid.mjs';
import { loadRecords } from '../inputs.mjs';
import { cropFile } from './crop.mjs';
import { makeModel } from './model.mjs';
import { askAll, MAX_BATCH } from './batch.mjs';
import { CONFIG } from '../config.mjs';

export const MODEL = CONFIG.look.model;

export const SEED = 'audit-W50-b'; // stage 2 judged with 'judge*-W50'
export const VERDICTS = ['true', 'false', 'cannot tell'];
export const AUDIT_SCHEMA = { type: 'object', required: ['sentence', 'fault', 'wording', 'reason'], additionalProperties: false, properties: {
  sentence: { type: 'string', enum: VERDICTS },
  fault: { type: 'string', enum: ['yes', 'no', 'cannot tell'] },
  wording: { type: 'string', enum: ['accurate', 'misdescribes', 'cannot tell'] },
  reason: { type: 'string' } } };
export const auditPrompt = (sentence) => `Two pictures of the same place on a transit map as a phone shows it, at 3x. The first is what the rider sees, with a red frame where a checking program says something is wrong. The second is the map alone, with no frame and no controls.\n\nThe program wrote this sentence about the place:\n"${sentence}"\n\nLook only at the pictures. Answer three things.\n1. sentence: is the sentence true of what the pictures show? true, false, or cannot tell. Check every claim in it (what is covered by what, what overlaps, how far, which way), not only that something is there.\n2. fault: would a rider looking at this place see a fault (a name hard to read, a line broken, a mark missing or misplaced, two things in each other's way)? yes, no or cannot tell. This is about the picture, whatever the sentence says.\n3. wording: does the sentence describe what the picture shows? accurate, misdescribes (for example it says two names overlap when they only sit very close, or says a line is covered when it is not), or cannot tell.\nGive the reason in one short sentence.`;

/** For arrival-differs: the same place reached two ways, side by side. */
export const arrivalPrompt = (sentence) => `Two pictures of the same place on a transit map as a phone shows it, at 3x. The first was reached by moving the camera there; the second by loading the place's address fresh. A red frame marks where a checking program says the two differ.\n\nThe program wrote this sentence about the place:\n"${sentence}"\n\nLook only at the pictures. Answer three things.\n1. sentence: is the sentence true of what the pictures show (is the thing drawn in one and not in the other, as stated)? true, false, or cannot tell.\n2. fault: would a rider see a fault because of the difference (a name or mark that is there one way and missing the other)? yes, no or cannot tell.\n3. wording: does the sentence describe what the pictures show? accurate, misdescribes, or cannot tell.\nGive the reason in one short sentence.`;
export const promptFor = (it) => (it.kind === 'arrival-differs' ? arrivalPrompt(it.sentence) : auditPrompt(it.sentence));

/** n findings per kind, seeded; kinds in a stable order. Pure. */
export function sampleKinds(findings, { n = 25, seed = SEED } = {}) {
  const kinds = [...new Set(findings.map((f) => f.kind))].sort(), out = {};
  for (const kind of kinds) {
    const pool = findings.filter((f) => f.kind === kind).sort((a, b) => a.key.localeCompare(b.key));
    out[kind] = { pool: pool.length, picked: shuffle(pool, mulberry32(hashSeed(`${seed}|${kind}`))).slice(0, n) };
  }
  return out;
}

/** The css box to cut: the finding's own, widened to its mark for label-far, or the whole screen when it has none. */
export function auditBox(f, rec) {
  if (!f.box) return { box: [0, 0, rec.size.w, rec.size.h], margin: 0 };
  const ext = f.kind === 'label-far' ? (f.measure?.own ?? 0) + 14 : 0;
  return { box: [f.box[0] - ext, f.box[1] - ext, f.box[2] + 2 * ext, f.box[3] + 2 * ext], margin: f.kind.startsWith('line-') || f.kind === 'end-detached' ? 40 : 28 };
}
const safe = (s) => String(s).replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80);

/** Writes <dir>/<n>-rider.png (outlined) and <n>-map.png (plain) from the 3x capture; returns their paths. */
export async function cropPair(f, rec, dir) {
  const { box, margin } = auditBox(f, rec), dpr = rec.size.dpr, base = `${dir}/${safe(f.kind)}-${safe(f.key)}`;
  const own = f.box ?? null;
  await cropFile(`${rec.dir}/rider.png`, box, { margin, dpr, out: `${base}-rider.png` });
  await cropFile(existsSync(`${rec.dir}/A.png`) ? `${rec.dir}/A.png` : `${rec.dir}/rider.png`, box, { margin, dpr, out: `${base}-map.png` });
  if (own) {
    // outline the finding's own box on the rider crop (for label-far the cut is wider than the box)
    await cropFileOutlined(`${rec.dir}/rider.png`, box, margin, own, dpr, `${base}-rider.png`);
  }
  return [`${base}-rider.png`, `${base}-map.png`];
}
async function cropFileOutlined(src, box, margin, own, dpr, out) {
  const { createCanvas, loadImage } = await import('@napi-rs/canvas');
  const { windowFor } = await import('./crop.mjs');
  const img = await loadImage(await readFile(src)), { sx, sy, sw, sh } = windowFor(box, margin, dpr, img.width, img.height);
  const cv = createCanvas(sw, sh), cx = cv.getContext('2d');
  cx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  cx.strokeStyle = '#ff2d55'; cx.lineWidth = 3; cx.strokeRect(own[0] * dpr - sx - 1.5, own[1] * dpr - sy - 1.5, own[2] * dpr + 3, own[3] * dpr + 3);
  await writeFile(out, cv.toBuffer('image/png'));
}

/** Per kind: counts of the model's verdicts, the shares, and the lists that need a person. `known` maps key -> 'real' | 'not real' (the builder's call). */
export function summarise(index, answers, { known = {}, mine = {} } = {}) {
  const out = {};
  for (const [kind, items] of Object.entries(index)) {
    const rows = items.map((it) => ({ ...it, a: answers[it.id] })).filter((r) => r.a);
    const n = rows.length, c = (v) => rows.filter((r) => r.a.sentence === v).length;
    const t = c('true'), fl = c('false'), ct = c('cannot tell');
    const misword = rows.filter((r) => r.a.sentence === 'false' && r.a.fault === 'yes' || r.a.wording === 'misdescribes');
    const agree = rows.filter((r) => mine[r.id] != null);
    out[kind] = {
      n, true: t, false: fl, cannotTell: ct, shareTrue: n ? t / n : null, shareFalse: n ? fl / n : null, shareCannot: n ? ct / n : null,
      faultSeen: rows.filter((r) => r.a.fault === 'yes').length, misdescribes: misword.map((r) => r.id),
      builderRealModelFalse: rows.filter((r) => known[r.key] === 'real' && r.a.sentence === 'false').map((r) => r.id),
      builderNotRealModelTrue: rows.filter((r) => known[r.key] === 'not real' && r.a.sentence === 'true').map((r) => r.id),
      checked: agree.length, agreed: agree.filter((r) => mine[r.id] === r.a.sentence).length,
    };
  }
  return out;
}
/** The rule: a fault only when at least 70% of a fair sample is real. `truth` is the model's answer, as confirmed by a person where checked. */
export const severityFor = (shareTrue) => (shareTrue == null ? null : shareTrue >= 0.7 ? 'fault' : 'note');

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2);
  const get = (k, d) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : d; };
  const pos = rest.filter((x, i) => !x.startsWith('--') && !(i && rest[i - 1].startsWith('--')));
  if (cmd === 'sample') {
    const [run, dir] = pos;
    const doc = JSON.parse(await readFile(`${run}/findings.json`, 'utf8')), recs = await loadRecords(run);
    const by = new Map(recs.map((r) => [`${r.theme}|${r.id}`, r]));
    const only = get('--kind') ? get('--kind').split(',') : null;
    const s = sampleKinds(doc.findings.filter((f) => !only || only.includes(f.kind)), { n: +get('--n', 25), seed: get('--seed', SEED) }), index = {};
    await mkdir(dir, { recursive: true });
    for (const [kind, { pool, picked }] of Object.entries(s)) {
      index[kind] = [];
      for (const [i, f] of picked.entries()) {
        const rec = by.get(`${f.theme}|${f.view.id}`);
        if (!rec || !existsSync(`${rec.dir}/rider.png`)) continue; // no A.png kept: the map picture is cut from rider.png
        const files = await cropPair(f, rec, `${dir}/crops`);
        index[kind].push({ id: `${kind}#${i + 1}`, kind, key: f.key, theme: f.theme, view: f.view.id, sentence: f.text, severity: f.severity, level: f.level, files, pool });
      }
      console.log(kind, pool, index[kind].length);
    }
    if (get('--arrival')) {
      const arr = JSON.parse(await readFile(`${get('--arrival')}/arrival.json`, 'utf8')).findings.filter((f) => f.files).map((f) => ({ ...f, what: f.kind, kind: 'arrival-differs' })); // arrival.mjs's own 'kind' is what differs (label or mark)
      const sa = sampleKinds(arr, { n: +get('--n', 25), seed: get('--seed', SEED) })['arrival-differs'];
      index['arrival-differs'] = (sa?.picked ?? []).map((f, i) => ({ id: `arrival-differs#${i + 1}`, kind: 'arrival-differs', key: f.key, theme: f.theme, view: f.view, sentence: f.text, severity: f.severity, level: f.side, files: f.files, pool: sa.pool }));
      console.log('arrival-differs', sa?.pool, index['arrival-differs'].length);
    }
    await writeFile(`${dir}/index.json`, JSON.stringify(index, null, 1));
  } else if (cmd === 'run') {
    const [dir] = pos, index = JSON.parse(await readFile(`${dir}/index.json`, 'utf8'));
    const m = makeModel({ logFile: 'qa/.scratch/screen/model-calls.jsonl', maxCalls: +get('--max-calls', 100) });
    const part = get('--part'), [pi, pn] = part ? part.split('/').map(Number) : [0, 1];   // --part i/n: every n-th finding, answers in answers-i.json
    const file = `${dir}/${part ? `answers-${pi}` : 'answers'}.json`, answers = existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : {};
    const cap = +get('--per-kind', Infinity);   // the first N of each kind's seeded sample (a prefix of a random draw is a random draw)
    const perCall = Math.min(MAX_BATCH, Math.max(1, +get('--per-call', CONFIG.look.batch)));
    const list = Object.values(index).flatMap((l) => l.slice(0, cap));
    if (perCall === 1) {
      for (const [ix, it] of list.entries()) {
        if (answers[it.id] || ix % pn !== pi) continue;
        answers[it.id] = await m.ask({ model: get('--model', MODEL), images: it.files, prompt: promptFor(it), schema: AUDIT_SCHEMA, tag: 'audit' });
        await writeFile(file, JSON.stringify(answers, null, 1));
      }
    } else {
      // Batched: up to `perCall` findings per call, the answer a list keyed by item number.
      const pending = list.filter((it, ix) => !answers[it.id] && ix % pn === pi);
      const items = pending.map((it) => ({ images: it.files, text: `Finding ${it.id} (${it.kind}): ${promptFor(it)}` }));
      const got = await askAll(m, { model: get('--model', MODEL), items, itemSchema: AUDIT_SCHEMA, intro: 'Each item below is one finding about one place on a transit map; the item text holds the full question.', tag: 'audit', size: perCall });
      pending.forEach((it, i) => { answers[it.id] = got[i]; });
      await writeFile(file, JSON.stringify(answers, null, 1));
    }
    console.log(JSON.stringify(m.stats));
  } else if (cmd === 'report') {
    const [dir] = pos, index = JSON.parse(await readFile(`${dir}/index.json`, 'utf8')), answers = {};
    for (const f of (await readdir(dir)).filter((x) => /^answers(-\d+)?\.json$/.test(x))) Object.assign(answers, JSON.parse(await readFile(`${dir}/${f}`, 'utf8')));
    const mine = get('--mine') ? JSON.parse(await readFile(get('--mine'), 'utf8')) : {}, known = get('--known') ? JSON.parse(await readFile(get('--known'), 'utf8')) : {};
    const s = summarise(index, answers, { known, mine });
    console.log('| kind | n | true | false | cannot tell | share true | fault seen | agree | severity by rule |\n|---|---|---|---|---|---|---|---|---|');
    for (const [k, r] of Object.entries(s)) console.log(`| ${k} | ${r.n} | ${r.true} | ${r.false} | ${r.cannotTell} | ${r.shareTrue == null ? '-' : Math.round(r.shareTrue * 100) + '%'} | ${r.faultSeen} | ${r.checked ? `${r.agreed}/${r.checked}` : '-'} | ${severityFor(r.shareTrue)} |`);
    await writeFile(`${dir}/summary.json`, JSON.stringify(s, null, 1));
  } else console.error('sample | run | report');
}
