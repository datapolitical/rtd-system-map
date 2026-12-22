// The ground's tiles as they are committed: one file of tiles end to end (basemap/ground.bin) and
// its index (basemap/ground.json), which says where they came from and where each tile is.
// scripts/basemap.mjs makes them, by hand; scripts/tiles.mjs unpacks them when the site is built.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { featureFilter } from '@maplibre/maplibre-gl-style-spec';
import { sheetStyle } from '../../public/js/sheets/style.js';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { fromVectorTileJs } from '@maplibre/vt-pbf';
import { tilePoint } from './basenames.mjs';

export const DIR = path.resolve(import.meta.dirname, '../../basemap');

/** The ground's tiles, or null when there are none. */
export async function readPack(dir = DIR) {
  let index;
  try { index = JSON.parse(await readFile(path.join(dir, 'ground.json'), 'utf8')); } catch { return null; }
  const bin = await readFile(path.join(dir, 'ground.bin'));
  const keys = Object.keys(index.tiles);
  return {
    ...index,
    count: keys.length,
    // Each tile is kept gzipped, to keep the file small enough for git; the site serves it plain.
    *tiles() { for (const key of keys) { const [at, length] = index.tiles[key]; yield [key, gunzipSync(bin.subarray(at, at + length))]; } },
  };
}

/** Writes `tiles` ([key "z/x/y", bytes]) and what is said of them. */
export async function writePack(about, tiles, dir = DIR) {
  await mkdir(dir, { recursive: true });
  const index = {};
  let at = 0;
  const sorted = [...tiles].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })).map(([k, b]) => [k, gzipSync(b, { level: 9 })]);
  for (const [key, bytes] of sorted) { index[key] = [at, bytes.length]; at += bytes.length; }
  await writeFile(path.join(dir, 'ground.bin'), Buffer.concat(sorted.map(([, b]) => b)));
  await writeFile(path.join(dir, 'ground.json'), `${JSON.stringify({ ...about, tiles: index }, null, 0)}\n`);
}

/**
 * The place fields bakePlaces (#331) writes onto a ground tile's place features
 * at unpack (scripts/tiles.mjs), from the basenames plan. The style's planned
 * place layers (place-<n>-planned) read `side` and `place_station` (a station
 * of the place's name stands at it); the baked centre is carried for the
 * plan's record. No planet tile holds these fields, so the committed pack
 * can never owe them: groundNeeds exempts them, and a tile unpacked without a
 * plan simply never matches the planned layer (the fallback draws the place).
 */
export const BAKED_PLACE_FIELDS = ['side', 'place_lon', 'place_lat', 'place_moved', 'place_station'];

/**
 * What the map reads of the ground, from its style in both themes: each layer of the tiles it draws
 * and the properties it asks of them, apart from the fields the bake supplies (BAKED_PLACE_FIELDS).
 * The page's own question of the places (main.js, which towns
 * are cut off at the screen's edge) asks for the same ones its place layers do.
 */
export function groundNeeds() {
  const needs = {};
  const fields = (x, into) => {
    if (!Array.isArray(x)) { if (x && typeof x === 'object') Object.values(x).forEach((v) => fields(v, into)); return; }
    if ((x[0] === 'get' || x[0] === 'has') && typeof x[1] === 'string' && x.length === 2) into.add(x[1]);
    x.forEach((v) => fields(v, into));
  };
  for (const theme of ['light', 'dark']) {
    for (const l of sheetStyle(theme, [], [], { routeLines: true }).layers) {
      if (l.source !== 'ground') continue;
      const into = (needs[l['source-layer']] ??= new Set());
      fields([l.filter, l.layout, l.paint], into);
    }
  }
  // The bake-supplied fields are the bake's to provide, not the pack's (see BAKED_PLACE_FIELDS).
  for (const f of BAKED_PLACE_FIELDS) needs.place?.delete(f);
  return Object.fromEntries(Object.entries(needs).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, [...v].sort()]));
}

/**
 * Whether the map draws a feature from a tile of zoom `z` (the deepest, `maxzoom`, is also drawn
 * larger closer in): some ground layer showing at a zoom that tile is drawn at takes it. Anything
 * else the tile can leave out, and the map is drawn the same. The style is made without RTD's
 * district, which names every town rather than only those inside it, so nothing the page names
 * is left out.
 */
export function groundDraws(maxzoom) {
  const draws = [];
  for (const theme of ['light', 'dark']) {
    for (const [i, l] of sheetStyle(theme, [], [], { routeLines: true }).layers.entries()) {
      if (l.source !== 'ground') continue;
      const { filter } = featureFilter(l.filter, `layers[${i}].filter`);
      draws.push({ layer: l['source-layer'], from: l.minzoom ?? 0, to: l.maxzoom ?? 24, filter });
    }
  }
  return (z, layer, feature) => draws.some((d) => d.layer === layer && d.from < (z === maxzoom ? 24 : z + 1) && d.to > z && d.filter({ zoom: z }, feature));
}

/**
 * What the build reads of the ground beyond what the style draws, for its own
 * lettering (#242: areas and rivers lettered the way printed maps do). The
 * pack keeps these even though no style layer reads them yet, so the build
 * can place their names; the style's needs alone would drop them the moment
 * the style stops reading names (docs/zoom-consistency-proposal.md, §4, "the
 * build's own needs have to be declared").
 *
 * - Rivers carry their name on the `waterway` line the style already draws:
 *   the pack keeps only `class` today, and drops `name`.
 * - Lakes carry their name on OpenMapTiles' `water_name` layer, a centreline
 *   (large lakes) or a point (small ones) the schema makes only for the
 *   water bodies worth labelling. The pack keeps no part of it today.
 *
 * The names themselves come from OpenStreetMap through OpenMapTiles, in the
 * same planet file scripts/basemap.mjs already reads: nothing new to follow.
 */
