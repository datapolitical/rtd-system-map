// The base map's place names, read from our own copy of the ground and placed
// by the build (#235; plan #129, step 4).
//
// OpenMapTiles writes a place's name into the deepest tile that holds it, and
// our copy of the ground keeps every name at zoom 14 (`basemap/`, #213). The
// page's own place layers then let MapLibre decide where each name goes and
// which names fit, so a neighbourhood name arrives when the tiles first carry
// it (zoom 14) and takes a place a route list may already hold.
//
// This module makes the build the one that decides. It reads the names the
// ground holds, keeps the classes the page letters (style.js, `place-<n>`),
// records the first zoom the tiles carry each one at, and places them against
// the room every other label in a drawing takes. Placement happens once for
// every drawing from the name's first zoom to the closest, at one ground
// position, so zooming in only adds: a name never changes place or goes.
//
// Stage 1 of #235 is these names at 13 and 14. It is enough for them alone;
// street names and shields are stage 2, after #155 and the lettering plan
// (#234). Nothing here hardcodes RTD's network or the ground's contents.

import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { textWidth } from '../glyphs.mjs';
import { SIZES, metresPerPixel, toPx } from './sheets.mjs';
import { BUS_NUMBER_FROM, BUS_STREET_FROM, PLACE_MAJOR_RANK, PLACE_SIZE, ROW_HEIGHT, placeClassesAt, sample } from '../../public/js/sheets/style.js';

// The classes the page letters from the first sheet that draws neighbourhoods
// inward, most important first. This is style.js's `classes` at `place-<n>`
// for n >= 3, and the order of its `symbol-sort-key`.
export const PLACE_CLASSES = ['suburb', 'quarter', 'neighbourhood'];
// Cities and towns (#331, after the hall anchors #762): the same one common
// plan now records them too, centre and side, instead of each drawing's
// place layer letting MapLibre re-decide per viewport. `ALL_PLACE_CLASSES`
// is the order the page letters them in (style.js, `place-<n>`).
export const CITY_CLASSES = ['city', 'town'];
export const ALL_PLACE_CLASSES = [...CITY_CLASSES, ...PLACE_CLASSES];
// The sides a planned place may take: its own point, or a named side of it.
// The renderer reads `side` when a tile carries it and keeps today's
// variable anchors when it does not (style.js, `place-<n>-planned`).
export const PLACE_SIDES = ['center', 'top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right'];
// A major city's name is set larger (style.js, `place-<n>` major case), so
// its planned box must be measured at that size, not the plain place size.
const sizeForName = (name, size) => (name.cls === 'city' && Number(name.rank) <= PLACE_MAJOR_RANK ? size + 2 : size);
// The page's own type for these names: medium weight, uppercase, with the
// style's letter spacing and padding (style.js, `place-<n>`).
export const PLACE_FONT = 'Overpass Medium';
export const PLACE_SPACING = 0.22;
export const PLACE_PAD = 4;

// How far a name may move, in metres, to keep off a label already placed.
// The least move that clears wins, so a name stays as near its place as the
// room allows.
export const MOVE_BY = [0, 40, 80, 130, 200, 300, 450, 650, 850];

// A place whose station stands at it is not lettered twice (style.js): the
// station's own name says the place. Only a station within this many metres
// of the place's point counts as at it. A town's own station is a kilometre
// or two from its centre, while Sheridan, Colorado was hidden by a station
// named Sheridan about 10 km away on Sheridan Blvd (#1147): two kilometres
// keeps the same-place cases and frees the namesakes that are separate places.
export const STATION_AT_PLACE_METRES = 2000;

/** Metres between two [lon, lat] points, near enough at a district's scale. */
export function metresBetween([lon1, lat1], [lon2, lat2]) {
  const k = (Math.PI / 180) * 6371000;
  return Math.hypot((lon2 - lon1) * k * Math.cos(((lat1 + lat2) / 2) * Math.PI / 180), (lat2 - lat1) * k);
}

/**
 * Marks each name whose own station stands at it with `sharedStation: true`.
 * `stationPoints` maps an uppercased station name to the [lon, lat] points its
 * name is drawn at. A name with no station of its name, or none within
 * `maxMetres`, is returned unchanged.
 */
export function markSharedStations(names, stationPoints, maxMetres = STATION_AT_PLACE_METRES) {
  return names.map((n) => {
    const points = stationPoints.get(n.name.toUpperCase()) ?? [];
    return points.some((p) => metresBetween(n.at, p) <= maxMetres) ? { ...n, sharedStation: true } : n;
  });
}

