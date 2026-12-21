// Stage 4e: the free weekly model is trusted only as far as it is measured. Retry of an unreadable second look, the OpenCode
// rules (PWD, -free only), the judge's rules, the weekly drift check and its floors. No model, no browser, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, writeFile, chmod, readFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { makeModel, opencodeCommand, engineOf } from '../qa/screen/look/model.mjs';
import { askOrNull, runWeeklyOptional, weeklyLine } from '../qa/screen/look/weekly.mjs';
import { judgeCommand } from '../qa/screen/look/judge.mjs';
import { driftPlan, driftAlert, driftRow } from '../qa/screen/look/drift.mjs';
import { worsePins, worsePinsLine } from '../qa/screen/lib/pin-weeks.mjs';
import { CONFIG } from '../qa/screen/config.mjs';

const png = async (dir) => { const b = Buffer.alloc(32); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b); b.writeUInt32BE(10, 16); b.writeUInt32BE(10, 20); const f = join(dir, 'p.png'); await writeFile(f, b); return f; };
const fake = (replies) => { let n = 0; const command = async () => ({ text: replies[Math.min(n++, replies.length - 1)], usage: {} }); command.calls = () => n; return command; };
const GOOD = '{"items":[{"n":1,"answer":"x"}]}';
const SCHEMA = { type: 'object', required: ['answer'], properties: { answer: { type: 'string' } } };

test('second look: an unreadable answer is retried once with a reminder, and counted', async () => {
  const d = await mkdtemp(join(tmpdir(), 'ember-')), f = await png(d);
  const command = fake(['no json here', 'still words', GOOD]);
  const m = makeModel({ command, cacheDir: join(d, 'c') });
  const count = { asked: 0, retried: 0, unparsed: 0 };
  const got = await askOrNull(m, { model: 'opencode-go/x-free', items: [{ images: [f], text: 'q' }], itemSchema: SCHEMA, intro: 'intro', tag: 't' }, count);
  assert.deepEqual(got, [{ answer: 'x' }]);
  assert.deepEqual(count, { asked: 1, retried: 1, unparsed: 0 });
  assert.equal(m.stats.parseFailures, 2);
  assert.equal(command.calls(), 3);
});

test('second look: unreadable after the retry is no answer at all, never agreement', async () => {
  const d = await mkdtemp(join(tmpdir(), 'ember-')), f = await png(d);
  const command = fake(['words']);
  const m = makeModel({ command, cacheDir: join(d, 'c') });
  const count = { asked: 0, retried: 0, unparsed: 0 };
  const got = await askOrNull(m, { model: 'opencode-go/x-free', items: [{ images: [f], text: 'q' }], itemSchema: SCHEMA, intro: 'intro', tag: 't' }, count);
  assert.equal(got, null);
  assert.deepEqual(count, { asked: 1, retried: 1, unparsed: 1 });
  assert.equal(m.stats.parseFailures, 4);
});

test('second look: a cap or command error is not swallowed as a parse failure', async () => {
  const d = await mkdtemp(join(tmpdir(), 'ember-')), f = await png(d);
  const m = makeModel({ command: async () => { throw new Error('boom'); }, cacheDir: join(d, 'c') });
  await assert.rejects(askOrNull(m, { model: 'opencode-go/x-free', items: [{ images: [f], text: 'q' }], itemSchema: SCHEMA, intro: 'i', tag: 't' }, { asked: 0, retried: 0, unparsed: 0 }), /boom/);
});

test('opencodeCommand: refuses a model whose name does not end in -free, before spawning anything', async () => {
  const cmd = opencodeCommand({ bin: 'definitely-not-a-binary-xyz' });
  for (const m of ['opencode-go/qwen3.8-max', 'opencode-go/deepseek-v4', 'opencode/free-ish', 'opencode-go/muse-ember-1.1']) await assert.rejects(cmd({ model: m, prompt: 'p', images: [] }), /refusing OpenCode model/);
});

