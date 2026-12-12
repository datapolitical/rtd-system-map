// Screen checks that need no browser, run together: one command, one findings
// list, one summary, scored against known faults (pins-data.json) and compared
// with a baseline of today's faults (baseline-data.json).
//
//   node qa/screen/data-checks.mjs [--out DIR] [--against baseline] [--update-baseline]
//                                  [--family truth,colour,shape,relations,steady]
//                                  [--strict] [--pins FILE] [--baseline FILE]
//   npm run check:screen:data
//
// Families run one child process at a time, so peak memory is that of the
// largest family alone (relations/shape, each holding one drawing at a time;
// the per-family peak is in summary.json). A family that throws is reported
// as failed and the others still run. Exit 0 (report first) unless --strict:
// nonzero only when a family failed or a real pin was missed (the checker
// has broken), never because the map has faults.
//
// The colour family is run as a child of this file (--family colour): its
// detector (detect/colour-close.mjs) prints a table only, so the child calls
// its allTables() and writes the findings.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const FAMILIES = ['truth', 'colour', 'shape', 'relations', 'steady'];
// Where each family reads its input from, for the CI job's changed-input choice.
export const FAMILY_INPUTS = { truth: 'feed + public/data', colour: 'public/data + style', shape: 'public/data + feed shapes', relations: 'public/data + feed shapes', steady: 'public/data + style + lettering plan + feed' };

const arg = (name) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : null; };
const truthy = (name) => process.argv.includes(name);
export const findingKey = (f) => f.key ?? `${f.kind}|${f.drawing ?? '-'}|${f.target ?? ''}`;

// --- pins -------------------------------------------------------------------
const norm = (s) => String(s ?? '').toLowerCase();
function placeOf(f) {
  if (f.view && Number.isFinite(f.view.lat)) return [f.view.lat, f.view.lon];
  if (Array.isArray(f.evidence?.at)) return [f.evidence.at[1], f.evidence.at[0]];
  const m = String(f.target ?? '').match(/^(-?\d+\.\d+),\s*(-?\d+\.\d+)$/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}
const kmBetween = ([a, b], [c, d]) => { const dx = (b - d) * 111.32 * Math.cos((((a + c) / 2) * Math.PI) / 180), dy = (a - c) * 110.54; return Math.hypot(dx, dy); };

/** Does one finding match a pin? kind always; drawing, theme, sub, severity, text and place when the pin names them. */
export function pinMatches(pin, f) {
  if (f.kind !== pin.kind) return false;
  if (pin.drawing != null && String(f.drawing ?? '') !== String(pin.drawing)) return false;
  if (pin.theme && f.theme !== pin.theme) return false;
  if (pin.sub && (f.sub ?? f.level) !== pin.sub) return false;
  if (pin.severity && f.severity !== pin.severity) return false;
  if (pin.targetContains) {
    const hay = norm(`${f.target ?? ''} ${f.text ?? ''}`);
    if (!pin.targetContains.every((t) => hay.includes(norm(t)))) return false;
  }
  if (pin.at) {
    const p = placeOf(f);
    if (!p || kmBetween(p, pin.at) > (pin.withinKm ?? 1)) return false;
  }
  return true;
}

/** Score data pins against findings: found, missed, and "raised where a pin says not here" (false alarms). Planted pins count only with includePlanted. */
export function scoreDataPins({ pins, findings, includePlanted = false }) {
  const rows = pins.filter((p) => includePlanted || p.scope !== 'planted').map((pin) => {
    const hits = findings.filter((f) => pinMatches(pin, f));
    const result = pin.expect === 'absent' ? (hits.length ? 'false alarm' : 'clean') : (hits.length ? 'found' : 'missed');
    return { id: pin.id, kind: pin.kind, drawing: pin.drawing ?? null, expect: pin.expect ?? 'found', result, hits: hits.map(findingKey), source: pin.source ?? null };
  });
  return {
    rows,
    summary: {
      judged: rows.length,
      found: rows.filter((r) => r.result === 'found').length,
      clean: rows.filter((r) => r.result === 'clean').length,
      missed: rows.filter((r) => r.result === 'missed').length,
      falseAlarms: rows.filter((r) => r.result === 'false alarm').length,
      missedIds: rows.filter((r) => r.result === 'missed' || r.result === 'false alarm').map((r) => r.id),
    },
  };
}

// --- baseline -----------------------------------------------------------------
export const faultKeys = (findings) => [...new Set(findings.filter((f) => f.severity === 'fault').map(findingKey))].sort();
/** Fault keys new and gone against a baseline (a list of keys). Notes never enter either side. */
export function diffBaseline(findings, baselineKeys) {
  const now = new Set(faultKeys(findings)), then = new Set(baselineKeys ?? []);
  return { new: [...now].filter((k) => !then.has(k)).sort(), gone: [...then].filter((k) => !now.has(k)).sort(), still: [...now].filter((k) => then.has(k)).sort() };
}

// --- running one family as a child ---------------------------------------------
function runChild(script, args, { cwd = ROOT } = {}) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const child = spawn(process.execPath, [script, ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let peakKB = 0, out = '', err = '';
    const sample = () => {
      try {
        const rss = Number(childProcessExec('ps', ['-o', 'rss=', '-p', String(child.pid)], { encoding: 'utf8' }).trim());
        if (Number.isFinite(rss)) peakKB = Math.max(peakKB, rss);
      } catch { /* ps unavailable: peak stays 0 */ }
    };
    const timer = setInterval(sample, 250);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { clearInterval(timer); resolve({ status: 'failed', seconds: (Date.now() - t0) / 1000, peakRssMB: Math.round(peakKB / 1024), error: String(e.message ?? e), out, err }); });
    child.on('close', (code) => {
      clearInterval(timer); sample();
      resolve({ status: code === 0 ? 'ok' : 'failed', code, seconds: Math.round((Date.now() - t0) / 100) / 10, peakRssMB: Math.round(peakKB / 1024), out, err });
    });
  });
}
// ps sampling without a static import cycle risk: use node:child_process directly.
import { execFileSync as childProcessExec } from 'node:child_process';