// The grid that holds the room labels take. Cells are small enough to keep a
// drawing's check cheap and large enough that a 40 km drawing is not one
// entry per pixel.
const CELL = 16;

const rankOf = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 99;
};

/** A place's point, in longitude and latitude, from a tile's own coordinates. */
export function tilePoint([x, y], z, extent, tx, ty) {
  const world = 2 ** z;
  const lon = ((tx + x / extent) / world) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * (ty + y / extent)) / world;
  return [lon, (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)))];
}

// A tile's place layer as name records. The ground keeps only the layers and
// properties the page draws, so anything here is a name the map may show.
function placesInTile(bytes, key, classes = PLACE_CLASSES) {
  const [z, tx, ty] = key.split('/').map(Number);
  const layer = new VectorTile(new PbfReader(bytes)).layers.place;
  if (!layer) return [];
  const out = [];
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i);
    const { name, class: cls, rank } = f.properties;
    if (!name || !classes.includes(cls)) continue;
    // The style does not set a register entry ("… Historic District"): a name
    // people use for where they are, not a listing (style.js, place-<n>).
    if (/historic district/i.test(name)) continue;
    for (const ring of f.loadGeometry()) {
      for (const p of ring) out.push({ name, cls, rank: rankOf(rank), at: tilePoint([p.x, p.y], z, layer.extent, tx, ty), zoom: z });
    }
  }
  return out;
}

// One record per name and point: a place on a tile's edge is written into
// every tile that edge touches, and the same place is carried from zoom to
// zoom. Names that genuinely occur twice stay two records; they are two
// places with one name.
const keyOf = (r) => `${r.cls}|${r.name}|${r.at.map((v) => v.toFixed(5)).join(',')}`;

/**
 * Every place name the ground holds, at every zoom it holds them, one record
 * per name and point, with `from`: the shallowest zoom its point is drawn at.
 * Returns `{ names, counts }`; `counts` is per zoom and class, for the report.
 */
export function readPlaces(pack, { zooms = null, classes = PLACE_CLASSES } = {}) {
  const found = new Map();
  for (const [key, bytes] of pack.tiles()) {
    const z = Number(key.split('/')[0]);
    if (zooms && !zooms.includes(z)) continue;
    for (const r of placesInTile(bytes, key, classes)) {
      const k = `${z}|${keyOf(r)}`;
      if (!found.has(k)) found.set(k, r);
    }
  }
  const counts = {};
  for (const r of found.values()) {
    counts[r.zoom] ??= { names: 0, classes: {} };
    counts[r.zoom].names++;
    counts[r.zoom].classes[r.cls] = (counts[r.zoom].classes[r.cls] ?? 0) + 1;
  }
  const { names, deepZoom } = chainPlaces([...found.values()]);
  return { names, counts, deepZoom };
}

/** Records (one per zoom, name and point) to the deepest zoom's places, each with `from`. */
export function chainPlaces(records) {
  const zooms = [...new Set(records.map((r) => r.zoom))].sort((x, y) => y - x);
  const deepZoom = zooms[0];
  const classesAtDeep = new Set(records.filter((r) => r.zoom === deepZoom).map((r) => r.cls));
  const names = records.filter((r) => r.zoom === deepZoom).map((r) => ({ ...r, from: deepZoom }));
  // Walk outward one zoom at a time. Each place at a shallower zoom takes the
  // nearest same-name, same-class place one zoom deeper that no other place has
  // taken (one to one), so repeated names stay separate places and a point the
  // tiles moved by more than a pixel is still followed. A place with no match
  // deeper starts its own chain (#331): cities and towns are carried by the
  // shallower tiles and absent from the deepest, so rooting only at the
  // deepest zoom would lose them entirely. Its `to` is then its deepest zoom,
  // and the planner checks it only on the drawings it appears on.
  let deeper = names.map((r) => ({ r, root: r }));
  for (const z of zooms.slice(1)) {
    const here = records.filter((r) => r.zoom === z);
    const pairs = [];
    for (const [i, r] of here.entries()) {
      for (const [j, d] of deeper.entries()) {
        if (d.r.cls !== r.cls || d.r.name !== r.name) continue;
        const dist = pixelGap(d.r.at, r.at, d.r.zoom);
        if (dist <= MATCH_PX) pairs.push({ i, j, dist });
      }
    }
    pairs.sort((a, b) => a.dist - b.dist || a.i - b.i || a.j - b.j);
    const takenHere = new Set(), takenDeep = new Set(), next = [];
    for (const { i, j } of pairs) {
      if (takenHere.has(i) || takenDeep.has(j)) continue;
      takenHere.add(i);
      takenDeep.add(j);
      deeper[j].root.from = Math.min(deeper[j].root.from, z);
      next.push({ r: here[i], root: deeper[j].root });
    }
    // No deeper match: a place of a class the deepest zoom never carries
    // (city/town) starts its own chain at this zoom. Classes the deepest
    // zoom does carry keep the old rule — an unmatched shallower record is
    // a moved point, not a new place.
    for (const [i, r] of here.entries()) {
      if (takenHere.has(i) || classesAtDeep.has(r.cls)) continue;
      const root = { ...r, from: z };
      names.push(root);
      next.push({ r, root });
    }
    deeper = next;
  }
  return { names, deepZoom };
}

