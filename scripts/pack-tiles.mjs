// Pack the tile directories into PMTiles archives, grouped by source family, zoom band, and area.
// Issue #297: the v2 build publishes ~15,500 files; packing them into a few PMTiles archives
// drops the tile files from ~15,152 to ~12 archives (each well under Cloudflare Pages' 25 MiB limit).
//
// Everything is derived from the built tiles on disk — nothing about RTD's network is hardcoded.
// Families come from directory names (ground, sheet-*, routes-*), zoom bands split overview (z0-11),
// mid (z12-13), and street (z14+), and any band exceeding SPLIT_BYTES splits by compressed byte size
// along tile boundaries at that band's minimum zoom.
//
//   node scripts/pack-tiles.mjs
import { readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { buildPMTiles } from './lib/pmtiles-writer.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const TILES = path.join(ROOT, 'public/tiles');

/** Split any band/area whose compressed tile bytes exceed this (well below Cloudflare's 25 MiB cap). */
export const SPLIT_BYTES = 6 * 1024 * 1024;
/** Recursively split any quadrant still exceeding this. */
export const MAX_ARCHIVE_BYTES = 16 * 1024 * 1024;

export const BANDS = [
  { name: 'overview', min: 0, max: 11 },
  { name: 'mid', min: 12, max: 13 },
  { name: 'street', min: 14, max: Infinity },
];

// One archive family per tile directory (ground, sheet-1, routes-1, ...): different sheet
// directories overlap at transition zooms with different bytes for the same coordinate, so
// merging them (job 583: 352 duplicate coordinates) cannot build a valid archive.
export const familyOf = (dir) => dir;

const bandOf = (z) => BANDS.find((b) => z >= b.min && z <= b.max);

async function collectTiles(dir) {
  const tiles = [];
  const walk = async (d) => {
    for (const entry of await readdir(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.name.endsWith('.pbf')) {
        const parts = path.relative(dir, full).split(path.sep);
        if (parts.length !== 3) continue;
        const z = Number(parts[0]);
        const x = Number(parts[1]);
        const y = Number(parts[2].slice(0, -4));
        if (![z, x, y].every(Number.isInteger)) continue;
        // The cutter may emit wrapped world copies at low zoom. MapLibre requests
        // canonical coordinates, and PMTiles only accepts coordinates within the world.
        if (z < 0 || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) continue;
        const data = await readFile(full);
        tiles.push({ z, x, y, data, gzipped: gzipSync(data, { level: 9 }) });
      }
    }
  };
  await walk(dir);
  return tiles;
}

const projectCoord = (coord, z, refZoom) => {
  const shift = z - refZoom;
  return shift >= 0 ? Math.floor(coord / 2 ** shift) : coord * 2 ** (-shift);
};

/** Find a split coordinate along axis ('rx' or 'ry') that balances compressed bytes. */
function medianCut(items, axis, minVal, maxExcl) {
  if (maxExcl - minVal < 2) return null;
  const byCoord = new Map();
  let total = 0;
  for (const item of items) {
    const c = item[axis];
    byCoord.set(c, (byCoord.get(c) ?? 0) + item.bytes);
    total += item.bytes;
  }
  const coords = [...byCoord.keys()].sort((a, b) => a - b);
  let acc = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    acc += byCoord.get(coords[i]);
    if (acc >= total / 2) return coords[i] + 1;
  }
  return coords.at(-1);
}

/**
 * Split a group of tiles into size-balanced areas along exact tile edges at `refZoom`.
 * Returns [{ suffix, refZoom, bounds: [minX, minY, maxXExcl, maxYExcl], tiles }].
 */
