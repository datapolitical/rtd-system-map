// The tile folders the page reads, checked against the zooms the style asks for
// (drawingTileZooms). Used by publish-check; tested in test/tile-zooms-check.test.mjs.
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { DRAWINGS, drawingTileZooms } from '../../public/js/sheets/style.js';

const MAX_ARCHIVE_BYTES = 25 * 1024 * 1024; // Cloudflare Pages per-file limit

const entries = (dir) => readdir(dir, { withFileTypes: true, recursive: true }).catch((err) => {
  if (err.code === 'ENOENT') return [];
  throw err;
});

/** Problems with `<tileRoot>/{ground,sheet-N,routes-N}`: each sheet and route folder must hold exactly the zooms drawingTileZooms names. */
export async function tileZoomProblems(tileRoot, drawings = DRAWINGS) {
  const problems = [];
  const rebuild = 'run `node scripts/tiles.mjs`, then `npm run deploy`';
  if (!(await entries(path.join(tileRoot, 'ground'))).some((entry) => entry.isFile() && entry.name.endsWith('.pbf'))) {
    problems.push(`public/tiles/ground is missing or empty: ${rebuild}`);
  }
  for (const drawing of drawings) {
    const { minzoom, maxzoom } = drawingTileZooms(drawing);
    const expected = Array.from({ length: maxzoom - minzoom + 1 }, (_, i) => String(minzoom + i));
    for (const set of ['sheet', 'routes']) {
      const name = `${set}-${drawing.id}`;
      const dir = path.join(tileRoot, name);
      const files = await entries(dir);
      const folders = new Set(files.filter((entry) => entry.isDirectory() && entry.parentPath === dir).map((entry) => entry.name));
      const zooms = new Set(files.flatMap((entry) => {
        if (!entry.isFile() || !/^\d+\.pbf$/.test(entry.name)) return [];
        const [z, x, ...rest] = path.relative(dir, entry.parentPath).split(path.sep);
        return /^\d+$/.test(z) && /^\d+$/.test(x ?? '') && !rest.length ? [z] : [];
      }));
      if (folders.size !== expected.length || zooms.size !== expected.length || expected.some((z) => !zooms.has(z) || !folders.has(z))) {
        problems.push(`public/tiles/${name} needs tile zooms [${expected.join(', ')}], found [${[...zooms].sort((a, b) => a - b).join(', ')}] in folders [${[...folders].sort((a, b) => a - b).join(', ')}]: ${rebuild}`);
      }
    }
  }
  return problems;
}

/** Problems with `<tileRoot>/archives.json` and the `.pmtiles` archives it names. */
export async function pmtilesProblems(tileRoot) {
  const problems = [];
  const rebuild = 'run `node scripts/tiles.mjs`, then `npm run deploy`';
  let manifest;
  try {
    manifest = JSON.parse(await readFile(path.join(tileRoot, 'archives.json'), 'utf8'));
  } catch (err) {
    problems.push(`public/tiles/archives.json is missing or unreadable (${err.code ?? err.message}): ${rebuild}`);
    return problems;
  }
  if (!Array.isArray(manifest?.archives) || !manifest.archives.length) {
    problems.push(`public/tiles/archives.json has no archives: ${rebuild}`);
    return problems;
  }
  for (const a of manifest.archives) {
    const file = path.join(tileRoot, a.file ?? '');
    try {
      const { size } = await stat(file);
      if (size === 0) problems.push(`public/tiles/${a.file} is empty: ${rebuild}`);
      else if (size > MAX_ARCHIVE_BYTES) problems.push(`public/tiles/${a.file} is ${(size / (1024 * 1024)).toFixed(1)} MiB, over Cloudflare Pages' 25 MiB limit`);
    } catch (err) {
      problems.push(`public/tiles/${a.file} is missing (${err.code ?? err.message}): ${rebuild}`);
    }
  }
  return problems;
}
