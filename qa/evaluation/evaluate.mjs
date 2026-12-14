#!/usr/bin/env node
// One command, one verdict (issue #600): runs the checks this repo already
// has and reconciles their results into DESIGN.md's rubric ("Design review
// rubric"): the Accurate/Legible/Smooth gates and the ten rows, each pass,
// fail or unmeasured, with its worst example and a link to its evidence.
//
//   npm run evaluate -- --url http://127.0.0.1:8788   # browser tier
//   npm run evaluate -- --cheap                      # no browser
//   npm run evaluate -- --cheap --only tests,sheet-audit
//   npm run evaluate -- --url URL --with drawn-checks,accuracy
//
// It writes <out>/evaluate.json and <out>/evaluate.md (default
// qa/.scratch/evaluation/verdict) and exits nonzero on a failed gate or a
// missed data pin. It never invents a 0-3 score: rows without a complete
// check or a review card stay unmeasured, and an unmeasured gate or row
// prevents an overall pass.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildReport, GATES, ROWS, SOURCES, applicableSources } from './rubric.mjs';
import { auditData, isGating } from './build-audit.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '../..');

const arg = (name, fallback = null) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : fallback;
};
const flag = (name) => process.argv.includes(`--${name}`);
const list = (name) => (arg(name) ?? '').split(',').map((s) => s.trim()).filter(Boolean);

const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');
const rel = (file, from) => path.relative(from, path.resolve(file)).split(path.sep).join('/');
const readJson = async (file) => JSON.parse(await fsp.readFile(file, 'utf8'));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

/** Run a command, streaming it, keeping its last 64 KB for the verdict, and logging it all to `log`. */
export async function runCommand(command, args, { cwd = ROOT, log, env = {}, timeoutMs = 0 } = {}) {
  if (log) await fsp.mkdir(path.dirname(log), { recursive: true });
  const stream = log ? fs.createWriteStream(log) : null;
  const started = Date.now();
  return new Promise((resolve) => {
    let tail = '';
    const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    const take = (b) => {
      process.stdout.write(b);
      stream?.write(b);
      tail = (tail + b.toString()).slice(-64 * 1024);
    };
    child.stdout.on('data', take);
    child.stderr.on('data', (b) => { process.stderr.write(b); stream?.write(b); tail = (tail + b.toString()).slice(-64 * 1024); });
    const timer = timeoutMs ? setTimeout(() => child.kill('SIGKILL'), timeoutMs) : null;
    child.on('error', (error) => {
      if (timer) clearTimeout(timer);
      stream?.end();
      resolve({ code: 127, signal: null, seconds: (Date.now() - started) / 1000, tail: `${tail}\n${error.message}`, error: error.message });
    });
    child.on('close', (code, signal) => {
      if (timer) clearTimeout(timer);
      stream?.end();
      resolve({ code: code ?? 1, signal, seconds: (Date.now() - started) / 1000, tail });
    });
  });
}

/** The pass/fail/total counts from a node:test summary, in either reporter's wording. */
export function testCounts(tail) {
  const num = (name) => Number(new RegExp(`^(?:ℹ|#) ${name} (\\d+)$`, 'm').exec(tail)?.[1] ?? NaN);
  const pass = num('pass'), fail = num('fail'), total = num('tests');
  return Number.isFinite(pass) || Number.isFinite(fail) ? { pass, fail, total } : null;
}

const worstLines = (text, matcher, limit = 3) => text.split('\n').filter((l) => matcher.test(l)).slice(0, limit).map((l) => l.trim());

// Heavy checks go through the repo's one-at-a-time wrapper where it exists
// (scripts/qa-heavy.sh: a shared lock and a memory cap), exactly as their npm
// scripts do.
const heavyCmd = (args) => (process.platform !== 'win32' && fs.existsSync(path.join(ROOT, 'scripts/qa-heavy.sh'))
  ? ['bash', [path.join(ROOT, 'scripts/qa-heavy.sh'), process.execPath, ...args]]
  : [process.execPath, args]);