// How far the tiles may carry one place between two zooms: simplification
// moves a point, so a pixel is too tight (#265).
const MATCH_PX = 4;
const pixelGap = (a, b, zoom) => {
  const [p, q] = [toPx(a, zoom), toPx(b, zoom)];
  return Math.hypot(p[0] - q[0], p[1] - q[1]);
};

/** The drawings a plan must be checked on: every one at or past `firstZoom`. Names
 * that are missing a drawing were never checked there, so the caller stops. */
export function drawingsNeeded(sheets, firstZoom, has) {
  const need = sheets.filter((s) => s.zoom >= firstZoom);
  return { need, missing: need.filter((s) => !has(s)) };
}

/** The box a name takes when its text is centred on `at`, at `zoom` and `size`. */
export function nameBox(text, at, zoom, size) {
  const [x, y] = toPx(at, zoom);
  const w = textWidth(text, PLACE_FONT, size, PLACE_SPACING) + 2 * PLACE_PAD;
  const h = size * 1.12 + 2 * PLACE_PAD;
  return [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
}

// #331 stage 2: the box a name takes standing on a `side` of its point, as the
// renderer's variable anchor sets it (the point at that edge of the text, a
// small gap clear). `center` is nameBox. Shared by placement and checkPlan so
// a planned side reserves exactly the room the plan check audits.
export const SIDE_GAP = 6;
export function sideBox(text, at, zoom, size, side = 'center') {
  const box = nameBox(text, at, zoom, size);
  if (side === 'center') return box;
  const w = box[2] - box[0], h = box[3] - box[1];
  const east = side.includes('right') ? -(w / 2 + SIDE_GAP) : side.includes('left') ? w / 2 + SIDE_GAP : 0;
  const north = side.includes('bottom') ? -(h / 2 + SIDE_GAP) : side.includes('top') ? h / 2 + SIDE_GAP : 0;
  return [box[0] + east, box[1] + north, box[2] + east, box[3] + north];
}
// Sides tried, most readable first, when no centre move clears (#331 stage 2).
export const SIDE_ORDER = ['top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right'];

/** The room labels take in one drawing, as boxes on a grid. */
export class Room {
  constructor(cell = CELL) {
    this.cell = cell;
    this.grid = new Map();
    this.all = [];
  }

  add(box) {
    this.all.push(box);
    for (let x = Math.floor(box[0] / this.cell); x <= Math.floor(box[2] / this.cell); x++) {
      for (let y = Math.floor(box[1] / this.cell); y <= Math.floor(box[3] / this.cell); y++) {
        const k = `${x},${y}`;
        const at = this.grid.get(k);
        if (at) at.push(box);
        else this.grid.set(k, [box]);
      }
    }
  }

  /** Whether `box` touches a box already taken. */
  hits(box) {
    for (let x = Math.floor(box[0] / this.cell); x <= Math.floor(box[2] / this.cell); x++) {
      for (let y = Math.floor(box[1] / this.cell); y <= Math.floor(box[3] / this.cell); y++) {
        for (const o of this.grid.get(`${x},${y}`) ?? []) {
          if (box[0] < o[2] && o[0] < box[2] && box[1] < o[3] && o[1] < box[3]) return true;
        }
      }
    }
    return false;
  }
}

const boxesAlong = (path, radius, room) => {
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.max(1, radius)));
    for (let k = 0; k <= n; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / n;
      const y = a[1] + ((b[1] - a[1]) * k) / n;
      room.add([x - radius, y - radius, x + radius, y + radius]);
    }
  }
};

const pointsOf = (coords, out = []) => {
  if (typeof coords[0] === 'number') out.push(coords);
  else coords.forEach((c) => pointsOf(c, out));
  return out;
};

// A MultiLineString's parts, each on its own: joining the end of one sketch to
// the start of the next would take room where no line runs.
const lineParts = (coords, out = []) => {
  if (!coords.length) return out;
  if (typeof coords[0][0] === 'number') out.push(coords);
  else coords.forEach((c) => lineParts(c, out));
  return out;
};