export function groundBuildNeeds() {
  return {
    waterway: ['name'],
    water_name: ['name', 'class', 'intermittent'],
  };
}

/**
 * Whether the build keeps a ground feature the style does not draw. It only
 * covers the layers `groundBuildNeeds` adds beyond the style; a feature the
 * style draws is kept by `groundDraws` as before. A water body is kept only
 * if it is named, so the pack carries the labels the build can place and
 * nothing else.
 */
export function groundBuildDraws() {
  return (z, layer, feature) =>
    layer === 'water_name' && feature.properties.name != null && feature.properties.name !== '';
}

/**
 * The union of two or more layer→fields needs, as scripts/basemap.mjs trims
 * by: one entry per layer, its fields merged without repeats. `groundNeeds`
 * and `groundBuildNeeds` both name `waterway`, and the style's `class` must
 * stay beside the build's `name`.
 */
export function mergeNeeds(...maps) {
  const out = {};
  for (const map of maps) {
    for (const [layer, fields] of Object.entries(map)) {
      out[layer] = [...new Set([...(out[layer] ?? []), ...fields])];
    }
  }
  return out;
}


/** A tile point's longitude/latitude (see basenames.mjs, tilePoint). */
export const tilePointOf = tilePoint;

/** Tile coordinates for a lon/lat point — tilePoint's inverse. */
export function tileCoordsFor([lon, lat], z, extent, tx, ty) {
  const world = 2 ** z;
  const gx = ((lon + 180) / 360) * world;
  const rad = (lat * Math.PI) / 180;
  const gy = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * world;
  return [Math.round((gx - tx) * extent), Math.round((gy - ty) * extent)];
}

/**
 * Bakes the basenames plan (#331 stage 1) into one ground tile's place
 * features: each matched place gains `side` and its planned centre
 * (`place_lon`/`place_lat`, 6dp as the plan writes them), and `place_station`
 * when the plan found its own station at it (the place gives its name to the
 * station, style.js). Joining is by
 * name+point: class and uppercased text must match, and the nearest plan
 * entry to the feature's own point wins (a plan centre may have moved by the
 * plan's move reach, MOVE_BY metres scaled on the wider drawings, from the
 * tile's point). Geometry is never touched and
 * unmatched features and other layers pass through unchanged. For a moved
 * centre the feature geometry is emitted at the planned point
 * (`place_lon`/`place_lat`, with `place_moved` set) — the planned point emit
 * (#331 stage 3): MapLibre anchors a symbol at its geometry, so the planned
 * centre must become the geometry. Side-only places keep their own point.
 * Returns `{ bytes, baked }`; `bytes` is the input when nothing matched.
 */
export function bakePlaces(bytes, key, plan) {
  if (!plan?.names?.length) return { bytes, baked: 0 };
  const [z, tx, ty] = key.split('/').map(Number);
  const tile = new VectorTile(new PbfReader(bytes));
  const place = tile.layers.place;
  if (!place?.length) return { bytes, baked: 0 };
  const byName = new Map();
  for (const n of plan.names) {
    const k = `${n.cls}|${n.text}`;
    byName.set(k, [...(byName.get(k) ?? []), n]);
  }
  let baked = 0;
  const layers = {};
  for (const name of Object.keys(tile.layers)) {
    const layer = tile.layers[name];
    const features = [];
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i);
      const properties = { ...f.properties };
      let geometry = null;
      if (name === 'place' && properties.name) {
        const cands = byName.get(`${properties.class}|${String(properties.name).toUpperCase()}`) ?? [];
        const geom = f.loadGeometry();
        const p = geom[0]?.[0];
        if (cands.length && p) {
          const at = tilePoint([p.x, p.y], z, layer.extent, tx, ty);
          let best = null, bestD = Infinity;
          for (const n of cands) {
            const d = (n.at[0] - at[0]) ** 2 + (n.at[1] - at[1]) ** 2;
            if (d < bestD) { bestD = d; best = n; }
          }
          if (best) {
            const [mx, my] = tileCoordsFor(best.at, z, layer.extent, tx, ty);
            const moved = mx !== p.x || my !== p.y;
            // The planet's tiles carry each place in the 3×3 tiles around it,
            // with points up to one tile past the edge. A moved centre there
            // can fall past MapLibre's allowed tile extent (±2×extent,
            // maplibre-gl load_geometry.ts), which clamps the point and warns
            // "Geometry exceeds allowed extent" (#1122). The place's own tile
            // emits the moved centre in range, so omit this out-of-range copy.
            if (moved && (Math.abs(mx) > 2 * layer.extent || Math.abs(my) > 2 * layer.extent)) continue;
            properties.side = best.side ?? 'center';
            properties.place_lon = Math.round(best.at[0] * 1e6) / 1e6;
            properties.place_lat = Math.round(best.at[1] * 1e6) / 1e6;
            if (best.sharedStation) properties.place_station = true;
            if (moved) {
              properties.place_moved = true;
              geometry = geom.map((ring, ri) => ri === 0 ? ring.map((q, qi) => qi === 0 ? { x: mx, y: my } : q) : ring);
            }
            baked++;
          }
        }
      }
      features.push({ type: f.type, id: f.id, properties, loadGeometry: () => geometry ?? f.loadGeometry() });
    }
    if (!features.length) continue;
    layers[name] = { name, version: 2, extent: layer.extent, length: features.length, feature: (i) => features[i] };
  }
  if (!baked) return { bytes, baked: 0 };
  return { bytes: Buffer.from(fromVectorTileJs({ layers })), baked };
}