const FAMILY_RUN = {
  truth: (dir) => ['qa/screen/truth.mjs', ['--out', path.join(dir, 'findings.json')]],
  colour: (dir) => ['qa/screen/data-checks.mjs', ['--family', 'colour', '--out-file', path.join(dir, 'findings.json')]],
  shape: (dir) => ['qa/screen/shape.mjs', ['--out', dir, '--no-pictures']],
  relations: (dir) => ['qa/screen/relations.mjs', ['--out', dir]],
  steady: (dir) => ['qa/screen/steady.mjs', ['--out', dir]],
};
async function readFamilyFindings(family, dir) {
  const file = path.join(dir, 'findings.json');
  const doc = JSON.parse(await readFile(file, 'utf8'));
  const list = Array.isArray(doc) ? doc : doc.findings;
  if (!Array.isArray(list)) throw new Error(`${family}: ${file} holds no findings list`);
  return list;
}

/** Normalise one family's findings into the suite shape, tagged with the family. Severity is the family's own, from its config. */
export function normalise(family, findings) {
  return findings.map((f) => ({
    ...f,
    family,
    drawing: f.drawing == null ? null : String(f.drawing),
    theme: f.theme ?? null,
    severity: f.severity === 'fault' ? 'fault' : 'note',
    key: findingKey(f),
  }));
}

export function summarise(findings, families) {
  const by = (fn) => { const o = {}; for (const f of findings) { const k = fn(f); o[String(k)] = (o[String(k)] ?? 0) + 1; } return o; };
  return {
    total: findings.length,
    faults: findings.filter((f) => f.severity === 'fault').length,
    notes: findings.filter((f) => f.severity !== 'fault').length,
    byFamily: by((f) => f.family),
    byKind: by((f) => f.kind),
    byDrawing: by((f) => f.drawing ?? '-'),
    bySeverity: by((f) => f.severity),
    byKindDrawing: by((f) => `${f.kind}|${f.drawing ?? '-'}`),
    families,
  };
}

export function summaryMarkdown({ summary, pins, diff, runMs }) {
  const lines = [
    '# Screen data checks', '',
    `${summary.total} findings (${summary.faults} faults, ${summary.notes} notes) in ${runMs} s. One child process at a time; peak memory is the largest family's (see table).`, '',
    `Data pins: ${pins.summary.found + pins.summary.clean}/${pins.summary.judged} as expected (found ${pins.summary.found}, clean ${pins.summary.clean}, missed ${pins.summary.missed}, raised where a pin says not here: ${pins.summary.falseAlarms}${pins.summary.missedIds.length ? ` — ${pins.summary.missedIds.join(', ')}` : ''}).`, '',
    '| family | status | findings | seconds | peak MB |', '|---|---|---:|---:|---:|',
    ...Object.entries(summary.families).map(([n, f]) => `| ${n} | ${f.status}${f.error ? `: ${String(f.error).split('\n')[0].slice(0, 120)}` : ''} | ${f.findings ?? 0} | ${f.seconds ?? ''} | ${f.peakRssMB ?? ''} |`),
  ];
  if (diff) lines.push('', `Against the baseline: ${diff.new.length} new faults, ${diff.gone.length} gone.`, '', diff.new.length ? `New:\n\n${diff.new.map((k) => `- ${k}`).join('\n')}` : 'New faults: none.', '', diff.gone.length ? `Gone:\n\n${diff.gone.map((k) => `- ${k}`).join('\n')}` : 'Gone faults: none.');
  return `${lines.join('\n')}\n`;
}

