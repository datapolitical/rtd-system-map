import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

test('publishing requires a readable Live route index alongside the route directory', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'publish-live-index-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'public/data'), { recursive: true });
  await mkdir(path.join(root, 'node_modules/maplibre-gl'), { recursive: true });
  // Run the actual entry point with a temporary public/ tree. Preserve only the
  // entry symlink: its imports resolve to the real modules and dependencies.
  await symlink(path.join(ROOT, 'scripts'), path.join(root, 'scripts'), 'dir');
  await symlink(path.join(ROOT, 'public/js'), path.join(root, 'public/js'), 'dir');
  await symlink(path.join(ROOT, 'live'), path.join(root, 'live'), 'dir');
  await copyFile(path.join(ROOT, 'public/index.html'), path.join(root, 'public/index.html'));
  await copyFile(path.join(ROOT, 'node_modules/maplibre-gl/package.json'), path.join(root, 'node_modules/maplibre-gl/package.json'));
  const run = () => {
    const result = spawnSync(process.execPath, ['--preserve-symlinks-main', path.join(root, 'scripts/publish-check.mjs')], {
      encoding: 'utf8', timeout: 20_000,
    });
    assert.ifError(result.error);
    // Other required data is deliberately absent: assert the index's diagnostic
    // specifically, rather than treating any unsuccessful publish as proof.
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /public\/data\/directory\.json is missing or unreadable/);
    return result.stderr;
  };
  const missing = run();
  assert.match(missing, /public\/data\/live-groups\.json is missing or unreadable/);
  assert.match(missing, /run `npm run build:data`, then `npm run deploy`/);

  const index = path.join(root, 'public/data/live-groups.json');
  await writeFile(index, '{');
  assert.match(run(), /public\/data\/live-groups\.json is missing or unreadable/);

  await writeFile(index, '{}');
  assert.doesNotMatch(run(), /public\/data\/live-groups\.json is missing or unreadable/);
});
