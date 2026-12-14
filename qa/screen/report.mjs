// report.html and review.json from one run folder. One file, dark, readable on a phone, no outside resources:
// the crops are shrunk and written into the page. Top: what was looked at, the score against the pins, counts by
// kind (faults first, new first). Then each finding: crop, sentence, numbers, who found it (a rule or a model), the
// audit's rate for its kind, and a link to the live map at that camera. Notes are folded under each kind.
// A run with no captures is an error page (and a nonzero exit), never an empty report.
//   node qa/screen/report.mjs RUN_DIR [--out DIR] [--rates FILE] [--calls FILE] [--per-kind N]
//   npm run report:screen -- RUN_DIR
// The link's origin is read from RTD_SITE_URL; no address is written in any file.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pct = (v) => (v == null ? '-' : `${Math.round(v * 100)}%`);
const readJson = async (f, d = null) => (existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : d);

/** Order kinds: those with faults first, then those with new findings, then by size. Pure. */
export function orderKinds(findings, newKeys = new Set()) {
  const by = new Map();
  for (const f of findings) {
    const k = by.get(f.kind) ?? by.set(f.kind, { kind: f.kind, faults: 0, notes: 0, news: 0, list: [] }).get(f.kind);
    k.list.push(f); if (f.severity === 'fault') k.faults++; else k.notes++; if (newKeys.has(f.key)) k.news++;
  }
  for (const k of by.values()) k.list.sort((a, b) => (b.severity === 'fault') - (a.severity === 'fault') || (newKeys.has(b.key) - newKeys.has(a.key)) || a.key.localeCompare(b.key));
  return [...by.values()].sort((a, b) => (b.faults > 0) - (a.faults > 0) || b.faults - a.faults || b.news - a.news || b.list.length - a.list.length || a.kind.localeCompare(b.kind));
}

/** Who found it: a rule (its id), a rule whose level a model read, or a model. Pure. */
export function foundBy(f) {
  if (f.source === 'model') return `a model${f.model ? ` (${f.model})` : ''}`;
  if (f.read) return `rule ${f.rule}; a model read the name as "${f.read.typed}" (${f.read.outcome})`;
  return `rule ${f.rule}`;
}

/** The finding's live-map address: the origin from the environment before the saved path. Pure. */
export function liveLink(f, origin = '') {
  const l = String(f.link ?? '');
  return /^https?:/.test(l) ? l : `${origin.replace(/\/$/, '')}${l}`;
}

/** Measured-vs-drawn denominators by kind, in the summary's own words. Pure. */
export function scopeText(sc) {
  if (!sc) return '';
  const one = (o) => Object.entries(o).sort((a, b) => a[0].localeCompare(b[0])).map(([k, b]) => `${k} ${b.measured}/${b.drawn}`).join(', ');
  return `labels: ${one(sc.labels)}${Object.keys(sc.marks).length ? `; marks: ${one(sc.marks)}` : ''}${Object.keys(sc.lines).length ? `; lines: ${one(sc.lines)}` : ''}. ${sc.note}`;
}

/** A coverage record as one sentence: what was measured, and that it is a sample. Pure. */
export function coverageText(cov) {
  if (!cov) return '';
  const es = cov.drawings ?? [];
  const sum = (f) => es.reduce((n, e) => n + f(e), 0);
  const stTotal = Math.max(0, ...es.map((e) => e.stations.total)), stMost = Math.max(0, ...es.map((e) => e.stations.measured));
  return `seed ${cov.seed}, ${es.length} records (drawing and theme): cells ${sum((e) => e.cells.measured)} of ${sum((e) => e.cells.total)}, stations up to ${stMost} of ${stTotal} in one drawing, labels ${sum((e) => e.labels.measured)} of ${sum((e) => e.labels.drawn)}, pins ${cov.pins?.measured ?? 0} of ${cov.pins?.total ?? 0}. A sample of the district, not a whole-network claim; coverage.json has each record.`;
}

