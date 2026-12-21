// The tiles the page reads, in public/tiles/ (git ignores it): each sheet and its route lines
// cut into vector tiles, and the ground's tiles unpacked from basemap/ (scripts/basemap.mjs).
// Every build runs this: it makes them from the built data and the committed basemap, the same every
// time, so the phone only reads tiles instead of cutting a sheet's whole drawing itself
// (DESIGN.md, "Quality floor").
//
// A sheet is cut exactly as MapLibre cut its GeoJSON on the phone: the same library
// (geojson-vt, the version MapLibre pins) with the options MapLibre gave it, so the tiles, and
// the drawing made from them, are the same.
//
//   node scripts/tiles.mjs
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { GeoJSONVT } from '@maplibre/geojson-vt';
import { fromGeojsonVt } from '@maplibre/vt-pbf';
import { DRAWINGS, TILING, TILE_LAYER, drawingTileZooms, listKey } from '../public/js/sheets/style.js';
import { bakePlaces, readPack } from './lib/basemap.mjs';
import { packTiles } from './pack-tiles.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA = path.join(ROOT, 'public/data');
const OUT = path.join(ROOT, 'public/tiles');
// MapLibre cuts GeoJSON into tiles 8192 units across (its EXTENT), and its options are in px of a
// 512 px tile (geojson_source.ts, _pixelsToTileUnits). Cut coarser, at a vector tile's usual 4096,
// every line and label moved by up to half a unit and the drawing was not the same.
const EXTENT = 8192;
const units = (px) => (px * EXTENT) / 512;

const lon2x = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
const lat2y = (lat, z) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};
const each = (c, f) => (typeof c[0] === 'number' ? f(c) : c.forEach((d) => each(d, f)));

// MapLibre's LineBucket discards consecutive equal vertices before drawing. Do
// that after the cut's integer rounding, so the phone need not parse them (#193).
// Keep separate lettering paths (bus-label, bus-street, hall-name) intact. Bus
// paths also feed style.js's keep-off-bus, express-shield, airport-plane and
// pair-plane symbols: pixel comparisons must cover those and the line layers.
// Keep this allowlist conservative when the style adds kinds or consumers.
// Rail's solid lines can also omit exactly collinear interiors, keeping bends
// and reversals. Its invisible keep-off symbols still need pixel verification.
// Bus paths keep collinear points (dash phase and along-line symbols). No
// tolerance, precision change, or joining of separate parts is allowed here.
// Audit sheetStyle's rail/rail-rim/rail-casing and keep-off when they change;
// tiles-compact.test guards the solid paint assumption in both themes.
// RAIL_KINDS in sheets.mjs also includes station/letter features, so it is not
// this list of line-geometry consumers.
const STROKES = new Set(['bus', 'bus-pair', 'rail', 'route-line']);
const continuesStraight = (a, b, c) => {
  const [ax, ay] = [b[0] - a[0], b[1] - a[1]];
  const [bx, by] = [c[0] - b[0], c[1] - b[1]];
  return ax * by === ay * bx && ax * bx + ay * by > 0;
};
function trimLineVertices(tile) {
  // getTile returns the index's cached object; leave it available for another
  // encoder (including a wrapped tile alias) exactly as the index made it.
  return { ...tile, features: tile.features.map((f) => {
    if (f.type !== 2 || !STROKES.has(f.tags?.kind)) return f;
    return { ...f, geometry: f.geometry.map((line) => {
      const kept = [];
      for (const p of line) {
        const last = kept.at(-1);
        if (last && p[0] === last[0] && p[1] === last[1]) continue;
        while (f.tags.kind === 'rail' && kept.length > 1 && continuesStraight(kept.at(-2), kept.at(-1), p)) kept.pop();
        kept.push(p);
      }
      return kept.length >= 2 ? kept : line;
    }) };
  }) };
}

/** Reads a drawing for cutting: a list (a label's offset) goes in as its text, the way the style
 * looks it up (style.js, listKey), and the drawing's lon/lat bounds come back with it. */
export function prepare(data) {
  let [w, s, e, n] = [180, 90, -180, -90];
  for (const f of data.features) {
    for (const [k, v] of Object.entries(f.properties ?? {})) if (Array.isArray(v)) f.properties[k] = listKey(v);
    each(f.geometry.coordinates, ([x, y]) => { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); });
  }
  return { data, bounds: [w, s, e, n] };
}

/** Stable, unique tile ids for Live's bus strokes, plus a compact index of their route
 * memberships. State is installed for the whole drawing, including tiles not loaded yet. */
export function liveRouteGroups(data) {
  const used = new Set(data.features.map((f) => f.id).filter((id) => id != null));
  const groups = new Map();
  let next = 0;
  for (const f of data.features) {
    const p = f.properties ?? {};
    if (!['bus', 'bus-pair'].includes(p.kind) || typeof p.routes !== 'string') continue;
    if (f.id == null) {
      while (used.has(next)) next++;
      f.id = next++; used.add(f.id);
    }
    if (!groups.has(p.routes)) groups.set(p.routes, []);
    groups.get(p.routes).push(f.id);
  }
  return [...groups];
}

