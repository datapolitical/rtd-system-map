// #297: PMTiles packing — binary writer (including leaf directories), size-balanced splitting
// by zoom band and area, manifest lookup, and byte-exact tile roundtrip through the page loader.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PMTiles, bytesToHeader } from 'pmtiles';
import { buildPMTiles } from '../scripts/lib/pmtiles-writer.mjs';
import { packTiles, splitBySize } from '../scripts/pack-tiles.mjs';
import { usePmtiles, parseTilePath, findArchive, createLoaderFromManifest } from '../public/js/sheets/pmtiles.js';

function bufferSource(buf, key = 'test') {
  return {
    getKey: () => key,
    async getBytes(offset, length) {
      return { data: buf.buffer.slice(buf.byteOffset + offset, buf.byteOffset + offset + length) };
    },
  };
}

test('buildPMTiles writes a valid v3 archive with deduplication and run-length merging', async () => {
  const tiles = [
    { z: 0, x: 0, y: 0, data: Buffer.from('root-tile') },
    { z: 10, x: 213, y: 389, data: Buffer.from('ground-a') },
    { z: 14, x: 3410, y: 6225, data: Buffer.from('identical') },
    { z: 14, x: 3410, y: 6226, data: Buffer.from('identical') },
    { z: 15, x: 6822, y: 12429, data: Buffer.from('street-top') },
  ];
  const archive = buildPMTiles(tiles);
  const header = bytesToHeader(archive.buffer.slice(archive.byteOffset, archive.byteOffset + 127));
  assert.equal(header.specVersion, 3);
  assert.equal(header.minZoom, 0);
  assert.equal(header.maxZoom, 15);
  assert.equal(header.numAddressedTiles, 5);
  assert.equal(header.numTileContents, 4); // two identical tiles deduplicated
  assert.ok(header.rootDirectoryOffset + header.rootDirectoryLength <= 16384);

  const reader = new PMTiles(bufferSource(archive));
  for (const t of tiles) {
    const got = await reader.getZxy(t.z, t.x, t.y);
    assert.ok(got, `tile ${t.z}/${t.x}/${t.y} present`);
    assert.deepEqual(Buffer.from(got.data), t.data);
  }
  assert.equal(await reader.getZxy(14, 0, 0), undefined);
});

test('buildPMTiles splits large directories into leaf directories fitting within 16 KiB initial read', async () => {
  const tiles = [];
  for (let i = 0; i < 600; i++) {
    const x = 3300 + (i % 30) * 3;
    const y = 6100 + Math.floor(i / 30) * 3;
    tiles.push({ z: 14, x, y, data: Buffer.from(`tile-${i}-`.padEnd(20 + ((i * 73) % 400), 'a')) });
  }
  const archive = buildPMTiles(tiles, { maxRootDir: 256 });
  const header = bytesToHeader(archive.buffer.slice(archive.byteOffset, archive.byteOffset + 127));
  assert.ok(header.rootDirectoryLength <= 256, 'root fits within maxRootDir');
  assert.ok(header.rootDirectoryOffset + header.rootDirectoryLength <= 16384, 'header + root fit in 16 KiB');
  assert.ok(header.leafDirectoryLength > 0, 'leaf directories written');

  const reader = new PMTiles(bufferSource(archive));
  for (const idx of [0, 77, 300, 599]) {
    const t = tiles[idx];
    const got = await reader.getZxy(t.z, t.x, t.y);
    assert.ok(got, `leaf lookup ${t.z}/${t.x}/${t.y}`);
    assert.deepEqual(Buffer.from(got.data), t.data);
  }
});

