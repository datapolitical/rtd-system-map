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
import { askOrNull } from '../qa/screen/look/weekly.mjs';
import { judgeCommand } from '../qa/screen/look/judge.mjs';
import { driftPlan, driftAlert, driftRow } from '../qa/screen/look/drift.mjs';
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