export function splitBySize(tiles, splitBytes = SPLIT_BYTES, maxBytes = MAX_ARCHIVE_BYTES) {
  const totalBytes = tiles.reduce((sum, t) => sum + t.gzipped.length, 0);
  if (totalBytes <= splitBytes || tiles.length < 2) {
    return [{ suffix: '', refZoom: null, bounds: null, tiles }];
  }
  const refZoom = Math.min(...tiles.map((t) => t.z));
  const items = tiles.map((t) => ({
    tile: t,
    rx: projectCoord(t.x, t.z, refZoom),
    ry: projectCoord(t.y, t.z, refZoom),
    bytes: t.gzipped.length,
  }));
  const xs = items.map((i) => i.rx);
  const ys = items.map((i) => i.ry);
  const rootBox = [Math.min(...xs), Math.min(...ys), Math.max(...xs) + 1, Math.max(...ys) + 1];

  const splitQuad = (subset, box, prefix) => {
    const [minX, minY, maxX, maxY] = box;
    const cutX = medianCut(subset, 'rx', minX, maxX);
    if (cutX === null) {
      const cutY = medianCut(subset, 'ry', minY, maxY);
      if (cutY === null) return [{ suffix: prefix, refZoom, bounds: box, tiles: subset.map((i) => i.tile) }];
      const north = subset.filter((i) => i.ry < cutY);
      const south = subset.filter((i) => i.ry >= cutY);
      return [
        ...(north.length ? [{ suffix: `${prefix}-n`, refZoom, bounds: [minX, minY, maxX, cutY], tiles: north.map((i) => i.tile) }] : []),
        ...(south.length ? [{ suffix: `${prefix}-s`, refZoom, bounds: [minX, cutY, maxX, maxY], tiles: south.map((i) => i.tile) }] : []),
      ];
    }
    const west = subset.filter((i) => i.rx < cutX);
    const east = subset.filter((i) => i.rx >= cutX);
    const halves = [
      { label: 'w', items: west, box: [minX, minY, cutX, maxY] },
      { label: 'e', items: east, box: [cutX, minY, maxX, maxY] },
    ];
    const out = [];
    for (const h of halves) {
      if (!h.items.length) continue;
      const [hx0, hy0, hx1, hy1] = h.box;
      const cutY = medianCut(h.items, 'ry', hy0, hy1);
      if (cutY === null) {
        out.push({ suffix: `${prefix}-${h.label}`, refZoom, bounds: h.box, tiles: h.items.map((i) => i.tile) });
        continue;
      }
      const north = h.items.filter((i) => i.ry < cutY);
      const south = h.items.filter((i) => i.ry >= cutY);
      if (north.length) out.push({ suffix: `${prefix}-n${h.label}`, refZoom, bounds: [hx0, hy0, hx1, cutY], tiles: north.map((i) => i.tile) });
      if (south.length) out.push({ suffix: `${prefix}-s${h.label}`, refZoom, bounds: [hx0, cutY, hx1, hy1], tiles: south.map((i) => i.tile) });
    }
    return out;
  };

  let parts = splitQuad(items, rootBox, '');
  // Recursively subdivide any piece still larger than maxBytes.
  const final = [];
  const queue = parts.map((p) => ({ ...p, items: items.filter((i) => p.tiles.includes(i.tile)) }));
  while (queue.length) {
    const part = queue.shift();
    const bytes = part.items.reduce((s, i) => s + i.bytes, 0);
    if (bytes > maxBytes && part.items.length >= 2) {
      const sub = splitQuad(part.items, part.bounds, part.suffix);
      if (sub.length > 1) {
        for (const s of sub) queue.push({ ...s, items: part.items.filter((i) => s.tiles.includes(i.tile)) });
        continue;
      }
    }
    final.push({ suffix: part.suffix, refZoom: part.refZoom, bounds: part.bounds, tiles: part.tiles });
  }
  return final;
}

/**
 * Pack all tile directories in `tilesDir` into PMTiles archives and write `archives.json`.
 * Returns `{ archives, totalTiles }`.
 *
 * Publishing is atomic for a server that is already serving this folder:
 * `wrangler pages dev` (and Cloudflare Pages) answers a missing file with the
 * front page (200 text/html), so a window with no archives.json or .pmtiles
 * serves HTML where JSON or PMTiles bytes are expected. Archive names are
 * content-hashed, so a new build writes new files beside the old ones, swaps
 * archives.json with a rename, and only then deletes the archives the new
 * manifest no longer names. Readers therefore always see one complete build.
 */