const numbers = (m) => Object.entries(m ?? {}).filter(([, v]) => v != null && typeof v !== 'object').map(([k, v]) => `${k} ${typeof v === 'number' ? Math.round(v * 1000) / 1000 : v}`).join(', ')
  + Object.entries(m ?? {}).filter(([, v]) => v && typeof v === 'object' && !Array.isArray(v)).map(([k, v]) => `; ${k} ${Object.entries(v).map(([a, b]) => `${a} ${typeof b === 'number' ? Math.round(b * 100) / 100 : b}`).join(' ')}`).join('');

/** Shrink a crop to at most `maxW` px wide and return a JPEG data address. */
export async function inlineCrop(file, maxW = 520) {
  const img = await loadImage(await readFile(file));
  const k = Math.min(1, maxW / img.width), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
  const cv = createCanvas(w, h), cx = cv.getContext('2d');
  cx.imageSmoothingQuality = 'high'; cx.drawImage(img, 0, 0, w, h);
  return `data:image/jpeg;base64,${cv.toBuffer('image/jpeg', 66).toString('base64')}`;
}

const CSS = `:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#101216;color:#e6e8ec;font:15px/1.45 system-ui,sans-serif;padding:14px;max-width:760px;margin:auto}
h1{font-size:20px;margin:4px 0 10px}h2{font-size:17px;margin:22px 0 6px}a{color:#7fb5ff}.dim{color:#9aa1ad}.pill{display:inline-block;border-radius:9px;padding:0 7px;font-size:12px;margin-right:4px}
.fault{background:#7a2230;color:#ffd9de}.note{background:#2c3340;color:#c9d0dc}.new{background:#1f5a3a;color:#cdf5dc}.tbl{width:100%;border-collapse:collapse;font-size:14px}.tbl td,.tbl th{padding:4px 6px;border-bottom:1px solid #262b35;text-align:left}
.card{background:#171a20;border:1px solid #262b35;border-radius:10px;padding:10px;margin:10px 0}.card img{width:100%;height:auto;border-radius:6px;display:block;margin:6px 0}
.n{font:12px ui-monospace,monospace;color:#9aa1ad;word-break:break-word}details>summary{cursor:pointer;padding:6px 0;color:#c9d0dc}.err{background:#4a1820;border:1px solid #a33;border-radius:10px;padding:14px}`;

/** The weekly model step's results: the critique's confirmed fixes, the share of journey questions answered right per type, the trace-wrong findings. Pure. */
export function modelSection(mr) {
  if (!mr) return '';
  const rows = mr.trace ?? [], by = {};
  for (const r of rows) { const b = (by[r.type] ??= { n: 0, right: 0 }); b.n++; if (r.right) b.right++; }
  const fixes = mr.critique?.verified ?? [];
  return `<h2>Model step (weekly)</h2><p class=dim>Found by a model, counted only when a second call agreed.</p>`
    + `<table class=tbl><tr><th>Critique: fixes a second call confirmed</th><td>${fixes.length ? fixes.map((f) => `${esc(f.claim)} <span class=dim>(${esc(f.view)})</span>`).join('<br>') : 'none'}</td></tr>`
    + `<tr><th>Journey questions answered right</th><td>${Object.keys(by).length ? Object.entries(by).map(([t, b]) => `${esc(t)}: ${b.right} of ${b.n}`).join('; ') : 'none asked'}</td></tr>`
    + `<tr><th>trace-wrong (same wrong answer twice)</th><td>${(mr.traceWrong ?? []).length ? mr.traceWrong.map((w) => `${esc(w.question)} answered "${esc(w.answer)}", the data says "${esc(w.truth)}" <span class=dim>(${esc(w.theme)} ${esc(w.view)})</span>`).join('<br>') : 'none'}</td></tr>`
    + `<tr><th>Rubric rows this judge may score</th><td>${mr.rubric?.trusted?.length ? mr.rubric.trusted.map(esc).join(', ') : `none: ${esc(mr.rubric?.note ?? 'uncalibrated')}`}</td></tr></table>`;
}

