// node qa/screen/weekly-groups.mjs RUN_DIR [--out FILE] [--site URL] [--previous WEEKLY_JSON]
//
// The weekly model run's confirmed faults (RUN_DIR/model-report.json, from `npm run check:screen:weekly`) as a
// weekly.json that `issues.mjs --weekly` files. It also carries this run's pin results (RUN_DIR/score.json) and,
// when --previous names the previous weekly's weekly.json, the pins that got worse since it. Only what a second call agreed on:
//   - a critique fix the second call confirmed (report.critique.verified);
//   - `trace-wrong` (the same wrong answer twice) ONLY when look/models.md says "Journey questions: trusted".
// It reads JSON and one markdown file; it loads no model code.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashOf, runInfo } from './nightly.mjs';
import { NIGHTLY } from './nightly-config.mjs';
import { worsePins, worsePinsLine } from './lib/pin-weeks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export const journeyTrusted = (modelsMd) => /^Journey questions:\s*trusted/im.test(modelsMd ?? '');

/** The groups of a model report. Pure. A group's key is its kind, the view and the claim's first eight words. */
export function weeklyGroups(report, { trusted = false, link = null } = {}) {
  const groups = [];
  const add = (kind, target, f) => {
    const key = `${kind}|model|${target}`;
    if (groups.some((g) => g.key === key)) return;
    groups.push({ key, id: hashOf(key), kind, rule: 'model', target, family: 'model', count: 1, drawings: [], themes: f.theme ? [f.theme] : [], places: 1, placeList: [], rank: 5, worst: { drawing: null, theme: f.theme ?? null, view: null, link, level: null, text: f.text, measure: {}, threshold: {}, crop: null }, decision: { outcome: null, decisions: [], cite: null }, baselined: false });
  };
  for (const f of report.critique?.verified ?? []) add('critique-fix', `${f.view}: ${norm(f.claim).split(' ').slice(0, 8).join(' ')}`, { text: `A reader of the picture says, and a second look agreed: ${f.claim} (seen in ${f.view}).` });
  if (trusted) for (const f of report.traceWrong ?? []) add('trace-wrong', `${f.view}|${f.theme}: ${norm(f.question).slice(0, 80)}`, { theme: f.theme, text: `A rider asked "${f.question}" would answer "${f.answer}", twice; the map says "${f.truth}".` });
  return groups.sort((a, b) => a.key.localeCompare(b.key));
}

export async function main(argv) {
  const dir = argv[0];
  const arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
  const report = JSON.parse(await readFile(path.join(dir, 'model-report.json'), 'utf8'));
  const trusted = journeyTrusted(await readFile(path.join(HERE, 'look/models.md'), 'utf8').catch(() => ''));
  const run = runInfo(process.env, arg('--site') ?? NIGHTLY.site);
  const groups = weeklyGroups(report, { trusted, link: run.site });
  const skipped = report.skipped ?? null;
  // This run's pin results, and the pins that got worse than the previous weekly (--previous WEEKLY_JSON).
  const score = await readFile(path.join(dir, 'score.json'), 'utf8').then(JSON.parse).catch(() => null);
  const pinRows = (score?.pins ?? []).map(({ id, kind, status, result, shot, shotResult }) => ({ id, kind, status, result, ...(shot ? { shot, shotResult } : {}) }));
  const previousFile = arg('--previous');
  const previous = previousFile ? JSON.parse(await readFile(previousFile, 'utf8')) : null;
  const worse = worsePins(previous?.summary?.pins?.rows ?? previous?.pins?.rows ?? previous?.pins ?? [], pinRows);
  const out = arg('--out') ?? path.join(dir, 'weekly.json');
  await writeFile(out, JSON.stringify({ version: 1, made: new Date().toISOString(), run, summary: { failed: [], model: { calls: report.stats?.calls ?? null, tokens: report.stats ? (report.stats.input ?? 0) + (report.stats.output ?? 0) : null, cost: report.stats?.cost ?? null, skipped }, traceWrongHeld: trusted ? 0 : (report.traceWrong ?? []).length, pins: { rows: pinRows, worse } }, groups }, null, 1) + '\n');
  console.log(`weekly: ${groups.length} confirmed model fault(s)${trusted ? '' : `; ${(report.traceWrong ?? []).length} trace-wrong held back (journey questions not trusted)`}${skipped ? `; model step skipped: ${skipped}` : ''}; ${worsePinsLine(worse, { judged: pinRows.length })}; wrote ${out}`);
  return 0;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).then((c) => { process.exitCode = c; }).catch((e) => { console.error(e.stack ?? e); process.exitCode = 2; });
