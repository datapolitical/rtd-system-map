import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

// The repo is public. An OpenCode key (prefix oc_sk_) in any committed file is
// a leak. Tests use a fake value like oc_sk_TESTONLY0000000000, built from
// pieces so this file holds no key-shaped text of its own.
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_BYTES = 3 * 1024 * 1024;
const KEY = /oc_sk_[A-Za-z0-9_]{8,}/;

const tracked = () =>
  execFileSync('git', ['ls-files', '-z'], { cwd: root, maxBuffer: 64 * 1024 * 1024 })
    .toString('utf8')
    .split('\0')
    .filter((f) => f && !f.startsWith('node_modules/'));

test('the key finder flags key-shaped text and passes short or unrelated text', () => {
  assert.ok(KEY.test(['oc', 'sk', 'TESTONLY0000000000'].join('_')));
  assert.ok(!KEY.test(['oc', 'sk', 'short'].join('_')));
  assert.ok(!KEY.test('the oc_sk_ prefix'));
});

test('no committed file holds an OpenCode key', () => {
  const problems = [];
  for (const file of tracked()) {
    let size;
    try { size = statSync(join(root, file)).size; } catch { continue; }
    if (size > MAX_BYTES) continue;
    // latin1 so binary files are searched too; only the file name is reported.
    if (KEY.test(readFileSync(join(root, file)).toString('latin1'))) problems.push(file);
  }
  assert.deepEqual(problems, [], 'A key-shaped value is committed in: ' + problems.join(', '));
});
