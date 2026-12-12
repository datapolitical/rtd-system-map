// scripts/qa-heavy.sh runs its command, passes the exit code through, and takes turns on a lock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const SCRIPT = path.resolve('scripts/qa-heavy.sh');
const lock = path.join(mkdtempSync(path.join(tmpdir(), 'qa-heavy-')), 'lock');
const env = { ...process.env, RTD_QA_LOCK: lock, RTD_QA_NO_SCOPE: '1' }; // no systemd on a Mac

test('runs the command and passes its output and exit code through', () => {
  const ok = spawnSync(SCRIPT, ['node', '-e', 'console.log("hi")'], { env, encoding: 'utf8' });
  assert.equal(ok.status, 0);
  assert.equal(ok.stdout.trim(), 'hi');
  const bad = spawnSync(SCRIPT, ['node', '-e', 'process.exit(3)'], { env });
  assert.equal(bad.status, 3);
});

test('refuses to run with no command', () => {
  assert.equal(spawnSync(SCRIPT, [], { env }).status, 64);
});

test('a second script waits for the first, then both finish', { skip: spawnSync('sh', ['-c', 'command -v flock']).status !== 0 }, async () => {
  const first = spawn(SCRIPT, ['node', '-e', 'setTimeout(()=>{},800)'], { env, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 300));
  const t0 = Date.now();
  const second = spawnSync(SCRIPT, ['node', '-e', '0'], { env, encoding: 'utf8' });
  assert.equal(second.status, 0);
  assert.match(second.stderr, /waiting/);
  assert.ok(Date.now() - t0 >= 300, 'second run should have waited for the first');
  await new Promise((r) => first.on('exit', r));
});
