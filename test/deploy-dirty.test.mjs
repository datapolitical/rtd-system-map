// #1045: a clean CI checkout built with `npm run build:data` deployed with
// dirty:true because the build rewrites tracked generated files. deploy.mjs
// ignores only plain worktree edits to those files; everything else is dirty.
// Importing bundle-first.mjs (scripts/publish-check.mjs does) must not write
// public/js/sheets/first.js before the check reads it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BUILD_GENERATED, uncommittedChanges } from '../scripts/deploy.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIRST = path.join(ROOT, 'public/js/sheets/first.js');

const GENERATED = [
  'live/src/tiles.json',
  'public/icons/apple-touch-icon.png',
  'public/icons/favicon-32.png',
  'public/icons/icon-192.png',
  'public/icons/icon-512.png',
  'public/icons/icon-maskable-512.png',
  'public/index.html',
  'public/manifest.webmanifest',
  'public/og.png',
  'public/share/card-sheet.pdf',
  'public/share/card.pdf',
  'public/share/map-card-light.png',
  'public/share/map-slide-dark.png',
  'public/share/slide.pdf',
];

test('BUILD_GENERATED pins the tracked files the build rewrites', () => {
  assert.deepEqual(BUILD_GENERATED, GENERATED);
});

async function repoWithGenerated() {
  const root = await mkdtemp(path.join(tmpdir(), 'deploy-dirty-'));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...a], { cwd: root, encoding: 'utf8' });
  git('init', '-q');
  for (const p of BUILD_GENERATED) {
    await mkdir(path.dirname(path.join(root, p)), { recursive: true });
    await writeFile(path.join(root, p), `base ${p}\n`);
  }
  await writeFile(path.join(root, 'README.md'), 'readme\n');
  git('add', '.');
  git('commit', '-q', '-m', 'base');
  return { root, git };
}

test('a clean checkout has no uncommitted changes', async () => {
  const { root } = await repoWithGenerated();
  try {
    assert.deepEqual(uncommittedChanges(root), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('plain worktree edits to build-generated files are not dirty', async () => {
  const { root, git } = await repoWithGenerated();
  try {
    for (const p of BUILD_GENERATED) await writeFile(path.join(root, p), `built ${p}\n`);
    assert.match(git('status', '--porcelain'), /^ M /m);
    assert.deepEqual(uncommittedChanges(root), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('edits to other files still count as dirty and name the path', async () => {
  const { root } = await repoWithGenerated();
  try {
    await writeFile(path.join(root, 'README.md'), 'edited\n');
    const changes = uncommittedChanges(root);
    assert.equal(changes.length, 1);
    assert.match(changes[0], /README\.md$/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('deleting, staging or renaming a generated file, or an untracked file, is dirty', async () => {
  const { root, git } = await repoWithGenerated();
  try {
    const generated = 'public/index.html';

    await rm(path.join(root, generated));
    let changes = uncommittedChanges(root);
    assert.equal(changes.length, 1);
    assert.match(changes[0], /public\/index\.html$/);
    git('checkout', '--', generated);

    await writeFile(path.join(root, generated), 'staged\n');
    git('add', generated);
    changes = uncommittedChanges(root);
    assert.equal(changes.length, 1);
    assert.match(changes[0], /^M  public\/index\.html$/);
    git('reset', '-q', '--hard', 'HEAD');

    git('mv', generated, 'renamed.html');
    changes = uncommittedChanges(root);
    assert.equal(changes.length, 1);
    assert.match(changes[0], /^R  .*public\/index\.html -> renamed\.html$/);
    git('reset', '-q', '--hard', 'HEAD');

    await writeFile(path.join(root, 'scratch.txt'), 'untracked\n');
    changes = uncommittedChanges(root);
    assert.equal(changes.length, 1);
    assert.match(changes[0], /^\?\? scratch\.txt$/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('importing scripts/bundle-first.mjs does not rewrite public/js/sheets/first.js', async () => {
  const before = await stat(FIRST);
  const old = new Date(before.mtimeMs - 60_000);
  await utimes(FIRST, old, old);
  try {
    const url = pathToFileURL(path.join(ROOT, 'scripts/bundle-first.mjs')).href;
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(url)});`], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    const after = await stat(FIRST);
    // utimes keeps whole seconds and the filesystem may report the time a hair low (…191.999 for …192), so allow under 2 ms.
    assert.ok(Math.abs(after.mtimeMs - old.getTime()) < 2, `importing scripts/bundle-first.mjs rewrote first.js (mtime ${after.mtimeMs} vs ${old.getTime()})`);
  } finally {
    await utimes(FIRST, before.atime, before.mtime);
  }
});