test('packTiles groups by family, zoom band, and size-balanced area and roundtrips through the page loader', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pmtiles-pack-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));

  const fixtures = [
    ['ground', 10, 213, 389, 'ground-overview'],
    ['ground', 12, 853, 1554, 'ground-mid'],
    ['ground', 14, 3408, 6220, 'ground-nw'],
    ['ground', 14, 3412, 6220, 'ground-ne'],
    ['ground', 14, 3408, 6228, 'ground-sw'],
    ['ground', 14, 3412, 6228, 'ground-se-1'],
    ['ground', 14, 3413, 6228, 'ground-se-2'],
    ['sheet-0', 7, 26, 48, 'sheet-0-tile'],
    ['sheet-1', 9, 106, 194, 'sheet-1-tile'],
    ['sheet-2.5', 12, 853, 1554, 'sheet-2.5-tile'],
    ['sheet-3.5', 14, 3412, 6228, 'sheet-3.5-tile'],
    ['sheet-4', 15, 6824, 12456, 'sheet-4-tile'],
    ['routes-1', 9, 106, 194, 'routes-1-tile'],
    ['routes-4', 15, 6824, 12456, 'routes-4-tile'],
  ];
  for (const [set, z, x, y, payload] of fixtures) {
    const tileDir = path.join(dir, set, String(z), String(x));
    await fs.mkdir(tileDir, { recursive: true });
    await fs.writeFile(path.join(tileDir, `${y}.pbf`), payload);
  }
  // The cutter can write wrapped world copies; they are not valid PMTiles IDs.
  const wrappedDir = path.join(dir, 'sheet-0', '0', '-1');
  await fs.mkdir(wrappedDir, { recursive: true });
  await fs.writeFile(path.join(wrappedDir, '0.pbf'), 'wrapped copy');

  // Force area splitting at a small byte threshold so z14 ground splits into quadrants.
  const result = await packTiles(dir, { splitBytes: 80, maxBytes: 500 });
  const manifest = JSON.parse(await fs.readFile(path.join(dir, 'archives.json'), 'utf8'));
  assert.ok(manifest.archives.some((a) => a.family === 'ground' && a.band === 'street' && a.bounds), 'ground street split by area');

  // Verify every tile roundtrips byte-for-byte via createLoaderFromManifest.
  const archivesByFile = new Map();
  for (const a of manifest.archives) {
    archivesByFile.set(a.file, await fs.readFile(path.join(dir, a.file)));
  }
  const loader = createLoaderFromManifest(manifest, 'https://example.test/tiles/', (url) => {
    const file = path.basename(new URL(url).pathname);
    return new PMTiles(bufferSource(archivesByFile.get(file), file));
  });

  for (const [set, z, x, y, payload] of fixtures) {
    const buf = await loader.tile(`/tiles/${set}/${z}/${x}/${y}.pbf`);
    assert.equal(Buffer.from(buf).toString(), payload, `roundtrip /tiles/${set}/${z}/${x}/${y}.pbf`);
  }
  const missing = await loader.tile('/tiles/ground/14/9999/9999.pbf');
  assert.equal(missing.byteLength, 0);
  assert.equal(result.totalTiles, fixtures.length);
});

test('packTiles never wipes a packed build: no loose dirs throws and leaves manifest and archives alone', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pmtiles-packed-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.mkdir(path.join(dir, 'ground', '10', '213'), { recursive: true });
  await fs.writeFile(path.join(dir, 'ground', '10', '213', '389.pbf'), 'ground');
  const first = await packTiles(dir, { removeLoose: true });
  const manifestBefore = await fs.readFile(path.join(dir, 'archives.json'), 'utf8');
  const file = first.archives[0].file;
  const archiveBefore = await fs.readFile(path.join(dir, file));
  await assert.rejects(packTiles(dir), /no tile directories/);
  assert.equal(await fs.readFile(path.join(dir, 'archives.json'), 'utf8'), manifestBefore);
  assert.deepEqual(await fs.readFile(path.join(dir, file)), archiveBefore);
});

