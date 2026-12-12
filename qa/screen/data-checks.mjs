// The no-browser checks, together: truth (RTD's feed against the data), colour (distance between lines),
// shape, relations and steady. One command, one findings list, one summary, scored against known faults.
//
//   node qa/screen/data-checks.mjs [--out DIR] [--only truth,colour] [--against baseline] [--update-baseline]
//
// Families run one at a time, each in its own process, so peak memory is the largest family's (colour, about
// 1 GB). A family that crashes or throws is "failed" in the summary and the others still run. Writes under
// --out (default qa/.scratch/screen/data): findings.json, summary.json, score.json, plants.json, report.md,
// and changes.json with --against. Exit 0 whatever the map's faults; 2 if a family failed; 1 if a data pin
// was missed or a fault was raised where a pin says "not here" (the checker has broken).
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { diffBaseline, faultKeys, normalise, reportMarkdown, scoreDataPins, summarise } from './lib/data-score.mjs';
import { citeDecision } from './decision-kinds.mjs';
import { FAMILIES, PLANT_FAMILY, ROOT } from './lib/data-families.mjs';

const SELF = fileURLToPath(import.meta.url);
export const PINS_FILE = path.join(path.dirname(SELF), 'pins-data.json');
export const BASELINE_FILE = path.join(path.dirname(SELF), 'baseline-data.json');
const TIMEOUT_MS = 25 * 60_000;

/** Run one family in a child process; resolves { raw, peakRssMB } or throws with the reason. */
export function runInChild(id, { timeout = TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    const file = path.join(tmpdir(), `data-checks-${process.pid}-${id}.json`);
    const child = spawn(process.execPath, [SELF, '--worker', id, '--result', file], { cwd: ROOT, stdio: ['ignore', 'inherit', 'pipe'] });
    let err = '';
    child.stderr.on('data', (b) => { err += b; process.stderr.write(b); });
    const timer = setTimeout(() => child.kill('SIGKILL'), timeout);
    child.on('close', async (code, signal) => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error(`${id} ${signal ? `killed by ${signal}` : `exited ${code}`}: ${err.trim().split('\n').slice(-2).join(' / ').slice(0, 300)}`));
      try { resolve(JSON.parse(await readFile(file, 'utf8'))); } catch (e) { reject(new Error(`${id} left no result: ${e.message}`)); }
    });
  });
}

/**
 * Run families one after another. A family is { id, run: async () => ({ raw, peakRssMB? }) }. One that throws is reported
 * failed and the rest still run. Returns { findings, families } (families: id -> { status, seconds, peakRssMB, error? }).
 */
export async function runFamilies(families, { log = () => {} } = {}) {
  const findings = [], report = {};
  for (const fam of families) {
    const t0 = Date.now();
    try {
      const r = await fam.run();
      const list = normalise(fam.id, r.raw);
      findings.push(...list);
      report[fam.id] = { status: 'ok', seconds: Math.round((Date.now() - t0) / 100) / 10, peakRssMB: r.peakRssMB ?? null, findings: list.length };
    } catch (e) {
      report[fam.id] = { status: 'failed', seconds: Math.round((Date.now() - t0) / 100) / 10, peakRssMB: null, findings: 0, error: String(e.message ?? e).slice(0, 400) };
    }
    log(`${fam.id}: ${report[fam.id].status}, ${report[fam.id].seconds} s${report[fam.id].error ? `, ${report[fam.id].error}` : ''}`);
  }
  return { findings, families: report };
}

const readJson = async (f) => JSON.parse(await readFile(f, 'utf8'));
const arg = (a, n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : null; };

async function worker(a) {
  const id = arg(a, '--worker');
  const { RUNNERS, plantRun } = await import('./lib/data-families.mjs');
  const raw = id === PLANT_FAMILY ? await plantRun() : await RUNNERS[id]();
  await writeFile(arg(a, '--result'), JSON.stringify({ raw, peakRssMB: Math.round(process.resourceUsage().maxRSS / 1024) }));
}