/**
 * The room a sheet's own labels take: rail, a line's letter, station names,
 * route lists and bus street names. The page's place layers sit after these
 * (style.js), and a place name never covers rail or a station.
 */
export function roomOfSheet(drawn, sheet) {
  const room = new Room();
  const { id, zoom } = sheet;
  // The room is the sheet's own lettering (style.js): bus route numbers and
  // their street names are not drawn on the widest drawings, so they take no
  // room there. Reserving them at z8.75/z10 kept every wide city off its point.
  const numbers = id >= BUS_NUMBER_FROM;
  const streets = id >= BUS_STREET_FROM;
  const listSize = SIZES.busLabelSize[id];
  const px = (c) => toPx(c, zoom);
  const path = (f) => pointsOf(f.geometry.coordinates).map(px);
  for (const f of drawn.features) {
    const p = f.properties ?? {};
    if (!f.geometry) continue;
    if (p.kind === 'rail') {
      for (const part of lineParts(f.geometry.coordinates)) boxesAlong(part.map(px), SIZES.rail[id] / 2 + SIZES.gap[id] / 2, room);
    } else if (p.kind === 'letter') {
      const r = (p.small ? SIZES.nameLetter[id] : SIZES.letterDisc[id]) + 1;
      for (const [x, y] of path(f)) room.add([x - r, y - r, x + r, y + r]);
    } else if (numbers && p.kind === 'bus-label' || streets && p.kind === 'bus-street' && !p.spare) {
      // A spare street name only fills free room (sheets.mjs, fillNames): a place name keeps its own.
      // The figures' one row and its halo, along the stretch they are set on.
      for (const part of lineParts(f.geometry.coordinates)) boxesAlong(part.map(px), listSize * 0.6 + 4, room);
    } else if (numbers && p.kind === 'bus-stack') {
      // A list too long for its stretch is stacked in two rows, turned with the
      // street (style.js, busStack): the upright box around the turned text.
      const [x, y] = path(f)[0];
      const rows = String(p.label ?? '').split('\n');
      const wide = Math.max(...rows.map((t) => textWidth(t, 'Overpass SemiBold', listSize, 0.02)));
      const tall = rows.length * listSize * ROW_HEIGHT;
      const a = ((Number(p.angle) || 0) * Math.PI) / 180;
      const hx = (Math.abs(Math.cos(a)) * wide + Math.abs(Math.sin(a)) * tall) / 2 + 4;
      const hy = (Math.abs(Math.sin(a)) * wide + Math.abs(Math.cos(a)) * tall) / 2 + 4;
      room.add([x - hx, y - hy, x + hx, y + hy]);
    } else if (p.kind === 'station' && p.shape === 'name' && p.bx && !p.alt && !p.edge) {
      const [x, y] = path(f)[0];
      const [x0, y0, x1, y1] = String(p.bx).split(',').map(Number);
      room.add([x + x0 - PLACE_PAD, y + y0 - PLACE_PAD, x + x1 + PLACE_PAD, y + y1 + PLACE_PAD]);
    }
  }
  return room;
}

// --- the ground-name adapter (#235 <-> the common planner, #331) -------------
//
// The common lettering planner (#234/#331) needs ground names on the same
// footing as the labels it places: which names may be lettered, where their
// ink falls on each drawing, and which ink is already reserved for transit.
// This is that one contract, and nothing more: it converts records and places
// nothing (inventory row 7800388133: "adapter contract only ... no placement
// change").
//
// - candidates: one per ground name the basenames plan placed, lowest
//   priority, with its stable id, class, text, one ground point, side, active
//   range and the box its ink takes on each drawing it lives on.
// - obstacles: one per stop of a non-place label in the common plan, with the
//   label that owns it and its rotated ink box. Place names are not obstacles:
//   they are the candidates.
//
// A planner places a candidate only where its box meets no obstacle, so
// ground lettering cannot later steal reserved transit-label room (Principle 4:
// every label clearly belongs to one thing; Principle 5: the map is calm, not
// crowded).

/** The adapter record shape. Bump when a field changes meaning. */
export const GROUND_NAME_CONTRACT = 1;
/** Ground names come after every transit kind (lettering-plan.mjs RANK). */
export const GROUND_NAME_PRIORITY = 100;

/**
 * The ground names a common planner may letter, from the basenames plan
 * (#235). Each candidate carries the drawings between its `from` and `to`
 * zoom that letter its class, and the exact ink box `placeBaseNames` reserved
 * (`sideBox`: the page's type, spacing and padding, a major city at its
 * larger size). A name with no such drawing keeps an empty list: the plan
 * itself is inconsistent there (checkPlan reports it), and this adapter does
 * not invent a drawing.
 */