test('opencodeCommand: the child runs with PWD set to its scratch folder', async () => {
  const d = await mkdtemp(join(tmpdir(), 'ember-'));
  const bin = join(d, 'fakeopencode');
  await writeFile(bin, '#!/usr/bin/env node\nprocess.stdout.write(JSON.stringify({ type: "text", part: { text: String(process.env.PWD) } }) + "\\n");\n');
  await chmod(bin, 0o755);
  const scratch = await mkdtemp(join(tmpdir(), 'ember-scratch-'));
  const r = await opencodeCommand({ bin, cwd: scratch })({ model: 'opencode-go/muse-ember-1.1-free', prompt: 'p', images: [] });
  assert.equal(r.text, scratch);
  assert.notEqual(process.env.PWD, scratch);
});

test('judge: the same rules as every model step; naming a model on the command line allows nothing', async () => {
  const cmd = judgeCommand({ claude: async () => ({ text: '{}', usage: {} }) });
  for (const m of ['gpt-6.2-astra', 'gpt-6.3-astra', 'claude-opus-4', 'opencode/gpt-6.3-astra']) await assert.rejects(cmd({ model: m }), /refusing premium/);
  for (const m of ['opencode-go/qwen3.8-max', 'opencode-go/deepseek-v4']) await assert.rejects(cmd({ model: m, prompt: 'p', images: [] }), /refusing OpenCode model/);
  for (const m of CONFIG.look.premium) assert.ok(await cmd({ model: m }));
});

test('drift check: runs on a free look.model, skips a premium one', () => {
  assert.deepEqual(driftPlan({ model: 'opencode-go/muse-ember-1.1-free', premium: ['claude-opus-5-5'] }), { run: true, model: 'opencode-go/muse-ember-1.1-free' });
  const p = driftPlan({ model: 'claude-opus-5-5', premium: ['claude-opus-5-5'] });
  assert.equal(p.run, false); assert.match(p.reason, /premium/);
  assert.equal(driftPlan({ model: 'claude-opus-5-5', premium: [] }).run, false);
  assert.equal(driftPlan({ model: 'gpt-6.3-astra', premium: [] }).run, false);
  assert.equal(driftPlan().run, !CONFIG.look.premium.includes(CONFIG.look.model));
});

test('drift floors: 34 of 40 right and 17 of 20 caught, from config; one line only below either', () => {
  assert.deepEqual(CONFIG.look.drift, { minRight: 34, minCaught: 17 });
  const row = (right, caught) => driftRow('2026-12-13', 'opencode-go/muse-ember-1.1-free', { n: 40, right, wrong: 40 - right, cannotTell: 0, caught, rejected: right - caught });
  assert.equal(driftAlert(row(37, 19)), null);
  assert.equal(driftAlert(row(34, 17)), null);
  const a = driftAlert(row(33, 19)); assert.match(a, /33 of 40 right \(floor 34\)/); assert.match(a, /look\.premium lists the fallback \(claude-opus-5-5\)/); assert.doesNotMatch(a, /caught/);
  assert.match(driftAlert(row(36, 16)), /16 of 20 real faults caught \(floor 17\)/);
  assert.match(driftAlert(row(30, 10)), /right.*and.*caught/s);
});

test('weekly-after.sh: appends one history line per run, messages only below a floor, skipped run adds nothing', async () => {
  const d = await mkdtemp(join(tmpdir(), 'ember-after-'));
  const work = join(d, 'w'); await mkdir(join(work, 'weekly-results'), { recursive: true });
  await writeFile(join(work, 'weekly-results/weekly.json'), JSON.stringify({ version: 1, run: {}, summary: {}, groups: [] }));
  const sh = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { cwd, stdio: 'pipe' }).toString();
  sh(work, 'init', '-q', '-b', 'mac/x');
  const results = join(d, 'results.git'); sh(d, 'init', '-q', '--bare', results);
  const run = async (drift) => {
    await writeFile(join(work, 'weekly-results/drift.json'), JSON.stringify(drift));
    sh(work, 'add', '-A'); sh(work, 'commit', '-q', '-m', 'w'); sh(work, 'push', '-q', '-f', results, 'mac/x:refs/heads/mac/x');
    const out = execFileSync('bash', ['qa/screen/weekly-after.sh', 'mac/x'], { env: { ...process.env, HOME: d, RTD_MAC_RESULTS: results, RTD_NO_MESSAGE: '1' }, stdio: 'pipe' }).toString();
    return out;
  };
  const ok = { date: '2026-12-13', model: 'm-free', n: 40, right: 37, wrong: 3, cannotTell: 0, caught: 19, rejected: 18 };
  assert.doesNotMatch(await run(ok), /drift check/);
  assert.match(await run({ ...ok, right: 30, wrong: 10, caught: 15, rejected: 15 }), /weekly drift check.*30 of 40 right \(floor 34\) and 15 of 20/s);
  assert.deepEqual(await run({ date: '2026-12-20', skipped: 'premium' }), '0 new, 0 gone, 0 standing\n');
  const hist = (await readFile(join(d, 'rtd-screen/judge-history.jsonl'), 'utf8')).trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(hist.length, 2);
  assert.deepEqual(Object.keys(hist[0]).sort(), ['caught', 'cannotTell', 'date', 'model', 'n', 'rejected', 'right', 'wrong'].sort());
});

