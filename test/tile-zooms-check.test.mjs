// Publish-check asserts that each sheet-N/ and routes-N/ tile folder holds exactly the zooms
// drawingTileZooms names (#304, item 6).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DRAWINGS, drawingTileZooms } from '../public/js/sheets/style.js';
import { tileZoomProblems, pmtilesProblems } from '../scripts/lib/tile-zooms.mjs';

const zoomsOf = (drawing) => {
  const { minzoom, maxzoom } = drawingTileZooms(drawing);
  return Array.from({ length: maxzoom - minzoom + 1 }, (_, i) => minzoom + i);
};
async function tile(root, dir, z) {
  await mkdir(path.join(root, dir, String(z), '3'), { recursive: true });
  await writeFile(path.join(root, dir, String(z), '3', '4.pbf'), 'x');
}
async function build() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tiles-'));
  await tile(root, 'ground', 5);
  for (const drawing of DRAWINGS) for (const set of ['sheet', 'routes']) for (const z of zoomsOf(drawing)) await tile(root, `${set}-${drawing.id}`, z);
  return root;
}

test('publish-check accepts tile folders that hold exactly the zooms drawingTileZooms names', async (t) => {
  const root = await build();
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.deepEqual(await tileZoomProblems(root), []);
});

test('publish-check rejects a missing sheet zoom, an extra route zoom, an empty folder and no ground', async (t) => {
  const root = await build();
  t.after(() => rm(root, { recursive: true, force: true }));
  const second = DRAWINGS[1];
  await rm(path.join(root, `sheet-${second.id}`, String(zoomsOf(second)[0])), { recursive: true });
  await tile(root, `routes-${DRAWINGS[2].id}`, 2);
  await rm(path.join(root, `routes-${DRAWINGS[3].id}`), { recursive: true });
  await rm(path.join(root, 'ground'), { recursive: true });
  const problems = await tileZoomProblems(root);
  for (const name of [`sheet-${second.id}`, `routes-${DRAWINGS[2].id}`, `routes-${DRAWINGS[3].id}`, 'ground']) {
    assert.ok(problems.some((p) => p.includes(`public/tiles/${name} `)), `${name} reported: ${problems.join(' | ')}`);
  }
  assert.equal(problems.length, 4);
});

test('wide drawings are cut a level finer so no wide band overzooms two levels (#523)', () => {
  for (let i = 0; i < DRAWINGS.length; i++) {
    const drawing = DRAWINGS[i];
    const { maxzoom } = drawingTileZooms(drawing);
    const expected = drawing.zoom <= 12 && DRAWINGS[i + 1] ? Math.ceil(DRAWINGS[i + 1].zoom) - 1 : Math.floor(drawing.zoom) - 1;
    assert.equal(maxzoom, expected, `drawing ${drawing.id} (z${drawing.zoom})`);
  }
  assert.equal(drawingTileZooms(DRAWINGS[0]).maxzoom, 9);
});

test('publish-check runs the tile zoom assertion', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../scripts/publish-check.mjs', import.meta.url), 'utf8');
  assert.match(source, /problems\.push\(\.\.\.await tileZoomProblems\(/);
  assert.match(source, /problems\.push\(\.\.\.await pmtilesProblems\(/);
});

test('pmtilesProblems accepts valid archives and rejects missing or empty manifests', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'pmtiles-check-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.equal((await pmtilesProblems(root)).length, 1);

  await writeFile(path.join(root, 'archives.json'), JSON.stringify({ version: 1, archives: [{ file: 'a.pmtiles' }] }));
  assert.equal((await pmtilesProblems(root)).length, 1);

  await writeFile(path.join(root, 'a.pmtiles'), '');
  assert.equal((await pmtilesProblems(root)).length, 1);

  await writeFile(path.join(root, 'a.pmtiles'), 'PMTiles');
  assert.deepEqual(await pmtilesProblems(root), []);
});
