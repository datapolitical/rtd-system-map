import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

// `npm test` is `node --test`, which discovers test files by name everywhere in
// the repo, not only under test/. A hand-run script named like a test is
// executed by it: qa/pinch-union-test.mjs launched browsers and hung the suite
// (#888). Outside test/, a file the runner will pick up must be a real test.
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const JS = /\.(cjs|mjs|js)$/;

// Node's default patterns: **/*.test.*, **/*-test.*, **/*_test.*, **/test-*.*,
// **/test.* and every JS file under a test/ directory.
const discovered = (file) => {
  if (!JS.test(file)) return false;
  if (/(^|\/)test\//.test(file)) return true;
  const base = file.slice(file.lastIndexOf('/') + 1);
  return /^(test|test-.+|[^/]*[._-]test)\.(cjs|mjs|js)$/.test(base);
};

const importsNodeTest = (text) => /(?:from\s+|require\()\s*['"]node:test['"]/.test(text);

const tracked = () =>
  execFileSync('git', ['ls-files', '-z'], { cwd: root, maxBuffer: 64 * 1024 * 1024 })
    .toString('utf8')
    .split('\0')
    .filter((f) => f && !f.startsWith('node_modules/'));

test('the discovery matcher follows node --test default patterns', () => {
  for (const file of ['qa/pinch-union-test.mjs', 'qa/screen/nightly.test.mjs', 'status/sources.test.mjs', 'tools/test-thing.mjs', 'tools/x_test.js', 'tools/test.js', 'qa/test/helper.mjs']) {
    assert.equal(discovered(file), true, file);
  }
  for (const file of ['qa/pinch-union.mjs', 'qa/screen/nightly.mjs', 'test-data/x.mjs', 'tools/contest.mjs', 'tools/test.css']) {
    assert.equal(discovered(file), false, file);
  }
});

test('every file node --test picks up outside test/ is a real node:test suite', () => {
  const strays = tracked().filter((f) => discovered(f) && !/(^|\/)test\//.test(f) && !importsNodeTest(readFileSync(join(root, f), 'utf8')));
  assert.deepEqual(strays, [], 'node --test will run these hand-run scripts: ' + strays.join(', '));
});
