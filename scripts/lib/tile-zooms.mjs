// The tile folders the page reads, checked against the zooms the style asks for
// (drawingTileZooms). Used by publish-check; tested in test/tile-zooms-check.test.mjs.
import { access, readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { DRAWINGS, drawingTileZooms } from '../../public/js/sheets/style.js';

const MAX_ARCHIVE_BYTES = 25 * 1024 * 1024; // Cloudflare Pages per-file limit

const entries = (dir) => readdir(dir, { withFileTypes: true, recursive: true }).catch((err) => {
  if (err.code === 'ENOENT') return [];
  throw err;
});

async function packedArchives(tileRoot) {
  try {
    const doc = JSON.parse(await readFile(path.join(tileRoot, 'archives.json'), 'utf8'));
    return Array.isArray(doc?.archives) ? doc.archives : [];
  } catch {
    return [];
  }
}

/** Problems with `<tileRoot>/{ground,sheet-N,routes-N}`: each sheet and route folder must hold exactly the zooms drawingTileZooms names. */
export async function tileZoomProblems(tileRoot, drawings = DRAWINGS) {
  const problems = [];
  const rebuild = 'run `node scripts/tiles.mjs`, then `npm run deploy`';
  const archives = await packedArchives(tileRoot);
  const packedZooms = (family) => {
    const zooms = new Set();
    for (const a of archives) {
      if (a?.family !== family || !Number.isInteger(a.minZoom) || !Number.isInteger(a.maxZoom)) continue;
      for (let z = a.minZoom; z <= a.maxZoom; z++) zooms.add(String(z));
    }
    return zooms;
  };
  // A packed build (build:sheets runs pack-tiles --remove-loose) has no loose
  // tile folders; its archives.json is the record of which zooms exist.
  if (!(await entries(path.join(tileRoot, 'ground'))).some((entry) => entry.isFile() && entry.name.endsWith('.pbf'))
      && !archives.some((a) => a?.family === 'ground')) {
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
      const looseZooms = files.flatMap((entry) => {
        if (!entry.isFile() || !/^\d+\.pbf$/.test(entry.name)) return [];
        const [z, x, ...rest] = path.relative(dir, entry.parentPath).split(path.sep);
        return /^\d+$/.test(z) && /^\d+$/.test(x ?? '') && !rest.length ? [z] : [];
      });
      const zooms = new Set([...looseZooms, ...packedZooms(name)]);
      const loosePresent = files.some((entry) => entry.isFile() && entry.name.endsWith('.pbf'));
      const folderMismatch = loosePresent && folders.size !== expected.length;
      if (folderMismatch || expected.some((z) => !zooms.has(z)) || [...zooms].some((z) => !expected.includes(z))) {
        problems.push(`public/tiles/${name} needs tile zooms [${expected.join(', ')}], found [${[...zooms].sort((a, b) => a - b).join(', ')}] in folders [${[...folders].sort((a, b) => a - b).join(', ')}]: ${rebuild}`);
      }
    }
  }
  return problems;
}

/**
 * Whether the tiles on disk are stale against drawingTileZooms AND every drawing's
 * GeoJSON is present in `dataRoot` to recut from. A style whose source advertises a
 * zoom the tiles were never cut at (e.g. sheet-2 at maxzoom 12 over tiles cut only
 * to z11) requests tiles that do not exist; the page then paints no transit at all
 * for that drawing's whole band instead of a coarse version. `npm run dev` recuts
 * in that case (scripts/dev.mjs); publish-check refuses a deploy either way. A fresh
 * checkout with no built data reports stale=false: there is nothing to cut from and
 * tiles.mjs itself says so.
 */
export async function staleTiles(tileRoot, dataRoot, drawings = DRAWINGS) {
  const problems = await tileZoomProblems(tileRoot, drawings);
  if (!problems.length) return { stale: false, problems };
  for (const drawing of drawings) {
    for (const suffix of ['', '-routes']) {
      try {
        await access(path.join(dataRoot, `sheet-${drawing.id}${suffix}.geojson`));
      } catch {
        return { stale: false, problems };
      }
    }
  }
  return { stale: true, problems };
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
