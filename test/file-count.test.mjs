import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { DRAWINGS } from '../public/js/sheets/style.js';
import { LIMIT, sheetTiles, countPublished, ROUTES_BBOX } from '../scripts/file-count.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');

test('tile estimate grows when a drawing is served at a finer zoom', () => {
  // A bigger footprint at the same zooms cuts strictly more tiles.
  const big = [-106.5, 39.0, -104.0, 40.5];
  for (const d of DRAWINGS) {
    assert.ok(sheetTiles(d, big).count > sheetTiles(d, ROUTES_BBOX).count, `drawing ${d.id}`);
  }
});

test('the current zooms publish under the limit', async () => {
  const { total, rows } = await countPublished(ROOT);
  assert.ok(total > 0);
  assert.ok(total <= LIMIT, `${total} estimated files over the ${LIMIT} limit`);
  // The ground pack is counted exactly, from the committed index.
  assert.equal(rows.find((r) => r.dir === 'public/tiles/ground').count, 7733);
});

test('the check fails over the limit and names the largest directories', () => {
  let out = '';
  let code = 0;
  try {
    out = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'file-count.mjs'), '--limit', '1'], { cwd: ROOT, encoding: 'utf8' });
  } catch (e) { code = e.status; out = `${e.stdout ?? ''}${e.stderr ?? ''}`; }
  assert.equal(code, 1);
  assert.match(out, /would publish/);
  assert.match(out, /public\/tiles\/ground/);
  assert.match(out, /Over the 1-file limit/);
});
