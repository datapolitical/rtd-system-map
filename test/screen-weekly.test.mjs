// The weekly start (qa/screen/weekly-start.sh): config, the pinned reasoning level, the usage guard, the units.
// No model, no browser, no network: a fake codex prints its arguments; the guard is tested on shapes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { mkdtemp, writeFile, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { CONFIG } from '../qa/screen/config.mjs';
import { codexCommand, engineCommand } from '../qa/screen/look/model.mjs';
import { codexWeeklyPercent, guardDecision } from '../qa/screen/usage-guard.mjs';

const S = (f) => readFileSync(new URL(`../qa/screen/${f}`, import.meta.url), 'utf8');

test('config: Opus 5.5 is the only premium name (the fallback), with a pinned Codex reasoning level kept; look.model is a free model', () => {
  assert.equal(CONFIG.look.model, 'opencode/deepseek-v4.1-flash-free');
  assert.deepEqual(CONFIG.look.premium, ['claude-opus-5-5']);
  assert.equal(CONFIG.look.effort, 'xhigh');
});

test('codexCommand passes the pinned reasoning level, and omits it when none is set', async () => {
  const d = await mkdtemp(join(tmpdir(), 'cx-'));
  await writeFile(`${d}/fakecodex`, '#!/bin/sh\ncat >/dev/null\nargs=$(printf "%s|" "$@" | tr -d \'"\')\nprintf \'{"type":"item.completed","item":{"type":"agent_message","text":"%s"}}\\n\' "$args"\n');
  await chmod(`${d}/fakecodex`, 0o755);
  const a = await codexCommand({ bin: `${d}/fakecodex`, cwd: d })({ model: 'gpt-6.3-astra', prompt: 'p', images: [] });
  assert.ok(a.text.includes('-c|model_reasoning_effort=xhigh|'), a.text);
  assert.ok(a.text.startsWith('exec|-m|gpt-6.3-astra|-c|'));
  const b = await codexCommand({ bin: `${d}/fakecodex`, cwd: d, effort: null })({ model: 'gpt-6.3-astra', prompt: 'p', images: [] });
  assert.ok(!b.text.includes('model_reasoning_effort'));
});

test('engineCommand refuses every premium name but the configured one', async () => {
  const cmd = engineCommand({ engines: { claude: async () => ({ text: '{}', usage: {} }), codex: async () => ({ text: '{}', usage: {} }) } });
  await cmd({ model: 'claude-opus-5-5' });
  for (const m of ['gpt-6.3-astra', 'gpt-6.2-astra', 'opencode/gpt-6.3-astra', 'claude-opus-4']) await assert.rejects(cmd({ model: m }), /refusing premium/);
});

test('usage guard: reads the codex weekly window, skips at 90 and over, runs when unknown', () => {
  const snap = (w) => ({ updated: 'x', providers: [{ id: 'claude', windows: [{ kind: 'weekly', usedPercent: 99 }] }, { id: 'codex', windows: [{ kind: 'session', usedPercent: 95 }, { kind: 'weekly', usedPercent: w }] }] });
  assert.equal(codexWeeklyPercent(snap(42)), 42);
  assert.equal(guardDecision(codexWeeklyPercent(snap(89))), 'run');
  assert.equal(guardDecision(codexWeeklyPercent(snap(90))), 'skip');
  assert.equal(codexWeeklyPercent({ providers: [{ id: 'claude', windows: [] }] }), null);
  assert.equal(codexWeeklyPercent(null), null);
  assert.equal(guardDecision(null), 'run');
});

test('usage guard CLI: unset variables, or an unreachable URL, mean run (exit 0)', () => {
  const run = (env) => execFileSync('node', ['qa/screen/usage-guard.mjs'], { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
  assert.equal(run({}), '');
  assert.equal(run({ RTD_USAGE_URL: 'http://127.0.0.1:9/nothing' }), '');
});

test('weekly start: submits the weekly brief on the free route mac-job picks, with no session, guards first, and keeps no addresses', () => {
  const s = S('weekly-start.sh'), after = S('weekly-after.sh');
  assert.ok(s.indexOf('usage-guard.mjs') < s.indexOf('git pull'), 'the guard runs before anything is started');
  assert.match(s, /branch="mac\/screen-weekly-\$day"/);
  assert.match(s, /--brief-file qa\/screen\/weekly-job\.md --session none/);
  assert.match(s, /--engine opencode 2>&1/);
  assert.doesNotMatch(s, /--model/);
  assert.match(after, /archive "refs\/heads\/\$branch" weekly-results/);
  assert.match(after, /findings-list\.mjs" --weekly/);
  for (const f of ['weekly-start.sh', 'weekly-after.sh', 'usage-guard.mjs', 'systemd/rtd-screen-weekly.service', 'systemd/rtd-screen-weekly.timer']) {
    assert.ok(!/\d+\.\d+\.\d+\.\d+|\.ts\.net|https?:\/\//.test(S(f)), `${f} holds an address`);
  }
  assert.ok(existsSync(new URL('../qa/screen/weekly-job.md', import.meta.url)));
});

test('weekly units: Sunday 03:10 Denver, persistent, a timeout longer than the job plus waiting', () => {
  const t = S('systemd/rtd-screen-weekly.timer'), u = S('systemd/rtd-screen-weekly.service');
  assert.match(t, /OnCalendar=Sun \*-\*-\* 03:10:00 America\/Denver/);
  assert.match(t, /Persistent=true/);
  assert.match(u, /ExecStart=.*qa\/screen\/weekly-start\.sh/);
  const mins = Number(u.match(/TimeoutStartSec=(\d+)min/)[1]);
  assert.ok(mins >= 90 + 15, `${mins} min`);
});