export function groundNameCandidates(basenames, { priority = GROUND_NAME_PRIORITY } = {}) {
  const frames = [...(basenames?.frames ?? [])].sort((a, b) => a.zoom - b.zoom);
  return (basenames?.names ?? []).map((n) => {
    const side = n.side ?? 'center';
    const drawings = [];
    for (const f of frames) {
      if (f.zoom < n.from || f.zoom > n.to) continue;
      if (f.classes && !f.classes.includes(n.cls)) continue;
      drawings.push({ zoom: f.zoom, box: sideBox(n.text, n.at, f.zoom, sizeForName(n, f.size), side) });
    }
    return {
      id: n.id, kind: 'place-name', cls: n.cls, text: n.text,
      at: [...n.at], side, from: n.from, to: n.to, priority, drawings,
    };
  });
}

/**
 * The ink a common planner has reserved at `zoom`, as obstacle records: every
 * non-place, non-`partOf`, steadily drawn label's stop becomes its rotated
 * box, as the upright box around the turned text (the bus-stack precedent in
 * roomOfSheet). Route ends are left out: they are drawn only while a route is
 * picked, so they are not ink a place name has to give up its spot to. The
 * plan owns the exact ink a carried placement takes; a drawn drawing only
 * approximates it from geometry.
 */
export function groundNameObstacles(plan, zoom) {
  const out = [];
  for (const label of plan?.labels ?? []) {
    if (label.kind === 'place-name' || label.partOf) continue;
    // A route end is drawn only for the one route a rider has picked (the page
    // loads route-ends.json on the first pick and swaps it per route): with
    // nothing picked there is no ink there. Reserving all of them at once took
    // every spot the central city names had, so DENVER, AURORA, BROOMFIELD,
    // LAKEWOOD, THORNTON, EDGEWATER, GREENWOOD VILLAGE and WHEAT RIDGE were
    // dropped from the plan (#1025). A place may stand where a picked route's
    // end would show; that is one conditional label, not the map's steady ink.
    if (label.kind === 'route-end') continue;
    const s = (label.stops ?? []).find((x) => x.zoom === zoom);
    if (!s?.at || !s.room) continue;
    const [x, y] = toPx(s.at, zoom);
    const a = ((Number(s.angle) || 0) * Math.PI) / 180;
    const hx = (Math.abs(Math.cos(a)) * s.room[0] + Math.abs(Math.sin(a)) * s.room[1]) / 2;
    const hy = (Math.abs(Math.sin(a)) * s.room[0] + Math.abs(Math.cos(a)) * s.room[1]) / 2;
    out.push({ id: label.id, kind: label.kind, zoom, box: [x - hx, y - hy, x + hx, y + hy] });
  }
  return out;
}

/**
 * Both sides of the contract for the planner: ground-name candidates and the
 * reserved transit ink, on `zooms` (default: every drawing either plan names).
 * Read-only: the records are copies and neither plan is changed.
 */
export function groundNameAdapter(basenames, plan, zooms = null) {
  const drawings = zooms ?? [...new Set([
    ...(basenames?.frames ?? []).map((f) => f.zoom),
    ...(plan?.drawings ?? []).map((d) => (typeof d === 'number' ? d : d.zoom)),
  ])].sort((a, b) => a - b);
  return {
    contract: GROUND_NAME_CONTRACT,
    priority: GROUND_NAME_PRIORITY,
    candidates: groundNameCandidates(basenames),
    obstacles: drawings.flatMap((zoom) => groundNameObstacles(plan, zoom)),
  };
}

/**
 * Reserve a lettering plan's carried ink in `room` at `zoom` (#235 stage 2).
 * The drawn room approximates sheet ink from geometry; the plan owns the exact
 * ink a carried placement takes on every drawing, so new place placements
 * avoid planned boxes, not just drawn ones. Place-name stops are skipped: they
 * are what this placement is deciding. Returns the room.
 */
export function roomOfPlan(plan, zoom, room = new Room()) {
  for (const o of groundNameObstacles(plan, zoom)) room.add(o.box);
  return room;
}

// A point `metres` from `at`, along a bearing given as [east, north].
const movedTo = ([lon, lat], [east, north], metres) => [
  lon + metres * east / (111320 * Math.cos((lat * Math.PI) / 180)),
  lat + metres * north / 111320,
];

const bearings = [[0, 0]];
for (let i = 0; i < 16; i++) {
  const a = (2 * Math.PI * i) / 16;
  bearings.push([Math.cos(a), Math.sin(a)]);
}