/** Every check the verdict can run. Each returns { verdict, worst, detail?, link? }. */
export const RUNNERS = {
  async tests(ctx) {
    const log = path.join(ctx.out, 'tests.log');
    const r = await runCommand(npm, ['test'], { log, timeoutMs: ctx.timeoutMs });
    const counts = testCounts(r.tail);
    return { verdict: r.code === 0 ? 'pass' : 'fail', worst: r.code === 0 ? (counts ? `${counts.pass} pass, ${counts.fail} fail` : 'npm test passed') : `npm test exited ${r.code}`, detail: { code: r.code, counts }, link: rel(log, ctx.out) };
  },

  async 'sheet-audit'(ctx) {
    const out = path.join(ctx.out, 'sheet-audit');
    await fsp.mkdir(out, { recursive: true });
    const audit = auditData({ dataRoot: ctx.dataRoot });
    await fsp.writeFile(path.join(out, 'audit.json'), `${JSON.stringify(audit, null, 2)}\n`);
    const first = audit.gating[0];
    return {
      verdict: audit.gating.length ? 'fail' : 'pass',
      worst: first ? `sheet ${first.sheet}: ${first.kind} ${first.detail}` : `${audit.sheets.length} sheets, ${audit.summary.diagnostic} diagnostic finding(s), no gating finding`,
      detail: audit.summary,
      link: 'sheet-audit/audit.json',
    };
  },

  async 'data-families'(ctx) {
    const out = path.join(ctx.out, 'data-families');
    const args = [path.join(HERE, '../screen/data-checks.mjs'), '--out', out];
    if (ctx.families) args.push('--only', ctx.families);
    const log = path.join(out, 'run.log');
    const [cmd, cmdArgs] = heavyCmd(args);
    const r = await runCommand(cmd, cmdArgs, { log, env: { RTD_DATA_DIR: ctx.dataRoot }, timeoutMs: ctx.timeoutMs });
    let score = null, summary = null;
    try { score = await readJson(path.join(out, 'score.json')); summary = await readJson(path.join(out, 'summary.json')); } catch { /* the exit code and log carry it */ }
    const bad = score?.rows?.filter((row) => !['found', 'clean'].includes(row.result)) ?? [];
    const partial = Boolean(score?.summary?.notRun);
    const verdict = r.code !== 0 ? 'fail' : partial ? 'unmeasured' : 'pass';
    return {
      verdict,
      worst: bad.length ? `${bad[0].id}: ${bad[0].result}`
        : summary?.failed?.length ? `family failed: ${summary.failed.join(', ')}`
          : r.code !== 0 ? `data checks exited ${r.code}`
            : partial ? `${score.summary.found} pins found, ${score.summary.clean} clean, ${score.summary.notRun} not run (only ${ctx.families ?? 'some'} families asked)`
              : `${score.summary.found} pins found, ${score.summary.clean} clean; ${summary.fault} faults, ${summary.note} notes`,
      detail: { code: r.code, pins: score?.summary ?? null, families: summary?.families ?? null },
      link: 'data-families/score.json',
    };
  },

  async recall(ctx) {
    const out = path.join(ctx.out, 'recall');
    const log = path.join(out, 'run.log');
    const recallArgs = [path.join(ROOT, 'qa/recall/recall.mjs'), ...(ctx.recallFixtures ? ['--fixtures', ctx.recallFixtures] : [])];
    const [cmd, cmdArgs] = heavyCmd(recallArgs);
    const r = await runCommand(cmd, cmdArgs, { log, timeoutMs: ctx.timeoutMs });
    await fsp.mkdir(out, { recursive: true });
    for (const name of ['coverage.json', 'coverage.md', 'recall.json']) {
      await fsp.copyFile(path.join(ROOT, 'qa/recall/out', name), path.join(out, name)).catch(() => {});
    }
    const worse = worstLines(r.tail, /^\s+\S.*(->|no longer scored)/, 8);
    const compared = /nothing worse than baseline|better than baseline/.test(r.tail);
    const notCompared = /not compared|no baseline/.test(r.tail);
    // A run limited to some fixtures makes the baseline's other fixtures "no longer
    // scored": that is the scope talking, not a regression, so it is unmeasured.
    const ranFixtures = new Set((ctx.recallFixtures ?? '').split(',').filter(Boolean));
    const onlyOmitted = ranFixtures.size > 0 && worse.length > 0
      && worse.every((line) => /no longer scored$/.test(line) && !ranFixtures.has(line.split(/\s+/)[1]));
    const verdict = r.code !== 0 ? (onlyOmitted ? 'unmeasured' : 'fail') : compared ? 'pass' : 'unmeasured';
    return {
      verdict,
      worst: r.code !== 0 ? (onlyOmitted ? `partial run (${[...ranFixtures].join(', ')}); the baseline also names other fixtures` : (worse[0] ?? `recall exited ${r.code}`))
        : compared ? 'nothing worse than baseline.json' : notCompared ? 'baseline not compared (seed/per differ or no baseline)' : 'recall finished without a baseline comparison',
      detail: { code: r.code, compared, onlyOmitted },
      link: 'recall/coverage.json',
    };
  },

  async evidence(ctx) {
    const out = path.join(ctx.out, 'evidence');
    const log = path.join(out, 'run.log');
    const args = [path.join(HERE, 'run.mjs'), '--url', ctx.url, '--out', out];
    if (ctx.seed != null) args.push('--seed', String(ctx.seed));
    if (ctx.sourceRoot) args.push('--source-root', ctx.sourceRoot);
    const [cmd, cmdArgs] = heavyCmd(args);
    const r = await runCommand(cmd, cmdArgs, { log, timeoutMs: ctx.timeoutMs });
    let report = null;
    try { report = await readJson(path.join(out, 'report.json')); } catch { /* no report: the run itself failed */ }
    if (!report) return { verdict: 'fail', worst: `evidence run left no report (exit ${r.code})`, detail: { code: r.code }, link: 'evidence/run.log' };
    const gating = report.audits.flatMap((a) => a.findings.filter((f) => isGating(f.kind)).map((f) => ({ sheet: a.sheet, ...f })));
    const errors = report.errors ?? [];
    const first = errors[0] ?? gating[0];
    return {
      verdict: errors.length || gating.length || !report.captures.length ? 'fail' : 'pass',
      worst: first ? (first.message ?? `sheet ${first.sheet}: ${first.kind} ${first.detail}`)
        : !report.captures.length ? 'no capture was made' : `${report.captures.length} captures, ${report.findingCount} diagnostic finding(s)`,
      detail: { code: r.code, captures: report.captures.length, findings: report.findingCount, errors: errors.length, gating: gating.length, acceptance: report.acceptance },
      link: 'evidence/report.json',
    };
  },

  async a11y(ctx) {
    const out = path.join(ctx.out, 'a11y');
    const log = path.join(out, 'run.log');
    const r = await runCommand(process.execPath, [path.join(ROOT, 'qa/a11y.mjs'), `${ctx.url.replace(/\/$/, '')}/`, out], { log, timeoutMs: ctx.timeoutMs });
    let results = null;
    try { results = await readJson(path.join(out, 'results.json')); } catch { /* no results: the run itself failed */ }
    const failed = results?.filter((x) => !x.ok) ?? [];
    return {
      verdict: r.code === 0 && results ? 'pass' : 'fail',
      worst: failed[0] ? `${failed[0].theme}: ${failed[0].name}${failed[0].detail ? ` (${failed[0].detail})` : ''}` : results ? `${results.length} checks pass` : `a11y run left no results (exit ${r.code})`,
      detail: { code: r.code, checks: results?.length ?? 0, failed: failed.length },
      link: 'a11y/results.json',
    };
  },

  async interaction(ctx) {
    const out = path.join(ctx.out, 'interaction');
    await fsp.mkdir(out, { recursive: true });
    const file = path.join(out, 'result.json');
    const log = path.join(out, 'run.log');
    const r = await runCommand(process.execPath, [path.join(ROOT, 'qa/perf/interaction.mjs'), '--url', ctx.url, '--out', file], { log, timeoutMs: ctx.timeoutMs });
    let result = null;
    try { result = await readJson(file); } catch { /* the exit code and log carry it */ }
    const broken = result?.failures ?? [];
    return {
      verdict: r.code === 0 ? 'pass' : r.code === 2 ? 'unmeasured' : 'fail',
      worst: r.code === 0 ? 'every budget held' : broken.length ? String(broken[0]) : (result?.error ? `interaction could not run: ${result.error.split('\n')[0]}` : `interaction exited ${r.code}`),
      detail: { code: r.code, budgets: result?.budgets ?? null, failures: broken.length },
      link: 'interaction/result.json',
    };
  },

  async 'drawn-checks'(ctx) {
    const out = path.join(ctx.out, 'drawn-checks');
    const log = path.join(out, 'run.log');
    const [cmd, cmdArgs] = heavyCmd([path.join(ROOT, 'qa/checks/report.mjs'), '--out', out]);
    const r = await runCommand(cmd, cmdArgs, { log, timeoutMs: ctx.timeoutMs });
    let findings = null;
    try { findings = (await readJson(path.join(out, 'findings.json'))).findings; } catch { /* the exit code and log carry it */ }
    const first = findings?.[0];
    return {
      verdict: r.code === 0 && findings && findings.length === 0 ? 'pass' : 'fail',
      worst: first ? `${first.check}/${first.kind} z${first.zooms?.[0]} ${first.msg}` : findings ? 'no drawn-model findings' : `drawn checks left no findings file (exit ${r.code})`,
      detail: { code: r.code, findings: findings?.length ?? null },
      link: 'drawn-checks/report.html',
    };
  },

  async accuracy(ctx) {
    const out = path.join(ctx.out, 'accuracy');
    await fsp.mkdir(out, { recursive: true });
    const file = path.join(out, 'accuracy.json');
    const log = path.join(out, 'run.log');
    const [cmd, cmdArgs] = heavyCmd([path.join(ROOT, 'qa/accuracy.mjs'), '--json', file]);
    const r = await runCommand(cmd, cmdArgs, { log, env: { RTD_DATA_DIR: ctx.dataRoot }, timeoutMs: ctx.timeoutMs });
    let result = null;
    try { result = await readJson(file); } catch { /* the exit code and log carry it */ }
    const bad = result?.sheets?.flatMap((s) => [
      ...(s.wrong ?? []).map((w) => ({ sheet: s.sheet, text: `wrong street: ${w.route} on "${w.routes}" ${w.metres} m` })),
      ...[...(s.missing?.list ?? []), ...(s.off?.list ?? [])].filter((x) => x.kind === 'fault').map((x) => ({ sheet: s.sheet, text: `${x.route} ${x.kind} ${x.metres} m` })),
    ]) ?? [];
    return {
      verdict: r.code === 0 ? 'pass' : r.code === 1 && result ? 'fail' : 'unmeasured',
      worst: bad[0] ? `sheet ${bad[0].sheet}: ${bad[0].text}` : r.code === 0 ? 'no wrong-street piece or fault' : `accuracy exited ${r.code}${result ? '' : ' (no JSON; GTFS or data missing?)'}`,
      detail: { code: r.code },
      link: 'accuracy/accuracy.json',
    };
  },

  async 'cross-zoom'(ctx) {
    const out = path.join(ctx.out, 'cross-zoom');
    await fsp.mkdir(out, { recursive: true });
    const log = path.join(out, 'run.log');
    const [cmd, cmdArgs] = heavyCmd([path.join(ROOT, 'qa/cross-zoom/corridors.mjs')]);
    const r = await runCommand(cmd, cmdArgs, { log, env: { RTD_DATA_DIR: ctx.dataRoot }, timeoutMs: ctx.timeoutMs });
    return {
      verdict: r.code === 0 ? 'pass' : 'fail',
      worst: r.code === 0 ? 'no corridor mismatch' : `cross-zoom exited ${r.code}: ${worstLines(r.tail, /mismatch|wrong|fail/i, 2).join('; ') || 'see log'}`,
      detail: { code: r.code },
      link: 'cross-zoom/run.log',
    };
  },
};

