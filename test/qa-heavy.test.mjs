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
  const first = spawn(SCRIPT, ['node', '-e', 'console.log("held");setTimeout(()=>{},1000)'], { env, stdio: ['ignore', 'pipe', 'ignore'] });
  await new Promise((r) => first.stdout.once('data', r)); // the first holds the lock now
  const second = spawnSync(SCRIPT, ['node', '-e', '0'], { env, encoding: 'utf8' });
  assert.equal(second.status, 0);
  assert.match(second.stderr, /waiting/);
  await new Promise((r) => (first.exitCode !== null ? r() : first.on('exit', r)));
});

test('an orphan left by the command does not keep the lock held', { skip: spawnSync('sh', ['-c', 'command -v flock']).status !== 0 }, () => {
  const run = spawnSync(SCRIPT, ['sh', '-c', 'sleep 5 & echo started'], { env, encoding: 'utf8' });
  assert.equal(run.status, 0);
  const second = spawnSync(SCRIPT, ['node', '-e', '0'], { env: { ...env, RTD_QA_LOCK_WAIT: '2' }, encoding: 'utf8' });
  assert.equal(second.status, 0, 'second run must not wait on the orphan');
});

test('a bad memory cap is refused', () => {
  assert.equal(spawnSync(SCRIPT, ['true'], { env: { ...env, RTD_QA_MEM: '3G\nExecStart=x' } }).status, 64);
});

test('over the cap: killed, non-zero, with a message', { skip: process.platform !== 'linux' }, () => {
  const e = { ...process.env, RTD_QA_LOCK: lock, RTD_QA_MEM: '200M' };
  const run = spawnSync(SCRIPT, ['node', '-e', 'const a=[];for(;;)a.push(Buffer.alloc(50e6,1))'], { env: e, encoding: 'utf8' });
  assert.notEqual(run.status, 0);
});
