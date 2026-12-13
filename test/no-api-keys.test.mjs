import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

// The repo is public. An OpenCode key (prefix oc_sk_) in any committed file is
// a leak. Tests use a made-up value, built from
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

// Only .github/workflows/deploy.yml may use the `production` environment and
// its Cloudflare secrets (docs/upkeep.md). Any other workflow mentioning them
// would put the deploy credentials within reach of steps that should never
// hold them, so fail here rather than find out from a leak.
const DEPLOY_ONLY = ['environment: production', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'];
const deployOnlyProblems = (name, text) =>
  name === 'deploy.yml' ? [] : DEPLOY_ONLY.filter((s) => text.includes(s)).map((s) => `${name}: ${s}`);

test('the deploy-only finder flags the production environment and Cloudflare secrets outside deploy.yml', () => {
  assert.deepEqual(deployOnlyProblems('job.yml', 'environment: production'), ['job.yml: environment: production']);
  assert.deepEqual(deployOnlyProblems('agent.yml', 'x: ${{ secrets.CLOUDFLARE_API_TOKEN }}'), ['agent.yml: CLOUDFLARE_API_TOKEN']);
  assert.deepEqual(deployOnlyProblems('deploy.yml', 'environment: production CLOUDFLARE_API_TOKEN'), []);
  assert.deepEqual(deployOnlyProblems('test.yml', 'contents: read'), []);
});

test('no workflow other than deploy.yml mentions the production environment or its secrets', () => {
  const dir = join(root, '.github', 'workflows');
  const problems = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.yml') && !name.endsWith('.yaml')) continue;
    problems.push(...deployOnlyProblems(name, readFileSync(join(dir, name), 'utf8')));
  }
  assert.deepEqual(problems, [], 'Only deploy.yml may mention these; found in: ' + problems.join(', '));
});