function git(...args) {
  try { return execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf8' }).trim(); } catch { return null; }
}

async function walk(dir) {
  const out = [];
  for (const entry of await fsp.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walk(full));
    else if (entry.isFile()) out.push(full);
  }
  return out.sort();
}

/** A fingerprint of a data build: the files under it, hashed, in name order. */
export async function dataFingerprint(dataRoot) {
  const files = await walk(dataRoot);
  const h = crypto.createHash('sha256');
  for (const file of files) {
    h.update(`${rel(file, dataRoot)}\0`);
    h.update(await fsp.readFile(file));
    h.update('\0');
  }
  return { root: dataRoot, files: files.length, sha256: h.digest('hex') };
}

async function evaluatorFingerprint() {
  const h = crypto.createHash('sha256');
  for (const name of ['evaluate.mjs', 'rubric.mjs', 'build-audit.mjs', 'checks.mjs']) {
    h.update(`${name}\0`);
    h.update(await fsp.readFile(path.join(HERE, name)));
    h.update('\0');
  }
  return h.digest('hex');
}

/** The command's exit code: nonzero on a failed gate or a missed/raised data pin. */
export function exitCodeFor(report, results = {}) {
  const failedGate = Object.values(report.gates).some((g) => g.verdict === 'fail');
  const pins = results['data-families']?.detail?.pins;
  return failedGate || (pins && (pins.missed || pins.raised)) ? 1 : 0;
}