export async function buildReport(run, { rates = {}, calls = null, origin = process.env.RTD_SITE_URL ?? '', perKind = 5, now = new Date() } = {}) {
  const doc = await readJson(`${run}/findings.json`), summary = await readJson(`${run}/summary.json`, {}), score = await readJson(`${run}/score.json`);
  const views = summary.views?.length ?? 0;
  if (!doc || !views) {
    const why = !doc ? 'findings.json is missing' : 'the run captured no views';
    return { error: true, html: `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Screen checks: no report</title><style>${CSS}</style><div class=err><h1>No report: ${esc(why)}</h1><p>This run folder holds no captures, so nothing was looked at. An empty report would read as "no faults"; it is an error instead.</p><p class=n>${esc(run)}</p></div>`, review: null };
  }
  // The weekly model step (look/weekly.mjs) leaves model-report.json in the run folder: its calls, tokens and cost go in the head, its findings in a section.
  const mr = await readJson(`${run}/model-report.json`), cov = await readJson(`${run}/coverage.json`);
  if (mr?.stats) calls = { calls: mr.stats.calls, input: mr.stats.input, output: mr.stats.output, cost: mr.stats.cost ?? 0, model: mr.model, seconds: mr.seconds };
  const newKeys = new Set(doc.changes?.new ?? []), kinds = orderKinds(doc.findings, newKeys);
  const minutes = Math.round((summary.views ?? []).reduce((s, v) => s + (v.seconds ?? 0), 0) / 6) / 10;
  const themes = [...new Set((summary.views ?? []).map((v) => v.theme))].join(' and ');
  const s = score?.summary;
  const head = [
    `<h1>Screen checks</h1><p class=dim>${esc(now.toISOString().slice(0, 10))} · set ${esc(summary.set ?? '?')} · arrival ${esc(summary.arrive ?? 'move')}</p>`,
    `<table class=tbl><tr><th>Looked at</th><td>${views} views, ${esc(themes || '-')}, ${minutes} min of capture${calls ? `, ${calls.calls} model calls (${calls.input + calls.output} tokens, cost ${Number(calls.cost ?? 0).toFixed(4)}${calls.model ? `, ${esc(calls.model)}` : ''}${calls.seconds != null ? `, ${calls.seconds} s` : ''})` : ', no model calls in this run (rules only)'}</td></tr>`,
    s ? `<tr><th>Against the pins</th><td>${s.pinsJudged} judged: ${s.found} found, ${s.partly} partly, ${s.missed} missed; ${s.notReproduced} not reproduced here${s.shot ? `. Phone screenshots: ${s.shot.found} found, ${s.shot.partly} partly, ${s.shot.missed} missed` : ''}</td></tr>` : '<tr><th>Against the pins</th><td class=dim>not scored in this run</td></tr>',
    `<tr><th>Findings</th><td>${doc.summary.total} in all, <b>${doc.summary.faults}</b> faults${doc.changes ? `, ${doc.changes.new.length} new, ${doc.changes.gone.length} gone since the last run` : ''}</td></tr>`,
    cov ? `<tr><th>Coverage</th><td>${esc(coverageText(cov))}</td></tr>` : '',
    doc.scope ? `<tr><th>Measured</th><td>${esc(scopeText(doc.scope))}</td></tr>` : '',
    `</table>`,
    `<h2>By kind</h2><table class=tbl><tr><th>kind</th><th>faults</th><th>notes</th><th>new</th><th>audit: real</th></tr>${kinds.map((k) => `<tr><td><a href="#k-${esc(k.kind)}">${esc(k.kind)}</a></td><td>${k.faults || ''}</td><td>${k.notes || ''}</td><td>${k.news || ''}</td><td>${rates[k.kind] ? pct(rates[k.kind].real) : '<span class=dim>-</span>'}</td></tr>`).join('')}</table>`,
  ].join('');
  const body = [], items = [];
  for (const k of kinds) {
    const r = rates[k.kind], rate = r ? `audit: ${pct(r.real)} real (${Math.round(r.real * r.n)} of ${r.n}); wording ${r.wording ?? '-'}` : 'not audited';
    const shown = [], rest = k.list.slice(0, 999);
    let embedded = 0;
    const card = async (f) => {
      const file = `${run}/${f.crop}`;
      const img = embedded < perKind * 2 && existsSync(file) ? (embedded++, await inlineCrop(file).catch(() => null)) : null;
      return `<div class=card><span class="pill ${f.severity}">${esc(f.severity)}</span>${newKeys.has(f.key) ? '<span class="pill new">new</span>' : ''}<b>${esc(f.text)}</b>${img ? `<img alt="${esc(f.key)}" src="${img}">` : ''}<div class=n>${esc(numbers(f.measure))}</div><div class=n>${esc(foundBy(f))} · seen in ${f.views ?? 1} view${(f.views ?? 1) === 1 ? '' : 's'}${f.zoomRange ? `, zoom ${f.zoomRange.map((z) => Math.round(z * 100) / 100).join(' to ')}` : ''}${f.drawing != null ? `, drawing ${esc(f.drawing)}` : ''}</div><div class=n>${esc(rate)}</div><a href="${esc(liveLink(f, origin))}">open the live map here</a></div>`;
    };
    const faults = rest.filter((f) => f.severity === 'fault'), notes = rest.filter((f) => f.severity !== 'fault');
    for (const f of faults.slice(0, perKind * 6)) shown.push(await card(f));
    const noteCards = []; for (const f of notes.slice(0, perKind)) noteCards.push(await card(f));
    body.push(`<h2 id="k-${esc(k.kind)}">${esc(k.kind)} <span class=dim>${k.faults} faults, ${k.notes} notes</span></h2><div class=n>${esc(rate)}</div>${shown.join('')}${faults.length > perKind * 6 ? `<p class=dim>${faults.length - perKind * 6} more faults of this kind are in findings.json.</p>` : ''}${notes.length ? `<details><summary>${notes.length} note${notes.length === 1 ? '' : 's'}${notes.length > perKind ? ` (first ${perKind} shown)` : ''}</summary>${noteCards.join('')}</details>` : ''}`);
    items.push({ id: k.kind, title: `${k.kind}: ${k.faults} faults, ${k.notes} notes`, count: k.list.length, faults: k.faults, new: k.news, auditReal: r?.real ?? null,
      findings: k.list.map((f) => ({ key: f.key, severity: f.severity, text: f.text, measure: f.measure, foundBy: foundBy(f), crop: f.crop, link: liveLink(f, origin), isNew: newKeys.has(f.key) })) });
  }
  const html = `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Screen checks</title><style>${CSS}</style>${head}${modelSection(mr)}${body.join('')}`;
  return { error: false, html, review: { version: 1, run: summary.runId ?? null, made: now.toISOString(), items } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), get = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
  const run = a.find((x, i) => !x.startsWith('--') && !(i && a[i - 1].startsWith('--')));
  if (!run) { console.error('usage: node qa/screen/report.mjs RUN_DIR [--out DIR] [--rates FILE] [--calls FILE] [--per-kind N]'); process.exit(64); }
  const out = get('--out', run);
  const rates = await readJson(get('--rates', new URL('./notes/look/audit-rates.json', import.meta.url).pathname), {});
  let calls = null;
  const log = get('--calls');
  if (log && existsSync(log)) { calls = { calls: 0, input: 0, output: 0 }; for (const l of (await readFile(log, 'utf8')).split('\n').filter(Boolean)) { const r = JSON.parse(l); calls.calls++; calls.input += r.input ?? 0; calls.output += r.output ?? 0; } }
  const r = await buildReport(run, { rates, calls, perKind: +get('--per-kind', 5) });
  await writeFile(`${out}/report.html`, r.html);
  if (r.review) await writeFile(`${out}/review.json`, JSON.stringify(r.review, null, 1));
  console.log(`${out}/report.html (${Math.round(r.html.length / 1024)} KB)${r.error ? ' ERROR PAGE: nothing was captured' : ''}`);
  if (r.error) process.exitCode = 1;
}