export async function main(a) {
  const t0 = Date.now();
  const outDir = path.resolve(arg(a, '--out') ?? path.join(ROOT, 'qa/.scratch/screen/data'));
  const only = arg(a, '--only')?.split(',').filter(Boolean) ?? FAMILIES;
  const bad = only.filter((f) => !FAMILIES.includes(f));
  if (bad.length) { console.error(`unknown family: ${bad.join(', ')} (known: ${FAMILIES.join(', ')})`); return 64; }
  await mkdir(outDir, { recursive: true });
  const log = (s) => console.error(`[data-checks] ${s}`);
  const pinFile = arg(a, '--pins') ?? PINS_FILE;
  const pins = (await readJson(pinFile)).pins;

  const { findings, families } = await runFamilies(only.map((id) => ({ id, run: () => runInChild(id) })), { log });
  // The planted faults: run only when a pin names them. They are never counted as map faults.
  let plants = {};
  if (pins.some((p) => p.plant)) {
    const { findings: _, families: pf } = await runFamilies([{ id: PLANT_FAMILY, run: async () => { const r = await runInChild(PLANT_FAMILY); plants = r.raw; return { raw: [], peakRssMB: r.peakRssMB }; } }], { log });
    families[PLANT_FAMILY] = pf[PLANT_FAMILY];
  }
  const ran = new Set([...only, ...(families[PLANT_FAMILY] ? [PLANT_FAMILY] : [])]);
  const failed = Object.entries(families).filter(([, r]) => r.status !== 'ok').map(([id]) => id);
  const score = scoreDataPins({ pins, findings, plants, ran, failed });
  const summary = { version: 1, made: new Date().toISOString(), seconds: Math.round((Date.now() - t0) / 100) / 10, ...summarise(findings, families), pins: score.summary };

  let changes = null;
  const baselineFile = arg(a, '--baseline-file') ?? BASELINE_FILE;
  if (arg(a, '--against') === 'baseline') {
    if (!existsSync(baselineFile)) { console.error(`no baseline at ${baselineFile}; run with --update-baseline`); return 64; }
    changes = diffBaseline({ findings, baseline: await readJson(baselineFile), ran, failed });
    await writeFile(path.join(outDir, 'changes.json'), JSON.stringify(changes, null, 1));
  }
  for (const f of findings) citeDecision(f);
  const report = reportMarkdown({ summary, pins: score, changes, seconds: summary.seconds });
  await writeFile(path.join(outDir, 'findings.json'), JSON.stringify({ version: 1, made: summary.made, summary, findings }, null, 1));
  await writeFile(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 1));
  await writeFile(path.join(outDir, 'score.json'), JSON.stringify(score, null, 1));
  await writeFile(path.join(outDir, 'plants.json'), JSON.stringify(plants));
  await writeFile(path.join(outDir, 'report.md'), report);
  if (a.includes('--update-baseline')) {
    if (failed.length || only.length !== FAMILIES.length) { console.error('not updating the baseline: it needs every family to have run and none to have failed'); return 2; }
    await writeFile(baselineFile, JSON.stringify({ version: 1, note: 'Keys of the faults the no-browser checks find on the data of the day (notes left out). Rewritten by data-checks.mjs --update-baseline.', made: summary.made, count: faultKeys(findings).length, keys: faultKeys(findings) }, null, 1) + '\n');
    log(`baseline written: ${faultKeys(findings).length} faults`);
  }
  console.log(report);
  log(`done in ${summary.seconds} s; output in ${outDir}`);
  return failed.length ? 2 : score.summary.ok ? 0 : 1;
}

if (process.argv[1] === SELF) {
  const a = process.argv.slice(2);
  if (a.includes('--worker')) {
    worker(a).catch((e) => { console.error(e.stack ?? e); process.exit(1); });
  } else {
    main(a).then((c) => { process.exitCode = c; }).catch((e) => { console.error(e); process.exitCode = 2; });
  }
}
