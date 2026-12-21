// Publish-check asserts that each sheet-N/ and routes-N/ tile folder holds exactly the zooms
// drawingTileZooms names (#304, item 6).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DRAWINGS, drawingTileZooms } from '../public/js/sheets/style.js';
import { staleTiles, tileZoomProblems, pmtilesProblems } from '../scripts/lib/tile-zooms.mjs';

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

test('publish-check accepts a packed build whose archives cover each family\'s expected zooms', async (t) => {
  const root = await build();
  t.after(() => rm(root, { recursive: true, force: true }));
  const families = new Map();
  const span = (name, zooms) => {
    const zs = zooms.map(Number).sort((a, b) => a - b);
    families.set(name, { file: `${name}-all.pmtiles`, family: name, band: 'all', minZoom: zs[0], maxZoom: zs[zs.length - 1] });
  };
  span('ground', ['5']);
  for (const drawing of DRAWINGS) for (const set of ['sheet', 'routes']) span(`${set}-${drawing.id}`, zoomsOf(drawing).map(String));
  for (const e of await readdir(root)) if (e !== 'archives.json') await rm(path.join(root, e), { recursive: true, force: true });
  await writeFile(path.join(root, 'archives.json'), JSON.stringify({ version: 1, archives: [...families.values()] }));
  assert.deepEqual(await tileZoomProblems(root), []);

  // A packed archive claiming a zoom the style never asks for is still a publish problem.
  const extra = DRAWINGS[1];
  await writeFile(path.join(root, 'archives.json'), JSON.stringify({ version: 1, archives: [...families.values(), { file: 'x.pmtiles', family: `routes-${extra.id}`, band: 'extra', minZoom: 0, maxZoom: 0 }] }));
  const problems = await tileZoomProblems(root);
  assert.ok(problems.some((p) => p.includes(`public/tiles/routes-${extra.id} `)), problems.join(' | '));
});

test('dev does not recut a fresh packed build and recuts one whose manifest lost a zoom', async (t) => {
  const root = await build();
  t.after(() => rm(root, { recursive: true, force: true }));
  const data = await dataFolder(t);
  const families = [];
  families.push({ file: 'ground.pmtiles', family: 'ground', band: 'all', minZoom: 5, maxZoom: 5 });
  for (const drawing of DRAWINGS) for (const set of ['sheet', 'routes']) {
    const zs = zoomsOf(drawing);
    families.push({ file: `${set}-${drawing.id}.pmtiles`, family: `${set}-${drawing.id}`, band: 'all', minZoom: zs[0], maxZoom: zs[zs.length - 1] });
  }
  for (const e of await readdir(root)) await rm(path.join(root, e), { recursive: true, force: true });
  await writeFile(path.join(root, 'archives.json'), JSON.stringify({ version: 1, archives: families }));
  assert.deepEqual(await staleTiles(root, data), { stale: false, problems: [] });

  // The #530 z12 blank packed: sheet-2's manifest only advertises z11 even if
  // loose folders from an interrupted cut still hold z12.
  const at12 = DRAWINGS.find((d) => d.zoom === 12);
  const sheet2 = families.find((a) => a.family === `sheet-${at12.id}`);
  sheet2.maxZoom = 11;
  await writeFile(path.join(root, 'archives.json'), JSON.stringify({ version: 1, archives: families }));
  await tile(root, `sheet-${at12.id}`, 12);
  const stale = await staleTiles(root, data);
  assert.equal(stale.stale, true);
  assert.ok(stale.problems.some((p) => p.includes(`public/tiles/sheet-${at12.id} `)), stale.problems.join(' | '));
});

test('tileZoomProblems rejects a corrupt packed manifest instead of reading loose folders', async (t) => {
  const root = await build();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'archives.json'), '<!doctype html><html><body>front page</body></html>');
  const problems = await tileZoomProblems(root);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /archives\.json not valid JSON/);
});

test('publish-check rejects a packed build with no archives.json ground family', async (t) => {
  const root = await build();
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const e of await readdir(root)) if (e !== 'archives.json') await rm(path.join(root, e), { recursive: true, force: true });
  const archives = [];
  for (const drawing of DRAWINGS) for (const set of ['sheet', 'routes']) {
    const zs = zoomsOf(drawing);
    archives.push({ file: `${set}-${drawing.id}.pmtiles`, family: `${set}-${drawing.id}`, band: 'all', minZoom: zs[0], maxZoom: zs[zs.length - 1] });
  }
  await writeFile(path.join(root, 'archives.json'), JSON.stringify({ version: 1, archives }));
  const problems = await tileZoomProblems(root);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /public\/tiles\/ground /);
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

async function dataFolder(t, { omit = null } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'data-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const drawing of DRAWINGS) {
    for (const suffix of ['', '-routes']) {
      const name = `sheet-${drawing.id}${suffix}.geojson`;
      if (name !== omit) await writeFile(path.join(root, name), '{}');
    }
  }
  return root;
}

test('dev recuts only when tiles are stale against drawingTileZooms and data is on hand to cut from', async (t) => {
  const root = await build();
  t.after(() => rm(root, { recursive: true, force: true }));
  const data = await dataFolder(t);
  assert.deepEqual(await staleTiles(root, data), { stale: false, problems: [] });
  // The z12 blank: sheet-2 cut only to z11 (the pre-#530 cut) while the style
  // advertises maxzoom 12. Serving that silently blanks zooms 12.0-12.9.
  const at12 = DRAWINGS.find((d) => d.zoom === 12);
  await rm(path.join(root, `sheet-${at12.id}`, '12'), { recursive: true });
  const stale = await staleTiles(root, data);
  assert.equal(stale.stale, true);
  assert.ok(stale.problems.some((p) => p.includes(`public/tiles/sheet-${at12.id} `)), stale.problems.join(' | '));
});

test('dev does not recut a fresh checkout that has no built drawings to cut from', async (t) => {
  const root = await build();
  t.after(() => rm(root, { recursive: true, force: true }));
  const data = await dataFolder(t, { omit: 'sheet-2.geojson' });
  await rm(path.join(root, 'sheet-2'), { recursive: true });
  const { stale } = await staleTiles(root, data);
  assert.equal(stale, false);
});

test('npm run dev checks the tiles before serving, so a stale cut cannot blank a zoom band silently', async () => {
  const { readFile } = await import('node:fs/promises');
  const { spawnSync } = await import('node:child_process');
  const file = new URL('../scripts/dev.mjs', import.meta.url);
  const source = await readFile(file, 'utf8');
  assert.match(source, /staleTiles\(/);
  assert.match(source, /tiles\.mjs/);
  assert.match(source, /pmtilesProblems\(/, 'dev refuses to serve without complete tile archives');
  assert.match(source, /\/tiles\/archives\.json/, 'dev verifies the served manifest parses');
  assert.ok(source.indexOf('staleTiles(') < source.indexOf('[wrangler, ...args,'), 'the check runs before wrangler starts');
  const check = spawnSync(process.execPath, ['--check', file.pathname], { encoding: 'utf8' });
  assert.equal(check.status, 0, check.stderr);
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
