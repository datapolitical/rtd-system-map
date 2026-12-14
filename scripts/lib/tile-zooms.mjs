// The tile folders the page reads, checked against the zooms the style asks for
// (drawingTileZooms). Used by publish-check; tested in test/tile-zooms-check.test.mjs.
import { access, readdir } from 'node:fs/promises';
import path from 'node:path';
import { DRAWINGS, drawingTileZooms } from '../../public/js/sheets/style.js';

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