function markdown(report) {
  const L = [];
  L.push(`# Evaluate: ${report.overall}`, '');
  L.push(`Made ${report.made} · tier ${report.tier}${report.url ? ` · ${report.url}` : ' · no served map'}`);
  const fp = report.fingerprint;
  if (fp.source) L.push(`Build commit \`${fp.source.commit ?? 'unknown'}\`${fp.source.dirty ? ' (dirty)' : ''} · data \`${fp.data?.sha256?.slice(0, 12) ?? '?'}\` (${fp.data?.files ?? '?'} files) · evaluator \`${fp.evaluator?.slice(0, 12) ?? '?'}\``);
  if (fp.served) L.push(`Served build \`${fp.served.sha256.slice(0, 12)}\` · data built ${fp.served.dataBuilt ?? '?'}`);
  if (fp.report) L.push(`Report fingerprint \`${fp.report}\``);
  L.push('', `Next work: **${report.nextWork ?? 'none'}** (the first failed row, else the first unmeasured one; no row is scored).`, '');
  L.push('## Gates', '', '| Gate | Verdict | Worst example | Evidence |', '|---|---|---|---|');
  for (const gate of GATES) {
    const r = report.gates[gate.id];
    const ev = r.evidence.map((e) => e.link ? `[${e.title}](${e.link})` : e.title).join('; ') || '-';
    L.push(`| ${gate.id} | **${r.verdict}** | ${String(r.worst ?? '-').replace(/\|/g, '\\|')} | ${ev} |`);
  }
  L.push('', '## Rows', '', '| Row | Verdict | Worst example | Evidence |', '|---|---|---|---|');
  for (const row of ROWS) {
    const r = report.rows[row.id];
    const ev = r.evidence.map((e) => e.link ? `[${e.title}](${e.link})` : e.title).join('; ') || '-';
    L.push(`| ${row.id} | **${r.verdict}**${r.from === 'card' ? ' (card)' : ''} | ${String(r.worst ?? '-').replace(/\|/g, '\\|')} | ${ev} |`);
  }
  L.push('', '## Unmeasured', '');
  for (const u of report.unmeasured) L.push(`- ${u}`);
  L.push('', '## Scope', '');
  L.push(report.scope.note);
  L.push('', `Ran: ${report.scope.ran.join(', ') || 'nothing'}.`);
  if (report.scope.notRun.length) L.push('', `Not run: ${report.scope.notRun.join(', ')}.`);
  if (report.scope.skipped.length) L.push('', `Out of this tier: ${report.scope.skipped.map((s) => `${s.title} (${s.why})`).join('; ')}.`);
  L.push('');
  return L.join('\n');
}

