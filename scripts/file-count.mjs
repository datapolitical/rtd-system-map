// Count the files a deploy would publish, without building RTD's data, and
// fail when that is over the limit workers must stay under (18,000;
// Cloudflare Pages refuses a deploy past 20,000 files — PR #530 reached
// 36,048 and the deploy failed, #532 brought it back to 16,155).
//
// Cheap by construction: no `npm run build:data`, no browser. Everything
// counted here is determined by files committed to git plus what
// `npm run build:data` writes into public/ on the deploy runner
// (.github/workflows/deploy.yml); see COUNTED below. The one part that
// cannot be known without RTD's data is how many tiles are non-empty —
// tiles.mjs writes a tile only when it holds features — so sheet and
// routes tiles are estimated as the tiles covering the routes bbox from
// public/data/meta.json of the last build on this machine, which is not
// committed either. Instead that bbox is pinned here from the last build
// that was measured (2026-12-13, 15,790 published files): the estimate
// tracks what this repo controls (the committed tile zooms in
// public/js/sheets/style.js, the committed ground pack, the font ranges)
// and moves with the code, which is what a PR changes. RTD's data drifts
// slowly; refresh ROUTES_BBOX when a build is measured again.
//
//   node scripts/file-count.mjs [--limit 18000]   (CI: exit 1 over the limit)
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { DRAWINGS, drawingTileZooms } from '../public/js/sheets/style.js';

export const LIMIT = 18000;
// routes bbox [west, south, east, north] from the last measured build's
// public/data/meta.json (`bounds.routes`). RTD's network footprint; only
// used to size the tile grids, never drawn.
export const ROUTES_BBOX = [-105.58406, 39.4565, -104.66933, 40.20672];

const lon2x = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
const lat2y = (lat, z) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};
const rectTiles = (z, [w, s, e, n] = ROUTES_BBOX) => (lon2x(e, z) - lon2x(w, z) + 3) * (lat2y(s, z) - lat2y(n, z) + 3);

// tiles.mjs writes a tile only when it holds features, so most of the
// rectangle at fine zooms is empty. OCCUPANCY is the measured share of the
// rectangle that is non-empty per zoom, from the last measured build
// (15,790 published files, 2026-12-13: e.g. zoom 15, 2,395 of 7,912).
// Zooms past the table reuse the finest measured share. Refresh the table
// (and ROUTES_BBOX) when a build is measured again; it only sizes grids.
const OCCUPANCY = { 0: .33, 1: .67, 2: .44, 3: .44, 4: .44, 5: .44, 6: .44, 7: .89, 8: .5, 9: .6, 10: .5, 11: .58, 12: .53, 13: .48, 14: .39, 15: .3 };
const occupancy = (z) => OCCUPANCY[z] ?? OCCUPANCY[15];

/** Tiles in [minzoom, maxzoom]: the grid covering the bbox at the measured occupancy. */
export function sheetTiles(drawing, bbox = ROUTES_BBOX) {
  const { minzoom, maxzoom } = drawingTileZooms(drawing);
  let n = 0;
  const byZoom = {};
  for (let z = minzoom; z <= maxzoom; z++) { byZoom[z] = Math.ceil(rectTiles(z, bbox) * occupancy(z)); n += byZoom[z]; }
  return { count: n, byZoom };
}

async function trackedFiles(root) {
  const { execFileSync } = await import('node:child_process');
  return execFileSync('git', ['ls-files', 'public/'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
}

/** Every file the deploy publishes, as { path, est } rows grouped by directory. */
export async function publishFiles(root = path.resolve(import.meta.dirname, '..')) {
  const rows = [];
  const add = (dir, count, est = false) => rows.push({ dir, count, est });

  // Tracked files in public/ — the site's own files (index.html, js/, icons, …).
  const tracked = await trackedFiles(root);
  add('public/ (tracked)', tracked.length);

  // public/vendor/: vendor.mjs copies 7 files from node_modules (maplibre-gl.mjs
  // and its precompressed .br, #587); glyphs.mjs writes one .pbf per font stack
  // and range. Read those tables from its source so this script needs no
  // installed dependencies.
  const glyphsSrc = await readFile(path.join(root, 'scripts', 'glyphs.mjs'), 'utf8');
  const stacks = glyphsSrc.match(/export const STACKS = \{([^}]*)\}/)[1].match(/'/g).length / 2;
  const ranges = glyphsSrc.match(/const RANGES = \[([^\]]*)\]/)[1].split(',').filter((s) => s.trim()).length;
  add('public/vendor', 7 + stacks * ranges);

  // public/tiles/ground/: tiles.mjs unpacks the committed pack, one file per
  // index entry in basemap/ground.json (readPack's count).
  let ground = 0;
  try { ground = Object.keys(JSON.parse(await readFile(path.join(root, 'basemap', 'ground.json'), 'utf8')).tiles).length; } catch {}
  add('public/tiles/ground', ground);

  // public/tiles/sheet-* and routes-*: one set per drawing, cut at
  // drawingTileZooms (style.js) — the #530/#532 lever. Estimated by grid.
  for (const d of DRAWINGS) {
    const { count } = sheetTiles(d);
    add(`public/tiles/sheet-${d.id}`, count, true);
    add(`public/tiles/routes-${d.id}`, count, true);
  }

  // public/data/: files directly in it plus departures/ (the one folder
  // BUILT_DATA_FOLDERS in deploy.mjs names). From the last measured build.
  add('public/data', 548, true); // est: file list of the last measured build

  // public/deploy-manifest.json: written by deploy.mjs at deploy time.
  add('public/deploy-manifest.json', 1);

  return rows;
}

export async function countPublished(root, { bbox = ROUTES_BBOX } = {}) {
  const rows = await publishFiles(root);
  // Re-derive sheet rows against bbox so tests can pass a known footprint.
  if (bbox !== ROUTES_BBOX) {
    for (const r of rows) {
      const m = r.dir.match(/^public\/tiles\/(?:sheet|routes)-(.+)$/);
      if (m) { const d = DRAWINGS.find((x) => String(x.id) === m[1]); r.count = sheetTiles(d, bbox).count; }
    }
  }
  const total = rows.reduce((a, r) => a + r.count, 0);
  return { rows, total };
}

/** The largest directories and the biggest counts — what to print when over. */
export function largest(rows, n = 8) {
  return [...rows].sort((a, b) => b.count - a.count).slice(0, n);
}

const SHEET_TILES = (d, b) => sheetTiles(d, b);

if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  const args = process.argv.slice(2);
  const limitArg = args.indexOf('--limit');
  const limit = limitArg >= 0 ? Number(args[limitArg + 1]) : LIMIT;
  const root = path.resolve(import.meta.dirname, '..');
  const { rows, total } = await countPublished(root);
  console.log(`Files the deploy would publish: ${total} (limit ${limit}; Cloudflare Pages refuses past 20,000)`);
  for (const r of largest(rows)) console.log(`  ${String(r.count).padStart(6)}  ${r.dir}${r.est ? ' (estimated)' : ''}`);
  if (total > limit) {
    console.error(`Over the ${limit}-file limit by ${total - limit}. Largest above; trim there (usually a tile zoom in public/js/sheets/style.js).`);
    process.exit(1);
  }
}