test('weekly job: a claude-* look.model runs the model step with the token file, never printed; the drift check stays skipped for it', () => {
  const job = readFileSync(new URL('../qa/screen/weekly-job.md', import.meta.url), 'utf8');
  assert.match(job, /claude-\*/); assert.match(job, /LOOK_CLAUDE_TOKEN_FILE="\$HOME\/\.claude-oauth-token"/);
  assert.match(job, /never print/i);
  assert.ok(!/oauth-token[^\n]*\bcat\b/.test(job));
  assert.equal(engineOf('claude-opus-5-5'), 'claude');
  assert.equal(driftPlan({ model: 'claude-opus-5-5', premium: CONFIG.look.premium }).run, false);
});

test('weekly.mjs command line: the stations file path points at public/data from qa/screen/look', () => {
  const src = readFileSync(new URL('../qa/screen/look/weekly.mjs', import.meta.url), 'utf8');
  const rel = src.match(/new URL\('([^']*stations\.geojson)'/)[1];
  assert.equal(rel, '../../../public/data/stations.geojson');
});

// A run folder with one view: the weekly step's critique reads its rider.png.
async function weeklyRun() {
  const d = await mkdtemp(join(tmpdir(), 'ember-run-'));
  await mkdir(join(d, 'dark', 'v1'), { recursive: true });
  await writeFile(join(d, 'dark/v1/record.json'), JSON.stringify({ id: 'v1', theme: 'dark', drawing: 0, size: { dpr: 3 } }));
  await writeFile(join(d, 'dark/v1/rider.png'), await readFile(await png(join(d, 'dark/v1'))));
  return d;
}

test('weekly model step is optional: a command that cannot start is a skipped report, not a failed run', async () => {
  const d = await weeklyRun();
  const command = async () => { throw Object.assign(new Error('spawn opencode ENOENT'), { code: 'ENOENT' }); };
  const rep = await runWeeklyOptional(d, { stations: [], command, logPrefix: join(d, 'scratch') });
  assert.match(rep.skipped, /spawn opencode ENOENT/);
  assert.deepEqual(rep.traceWrong, []);
  assert.equal(rep.stats, null);
  const saved = JSON.parse(await readFile(join(d, 'model-report.json'), 'utf8'));
  assert.match(saved.skipped, /spawn opencode ENOENT/);
  assert.equal(saved.critique, null);
});

test('weekly model step: a command that works returns its report, with no skip', async () => {
  const d = await weeklyRun();
  const command = async () => ({ text: JSON.stringify({ works: [], doesNotWork: [], biggestFixes: [] }), usage: { input: 3, output: 2, cost: 0 } });
  const rep = await runWeeklyOptional(d, { stations: [], command, logPrefix: join(d, 'scratch') });
  assert.equal(rep.skipped, undefined);
  assert.deepEqual(rep.critique.biggestFixes, []);
  assert.equal(rep.stats.calls, 1);
  assert.equal(JSON.parse(await readFile(join(d, 'model-report.json'), 'utf8')).skipped, undefined);
});

test('weekly line: the same shape for a run and a skip', () => {
  assert.equal(weeklyLine({ skipped: 'spawn opencode ENOENT' }), 'weekly model step skipped: spawn opencode ENOENT');
  assert.equal(weeklyLine({ stats: { calls: 2, input: 10, output: 5, cost: 0 }, seconds: 3, traceWrong: [{}, {}] }), 'weekly model step: 2 calls, 15 tokens, cost 0, 3s; trace-wrong 2');
});