const sortKey = (r) => `${String(ALL_PLACE_CLASSES.indexOf(r.cls)).padStart(2, '0')}|${String(r.rank).padStart(3, '0')}|${r.name}|${r.at.join(',')}`;

// MOVE_BY was tuned on the zoom-14 drawing (stage 1). At a name's closest
// lettered drawing a move is the most pixels it will ever be; on the wider
// drawings the same ground move is fewer pixels. Scale the furthest step so
// the pixel reach stays MOVE_BY's reach at zoom 14: the original metre steps
// go first (so a close drawing and every existing placement are unchanged),
// then one-pixel-scaled steps up to that reach, least move first.
const MOVE_REF_ZOOM = 14;
// A city or town name stands on the wide drawings (through z12), where its
// word is tens of kilometres across the district: it may reach half again as
// far in pixels, still only a few kilometres on the ground, to keep its name.
const WIDE_NAME_REACH = 1.5;
function scaledMoves(name, range, moves) {
  if (!range.length) return moves;
  const lat = name.at[1];
  const here = metresPerPixel(lat, range.at(-1).zoom);
  const ref = metresPerPixel(lat, MOVE_REF_ZOOM);
  const furthest = moves.at(-1);
  const wide = range.at(-1).zoom <= 12 ? WIDE_NAME_REACH : 1;
  const maxMetres = furthest * (here / ref) * wide;
  if (!(maxMetres > furthest)) return moves;
  const out = [...moves];
  for (let px = Math.floor(furthest / here) + 1; px * here <= maxMetres; px++) out.push(px * here);
  return out;
}

// The classes a frame letters. A frame from a drawing carries them (#235);
// a test frame without them letters every class, as placement did before.
const classesOf = (frame) => frame.classes ?? ALL_PLACE_CLASSES;
const letters = (frame, cls) => classesOf(frame).includes(cls);

// The frame's corners as a screen box [x0, y0, x1, y1] at its drawing's zoom.
// The frame is [west, south, east, north] on the ground (sheets.json).
function frameBox(frame) {
  if (!frame.frame) return null;
  const [a, b] = [toPx([frame.frame[0], frame.frame[3]], frame.zoom), toPx([frame.frame[2], frame.frame[1]], frame.zoom)];
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
}

// The sides worth trying for a name at a whole-district frame edge: every side
// whose text box stays inside the frame, the sides pointing inward from the
// edges the centred box crosses first. A side names the edge of the text
// nearest the point (sideBox): 'left' sets the text to the right of the point,
// so it is inward from the frame's west edge; 'top' sets it below, so it is
// inward from the north edge, and a side across the text ('top' for an east
// crossing) can keep it whole too. Ties keep SIDE_ORDER's order.
export function inwardSides(text, at, zoom, size, frame) {
  const box = nameBox(text, at, zoom, size);
  const left = box[0] < frame[0], right = box[2] > frame[2], top = box[1] < frame[1], bottom = box[3] > frame[3];
  if (!left && !right && !top && !bottom) return [];
  const fits = [];
  for (const [i, side] of SIDE_ORDER.entries()) {
    const b = sideBox(text, at, zoom, size, side);
    if (b[0] < frame[0] || b[2] > frame[2] || b[1] < frame[1] || b[3] > frame[3]) continue;
    const score = (left && side.includes('left') ? 1 : 0) + (right && side.includes('right') ? 1 : 0)
      + (top && side.includes('top') ? 1 : 0) + (bottom && side.includes('bottom') ? 1 : 0);
    fits.push({ side, score, i });
  }
  return fits.sort((a, b) => b.score - a.score || a.i - b.i).map((f) => f.side);
}


/**
 * Places `names` against the room in `frames` (`[{ zoom, size, room, classes, frame? }]`), each
 * name on the drawings from its `from` zoom inward that letter its class (a city and a
 * neighbourhood are never lettered on the same drawing, style.js `placeClassesAt`), at
 * one ground position for its whole life. A name takes its own point when it can, then
 * the least move in MOVE_BY that clears every drawing; on the wider drawings that
 * reach is scaled with metresPerPixel at the name's closest lettered drawing so it
 * can move enough pixels there (scaledMoves). A largest city (rank at most
 * PLACE_MAJOR_RANK) whose centred box crosses a whole sheet's frame (`frame`,
 * the district's bounds) tries the side that sets its text inward first
 * (inwardSides). A name with no room anywhere does not
 * show at all: showing at a wider zoom and not at a closer one breaks the rule that
 * zooming in only adds.
 *
 * Returns `{ names, dropped }`: the placed names carry `at` (their ground
 * point), `moved` (metres) and `to` (the closest drawing's zoom).
 */
