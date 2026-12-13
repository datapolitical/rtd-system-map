// The queue job's key guard (.github/scripts/scan-outgoing.sh): a key must be
// found wherever it hides, and anything that stops the check must not read as
// clean. Only the fake key below is ever used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const SCRIPT = resolve('.github/scripts/scan-outgoing.sh');
// Built in two pieces so this file never holds key-shaped text itself.
const KEY = 'oc_' + 'sk_TESTONLY0000000000';
const hasGit = spawnSync('git', ['--version']).status === 0;
const opts = { skip: !hasGit && 'git is not installed' };

function git(cwd, ...args) {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

// A scratch repo with one clean commit; returns { dir, out, base }.
function scratch() {
  const dir = mkdtempSync(join(tmpdir(), 'scan-'));
  git(dir, 'init', '-q', '-b', 'main');
  writeFileSync(join(dir, 'a.txt'), 'hello\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  const out = join(dir, '..', `${dir.split('/').pop()}-out`);
  mkdirSync(out);
  return { dir, out, base: git(dir, 'rev-parse', 'HEAD') };
}
function commit(dir, msg) {
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', msg);
}
function scan({ dir, out, base }, { key = KEY, baseArg = base, outArg = out } = {}) {
  const r = spawnSync('bash', [SCRIPT, baseArg, 'HEAD', outArg], { cwd: dir, encoding: 'utf8', env: { ...process.env, KEY: key } });
  assert.ok(!r.stdout.includes(KEY) && !r.stderr.includes(KEY), 'the script printed the key');
  return r.status;
}
function done(s) { rmSync(s.dir, { recursive: true, force: true }); rmSync(s.out, { recursive: true, force: true }); }

test('clean change -> 0', opts, () => {
  const s = scratch();
  writeFileSync(join(s.dir, 'b.txt'), 'nothing here\n');
  commit(s.dir, 'clean');
  assert.equal(scan(s), 0);
  done(s);
});

test('key in a text file -> 1', opts, () => {
  const s = scratch();
  writeFileSync(join(s.dir, 'b.txt'), `x ${KEY} y\n`);
  commit(s.dir, 'leak');
  assert.equal(scan(s), 1);
  done(s);
});

test('key-shaped text is found even with no exact key set', opts, () => {
  const s = scratch();
  writeFileSync(join(s.dir, 'b.txt'), 'oc_' + 'sk_ABCDEFGH12345\n');
  commit(s.dir, 'leak');
  assert.equal(scan(s, { key: '' }), 1);
  done(s);
});

test('key in a binary file -> 1', opts, () => {
  const s = scratch();
  writeFileSync(join(s.dir, 'b.bin'), Buffer.concat([Buffer.from([0, 1, 2, 0xff, 0]), Buffer.from(KEY), Buffer.from([0, 0xfe])]));
  commit(s.dir, 'binary');
  assert.equal(scan(s), 1);
  done(s);
});

test('key only in a merge resolution -> 1', opts, () => {
  const s = scratch();
  git(s.dir, 'checkout', '-q', '-b', 'side');
  writeFileSync(join(s.dir, 'side.txt'), 'side\n');
  commit(s.dir, 'side');
  git(s.dir, 'checkout', '-q', 'main');
  writeFileSync(join(s.dir, 'main.txt'), 'main\n');
  commit(s.dir, 'main');
  // A clean merge stopped before its commit; the key goes in only as the merge's own change.
  git(s.dir, 'merge', '-q', '--no-ff', '--no-commit', 'side');
  writeFileSync(join(s.dir, 'merged.txt'), `resolved ${KEY}\n`);
  git(s.dir, 'add', '-A');
  git(s.dir, 'commit', '-q', '-m', 'merge side');
  assert.equal(git(s.dir, 'rev-list', '--parents', '-n1', 'HEAD').split(' ').length, 3, 'HEAD is a merge');
  assert.equal(scan(s), 1);
  done(s);
});

test('key added and then deleted -> 1', opts, () => {
  const s = scratch();
  writeFileSync(join(s.dir, 'b.txt'), `${KEY}\n`);
  commit(s.dir, 'add');
  git(s.dir, 'rm', '-q', 'b.txt');
  commit(s.dir, 'remove');
  assert.equal(scan(s), 1);
  done(s);
});

test('key only in a file name, undone later -> 1', opts, () => {
  const s = scratch();
  mkdirSync(join(s.dir, `d-${KEY}`));
  writeFileSync(join(s.dir, `d-${KEY}`, 'f.txt'), 'clean\n');
  commit(s.dir, 'name');
  git(s.dir, 'rm', '-q', '-r', `d-${KEY}`);
  commit(s.dir, 'remove');
  assert.equal(scan(s), 1);
  done(s);
});

test('key in a commit message -> 1', opts, () => {
  const s = scratch();
  writeFileSync(join(s.dir, 'b.txt'), 'ok\n');
  commit(s.dir, `message with ${KEY}`);
  assert.equal(scan(s), 1);
  done(s);
});

test('key in OUTDIR -> 1', opts, () => {
  const s = scratch();
  writeFileSync(join(s.out, 'stream.jsonl'), `{"t":"${KEY}"}\n`);
  assert.equal(scan(s), 1);
  done(s);
});

test('an unreadable OUTDIR file -> 2', { skip: (!hasGit && 'git is not installed') || (process.getuid?.() === 0 && 'root reads everything') }, () => {
  const s = scratch();
  const f = join(s.out, 'locked.log');
  writeFileSync(f, 'fine\n');
  chmodSync(f, 0);
  try { assert.equal(scan(s), 2); } finally { chmodSync(f, 0o600); done(s); }
});

test('empty BASE -> 2', opts, () => {
  const s = scratch();
  assert.equal(scan(s, { baseArg: '' }), 2);
  done(s);
});

test('unknown BASE, missing OUTDIR -> 2', opts, () => {
  const s = scratch();
  assert.equal(scan(s, { baseArg: 'deadbeef'.repeat(5) }), 2);
  assert.equal(scan(s, { outArg: join(s.out, 'nope') }), 2);
  done(s);
});
