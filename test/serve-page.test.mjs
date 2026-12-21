// #1070: the job preamble used to strip a stale #poster stamp from tracked
// public/index.html in place, so a later npm test in the same job failed on
// the stripped page. prepareServeDir builds the dev server's serving copy
// instead; these tests pin that the tracked page is never written.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { prepareServeDir, removeServeDir } from '../scripts/lib/serve-page.mjs';

const tag = (attrs) => `<html><body><div id="poster" data-view="10/39/-105" ${attrs}></div></body></html>`;
const stamp = (files) => `data-archives="${JSON.stringify(files.map((file) => ({ file }))).replaceAll('"', '&quot;')}"`;
const ranges = (file) => `data-ranges="${JSON.stringify({ '/tiles/sheet-1/10/1/1.pbf': [file, 1, 2, 0] }).replaceAll('"', '&quot;')}"`;
const archives = [{ file: 'ground-overview-now.pmtiles' }, { file: 'sheet-1-overview-now.pmtiles' }];

async function fixture({ html, manifest, routes }) {
  const root = await mkdtemp(path.join(tmpdir(), 'serve-page-'));
  const publicDir = path.join(root, 'public');
  await mkdir(path.join(publicDir, 'tiles'), { recursive: true });
  await mkdir(path.join(publicDir, 'data'), { recursive: true });
  await writeFile(path.join(publicDir, 'index.html'), html);
  await writeFile(path.join(publicDir, '_headers'), '/*\n  Cache-Control: max-age=0\n');
  if (routes) await writeFile(path.join(publicDir, '_routes.json'), routes);
  await writeFile(path.join(publicDir, 'data', 'meta.json'), '{"ok":true}');
  if (manifest !== undefined) await writeFile(path.join(publicDir, 'tiles', 'archives.json'), manifest);
  return { root, publicDir, serveDir: path.join(root, '.wrangler/serve') };
}

test('a stale stamp is stripped from the served copy, and the tracked page is unchanged', async () => {
  const html = tag(`${stamp(['ground-overview-old.pmtiles'])} ${ranges('sheet-1-overview-old.pmtiles')} data-early="{&quot;ground&quot;:10}"`);
  const f = await fixture({ html, manifest: JSON.stringify({ version: 1, archives }) });
  try {
    const out = await prepareServeDir({ publicDir: f.publicDir, serveDir: f.serveDir, tiles: path.join(f.publicDir, 'tiles') });
    assert.equal(out.stale, true);
    assert.equal(await readFile(path.join(f.publicDir, 'index.html'), 'utf8'), html, 'public/index.html keeps its bytes');
    const served = await readFile(path.join(f.serveDir, 'index.html'), 'utf8');
    assert.match(served, /data-view="10\/39\/-105"/);
    for (const attr of ['data-archives', 'data-ranges', 'data-early']) assert.ok(!served.includes(attr), `${attr} stripped from the served copy`);
    // Everything else is the same build through the link, not a copy.
    assert.equal(await readFile(path.join(f.serveDir, '_headers'), 'utf8'), '/*\n  Cache-Control: max-age=0\n');
    assert.equal(await readFile(path.join(f.serveDir, 'data', 'meta.json'), 'utf8'), '{"ok":true}');
    assert.deepEqual((await readdir(f.serveDir)).sort(), ['_headers', 'data', 'index.html', 'tiles']);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('a matching stamp is served as it is, and the tracked page is unchanged', async () => {
  const html = tag(`${stamp(archives.map((a) => a.file))} data-early="{&quot;ground&quot;:10}"`);
  const f = await fixture({ html, manifest: JSON.stringify({ version: 1, archives }) });
  try {
    const out = await prepareServeDir({ publicDir: f.publicDir, serveDir: f.serveDir, tiles: path.join(f.publicDir, 'tiles') });
    assert.equal(out.stale, false);
    assert.equal(await readFile(path.join(f.publicDir, 'index.html'), 'utf8'), html);
    assert.equal(await readFile(path.join(f.serveDir, 'index.html'), 'utf8'), html);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('the dev _routes.json lets archive ranges reach the Function, and the tracked one is unchanged', async () => {
  const routes = JSON.stringify({ version: 1, include: ['/*'], exclude: ['/tiles/*', '/data/*', '/vendor/glyphs/*'] });
  const f = await fixture({ html: tag('data-early="{}"'), routes });
  try {
    await prepareServeDir({ publicDir: f.publicDir, serveDir: f.serveDir });
    assert.equal(await readFile(path.join(f.publicDir, '_routes.json'), 'utf8'), routes, 'public/_routes.json keeps its bytes');
    const served = JSON.parse(await readFile(path.join(f.serveDir, '_routes.json'), 'utf8'));
    assert.deepEqual(served.include, ['/*']);
    assert.deepEqual(served.exclude, ['/tiles/archives.json', '/tiles/*/*/*/*', '/data/*', '/vendor/glyphs/*']);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('no archives.json yet leaves the served page alone, and a rerun replaces the old serving set', async () => {
  const html = tag(`${stamp(['anything.pmtiles'])} data-early="{}"`);
  const f = await fixture({ html });
  try {
    const out = await prepareServeDir({ publicDir: f.publicDir, serveDir: f.serveDir, tiles: path.join(f.publicDir, 'tiles') });
    assert.equal(out.stale, false);
    assert.equal(await readFile(path.join(f.serveDir, 'index.html'), 'utf8'), html);
    await writeFile(path.join(f.publicDir, 'tiles', 'archives.json'), JSON.stringify({ version: 1, archives }));
    await writeFile(path.join(f.publicDir, 'new-file.txt'), 'new');
    await prepareServeDir({ publicDir: f.publicDir, serveDir: f.serveDir, tiles: path.join(f.publicDir, 'tiles') });
    const names = await readdir(f.serveDir);
    assert.ok(names.includes('new-file.txt'), 'a file added to public/ is served after a restart');
    assert.ok(!/data-archives|data-ranges|data-early/.test(await readFile(path.join(f.serveDir, 'index.html'), 'utf8')));
    await removeServeDir(f.serveDir);
    await assert.rejects(readdir(f.serveDir), /ENOENT/);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});