export function placeBaseNames(names, frames, { moves = MOVE_BY } = {}) {
  const ordered = [...frames].sort((a, b) => a.zoom - b.zoom);
  if (!ordered.length) throw new Error('base names: no drawings to place them on');
  const placed = [];
  const dropped = [];
  for (const name of [...names].sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : 1))) {
    const range = ordered.filter((f) => f.zoom >= name.from && letters(f, name.cls));
    const text = name.name.toUpperCase();
    // The default MOVE_BY is in metres calibrated on the zoom-14 drawing. A
    // name lettered on wider drawings keeps the same pixel reach there by
    // scaling its furthest move with metresPerPixel at its closest drawing
    // (where one ground move shows as the most pixels). A caller's own moves
    // list is used exactly as given.
    const steps = moves === MOVE_BY ? scaledMoves(name, range, moves) : moves;
    let found = null;
    // A whole-district sheet is drawn so the district fills one screen
    // (main.js, "A city or town name that would run off the screen is left
    // off"): a name near its frame's edge is near the screen's. A region's
    // largest place (a city the style already sets larger, rank at most
    // PLACE_MAJOR_RANK) tries the side that sets its text inward first, so it
    // stays whole on the screen instead of being left off. The centred box may
    // be clear and still cross the edge, so this goes before the centre; when
    // no inward side is clear, the usual order below runs unchanged. Other
    // names keep their centre: the edge rule already leaves them off whole.
    const whole = range.find((f) => f.frame);
    const inward = whole && name.cls === 'city' && name.rank <= PLACE_MAJOR_RANK
      ? inwardSides(text, name.at, whole.zoom, sizeForName(name, whole.size), frameBox(whole))
      : [];
    // The inward side is worth a longer move than the least-move rule: it is
    // what keeps a largest city's name whole on the whole-district screen, so
    // it is searched across every move before the ordinary order starts.
    if (inward.length) {
      search: for (const metres of steps) {
        for (const bearing of metres === 0 ? [[0, 0]] : bearings.slice(1)) {
          const at = metres === 0 ? name.at : movedTo(name.at, bearing, metres);
          for (const side of inward) {
            const clear = range.every((f) => !f.room.hits(sideBox(text, at, f.zoom, sizeForName(name, f.size), side)));
            if (clear) { found = { at, moved: metres, side }; break search; }
          }
        }
      }
    }
    // The inward sides lead every later side choice too, so a name that must
    // move or give up its centre still points into the district if it can.
    const sideOrder = inward.length ? [...inward, ...SIDE_ORDER.filter((s) => !inward.includes(s))] : SIDE_ORDER;
    for (const metres of found ? [] : steps) {
      for (const bearing of metres === 0 ? [[0, 0]] : bearings.slice(1)) {
        const at = metres === 0 ? name.at : movedTo(name.at, bearing, metres);
        const clear = range.every((f) => !f.room.hits(nameBox(text, at, f.zoom, sizeForName(name, f.size))));
        if (clear) {
          found = { at, moved: metres };
          break;
        }
      }
      if (found) break;
    }
    // #331 stage 2: no centre move clears — try standing on a side of the
    // unchanged point, in SIDE_ORDER. The plan keeps the place's own point as
    // `at` (bakePlaces joins on it) and records the side; the planned place
    // layer reads baked `side` when a tile carries it. Tried only after every
    // centre move, so a place that centred before still centres.
    if (!found) {
      for (const side of sideOrder) {
        const clear = range.every((f) => !f.room.hits(sideBox(text, name.at, f.zoom, sizeForName(name, f.size), side)));
        if (clear) { found = { at: name.at, moved: 0, side }; break; }
      }
    }
    // A narrow point with no clear centre or side of its own (a wide city name
    // among the lines at z8.75) may stand on a side of a moved point, still
    // the least move first. The plan records that moved centre and side.
    if (!found) {
      for (const metres of steps.slice(1)) {
        for (const bearing of bearings.slice(1)) {
          const at = movedTo(name.at, bearing, metres);
          for (const side of sideOrder) {
            const clear = range.every((f) => !f.room.hits(sideBox(text, at, f.zoom, sizeForName(name, f.size), side)));
            if (clear) { found = { at, moved: metres, side }; break; }
          }
          if (found) break;
        }
        if (found) break;
      }
    }
    if (!found) {
      dropped.push({ ...name, reason: 'no room in every drawing from its first zoom' });
      continue;
    }
    const side = found.side ?? 'center';
    for (const f of range) f.room.add(sideBox(text, found.at, f.zoom, sizeForName(name, f.size), side));
    // One ground centre and one side for the name's whole life (#331): the
    // plan's `at` is the centre, `side` where the name stands from it.
    placed.push({ ...name, at: found.at, moved: found.moved, side, from: range[0].zoom, to: range.at(-1).zoom });
  }
  return { names: placed, dropped };
}