/** Cuts one drawing's features into `name`'s tiles; returns how many it wrote. */
export async function cutData(data, name, { minzoom, maxzoom }, out = OUT) {
  const { bounds: [w, s, e, n] } = prepare(data);
  // As MapLibre's GeoJSON source makes its index (geojson_source.ts, geojson_worker_source.ts).
  const index = new GeoJSONVT(data, {
    buffer: units(TILING.buffer), tolerance: units(TILING.tolerance), extent: EXTENT, maxZoom: maxzoom,
    lineMetrics: false, generateId: false, cluster: false, updateable: true, coordinates: 'lngLat', wrap: true,
  });
  let written = 0;
  for (let z = minzoom; z <= maxzoom; z++) {
    // A tile's margin reaches past the drawing, so the tiles one beyond its edges may hold some.
    for (let x = lon2x(w, z) - 1; x <= lon2x(e, z) + 1; x++) {
      for (let y = lat2y(n, z) - 1; y <= lat2y(s, z) + 1; y++) {
        const tile = index.getTile(z, x, y);
        if (!tile?.features.length) continue;
        await mkdir(path.join(out, name, `${z}`, `${x}`), { recursive: true });
        await writeFile(path.join(out, name, `${z}`, `${x}`, `${y}.pbf`), fromGeojsonVt({ [TILE_LAYER]: trimLineVertices(tile) }, { version: 2, extent: EXTENT }));
        written++;
      }
    }
  }
  return written;
}

/** Cuts one GeoJSON file into `name`'s tiles; returns how many it wrote. */
export async function cut(file, name, zooms, out = OUT) {
  return cutData(JSON.parse(await readFile(file, 'utf8')), name, zooms, out);
}

/** Writes the ground's tiles out of the committed pack; returns how many. */
export async function unpackGround(out = OUT) {
  const pack = await readPack();
  if (!pack) return 0;
  // #331 stage 1: bake the basenames plan's centre+side into the ground's
  // place features when a plan was built (npm run build:basenames). No plan
  // (a fresh checkout, or before build:basenames) unpacks the pack as-is.
  // The bake writes side+centre, and emits a moved centre as the geometry; the planned place layers read both.
  let plan = null;
  try { plan = JSON.parse(await readFile(path.join(DATA, 'basenames.json'), 'utf8')); } catch { plan = null; }
  let baked = 0;
  for (const [key, bytes] of pack.tiles()) {
    const [z, x, y] = key.split('/');
    const r = plan ? bakePlaces(bytes, key, plan) : { bytes, baked: 0 };
    baked += r.baked;
    await mkdir(path.join(out, 'ground', z, x), { recursive: true });
    await writeFile(path.join(out, 'ground', z, x, `${y}.pbf`), r.bytes);
  }
  if (plan) console.log(`tiles: baked centre+side into ${baked} ground place features from basenames.json`);
  return pack.count;
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  // npm install runs this (postinstall), and a fresh checkout has no built data: public/data is
  // made on our machine by npm run build:data and is not in git. Nothing to cut yet.
  if (!(await readFile(path.join(DATA, 'sheets.json')).then(() => true, () => false))) {
    console.log('tiles: public/data is not built here (run `npm run build:data`); nothing cut');
    process.exit(0);
  }
  if (!(await readFile(path.join(DATA, 'sheet-1.5.geojson')).then(() => true, () => false))) {
    console.log('tiles: the smooth zoom drawings are not built here (run `npm run build:sheets`); nothing cut');
    process.exit(0);
  }
  // Clear only the loose tile folders, keeping the previous build's archives.json
  // and .pmtiles on disk until packTiles swaps in the new manifest: a dev server
  // already serving this directory keeps answering with the old complete build
  // instead of the host's HTML fallback for missing files.
  for (const entry of await readdir(OUT, { withFileTypes: true }).catch(() => [])) {
    if (entry.isDirectory() && !entry.name.startsWith('.')) await rm(path.join(OUT, entry.name), { recursive: true, force: true });
  }
  let sheets = 0;
  const liveGroups = {};
  for (const s of DRAWINGS) {
    const data = JSON.parse(await readFile(path.join(DATA, `sheet-${s.id}.geojson`), 'utf8'));
    liveGroups[`sheet-${s.id}`] = liveRouteGroups(data);
    sheets += await cutData(data, `sheet-${s.id}`, drawingTileZooms(s));
    sheets += await cut(path.join(DATA, `sheet-${s.id}-routes.geojson`), `routes-${s.id}`, drawingTileZooms(s));
  }
  await writeFile(path.join(DATA, 'live-groups.json'), JSON.stringify(liveGroups));
  const ground = await unpackGround();
  if (!ground) console.log('tiles: no basemap in basemap/ (run `npm run build:basemap`): the map draws no ground');
  const packed = await packTiles(OUT);
  console.log(`Cut ${sheets} sheet tiles and unpacked ${ground} ground tiles into public/tiles; packed ${packed.totalTiles} tiles into ${packed.archives.length} PMTiles archives`);
}
