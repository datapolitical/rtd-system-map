import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { compareToSource } from '../qa/evaluation/compare.mjs';
import { evidenceProblem } from '../qa/round/verdict.mjs';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'round-compare-'));
await fs.mkdir(path.join(root, 'js'), { recursive: true });
await fs.writeFile(path.join(root, 'js/a.js'), 'same');

test('served data with no copy in the source root is used and flagged', async () => {
  const r = await compareToSource('data/stations.geojson', Buffer.from('x'), root);
  assert.equal(r.comparedToSource, false);
  assert.equal(r.bytes, 1);
});

test('a file the source root has is still compared', async () => {
  assert.equal((await compareToSource('js/a.js', Buffer.from('same'), root)).comparedToSource, true);
  await assert.rejects(compareToSource('js/a.js', Buffer.from('other'), root), /differ from --source-root/);
});

test('a missing code file is still an error', async () => {
  await assert.rejects(compareToSource('js/missing.js', Buffer.from('x'), root), { code: 'ENOENT' });
});

test('a runner error or zero captures is a problem; a good run is not', () => {
  assert.match(evidenceProblem({ errors: [{ kind: 'runner', message: 'boom\nstack' }], captures: [1] }), /collector error: boom/);
  assert.match(evidenceProblem({ errors: [], captures: [] }), /0 captures/);
  assert.match(evidenceProblem(undefined), /0 captures/);
  assert.equal(evidenceProblem({ errors: [{ kind: 'page' }], captures: [{}] }), null);
});