export async function packTiles(tilesDir = TILES, options = {}) {
  const entries = await readdir(tilesDir, { withFileTypes: true });
  const dirs = entries.filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name).sort();
  // A packed build has no loose tile directories left (--remove-loose): never
  // let a stray pack call wipe its manifest and archives into an empty build.
  if (!dirs.length) throw new Error(`packTiles: no tile directories in ${tilesDir} to pack`);
  const byFamily = new Map();
  for (const dir of dirs) {
    const family = familyOf(dir);
    if (!byFamily.has(family)) byFamily.set(family, []);
    const tiles = await collectTiles(path.join(tilesDir, dir));
    byFamily.get(family).push(...tiles);
  }

  const archives = [];
  let totalTiles = 0;
  for (const [family, familyTiles] of byFamily) {
    if (!familyTiles.length) continue;
    for (const band of BANDS) {
      const inBand = familyTiles.filter((t) => bandOf(t.z) === band);
      if (!inBand.length) continue;
      const areas = splitBySize(inBand, options.splitBytes, options.maxBytes);
      for (const area of areas) {
        const buf = buildPMTiles(area.tiles);
        // Content-hashed name: a service-worker cache keyed by URL can never serve a stale archive.
        const file = `${family}-${band.name}${area.suffix}-${createHash('sha256').update(buf).digest('hex').slice(0, 12)}.pmtiles`;
        const target = path.join(tilesDir, file);
        // Same content is the same file; otherwise write beside it and rename,
        // so a range read never sees a half-written archive.
        const existing = await readFile(target).catch(() => null);
        if (!existing || !existing.equals(buf)) {
          const tmp = `${target}.${process.pid}.tmp`;
          await writeFile(tmp, buf);
          await rename(tmp, target);
        }
        const minZoom = Math.min(...area.tiles.map((t) => t.z));
        const maxZoom = Math.max(...area.tiles.map((t) => t.z));
        archives.push({
          file,
          family,
          band: band.name,
          minZoom,
          maxZoom,
          ...(area.bounds ? { refZoom: area.refZoom, bounds: area.bounds } : {}),
          tiles: area.tiles.length,
          bytes: buf.length,
        });
        totalTiles += area.tiles.length;
      }
    }
  }

  const manifest = {
    version: 1,
    archives: archives.map(({ tiles: _t, bytes: _b, ...entry }) => entry),
  };
  // Atomic swap: a reader sees either the whole old manifest or the whole new one.
  const manifestPath = path.join(tilesDir, 'archives.json');
  const manifestTmp = `${manifestPath}.${process.pid}.tmp`;
  await writeFile(manifestTmp, `${JSON.stringify(manifest)}\n`);
  await rename(manifestTmp, manifestPath);
  // Only after the new manifest is live, drop archives it no longer names.
  const keep = new Set(archives.map((a) => a.file));
  for (const e of await readdir(tilesDir, { withFileTypes: true })) {
    if (e.isFile() && e.name.endsWith('.pmtiles') && !keep.has(e.name)) {
      await rm(path.join(tilesDir, e.name), { force: true });
    }
  }
  if (options.removeLoose) {
    for (const dir of dirs) await rm(path.join(tilesDir, dir), { recursive: true, force: true });
  }
  return { archives, totalTiles };
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  const result = await packTiles(TILES, { removeLoose: process.argv.includes('--remove-loose') });
  for (const a of result.archives) {
    console.log(`${a.file}: ${a.tiles} tiles, ${(a.bytes / (1024 * 1024)).toFixed(2)} MiB, z${a.minZoom}-${a.maxZoom}${a.bounds ? ` [${a.bounds.join(',')}]` : ''}`);
  }
  console.log(`Packed ${result.totalTiles} tiles into ${result.archives.length} PMTiles archives in public/tiles`);
}