test('weekly groups: a skipped model report still makes a weekly file, carrying the reason', async () => {
  const d = await mkdtemp(join(tmpdir(), 'ember-groups-'));
  await writeFile(join(d, 'model-report.json'), JSON.stringify({ model: 'm-free', skipped: 'spawn opencode ENOENT', critique: null, trace: [], traceWrong: [], secondLook: {}, stats: null, seconds: 0 }));
  const out = execFileSync('node', ['qa/screen/weekly-groups.mjs', d, '--out', join(d, 'weekly.json')], { encoding: 'utf8' });
  assert.match(out, /model step skipped: spawn opencode ENOENT/);
  const w = JSON.parse(await readFile(join(d, 'weekly.json'), 'utf8'));
  assert.equal(w.groups.length, 0);
  assert.equal(w.summary.model.skipped, 'spawn opencode ENOENT');
});

test('run.mjs uses the optional weekly step and prints its line, so a missing model cannot fail the run', () => {
  const src = readFileSync(new URL('../qa/screen/run.mjs', import.meta.url), 'utf8');
  assert.match(src, /runWeeklyOptional\(/);
  assert.match(src, /weeklyLine\(rep\)/);
  assert.doesNotMatch(src, /rep\.stats\.calls/);
});


// Two fixture weeklies: the previous run's pin rows and this run's.
const previousPinRows = [
  { id: 'p01', kind: 'names-uneven', status: 'fault', result: 'found' },
  { id: 'p02', kind: 'line-gap', status: 'fault', result: 'missed' },
  { id: 'p03', kind: 'names-uneven', status: 'fault', result: 'found (partly)' },
  { id: 'p04', kind: 'colour-close', status: 'not-a-fault', result: 'clean' },
  { id: 'p05', kind: 'line-wobble', status: 'fault', result: 'not this stage' },
];
const currentPinRows = [
  { id: 'p01', kind: 'names-uneven', status: 'fault', result: 'missed' },
  { id: 'p02', kind: 'line-gap', status: 'fault', result: 'found' },
  { id: 'p03', kind: 'names-uneven', status: 'fault', result: 'found (partly)' },
  { id: 'p04', kind: 'colour-close', status: 'not-a-fault', result: 'false alarm' },
  { id: 'p05', kind: 'line-wobble', status: 'fault', result: 'no record' },
  { id: 'p06', kind: 'line-gap', status: 'fault', result: 'missed' },
];

test('weekly pins: only pins that got worse are listed, with their before and after', () => {
  const worse = worsePins(previousPinRows, currentPinRows);
  assert.deepEqual(worse.map((p) => p.id), ['p01', 'p04']);
  assert.deepEqual(worse[0], { id: 'p01', kind: 'names-uneven', was: 'found', now: 'missed' });
  assert.equal(worsePins(previousPinRows, previousPinRows).length, 0, 'the same week is not worse');
  assert.equal(worsePins(previousPinRows, []).length, 0, 'no pins now is not a regression');
  assert.match(worsePinsLine(worse, { judged: currentPinRows.length }), /pins \(6 judged\): 2 got worse.*p01 found -> missed; p04 clean -> false alarm/);
  assert.match(worsePinsLine([], { judged: 6 }), /none got worse/);
});

test('weekly groups: two fixture weeklies put the pin that got worse in the weekly report', async () => {
  const d = await mkdtemp(join(tmpdir(), 'ember-pins-'));
  await writeFile(join(d, 'model-report.json'), JSON.stringify({ model: 'm-free', skipped: 'no model runner', critique: null, trace: [], traceWrong: [], secondLook: {}, stats: null, seconds: 0 }));
  await writeFile(join(d, 'score.json'), JSON.stringify({ pins: currentPinRows }));
  const previous = join(d, 'previous-weekly.json');
  await writeFile(previous, JSON.stringify({ version: 1, summary: { pins: { rows: previousPinRows } }, groups: [] }));
  const out = execFileSync('node', ['qa/screen/weekly-groups.mjs', d, '--out', join(d, 'weekly.json'), '--previous', previous], { encoding: 'utf8' });
  assert.match(out, /2 got worse/);
  const w = JSON.parse(await readFile(join(d, 'weekly.json'), 'utf8'));
  assert.deepEqual(w.summary.pins.worse.map((p) => p.id), ['p01', 'p04']);
  assert.equal(w.summary.pins.rows.length, currentPinRows.length);
});