test('packTiles swaps archives.json atomically and removes only archives the new manifest drops', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pmtiles-atomic-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const writeTile = async (payload) => {
    await fs.mkdir(path.join(dir, 'ground', '10', '213'), { recursive: true });
    await fs.writeFile(path.join(dir, 'ground', '10', '213', '389.pbf'), payload);
  };
  await writeTile('version-one');
  const first = await packTiles(dir);
  const oldFile = first.archives[0].file;

  await writeTile('version-two');
  // Poll in the same event loop while packTiles awaits its file operations: every
  // observation must see a complete parseable manifest whose archives all exist
  // and start with the PMTiles magic. Reads are synchronous so each observation is
  // atomic with respect to packTiles (one JS thread): a manifest swap between the
  // manifest and archive reads can never look like a missing archive. The old code
  // deleted archives.json up front, which an observation during the pack still sees.
  let polling = true;
  const bad = [];
  const poll = (async () => {
    while (polling) {
      try {
        const doc = JSON.parse(readFileSync(path.join(dir, 'archives.json'), 'utf8'));
        for (const a of doc.archives) {
          const buf = readFileSync(path.join(dir, a.file));
          assert.equal(buf.subarray(0, 7).toString(), 'PMTiles', `${a.file} magic`);
        }
      } catch (err) { bad.push(String(err)); }
      await new Promise((r) => setImmediate(r));
    }
  })();
  const second = await packTiles(dir);
  polling = false;
  await poll;
  assert.deepEqual(bad, [], 'no reader saw a missing/invalid manifest or archive');

  const manifest = JSON.parse(await fs.readFile(path.join(dir, 'archives.json'), 'utf8'));
  assert.notEqual(second.archives[0].file, oldFile, 'new content gets a new hashed name');
  assert.deepEqual(manifest.archives.map((a) => a.file), [second.archives[0].file]);
  const left = (await fs.readdir(dir)).filter((n) => n.endsWith('.pmtiles') || n.endsWith('.tmp'));
  assert.deepEqual(left, [second.archives[0].file]);
});

test('splitBySize produces disjoint, exhaustive regions covering z14 and z15 tiles', () => {
  const tiles = [];
  for (let x = 0; x < 4; x++) {
    for (let y = 0; y < 4; y++) {
      tiles.push({ z: 14, x: 3400 + x, y: 6200 + y, data: Buffer.alloc(10), gzipped: Buffer.alloc(100) });
      tiles.push({ z: 15, x: (3400 + x) * 2, y: (6200 + y) * 2, data: Buffer.alloc(10), gzipped: Buffer.alloc(100) });
    }
  }
  const parts = splitBySize(tiles, 500, 10000);
  assert.equal(parts.length, 4);
  const archives = parts.map((p, i) => ({
    file: `test-${i}.pmtiles`,
    family: 'sheet',
    minZoom: 14,
    maxZoom: 15,
    refZoom: p.refZoom,
    bounds: p.bounds,
  }));
  for (const t of tiles) {
    const matches = archives.filter((a) => findArchive([a], 'sheet', t.z, t.x, t.y));
    assert.equal(matches.length, 1, `tile ${t.z}/${t.x}/${t.y} matches exactly one quadrant`);
  }
});

test('PMTiles URL switch and path parsing helpers work cleanly', () => {
  assert.equal(usePmtiles(''), true);
  assert.equal(usePmtiles('?timing'), true);
  assert.equal(usePmtiles('?tiles=loose'), false);
  assert.equal(usePmtiles('?tiles=pmtiles'), true);
  assert.equal(usePmtiles('?pmtiles'), true);
  assert.equal(usePmtiles('?timing&tiles=pmtiles'), true);

  assert.deepEqual(parseTilePath('/tiles/ground/10/213/389.pbf'), { family: 'ground', z: 10, x: 213, y: 389 });
  assert.deepEqual(parseTilePath('/tiles/sheet-1.5/10/213/389.pbf'), { family: 'sheet-1.5', z: 10, x: 213, y: 389 });
  assert.deepEqual(parseTilePath('/tiles/routes-4/15/6824/12456.pbf'), { family: 'routes-4', z: 15, x: 6824, y: 12456 });
  assert.equal(parseTilePath('/vendor/glyphs/Overpass/0-255.pbf'), null);
});
