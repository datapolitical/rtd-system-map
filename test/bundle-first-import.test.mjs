// #1093: importing scripts/bundle-first.mjs must be side-effect free. Its CLI
// branch rebuilds and rewrites public/js/sheets/first.js, so an import from the
// #587 check used to race that check's read of the committed bundle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUNDLE = path.join(ROOT, 'public/js/sheets/first.js');

test('importing scripts/bundle-first.mjs leaves first.js untouched (#1093)', async () => {
  const before = await stat(BUNDLE, { bigint: true });
  const beforeText = await readFile(BUNDLE, 'utf8');

  const mod = await import('../scripts/bundle-first.mjs');
  assert.equal(typeof mod.bundleFirst, 'function', 'the import still exposes bundleFirst');

  const after = await stat(BUNDLE, { bigint: true });
  const afterText = await readFile(BUNDLE, 'utf8');
  assert.equal(after.mtimeNs, before.mtimeNs, 'the import does not rewrite first.js');
  assert.equal(afterText, beforeText, 'first.js content is unchanged');
});
