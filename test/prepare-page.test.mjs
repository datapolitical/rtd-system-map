import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { preparePage } from '../scripts/prepare-page.mjs';

const archives = [{ file: 'sheet-1-overview-bbb.pmtiles' }];
const tag = (attrs) => `<div id="poster" data-view="10/39/-105" ${attrs}></div>`;
const stamp = (files) => `data-archives="${JSON.stringify(files.map((file) => ({ file }))).replaceAll('"', '&quot;')}"`;

async function checkout(html, disk = archives) {
  const dir = await mkdtemp(join(tmpdir(), 'prepare-page-'));
  await mkdir(join(dir, 'public/tiles'), { recursive: true });
  await writeFile(join(dir, 'public/index.html'), html);
  await writeFile(join(dir, 'public/tiles/archives.json'), JSON.stringify({ version: 1, archives: disk }));
  return dir;
}

test('a stale stamp is stripped from the served page', async () => {
  const dir = await checkout(tag(stamp(['sheet-1-overview-old.pmtiles'])));
  const out = await preparePage({ page: join(dir, 'public/index.html'), tiles: join(dir, 'public/tiles') });
  assert.equal(out.stale, true);
  assert.match(out.reason, /not on disk: sheet-1-overview-old\.pmtiles/);
  const html = await readFile(join(dir, 'public/index.html'), 'utf8');
  assert.ok(!html.includes('data-archives'));
  assert.match(html, /data-view="10\/39\/-105"/);
});

test('a matching stamp is left byte for byte', async () => {
  const html = tag(stamp(['sheet-1-overview-bbb.pmtiles']));
  const dir = await checkout(html);
  const out = await preparePage({ page: join(dir, 'public/index.html'), tiles: join(dir, 'public/tiles') });
  assert.equal(out.stale, false);
  assert.equal(await readFile(join(dir, 'public/index.html'), 'utf8'), html);
});

test('fail mode throws instead of serving a stale stamp', async () => {
  const dir = await checkout(tag(stamp(['sheet-1-overview-old.pmtiles'])));
  await assert.rejects(preparePage({ page: join(dir, 'public/index.html'), tiles: join(dir, 'public/tiles'), mode: 'fail' }), /stale tile stamp/);
  assert.match(await readFile(join(dir, 'public/index.html'), 'utf8'), /data-archives/);
});

test('a corrupt archives.json (for example an HTML fallback) fails loudly and leaves the page alone', async () => {
  const dir = await checkout(tag(stamp(['sheet-1-overview-bbb.pmtiles'])));
  await writeFile(join(dir, 'public/tiles/archives.json'), '<!doctype html><html><body>front page</body></html>');
  const html = await readFile(join(dir, 'public/index.html'), 'utf8');
  await assert.rejects(preparePage({ page: join(dir, 'public/index.html'), tiles: join(dir, 'public/tiles') }), /not valid JSON/);
  assert.equal(await readFile(join(dir, 'public/index.html'), 'utf8'), html);
});

test('no tiles built yet: nothing to compare, the page is untouched', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'prepare-page-'));
  const html = tag(stamp(['anything.pmtiles']));
  await writeFile(join(dir, 'index.html'), html);
  const out = await preparePage({ page: join(dir, 'index.html'), tiles: join(dir, 'missing') });
  assert.equal(out.stale, false);
  assert.equal(await readFile(join(dir, 'index.html'), 'utf8'), html);
});