const USAGE = `npm run evaluate -- [options]

  --url URL             a served map; without it (or with --cheap) only no-browser checks run
  --cheap               no browser, even if --url is given
  --only a,b            run only these checks
  --skip a,b            leave these checks out
  --with a,b            add optional checks: ${Object.entries(SOURCES).filter(([, s]) => s.tier === 'optional').map(([id]) => id).join(', ')}
  --out DIR             where evaluate.json and evaluate.md go (default qa/.scratch/evaluation/verdict)
  --data DIR            the build's data (default public/data or RTD_DATA_DIR)
  --families a,b        limit the screen data families
  --recall-fixtures a,b limit the recall fixtures
  --card FILE           a review card's row verdicts to fold in
  --seed N              sample seed for the evidence captures
  --source-root DIR     the checkout the served build came from
  --timeout MINUTES     stop a check that runs longer
`;

async function main() {
  if (flag('help') || flag('h')) { console.log(USAGE); return; }
  const started = Date.now();
  const url = arg('url') ?? process.env.CHECK_URL ?? null;
  const tier = flag('cheap') || !url ? 'cheap' : 'browser';
  const out = path.resolve(arg('out', path.join(ROOT, 'qa/.scratch/evaluation/verdict')));
  const dataRoot = path.resolve(arg('data', process.env.RTD_DATA_DIR ?? path.join(ROOT, 'public/data')));
  const only = list('only'), skip = list('skip'), withSources = [...list('with'), ...only].filter((id) => SOURCES[id]?.tier === 'optional');
  const cardFile = arg('card');
  const card = cardFile ? await readJson(path.resolve(cardFile)) : null;
  const timeoutMs = Number(arg('timeout', '0')) * 60_000;
  await fsp.mkdir(out, { recursive: true });

  const applicable = applicableSources({ tier, withSources });
  const toRun = applicable.filter((id) => (!only.length || only.includes(id)) && !skip.includes(id));
  console.log(`evaluate: ${tier} tier, ${toRun.length} check(s): ${toRun.join(', ')}`);

  const results = {};
  for (const id of toRun) {
    console.log(`\n== ${id}: ${SOURCES[id].title}`);
    const ctx = { out, url, dataRoot, seed: arg('seed'), sourceRoot: arg('source-root'), families: arg('families'), recallFixtures: arg('recall-fixtures'), timeoutMs };
    try {
      results[id] = await RUNNERS[id](ctx);
    } catch (error) {
      results[id] = { verdict: 'fail', worst: `${id} crashed: ${error.message}`, detail: { error: error.stack } };
    }
    console.log(`${id}: ${results[id].verdict}${results[id].worst ? ` - ${results[id].worst}` : ''}`);
  }

  const source = { commit: git('rev-parse', 'HEAD'), dirty: Boolean(git('status', '--porcelain', '--untracked-files=no')) };
  const data = fs.existsSync(dataRoot) ? await dataFingerprint(dataRoot) : { root: dataRoot, files: 0, sha256: null };
  const evaluator = await evaluatorFingerprint();
  // The evidence collector hashes what the server actually served, so a
  // preview build is fingerprinted by its own bytes, not only by this checkout.
  let served = null;
  try {
    const evidence = await readJson(path.join(out, 'evidence', 'report.json'));
    if (evidence.files) served = { base: evidence.base, dataBuilt: evidence.dataBuilt ?? null, sha256: sha256(JSON.stringify(evidence.files)) };
  } catch { /* no browser evidence in this run */ }
  const fingerprint = {
    source,
    data,
    served,
    evaluator,
    report: sha256(JSON.stringify({ source, data: data.sha256, served: served?.sha256 ?? null, evaluator, tier, url })),
  };
  const report = buildReport({ tier, url, results, withSources, card, fingerprint });
  report.seconds = Math.round((Date.now() - started) / 100) / 10;
  await fsp.writeFile(path.join(out, 'evaluate.json'), `${JSON.stringify(report, null, 2)}\n`);
  await fsp.writeFile(path.join(out, 'evaluate.md'), markdown(report));

  console.log(`\n${markdown(report)}`);
  const failedGate = Object.values(report.gates).some((g) => g.verdict === 'fail');
  const pins = results['data-families']?.detail?.pins;
  const missedPin = Boolean(pins && (pins.missed || pins.raised));
  console.log(`Verdict: ${report.overall}${failedGate ? ' (a gate failed)' : ''}${missedPin ? ' (a data pin was missed or raised)' : ''}. Report: ${path.join(out, 'evaluate.json')}`);
  process.exitCode = exitCodeFor(report, results);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error.stack ?? error); process.exitCode = 2; });
}