/**
 * What is wrong with a plan, as a list of messages. It reads the plan alone:
 * ids are unique, each name is lettered on some drawing and holds to the closest
 * drawing that letters its class, and no two names at a zoom overlap. The build
 * must fail on a non-empty list (the proposal's plan check, #234).
 */
export function checkPlan(plan) {
  const problems = [];
  const seen = new Set();
  for (const n of plan.names) {
    if (seen.has(n.id)) problems.push(`${n.id}: id used twice`);
    seen.add(n.id);
    if (n.side !== undefined && !PLACE_SIDES.includes(n.side)) problems.push(`${n.id}: side ${n.side} is not a place side`);
    if (n.from > n.to) problems.push(`${n.id}: from ${n.from} is closer than to ${n.to}`);
    // A name lives only where its class is lettered (#235): a city need not hold
    // room on the neighbourhood drawings it never shows on, and a neighbourhood
    // is not checked at the wide zooms it arrives after.
    const mine = plan.frames.filter((f) => !n.cls || letters(f, n.cls));
    if (!mine.length) problems.push(`${n.id}: ${n.cls} is lettered on no drawing`);
    else {
      const deepest = Math.max(...mine.map((f) => f.zoom));
      if (n.to < deepest) problems.push(n.cls ? `${n.id}: goes at ${n.to} while ${n.cls} is lettered on to ${deepest}` : `${n.id}: goes at ${n.to} while the map zooms on to ${deepest}`);
    }
  }
  for (const f of plan.frames) {
    const room = new Room();
    for (const n of plan.names) {
      if ((n.cls && !letters(f, n.cls)) || n.from > f.zoom || n.to < f.zoom) continue;
      const box = sideBox(n.text, n.at, f.zoom, sizeForName(n, f.size), n.side ?? 'center');
      if (room.hits(box)) problems.push(`${n.id}: overlaps another name at ${f.zoom}`);
      room.add(box);
    }
  }
  return problems;
}

/** The plan's names as the file the page reads: one record per name. */
export function planOf({ names, frames, source }) {
  return {
    kind: 'basenames',
    source,
    frames: frames.map((f) => ({ zoom: f.zoom, size: f.size, ...(f.classes ? { classes: f.classes } : {}) })),
    names: names.map((n) => ({
      id: n.id,
      kind: n.cls === 'city' ? 'city' : n.cls === 'town' ? 'town' : n.cls === 'suburb' ? 'district' : 'neighbourhood',
      cls: n.cls,
      text: n.name.toUpperCase(),
      rank: n.rank,
      at: n.at.map((v) => Math.round(v * 1e6) / 1e6),
      side: n.side ?? 'center',
      from: n.from,
      to: n.to,
      moved: Math.round(n.moved * 10) / 10,
      ...(n.sharedStation ? { sharedStation: true } : {}),
    })),
  };
}

/** The stable id of a place: its class, its name and the point it names. */
export const placeId = (r) => `place:${r.cls}:${r.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}:${r.at[0].toFixed(4)},${r.at[1].toFixed(4)}`;

/** The size the page letters these names at, on a drawing of `sheet`. */
export const placeSize = (sheet) => sample(PLACE_SIZE, sheet.id);

/**
 * Placement frames for the drawings between sheets (11, 13, 15; style.js
 * DRAWINGS), reserved from the lettering plan alone (#235 stage 3). The plan
 * expands a carried stop to every drawing in its range, so ink that only
 * exists between two sheets (a route list at 15 that neither 14 nor 16
 * draws) was invisible to placement checked only on sheets: the remaining
 * cross-kind overlaps after reserving sheet-zoom plan ink all sat at zoom 15.
 * The plan owns that ink exactly, so no drawn sheet is needed for these
 * frames; `sheetZooms` are excluded (already framed from their drawings).
 */
export function intermediateFrames(plan, drawings, sheetZooms) {
  const framed = new Set(sheetZooms);
  return drawings
    .filter((d) => !framed.has(d.zoom))
    .sort((a, b) => a.zoom - b.zoom)
    .map((d) => ({ zoom: d.zoom, size: placeSize(d), classes: placeClassesAt(d.id, true), room: roomOfPlan(plan, d.zoom) }));
}