// --- colour child ----------------------------------------------------------------
async function colourChild(outFile) {
  const { allTables } = await import('./detect/colour-close.mjs');
  const tables = await allTables({});
  const findings = tables.flatMap((t) => t.findings);
  await mkdir(path.dirname(outFile), { recursive: true });
  await writeFile(outFile, JSON.stringify(findings, null, 1));
  console.log(`${findings.length} colour-close findings`);
}

export async function runDataChecks({ outDir, families = FAMILIES, pinsFile, baselineFile, against = false, updateBaseline = false, strict = false, includePlanted = false, log = console.log }) {
  const t0 = Date.now();
  await mkdir(outDir, { recursive: true });
  const findings = [], famInfo = {};
  for (const family of families) {
    const dir = path.join(outDir, family);
    await mkdir(dir, { recursive: true });
    if (!FAMILY_RUN[family]) {
      famInfo[family] = { status: 'failed', seconds: 0, peakRssMB: 0, findings: 0, error: `unknown family ${family}` };
      log(`data-checks: ${family} failed (unknown family)`);
      continue;
    }
    const [script, args] = FAMILY_RUN[family](dir);
    log(`data-checks: ${family} ...`);
    const r = await runChild(script, args);
    let list = [];
    if (r.status === 'ok') {
      try { list = normalise(family, await readFamilyFindings(family, dir)); }
      catch (e) { r.status = 'failed'; r.error = String(e.message ?? e); }
    }
    famInfo[family] = { status: r.status, seconds: r.seconds, peakRssMB: r.peakRssMB, findings: list.length, ...(r.error ? { error: r.error } : {}), ...(r.status !== 'ok' && !r.error ? { error: (r.err || r.out || `exit ${r.code}`).split('\n').filter(Boolean).slice(-3).join(' ').slice(0, 500) } : {}) };
    findings.push(...list);
    log(`data-checks: ${family} ${famInfo[family].status}, ${list.length} findings, ${r.seconds} s, peak ${r.peakRssMB} MB`);
  }
  findings.sort((a, b) => a.key.localeCompare(b.key));
  const summary = summarise(findings, famInfo);
  const pins = existsSync(pinsFile) ? scoreDataPins({ pins: JSON.parse(await readFile(pinsFile, 'utf8')), findings, includePlanted }) : null;
  let diff = null;
  if (updateBaseline) {
    await writeFile(baselineFile, `${JSON.stringify({ made: new Date().toISOString(), keys: faultKeys(findings) }, null, 1)}\n`);
    log(`data-checks: baseline rewritten (${faultKeys(findings).length} fault keys)`);
  }
  if (against) {
    let keys = [];
    if (existsSync(baselineFile)) { const b = JSON.parse(await readFile(baselineFile, 'utf8')); keys = Array.isArray(b) ? b : b.keys; }
    diff = diffBaseline(findings, keys);
  }
  const runMs = Math.round((Date.now() - t0) / 100) / 10;
  const doc = { version: 1, made: new Date().toISOString(), seconds: runMs, summary, pins, diff, findings };
  await writeFile(path.join(outDir, 'findings.json'), JSON.stringify(doc, null, 1));
  await writeFile(path.join(outDir, 'summary.json'), JSON.stringify(doc, null, 1));
  await writeFile(path.join(outDir, 'summary.md'), summaryMarkdown({ summary, pins: pins ?? { summary: { found: 0, clean: 0, judged: 0, missed: 0, falseAlarms: 0, missedIds: [] } }, diff, runMs }));
  const failed = Object.values(famInfo).filter((f) => f.status !== 'ok').length;
  log(`data-checks: ${summary.total} findings (${summary.faults} faults), ${failed} family failure(s), pins ${pins ? `${pins.summary.found + pins.summary.clean}/${pins.summary.judged}` : 'none'} in ${runMs} s`);
  if (diff) log(`data-checks: ${diff.new.length} new, ${diff.gone.length} gone against baseline`);
  return { ...doc, failedFamilies: failed, exitStrict: strict && (failed > 0 || (pins && pins.summary.missedIds.length > 0)) };
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain && truthy('--family')) {
  await colourChild(arg('--out-file') ?? path.join(ROOT, 'qa/.scratch/screen/data/colour/findings.json'));
} else if (isMain) {
  const outDir = path.resolve(arg('--out') ?? path.join(ROOT, 'qa/.scratch/screen/data'));
  const res = await runDataChecks({
    outDir,
    families: arg('--family') ? arg('--family').split(/[\s,]+/).filter((f) => FAMILIES.includes(f)) : FAMILIES,
    pinsFile: path.resolve(arg('--pins') ?? path.join(HERE, 'pins-data.json')),
    baselineFile: path.resolve(arg('--baseline') ?? path.join(HERE, 'baseline-data.json')),
    against: truthy('--against'),
    updateBaseline: truthy('--update-baseline'),
    strict: truthy('--strict') || truthy('--against'),
  });
  if (res.exitStrict) process.exitCode = 1;
}
