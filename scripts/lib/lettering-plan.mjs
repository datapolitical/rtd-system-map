// One lettering plan (DESIGN.md, "Continuous zoom changes the build as well as the
// page"; the plan is #129, issue #234). Every label the build draws — a station's
// name and its row of line letters, a line's letter, a route list on a street — is
// written down once: what it says, where its ink sits, its angle and size, the
// drawings it shows on, and the label it took over from if any.
//
// The page is meant to draw this plan and decide nothing, so the plan must say what
// the map shows at every zoom. Two checks read it: no two labels' ink overlaps, and
// a label on one drawing is still there on the next unless the plan records why it
// changed. This module writes the plan and the one record of the room each label
// takes. #156 carries those placements from wide to close; #158 makes the page draw them.
//
// Nothing here names RTD's network: every label comes from the built drawing, and
// every size and offset comes from SIZES and the page's own style constants.
import { SIZES, toPx, toLonLat, busWide, chipExtent } from './sheets.mjs';
import { textWidth } from '../glyphs.mjs';
import { NUMBER_SIZE, PLACE_MAJOR_RANK, ROUTE_END, ROW_HEIGHT, numberOffset, sample } from '../../public/js/sheets/style.js';
import { END_SIDES, NEAR_END_METRES, NEAR_END_PX, endMetresPerPx, endsKey, routeEnd, routeEndFeatures } from '../../public/js/sheets/route-ends.js';

/** Every kind of lettering the one plan audits: our own on the sheets, the base
 * map's place names folded in from the basenames plan (#331 stage 3), and a picked
 * route's end names (#331). */
export const KINDS = ['station-name', 'station-letter', 'line-letter', 'hall-label', 'route-list', 'hall-name', 'street-name', 'place-name', 'route-end'];

/** The zoom whose pixels compare places across drawings. Sheet 2 draws at it. */
export const REFERENCE_ZOOM = 12;
/** A label may move this far, in reference-zoom pixels, and still be the same label
 * when a drawing holds several of its kind (line letters, route lists). */
export const LINK_PX = 8;
/** The rule from the proposal: a label at one drawing is at the next within this many
 * pixels of its place, or the plan records why it moved. */
export const MOVE_PX = 2;
/** How near, in the closer drawing's pixels, the drawing's own record of a street name
 * it gave up must be to the plan's name: the record is on the street's centreline, the
 * plan's place beside it. */
const LOSS_PX = 32;
const FONT = { name: 'Overpass SemiBold', minor: 'Overpass Medium', list: 'Overpass SemiBold', street: 'Overpass Regular' };
const LETTER_SPACING = 0.02;
const ROUND = (v, by = 10) => Math.round(v * by) / by;
const lonlat = ([x, y], zoom) => toLonLat([x, y], zoom).map((v) => Math.round(v * 1e6) / 1e6);

// --- the room each label takes --------------------------------------------------

/** The corners of a label's ink: a box `w` by `h` centred on (x, y), turned by `angle`
 * radians clockwise from east (the screen's +x), as MapLibre turns map-aligned text. */
export function corners({ x, y, w, h, angle }) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]
    .map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]);
}

const axis = (pts, [ax, ay]) => pts.map(([x, y]) => x * ax + y * ay);

/** Whether two turned boxes share ink. Touching edges do not count. */
export function boxesOverlap(a, b) {
  const [ca, cb] = [corners(a), corners(b)];
  for (const pts of [ca, cb]) {
    for (let i = 0; i < 4; i++) {
      const [p, q] = [pts[i], pts[(i + 1) % 4]];
      const ax = [-(q[1] - p[1]), q[0] - p[0]];
      const [a0, a1] = [Math.min(...axis(ca, ax)), Math.max(...axis(ca, ax))];
      const [b0, b1] = [Math.min(...axis(cb, ax)), Math.max(...axis(cb, ax))];
      if (a1 <= b0 + 1e-9 || b1 <= a0 + 1e-9) return false;
    }
  }
  return true;
}

/** The reader's side order, used only to break ties between equally clear sides. */
const SIDE_ORDER = ['left', 'right', 'bottom-left', 'top-left', 'bottom-right', 'top-right', 'top', 'bottom'];

const lexLess = (a, b) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
};

/**
 * Choose one side per station name across every drawing, from the sides each drawing
 * could actually set (#331). A side is feasible where the drawing's own placement found
 * no label collision and no rail ink; the chosen side is the one with the fewest drawings
 * where it cannot be used, then the closest and calmest. This is the station-name part of
 * the joint track: the drawing still owns the exact text, size and offset at each zoom, but
 * the side is decided once rather than handed down one drawing at a time.
 */
export function chooseNameSides(drawings) {
  const byKey = new Map();
  for (const drawing of drawings) {
    for (const n of drawing.names ?? []) {
      if (!n.options?.length) continue;
      const rec = byKey.get(n.key) ?? { key: n.key, stops: [] };
      rec.stops.push({ zoom: drawing.zoom, options: n.options });
      byKey.set(n.key, rec);
    }
  }
  const out = new Map();
  for (const [key, rec] of byKey) {
    const anchors = [...new Set(rec.stops.flatMap((s) => s.options.map((o) => o.anchor)))];
    let best = null;
    for (const anchor of anchors) {
      let bad = 0, missing = 0, worst = 0, sum = 0, score = 0;
      for (const s of rec.stops) {
        const option = s.options.find((o) => o.anchor === anchor);
        if (!option) { missing++; continue; }
        if (option.railHits || option.hits) bad++;
        worst = Math.max(worst, option.dist ?? 0);
        sum += option.dist ?? 0;
        score += option.score ?? 0;
      }
      const rank = [bad + missing, bad, worst, sum, score, SIDE_ORDER.indexOf(anchor)];
      if (!best || lexLess(rank, best.rank)) best = { anchor, rank };
    }
    if (best) out.set(key, best.anchor);
  }
  return out;
}

/**
 * Choose one side per route list and street name across every drawing (#331, the
 * station names' joint choice extended to the other side-bearing lettering). The
 * drawings supply what each actually set (`labels`, from drawSheet's own record):
 * where the stretch's middle sits in that drawing's pixels, the side it took, and
 * every side that drawing could have set. Copies are linked across neighbouring
 * drawings by identity and nearness in reference pixels, as the plan links them;
 * a lineage takes the side fewest of its drawings cannot set, then the side its
 * drawings took most, then above its street. One entry per stop comes back, at
 * reference-zoom pixels, for the drawing to prefer.
 */
export function chooseLabelSides(drawings) {
  const sorted = [...drawings].sort((a, b) => a.zoom - b.zoom);
  let active = [];
  const lineages = [];
  for (const drawing of sorted) {
    const scale = 2 ** (REFERENCE_ZOOM - drawing.zoom);
    const here = (drawing.labels ?? []).map((o) => ({
      ...o,
      key: o.kind === 'route-list' ? `route-list:${listKey(o.text)}` : `street-name:${o.text}`,
      at: [o.mid[0] * scale, o.mid[1] * scale],
    }));
    const pairs = [];
    active.forEach((lin, i) => here.forEach((o, j) => {
      if (o.key !== lin.key) return;
      const d = Math.hypot(o.at[0] - lin.at[0], o.at[1] - lin.at[1]);
      if (d <= 32) pairs.push([d, i, j]);
    }));
    pairs.sort((a, b) => a[0] - b[0]);
    const usedL = new Set(), usedH = new Set(), next = [];
    for (const [, i, j] of pairs) {
      if (usedL.has(i) || usedH.has(j)) continue;
      usedL.add(i); usedH.add(j);
      const lin = active[i];
      lin.stops.push(here[j]);
      lin.at = here[j].at;
      next.push(lin);
    }
    here.forEach((o, j) => {
      if (usedH.has(j)) return;
      const lin = { key: o.key, at: o.at, stops: [o] };
      lineages.push(lin);
      next.push(lin);
    });
    active = next;
  }
  const out = [];
  for (const lin of lineages) {
    let best = null;
    for (const s of [1, -1]) {
      const bad = lin.stops.filter((o) => !(o.feasible ?? [o.side]).includes(s)).length;
      const taken = lin.stops.filter((o) => o.side === s).length;
      const rank = [bad, -taken, s === 1 ? 0 : 1];
      if (!best || lexLess(rank, best.rank)) best = { side: s, rank };
    }
    for (const o of lin.stops) out.push({ kind: o.kind, text: o.text, side: best.side, at: o.at });
  }
  return out;
}

/**
 * One record of the room the labels of one drawing take. A label is taken before the
 * ones that give way to it; `hits` answers what it would overlap. The grid is only an
 * index — whether two boxes share ink is decided exactly (`boxesOverlap`), never by a
 * copy of MapLibre's rules. A whole sheet's pixels are far too many to hold in a
 * bitmap, so cells hold the boxes near them instead.
 */
export class Room {
  constructor(cell = 64) {
    this.cell = cell;
    this.grid = new Map();
    this.boxes = [];
  }
  #cells(box) {
    const pts = corners(box);
    const [x0, x1] = [Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0]))];
    const [y0, y1] = [Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))];
    const out = [];
    for (let i = Math.floor(x0 / this.cell); i <= Math.floor(x1 / this.cell); i++)
      for (let j = Math.floor(y0 / this.cell); j <= Math.floor(y1 / this.cell); j++) out.push(`${i},${j}`);
    return out;
  }
  /** Take `box` for `owner`; returns the owners it overlapped. */
  take(box, owner) {
    const taken = this.hits(box);
    const item = { ...owner, box };
    for (const k of this.#cells(box)) {
      const cell = this.grid.get(k) ?? [];
      cell.push(item);
      this.grid.set(k, cell);
    }
    this.boxes.push(item);
    return taken;
  }
  /** The owners whose room shares ink with `box`, nearest cell first. */
  hits(box) {
    const seen = new Set();
    const out = [];
    for (const k of this.#cells(box)) {
      for (const item of this.grid.get(k) ?? []) {
        if (seen.has(item)) continue;
        seen.add(item);
        if (boxesOverlap(box, item.box)) out.push(item);
      }
    }
    return out;
  }
}

// --- reading the drawing -------------------------------------------------------

/** The ink centre and box of a line-placed label: its stretch's middle, the street's
 * offset to the side the build chose, and its own direction. */
function alongStretch(path, { sheetId, zoom, cls, size, side = 1, stack = false, offset = true }) {
  let pts = path.map((c) => toPx(c, zoom));
  if (pts.length < 2) return null;
  // Read left to right, as MapLibre turns a label along a line that runs the other way.
  if (pts[0][0] > pts.at(-1)[0] || (pts[0][0] === pts.at(-1)[0] && pts[0][1] > pts.at(-1)[1])) pts = [...pts].reverse();
  // The middle by length, and the direction of the segment it falls in.
  const lengths = [0];
  for (let i = 1; i < pts.length; i++) lengths.push(lengths[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const half = lengths.at(-1) / 2;
  let i = 1;
  while (i < pts.length - 1 && lengths[i] < half) i++;
  const [a, b] = [pts[i - 1], pts[i]];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const t = (half - lengths[i - 1]) / len;
  const mid = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  // The page sets a list just beside its street (style.js, numberOffset), on the side
  // the build found room. A stack's middle sits half a row farther off.
  const off = offset ? (-numberOffset(sheetId, busWide(cls, { id: sheetId })) + (stack ? ROW_HEIGHT / 2 : 0)) * size : 0;
  const normal = [u[1], -u[0]];
  const centre = [mid[0] + normal[0] * off * side, mid[1] + normal[1] * off * side];
  if (!centre.every(Number.isFinite)) return null;
  return { mid, centre, angle: Math.atan2(u[1], u[0]) };
}

/** The page wraps a hall's name at nine ems. Do that here too, so the plan owns the place. */
function hallRows(text, size) {
  const rows = [''];
  for (const word of String(text).split(/\s+/)) {
    const candidate = `${rows.at(-1)} ${word}`.trim();
    if (rows.at(-1) && textWidth(candidate, FONT.name, size) > 9 * size) rows.push(word);
    else rows[rows.length - 1] = candidate;
  }
  return rows;
}

/** Every label of one drawing, as plan entries. */
export function planEntries({ id: sheetId, zoom, features }) {
  const out = [];
  // Each station's bars, in the build's order (its first bar, then any more): a long
  // station is named at more than one end, and each name keeps to its own bar.
  const bars = new Map();
  for (const f of features) {
    const p = f.properties;
    if (p.kind !== 'station' || p.shape !== 'bar') continue;
    let mid;
    if (f.geometry.type === 'Point') {
      const [x, y] = toPx(f.geometry.coordinates, zoom);
      const [dx, dy] = p.markOffset;
      const angle = p.angle * Math.PI / 180;
      mid = [x + dx * Math.cos(angle) - dy * Math.sin(angle), y + dx * Math.sin(angle) + dy * Math.cos(angle)];
    } else {
      const [a, b] = f.geometry.coordinates.map((c) => toPx(c, zoom));
      mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    }
    const k = String(p.id);
    bars.set(k, [...(bars.get(k) ?? []), mid]);
  }
  const barOf = (id, at) => {
    const pts = bars.get(String(id)) ?? [];
    let best = 0, bestD = Infinity;
    for (const [i, p] of pts.entries()) {
      const d = Math.hypot(p[0] - at[0], p[1] - at[1]);
      if (d < bestD) [best, bestD] = [i, d];
    }
    return best;
  };
  // A name's own identity: the station, and which of its bars.
  const names = new Map();
  for (const f of features) {
    const p = f.properties;
    if (p.kind !== 'station' || p.shape !== 'name') continue;
    const at = toPx(f.geometry.coordinates, zoom);
    names.set(p.nid, { p, at, bar: barOf(p.id, at), key: `station-name:${p.id}:${barOf(p.id, at)}` });
  }
  const nameLetter = SIZES.nameLetter[sheetId];
  const disc = SIZES.letterDisc[sheetId];
  // The page draws no route list wider out than sheet 2 (style.js).
  const listSize = zoom >= 12 ? SIZES.busLabelSize[sheetId] : 0;
  const via = (p) => (p.alt || p.railAlt ? null : p); // placements shown only while a route is picked
  for (const f of features) {
    const p = f.properties;
    // A station's name, and the row of letters under it: the build already measured the
    // ink it takes (`bx`, relative to the station's bar) and it does not turn.
    if (p.kind === 'station' && p.shape === 'name' && via(p)) {
      const { at, key } = names.get(p.nid);
      const [x0, y0, x1, y1] = String(p.bx).split(',').map(Number);
      const centre = [at[0] + (x0 + x1) / 2, at[1] + (y0 + y1) / 2];
      out.push({
        kind: 'station-name', key, text: p.text, font: p.minor ? FONT.minor : FONT.name,
        anchor: at, centre, angle: 0, size: p.minor ? SIZES.nameMinor : SIZES.name[sheetId], room: [x1 - x0, y1 - y0],
        side: p.side ?? null, ...(p.sideWhy ? { sideWhy: p.sideWhy } : {}), why: null,
      });
    }
    if (p.kind === 'letter' && p.small && via(p)) {
      const own = names.get(p.nid);
      if (!own) continue;
      // The whole district holds a name's letters to it in pixels at its station.
      const at = toPx(f.geometry.coordinates, zoom);
      const centre = p.held ? [at[0] + p.px[0], at[1] + p.px[1]] : at;
      out.push({
        kind: 'station-letter', key: `station-letter:${own.key}:${p.route}`, text: p.route, font: FONT.name,
        anchor: own.at, centre, angle: 0, size: nameLetter * SIZES.letterText,
        room: [chipExtent(nameLetter), chipExtent(nameLetter)], partOf: own.key,
      });
    }
    // A line's letter on its disc.
    if (p.kind === 'letter' && !p.small) {
      const at = toPx(f.geometry.coordinates, zoom);
      const centre = p.px ? [at[0] + p.px[0], at[1] + p.px[1]] : at;
      out.push({ kind: 'line-letter', key: `line-letter:${p.route}`, text: p.route, font: FONT.name, anchor: at, centre, angle: 0, size: (p.px ? disc - 1.5 : disc) * SIZES.letterText, room: [2 * disc, 2 * disc] });
    }
    // A route list: one row set along its street (`bus-label`), or two rows turned on
    // the street's middle (`bus-stack`).
    if (p.kind === 'bus-label' && listSize) {
      const place = alongStretch(f.geometry.coordinates, { sheetId, zoom, cls: p.cls, size: listSize, side: p.side === -1 ? -1 : 1 });
      if (!place) continue;
      const street = p.street ? textWidth(p.street, FONT.street, listSize) + listSize : 0;
      const wide = street + textWidth(p.label, FONT.list, listSize, LETTER_SPACING);
      out.push({
        kind: 'route-list', key: `route-list:${listKey(p.label)}`, text: p.label, street: p.street ?? null, font: FONT.list,
        anchor: place.mid, centre: place.centre, angle: place.angle, size: listSize, room: [wide, listSize * ROW_HEIGHT],
        side: p.side === -1 ? 'below' : 'above', ...(p.sideWhy ? { sideWhy: p.sideWhy } : {}),
      });
    }
    if (p.kind === 'bus-stack' && listSize) {
      const at = toPx(f.geometry.coordinates, zoom);
      const angle = ((p.angle ?? 0) * Math.PI) / 180;
      const u = [Math.cos(angle), Math.sin(angle)];
      const normal = [u[1], -u[0]];
      const width = Math.max(...String(p.label).split('\n').map((row) => textWidth(row, FONT.list, listSize, LETTER_SPACING)));
      const rows = String(p.label).split('\n').length;
      const off = (-numberOffset(sheetId, busWide(p.cls, { id: sheetId })) + ROW_HEIGHT / 2) * listSize;
      const side = p.side === -1 ? -1 : 1;
      out.push({
        kind: 'route-list', key: `route-list:${listKey(p.label)}`, text: p.label, street: null, font: FONT.list,
        anchor: at, centre: [at[0] + normal[0] * off * side, at[1] + normal[1] * off * side], angle, size: listSize,
        room: [width, rows * listSize * ROW_HEIGHT],
        side: p.side === -1 ? 'below' : 'above', ...(p.sideWhy ? { sideWhy: p.sideWhy } : {}),
      });
    }
    // A bus street's own name, from RTD's stop names, beside the street like its list.
    if (p.kind === 'bus-street' && listSize) {
      const place = alongStretch(f.geometry.coordinates, { sheetId, zoom, cls: p.cls, size: listSize, side: p.side === -1 ? -1 : 1 });
      if (!place) continue;
      out.push({
        kind: 'street-name', key: `street-name:${p.label}`, text: p.label, font: FONT.street,
        anchor: place.mid, centre: place.centre, angle: place.angle, size: listSize,
        room: [textWidth(p.label, FONT.street, listSize, LETTER_SPACING), listSize * ROW_HEIGHT],
        side: p.side === -1 ? 'below' : 'above', ...(p.sideWhy ? { sideWhy: p.sideWhy } : {}),
      });
    }
    // What a hall is, down its axis. Unlike the old page layer, the plan owns its exact centre.
    if (p.kind === 'hall-name') {
      const size = SIZES.hallLetter;
      const place = alongStretch(f.geometry.coordinates, { sheetId, zoom, size, offset: false });
      if (!place) continue;
      const text = String(p.text).toUpperCase();
      out.push({ kind: 'hall-name', key: `hall-name:${p.text}`, text, font: FONT.minor, anchor: place.mid, centre: place.centre,
        angle: place.angle, size, room: [textWidth(text, FONT.minor, size, 0.18), size * ROW_HEIGHT] });
    }
    // A bus station's name starts to the right of its hall. Carrying may move it only for a
    // recorded collision; the page will no longer choose a variable anchor (#158).
    if (p.kind === 'hall-label') {
      const at = toPx(f.geometry.coordinates, zoom);
      const size = SIZES.name[sheetId] - 2;
      const rows = hallRows(p.text, size);
      const width = Math.max(...rows.map((row) => textWidth(row, FONT.name, size)));
      const height = rows.length * size * 1.12;
      const off = (p.r ?? 0) + size / 2;
      // A baked anchor (#331) names the played side and place; without one the plan
      // keeps its long-standing right-of-hall assumption and the page varies.
      const dir = { left: [1, 0], right: [-1, 0], top: [0, -1], bottom: [0, 1],
        'top-left': [0.7071, -0.7071], 'top-right': [-0.7071, -0.7071],
        'bottom-left': [0.7071, 0.7071], 'bottom-right': [-0.7071, 0.7071] }[p.anchor] ?? [1, 0];
      const centre = [at[0] + dir[0] * off + (dir[0] > 0 ? width / 2 : dir[0] < 0 ? -width / 2 : 0),
        at[1] + dir[1] * off + (dir[1] > 0 ? height / 2 : dir[1] < 0 ? -height / 2 : 0)];
      out.push({ kind: 'hall-label', key: `hall-label:${p.text}`, text: rows.join('\n'), font: FONT.name,
        anchor: at, centre, angle: 0, size, room: [width, height], ...(p.anchor ? { side: p.anchor } : {}) });
    }
  }
  // A fixed order, so the same drawing always makes the same plan (and the nth copy of
  // a label links to the nth of the drawing before it).
  out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.centre[1] - b.centre[1] || a.centre[0] - b.centre[0]));
  return out;
}

/** A route list's identity, whatever rows it was set on: "0, 1, 15" and "0,\n1, 15" are one list. */
function listKey(text) {
  return String(text).split(/[\s,]+/).filter(Boolean).join(',');
}

const groundPx = ([lon, lat]) => toPx([lon, lat], REFERENCE_ZOOM);

/**
 * Build one plan from the drawings, widest first. A label present on consecutive
 * drawings is one entry with a stop on each; one that goes and comes back is a new
 * entry whose `parent` is the one before it, which the checks count.
 *
 * `link` is how near, in reference-zoom pixels, a second copy (a line letter, a route
 * list) must be to be carried; single-copy labels (a station's name) carry by identity
 * however far they move, and the move itself is what the check measures.
 */
export function letteringPlan(drawings, { link = LINK_PX, carry = false, streetNames = [] } = {}) {
  const sorted = [...drawings].sort((a, b) => a.zoom - b.zoom);
  const labels = new Map();
  const counts = new Map();
  const active = new Map(); // key -> ids on the drawing just before
  const dormant = new Map(); // key -> id of the last label of that key with no stop on the drawing just before
  let conditional = 0;
  const stats = [];
  for (const drawing of sorted) {
    const entries = planEntries(drawing);
    const copies = new Map();
    for (const e of entries) copies.set(e.key, (copies.get(e.key) ?? 0) + 1);
    const used = new Set();
    const next = new Map();
    const take = (key, id) => next.set(key, [...(next.get(key) ?? []), id]);
    for (const e of entries) {
      const before = active.get(e.key) ?? [];
      let match = null;
      // A station's name is one thing however far it moves: it carries by identity. A
      // line letter or a route list is one of many, so it carries to the nearest copy.
      if (before.length === 1 && copies.get(e.key) === 1) match = before[0];
      else {
        const here = groundPx(lonlat(e.centre, drawing.zoom));
        let best = null, bestD = Infinity;
        for (const id of before) {
          if (used.has(id)) continue;
          const was = groundPx(labels.get(id).stops.at(-1).at);
          const d = Math.hypot(here[0] - was[0], here[1] - was[1]);
          if (d < bestD) [best, bestD] = [id, d];
        }
        if (best && bestD <= link) match = best;
      }
      if (match) {
        used.add(match);
        const label = labels.get(match);
        label.stops.push(stop(e, drawing, label.stops.at(-1)));
        label.text = e.text;
        label.to = drawing.zoom;
        take(e.key, match);
      } else {
        const n = (counts.get(e.key) ?? 0) + 1;
        counts.set(e.key, n);
        const id = `${e.key}#${n}`;
        const parent = dormant.get(e.key) ?? null;
        labels.set(id, {
          id, kind: e.kind, key: e.key, text: e.text, partOf: e.partOf ?? null,
          from: drawing.zoom, to: drawing.zoom, parent, stops: [stop(e, drawing, null)],
        });
        take(e.key, id);
      }
    }
    // Whatever had a copy on the drawing before and has none now has gone.
    for (const key of new Set([...active.keys(), ...next.keys()])) {
      if (next.has(key)) { dormant.delete(key); continue; }
      const ids = active.get(key) ?? [];
      if (ids.length) dormant.set(key, ids.at(-1));
    }
    active.clear();
    for (const [key, ids] of next) active.set(key, ids);
    conditional += drawing.features.filter((f) => f.properties.alt).length;
    stats.push({ id: drawing.id, zoom: drawing.zoom, labels: entries.length });
  }
  const out = [...labels.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const l of out) l.stops.sort((a, b) => a.zoom - b.zoom);
  const plan = { version: 1, referenceZoom: REFERENCE_ZOOM, kinds: KINDS, conditional, drawings: stats, labels: out };
  return carry ? carryLettering(plan, { streetNames }) : plan;
}

/** One stop: where the label's ink sits on this drawing, and how far it moved. */
function stop(e, drawing, before) {
  const at = lonlat(e.centre, drawing.zoom);
  let moved = 0;
  if (before) {
    const [x, y] = toPx(at, drawing.zoom);
    const [px, py] = toPx(before.at, drawing.zoom);
    moved = Math.round(Math.hypot(x - px, y - py) * 10) / 10;
  }
  return {
    sheet: drawing.id, zoom: drawing.zoom, at, anchor: lonlat(e.anchor, drawing.zoom),
    angle: ROUND((e.angle * 180) / Math.PI, 10), size: ROUND(e.size), room: e.room.map((v) => ROUND(v)), text: e.text,
    moved, ...(e.street ? { street: e.street } : {}), ...(e.side ? { side: e.side } : {}),
    ...(e.sideWhy ? { sideWhy: e.sideWhy } : {}), ...(e.why ? { why: e.why } : {}),
  };
}

// --- carrying the plan from one drawing to the next ----------------------------

const routesOf = (text) => new Set(String(text).split(/[\s,]+/).filter(Boolean));
const sharesRoute = (a, b) => [...routesOf(a)].some((r) => routesOf(b).has(r));
const stopBox = (s, zoom) => {
  const [x, y] = toPx(s.at, zoom);
  return { x, y, w: s.room[0], h: s.room[1], angle: (s.angle * Math.PI) / 180 };
};
const distanceAt = (a, b, zoom) => {
  const p = toPx(a, zoom), q = toPx(b, zoom);
  return Math.hypot(p[0] - q[0], p[1] - q[1]);
};

// A street label whose first places are taken can slide along its own alignment, never
// across the street or onto another feature. Try the nearest clear place first, alternating
// directions, and go no farther than one label's own length (or 48 px for a short list).
function slideAlong(stop, zoom, distance) {
  const angle = (stop.angle * Math.PI) / 180;
  const dx = Math.cos(angle) * distance, dy = Math.sin(angle) * distance;
  const moved = (at) => {
    const [x, y] = toPx(at, zoom);
    return lonlat([x + dx, y + dy], zoom);
  };
  return { ...stop, at: moved(stop.at), anchor: moved(stop.anchor) };
}
function *alignmentPlacements(stop, zoom) {
  const step = Math.max(4, stop.room[1]);
  const limit = Math.max(48, stop.room[0]);
  for (let distance = step; distance <= limit + 1e-9; distance += step) {
    yield slideAlong(stop, zoom, distance);
    yield slideAlong(stop, zoom, -distance);
  }
}

/**
 * The consistency rule, applied to a fresh sheet plan (#156). Existing labels claim
 * their old ground first, in rank order. One keeps its old centre and angle when its
 * new ink box fits; otherwise the fresh sheet placement is a fallback and its stop
 * records what it overlapped. A label missing from the fresh drawing is retained on
 * the same rule. A route list that splits hands over to a nearby list sharing a route
 * instead of staying behind as a duplicate. New labels take only room still free.
 *
 * This pass decides label-on-label fit. Rail, stations and street geometry become
 * zoom rules in #155; until then a move caused only by those drawings changing is
 * left for that integration, not guessed here.
 */
export function carryLettering(freshPlan, { streetNames = [] } = {}) {
  // The side chosen across zooms, where the drawing itself named it: a stop that could
  // not take that side carries the drawing's own reason naming it (sheets.mjs prefers
  // each name's joint side and records why it left it). Parse only that; never guess the
  // chosen side from a neighbouring stop's side, which may itself be the deviation.
  const chosenSide = new Map();
  for (const l of freshPlan.labels) {
    if (l.kind !== 'station-name') continue;
    for (const s of l.stops) {
      const m = s.sideWhy?.match(/chosen across zooms \(([^)]+)\)/);
      if (m) chosenSide.set(l.key, m[1]);
    }
  }
  // The accurate side reason for a stop at `zoom` whose side differs from `wasSide`:
  // the drawing's own reason when it gave one, else the known chosen side, else only
  // the change itself — never a chosen-side claim the evidence does not support.
  const accurateSideWhy = (key, wasSide, stop, zoom) => {
    if (stop.sideWhy) return stop.sideWhy;
    if (!wasSide || !stop.side || wasSide === stop.side) return null;
    const pref = chosenSide.get(key);
    if (pref && stop.side === pref) return `returns to the side chosen across zooms (${pref}) at zoom ${zoom}`;
    if (pref) return `the side chosen across zooms (${pref}) is not clear at zoom ${zoom}; placed ${stop.side}`;
    return `the side changes from ${wasSide} at zoom ${zoom}; placed ${stop.side}`;
  };
  const labels = new Map();
  const freshLabels = new Map(freshPlan.labels.map((label) => [label.id, label]));
  const placedAs = new Map();
  // Fresh ids may be absorbed by a carried copy or blocked on every drawing.
  // Follow the lineage back to an interval that actually got a placement.
  const placedParent = (id) => {
    for (let parent = id; parent; parent = freshLabels.get(parent)?.parent) {
      if (placedAs.has(parent)) return placedAs.get(parent);
    }
    return null;
  };
  let before = [];
  const lastZoom = freshPlan.drawings.at(-1)?.zoom;
  for (const drawing of freshPlan.drawings) {
    const fresh = freshPlan.labels.flatMap((l) => {
      const stop = l.stops.find((s) => s.zoom === drawing.zoom);
      return stop ? [{ label: l, stop }] : [];
    });
    const byId = new Map(fresh.map((f) => [f.label.id, f]));
    // The fresh linker is deliberately conservative at 8 reference pixels. A carry
    // pass may continue the same copy farther (up to 48 px at the closer zoom), but
    // still one-to-one and only within its stable identity key. A street name moves
    // farther than that in the same pass that drew it: carryNames slides it along its
    // street up to half its repeat spacing (`SIZES.streetEvery`), so the carry here
    // follows that same distance instead of re-faulting a name the drawing kept.
    const carryDistance = (kind) => (kind === 'street-name' ? SIZES.streetEvery[drawing.id] / 2 : 48);
    const continued = new Set(fresh.filter((f) => before.some((old) => old.label.id === f.label.id)).map((f) => f.label.id));
    for (const old of before) {
      if (byId.has(old.label.id)) continue;
      let best = null;
      for (const candidate of fresh) {
        if (continued.has(candidate.label.id) || candidate.label.key !== old.label.key) continue;
        const d = distanceAt(old.stop.at, candidate.stop.at, drawing.zoom);
        if (d <= carryDistance(old.label.kind) && (!best || d < best.d)) best = { candidate, d };
      }
      if (best) {
        byId.set(old.label.id, best.candidate);
        continued.add(best.candidate.label.id);
      }
    }
    const claimed = new Set();
    const handovers = new Map();
    // A merged trunk's old list must not survive beside the lists that replace it.
    // Match only the same kind, shared route identity and nearby ink at this zoom.
    for (const old of before) {
      if (old.label.kind !== 'route-list' || byId.has(old.label.id)) continue;
      let best = null;
      for (const candidate of fresh) {
        if (claimed.has(candidate.label.id) || continued.has(candidate.label.id) || candidate.label.kind !== old.label.kind || listKey(old.stop.text) === listKey(candidate.stop.text) || !sharesRoute(old.stop.text, candidate.stop.text)) continue;
        const d = distanceAt(old.stop.at, candidate.stop.at, drawing.zoom);
        if (d <= 48 && (!best || d < best.d)) best = { candidate, d };
      }
      if (!best) continue;
      const why = `handover: a more detailed route list replaces it at zoom ${drawing.zoom}`;
      claimed.add(best.candidate.label.id);
      handovers.set(old.label.id, { child: best.candidate, why, text: old.stop.text });
    }

    const room = new Room();
    const current = [];
    const used = new Set();
    // A retained label has no fresh stop to take its size from. Read the same build
    // and page tables as a fresh entry, never a median inferred from other labels.
    const sizeFor = (old) => {
      switch (old.label.kind) {
        case 'station-name': return old.stop.size === SIZES.nameMinor ? SIZES.nameMinor : SIZES.name[drawing.id];
        case 'station-letter': return SIZES.nameLetter[drawing.id] * SIZES.letterText;
        case 'line-letter': return SIZES.letterDisc[drawing.id] * SIZES.letterText;
        case 'route-list':
        case 'street-name': return sample(NUMBER_SIZE, drawing.id);
        case 'hall-label': return SIZES.name[drawing.id] - 2;
        case 'hall-name': return SIZES.hallLetter;
        default: throw new Error(`No size rule for ${old.label.kind}`);
      }
    };
    const take = (label, stop, held) => {
      if (!label.partOf) room.take(stopBox(stop, drawing.zoom), { id: label.id, kind: label.kind });
      current.push({ label, stop });
      if (held) stop.carried = true;
    };
    const finish = (label, stop, freshId) => {
      label.stops.push(stop);
      label.to = drawing.zoom;
      labels.set(label.id, label);
      if (freshId) placedAs.set(freshId, label.id);
    };
    const ranks = [...new Set([...before, ...fresh].map((x) => RANK[x.label.kind]))].sort((a, b) => a - b);
    const deferred = [];
    for (const rank of ranks) {
    const ordered = [...before].filter((x) => RANK[x.label.kind] === rank).sort((a, b) => a.label.id.localeCompare(b.label.id));
    for (const old of ordered) {
      const source = labels.get(old.label.id);
      const now = byId.get(old.label.id);
      const handover = handovers.get(old.label.id);
      if (handover) {
        source.why = handover.why;
        continue;
      }
      // A station name is a track, not a frozen geographic point: it follows its own bar
      // while keeping the side chosen for it (#331). The fresh drawing already placed it
      // with that side, so the plan records that place and, where the side had to change,
      // the drawing's own reason. Only a fresh place that collides falls back to the carry.
      if (source.kind === 'station-name' && now && !source.partOf) {
        const moved = { ...now.stop };
        const sideChanged = old.stop.side && moved.side && old.stop.side !== moved.side;
        const reasons = [];
        if (sideChanged) {
          moved.sideWhy = accurateSideWhy(source.key, old.stop.side, moved, drawing.zoom);
          if (moved.sideWhy) reasons.push(moved.sideWhy);
        }
        if (moved.text.replace(/\s+/g, ' ').length < old.stop.text.replace(/\s+/g, ' ').length)
          reasons.push(`handover: the closer drawing changes the wording at zoom ${drawing.zoom}`);
        if (!reasons.length && distanceAt(old.stop.at, moved.at, drawing.zoom) > MOVE_PX)
          reasons.push(`tracks its station's bar at zoom ${drawing.zoom}`);
        if (reasons.length) moved.why = moved.why ? [moved.why, ...reasons.filter((r) => r !== moved.why)].join('; ') : reasons.join('; ');
        const freshHits = room.hits(stopBox(moved, drawing.zoom));
        if (!freshHits.length) {
          take(source, moved, false);
          finish(source, moved, now.label.id);
          used.add(now.label.id);
          continue;
        }
      }
      const retainedSize = now ? null : sizeFor(old);
      const scale = retainedSize / old.stop.size;
      const held = {
        ...old.stop, sheet: drawing.id, zoom: drawing.zoom, moved: 0, ...(!now ? { retained: true } : {}),
        size: now?.stop.size ?? ROUND(retainedSize),
        room: now?.stop.room ?? old.stop.room.map((v) => ROUND(v * scale)),
        text: now?.stop.text ?? old.stop.text,
      };
      delete held.carried;
      delete held.why;
      // The previous stop's side reason names that stop's zoom and place; a held stop
      // must not inherit it verbatim. Keep only a reason the fresh stop gives for this
      // same side at this zoom.
      delete held.sideWhy;
      if (now?.stop.sideWhy && held.side && held.side === now.stop.side) held.sideWhy = now.stop.sideWhy;
      if (now) {
        delete held.retained;
        if (now.stop.street) held.street = now.stop.street;
        else delete held.street;
      }
      let why = null;
      if (now && now.stop.text.replace(/\s+/g, ' ').length < old.stop.text.replace(/\s+/g, ' ').length)
        why = `handover: the closer drawing changes the wording at zoom ${drawing.zoom}`;
      const hits = source.partOf ? [] : room.hits(stopBox(held, drawing.zoom));
      if (!hits.length) {
        if (why) held.why = why;
        take(source, held, true);
        finish(source, held, now?.label.id);
        if (now) used.add(now.label.id);
        continue;
      }
      // The old place no longer fits: the fresh sheet's place is the first recorded move.
      const reason = `no longer fits at zoom ${drawing.zoom}: overlaps ${hits.map((h) => h.id).join(', ')}`;
      let fullReason = reason;
      if (now) {
        const moved = { ...now.stop, why: reason };
        const sideWhy = accurateSideWhy(source.key, old.stop.side, moved, drawing.zoom);
        if (sideWhy) moved.sideWhy = sideWhy;
        const freshHits = source.partOf ? [] : room.hits(stopBox(moved, drawing.zoom));
        if (!freshHits.length) {
          take(source, moved, false);
          finish(source, moved, now.label.id);
          used.add(now.label.id);
          continue;
        }
        fullReason = `${reason}; the fresh place also overlaps ${freshHits.map((h) => h.id).join(', ')}`;
      }
      // A list or street name belongs to a line, so its last resort is along that same
      // line. This is a general placement rule, not a pin: it uses only the label's own
      // measured ink and bearing and still records both the collision and the move.
      if (source.kind === 'route-list' || source.kind === 'street-name') {
        let placed = false;
        for (const base of [held, ...(now ? [now.stop] : [])]) {
          for (const candidate of alignmentPlacements(base, drawing.zoom)) {
            if (room.hits(stopBox(candidate, drawing.zoom)).length) continue;
            candidate.moved = ROUND(distanceAt(old.stop.at, candidate.at, drawing.zoom));
            if (candidate.side && old.stop.side && candidate.side !== old.stop.side && !candidate.sideWhy)
              candidate.sideWhy = accurateSideWhy(source.key, old.stop.side, candidate, drawing.zoom);
            candidate.why = `${fullReason}; moved along its alignment to clear the overlap`;
            take(source, candidate, false);
            finish(source, candidate, now?.label.id);
            if (now) used.add(now.label.id);
            placed = true;
            break;
          }
          if (placed) break;
        }
        if (placed) continue;
      }
      // If a standalone name cannot continue, a list on the same ground can take
      // over. It must show the name as its heading's own street, and it may sit on
      // the name's old place or nearby: the drawing's own carryNames keeps a name
      // that a route list within the repeat spacing already leads with.
      if (source.kind === 'street-name' && !now) {
        const within = SIZES.streetEvery[drawing.id] / 2;
        const leadList = [...labels.values()].find((label) =>
          label?.kind === 'route-list' && label.from === drawing.zoom && !label.parent
          && label.stops[0]?.street === old.stop.text
          && distanceAt(old.stop.at, label.stops[0].at, drawing.zoom) <= within);
        if (leadList) {
          const reason = `handover: a route list includes this street name at zoom ${drawing.zoom}`;
          leadList.parent = source.id;
          leadList.stops[0].why = reason;
          source.why = reason;
          continue;
        }
        // No list shows the name, so it is gone from this drawing. That is a loss, not
        // a handover, and it is recorded as one only where the drawing's own record of
        // the names it carried says it gave this one up here, with its reason.
        const gaveUp = streetNames.find((e) =>
          e.to === drawing.zoom && e.outcome === 'gave-way'
          && e.name.replace(/\s+/g, ' ') === old.stop.text.replace(/\s+/g, ' ')
          && distanceAt(old.stop.at, e.at, drawing.zoom) <= LOSS_PX);
        if (gaveUp) {
          source.loss = { zoom: drawing.zoom, reason: gaveUp.reason };
          source.why = `lost at zoom ${drawing.zoom}: the drawing gave this street name up (${gaveUp.reason}); ${fullReason}`;
          continue;
        }
      }
      source.why = fullReason;
    }

    // New lettering, and the detailed labels that took over, fill the room left.
    const additions = fresh.filter((f) => !used.has(f.label.id) && RANK[f.label.kind] === rank).sort((a, b) => a.label.from - b.label.from || a.label.id.localeCompare(b.label.id));
    for (const item of additions) {
      let id = item.label.id;
      let parent = placedParent(item.label.parent);
      let why = null;
      let handoverParent = null;
      let handoverText = null;
      for (const [oldId, handover] of handovers) if (handover.child.label.id === id) {
        parent = oldId;
        why = handover.why;
        handoverParent = oldId;
        handoverText = handover.text;
        break;
      }
      // A base-plan id that last ran before a gap cannot be revived with a gap. Give
      // the new interval its own id and an explicit parent, as the format intends.
      if (labels.has(id) && labels.get(id).to !== before[0]?.stop.zoom) {
        let n = 2;
        parent = id;
        while (labels.has(`${id}/interval-${n}`)) { parent = `${id}/interval-${n}`; n++; }
        id = `${id}/interval-${n}`;
        why ??= `appears again at zoom ${drawing.zoom} after its previous interval ended`;
      }
      const label = labels.get(id) ?? { ...item.label, id, parent, stops: [] };
      label.stops = labels.get(id)?.stops ?? [];
      label.from = label.stops[0]?.zoom ?? drawing.zoom;
      const stop = { ...item.stop, ...(why ? { why } : {}) };
      const hits = label.partOf ? [] : room.hits(stopBox(stop, drawing.zoom));
      if (hits.length) {
        // A handover pointed at a list that could not be set here (it overlaps a list
        // already placed). Hand the trunk over to one of those instead, when it is a
        // same-zoom list sharing a route, so the trunk still records its successor.
        let retargeted = false;
        if (handoverParent) {
          const retarget = hits.map((hit) => labels.get(hit.id)).find((other) =>
            other?.kind === 'route-list' && other.from === drawing.zoom && !other.parent && sharesRoute(handoverText, other.stops[0].text));
          if (retarget) {
            retarget.parent = handoverParent;
            retarget.stops[0].why = why;
            retargeted = true;
          }
        }
        // No placed list can take the handover over: the list itself may still be set,
        // slid along its own alignment to clear what blocks it here, as a carried list
        // may (above). It waits until every other addition of this rank is placed, so
        // its slide cannot take room a successor counted on. The move keeps its
        // handover parent and records both reasons.
        if (!retargeted && handoverParent && (label.kind === 'route-list' || label.kind === 'street-name')) {
          deferred.push({ label, stop, freshId: item.label.id, hits: hits.map((h) => h.id) });
          continue;
        }
        // It cannot start here. Keep an existing earlier interval with its reason, but
        // do not write a new label with no placements.
        if (label.stops.length) labels.get(id).why = `no longer fits at zoom ${drawing.zoom}: overlaps ${hits.map((h) => h.id).join(', ')}`;
        continue;
      }
      take(label, stop, false);
      finish(label, stop, item.label.id);
    }
    }
    // Blocked handover lists, slid along their alignment into room still free (above):
    // last, after every rank is placed, so a slide takes only room nothing else wanted.
    for (const { label, stop, freshId, hits } of deferred) {
      for (const candidate of alignmentPlacements(stop, drawing.zoom)) {
        if (room.hits(stopBox(candidate, drawing.zoom)).length) continue;
        candidate.why = `${stop.why ? `${stop.why}; ` : ''}no longer fits at zoom ${drawing.zoom}: overlaps ${hits.join(', ')}; moved along its alignment to clear the overlap`;
        take(label, candidate, false);
        finish(label, candidate, freshId);
        break;
      }
    }
    before = current;
  }
  const out = [...labels.values()].filter((l) => l.stops.length).sort((a, b) => a.id.localeCompare(b.id));
  for (const l of out) {
    l.stops.sort((a, b) => a.zoom - b.zoom);
    l.from = l.stops[0].zoom;
    l.to = l.stops.at(-1).zoom;
    if (l.to === lastZoom) delete l.why;
  }
  // A repeated label (a line's letter, a route list, a street name) may lose the copy at
  // one place while another copy of the same identity starts on the next drawing. Record
  // that as a handover to another copy, rather than as an unexplained loss (#331).
  // Station names are not repeated: they keep the ordinary handover rules above.
  // The copies are matched together, not one greedy label at a time: the first ending
  // copy must not take the only candidate a later copy can reach (290/250/690/150 px:
  // A1 to B1 150, A1 to B2 290, A2 to B1 250, A2 to B2 out of reach) and leave it with a
  // spurious gave-way when a fault-free assignment exists. Within each same-key group
  // at each zoom, take a minimum-cost matching of the most pairs within 300 px.
  const repeated = new Set(['line-letter', 'route-list', 'street-name']);
  const nextZoom = new Map(freshPlan.drawings.slice(1).map((d, i) => [freshPlan.drawings[i].zoom, d.zoom]));
  // A child on the next drawing already records this copy's continuation; a later
  // interval (a copy that comes back after a gap) is not a handover for this end.
  const endZoom = new Map(out.map((l) => [l.id, l.to]));
  const hasNextChild = new Set(out
    .filter((c) => c.parent && c.from === nextZoom.get(endZoom.get(c.parent)))
    .map((c) => c.parent));
  const groups = new Map();
  const groupOf = (kind, key, zoom) => {
    const k = `${kind}\0${key}\0${zoom}`;
    let g = groups.get(k);
    if (!g) groups.set(k, (g = { zoom, ends: [], starts: [] }));
    return g;
  };
  for (const l of out) {
    if (!repeated.has(l.kind) || l.to === lastZoom || hasNextChild.has(l.id)) continue;
    const zoom = nextZoom.get(l.to);
    if (zoom == null) continue;
    groupOf(l.kind, l.key, zoom).ends.push(l);
  }
  for (const c of out) {
    if (!repeated.has(c.kind) || c.parent) continue;
    const g = groups.get(`${c.kind}\0${c.key}\0${c.from}`);
    if (g) g.starts.push(c);
  }
  for (const { zoom, ends, starts } of groups.values()) {
    if (!ends.length || !starts.length) continue;
    const E = ends.length, S = starts.length, SRC = 0, SNK = 1 + E + S;
    const graph = Array.from({ length: SNK + 1 }, () => []);
    const link = (a, b, cap, cost) => {
      const f = { to: b, rev: graph[b].length, cap, cost };
      graph[b].push({ to: a, rev: graph[a].length, cap: 0, cost: -cost });
      graph[a].push(f);
      return f;
    };
    for (let i = 0; i < E; i++) link(SRC, 1 + i, 1, 0);
    for (let j = 0; j < S; j++) link(1 + E + j, SNK, 1, 0);
    const edgeRef = ends.map((l, i) => starts.map((c, j) => {
      const d = distanceAt(l.stops.at(-1).at, c.stops[0].at, zoom);
      return d <= 300 ? link(1 + i, 1 + E + j, 1, d) : null;
    }));
    // Successive shortest augmenting paths: each augmentation adds one matched pair at
    // the cheapest remaining cost (Bellman-Ford, for the residual reverse edges).
    for (;;) {
      const dist = Array(SNK + 1).fill(Infinity), prevNode = Array(SNK + 1).fill(-1), prevEdge = Array(SNK + 1).fill(-1);
      dist[SRC] = 0;
      let changed = true;
      for (let iter = 0; iter <= SNK && changed; iter++) {
        changed = false;
        for (let u = 0; u <= SNK; u++) {
          if (!Number.isFinite(dist[u])) continue;
          graph[u].forEach((e, ei) => {
            if (e.cap > 0 && dist[e.to] > dist[u] + e.cost) { dist[e.to] = dist[u] + e.cost; prevNode[e.to] = u; prevEdge[e.to] = ei; changed = true; }
          });
        }
      }
      if (!Number.isFinite(dist[SNK]) || prevNode[SNK] < 0) break;
      const seenPath = new Set();
      let reaches = true;
      for (let v = SNK; v !== SRC; v = prevNode[v]) {
        if (v < 0 || seenPath.has(v)) { reaches = false; break; }
        seenPath.add(v);
      }
      if (!reaches) break;
      for (let v = SNK; v !== SRC; v = prevNode[v]) {
        const e = graph[prevNode[v]][prevEdge[v]];
        e.cap -= 1;
        graph[v][e.rev].cap += 1;
      }
    }
    ends.forEach((l, i) => starts.forEach((c, j) => {
      const e = edgeRef[i][j];
      if (!e || e.cap !== 0) return;
      const reason = `handover: another copy of this ${l.kind} continues at zoom ${zoom}`;
      c.parent = l.id;
      c.stops[0].why ??= reason;
      l.why = l.why ? `${reason}; ${l.why}` : reason;
    }));
  }
  return { ...freshPlan, version: 2, placement: 'carried', labels: out };
}

// --- the checks the plan makes possible ----------------------------------------

const RANK = { 'station-name': 0, 'station-letter': 0, 'line-letter': 1, 'hall-label': 2, 'route-list': 3, 'hall-name': 4, 'street-name': 5, 'place-name': 6, 'route-end': 7 };

/**
 * The basenames plan as lettering-plan labels (#331 stage 3, unification): one
 * `place-name` label per planned name, a stop on every basenames frame from its
 * first zoom to its last, at the ink centre its `side` gives it. The room is the
 * same box `basenames.mjs` reserves (`nameBox`/`sideBox` there: the page's type,
 * letter spacing and padding, a major city at its larger size), so the audits
 * below hold a place name to the same ink, carry and side rules as every other
 * kind — including against the sheet labels it shares a drawing with. Placement
 * stays basenames' own; this only folds its record into the one plan's audits.
 */
const PLACE_FONT = 'Overpass Medium';
const PLACE_SPACING = 0.22;
const PLACE_PAD = 4;
const SIDE_GAP = 6;
export function placeLabels(basenames) {
  const frames = basenames?.frames ?? [];
  return (basenames?.names ?? []).flatMap((n) => {
    const stops = frames.filter((f) => f.zoom >= n.from && f.zoom <= n.to).map((f) => {
      const size = n.cls === 'city' && Number(n.rank) <= PLACE_MAJOR_RANK ? f.size + 2 : f.size;
      const w = textWidth(n.text, PLACE_FONT, size, PLACE_SPACING) + 2 * PLACE_PAD;
      const h = size * 1.12 + 2 * PLACE_PAD;
      const side = n.side ?? 'center';
      const east = side.includes('right') ? -(w / 2 + SIDE_GAP) : side.includes('left') ? w / 2 + SIDE_GAP : 0;
      const north = side.includes('bottom') ? -(h / 2 + SIDE_GAP) : side.includes('top') ? h / 2 + SIDE_GAP : 0;
      const [x, y] = toPx(n.at, f.zoom);
      return {
        zoom: f.zoom, at: toLonLat([x + east, y + north], f.zoom).map((v) => Math.round(v * 1e6) / 1e6),
        side, text: n.text, angle: 0, size, room: [w, h],
      };
    });
    if (!stops.length) return [];
    // A place ends where its class band ends (#235): the closer drawings letter
    // neighbourhoods, not cities and towns. That is a known end, not a fault.
    const after = frames.find((f) => f.zoom > stops.at(-1).zoom);
    const bandEnd = !!after?.classes && !after.classes.includes(n.cls);
    return [{
      id: n.id, kind: 'place-name', key: n.id, text: n.text, partOf: null,
      from: stops[0].zoom, to: stops.at(-1).zoom, parent: null, bandEnd, stops,
    }];
  });
}

/** The lettering plan with the basenames plan's place names folded in (#331 stage 3).
 * The basenames plan frames only the drawings its placement was checked on
 * (8.75, 10, 12, 14, 16), while the lettering plan also carries the drawings
 * between them; a place checked at one centre and side stands there on those
 * too, so its stops are expanded to every drawing in its range, carrying the
 * nearest framed stop's room (label room is in drawing pixels, which do not
 * change with zoom). Without this the carry audit would (correctly) call every
 * intermediate drawing a gap. */
export function withPlaceLabels(plan, basenames) {
  const places = placeLabels(basenames);
  if (!places.length) return plan;
  const zooms = plan.drawings.map((d) => d.zoom);
  for (const label of places) {
    const have = new Set(label.stops.map((s) => s.zoom));
    for (const zoom of zooms) {
      if (zoom < label.from || zoom > label.to || have.has(zoom)) continue;
      const near = [...label.stops].reverse().find((s) => s.zoom < zoom) ?? label.stops[0];
      label.stops.push({ ...near, zoom, room: [...near.room] });
    }
    label.stops.sort((a, b) => a.zoom - b.zoom);
    label.from = label.stops[0].zoom;
    label.to = label.stops.at(-1).zoom;
  }
  return { ...plan, labels: [...plan.labels, ...places].sort((a, b) => a.id.localeCompare(b.id)) };
}

/** The plan's own arithmetic: every stop has ink, stops run in zoom order, and a
 * label's first and last zooms are those of its first and last stop. */
export function planFaults(plan) {
  const faults = [];
  const ids = new Set(plan.labels.map((l) => l.id));
  const seen = new Set();
  for (const l of plan.labels) {
    if (seen.has(l.id)) faults.push({ kind: 'repeated-id', id: l.id });
    seen.add(l.id);
    if (!KINDS.includes(l.kind)) faults.push({ kind: 'unknown-kind', id: l.id, of: l.kind });
    if (!l.stops.length) faults.push({ kind: 'no-stops', id: l.id });
    l.stops.forEach((s, i) => {
      if (s.room[0] <= 0 || s.room[1] <= 0) faults.push({ kind: 'no-room', id: l.id, zoom: s.zoom });
      if (!(s.at?.length === 2) || !s.at.every(Number.isFinite)) faults.push({ kind: 'bad-place', id: l.id, zoom: s.zoom });
      if (i && s.zoom <= l.stops[i - 1].zoom) faults.push({ kind: 'out-of-order', id: l.id, zoom: s.zoom });
    });
    if (l.stops.length && (l.from !== l.stops[0].zoom || l.to !== l.stops.at(-1).zoom)) faults.push({ kind: 'range', id: l.id });
    if (l.parent && !ids.has(l.parent)) faults.push({ kind: 'missing-parent', id: l.id, parent: l.parent });
  }
  return faults;
}

/** Every pair of labels whose ink shares an area on a drawing. `partOf` labels (a
 * station name's own row of letters) are inside their owner's room, which holds it. */
export function overlapFaults(plan) {
  const faults = [];
  for (const drawing of plan.drawings) {
    const stops = plan.labels.flatMap((l) => {
      const s = l.stops.find((x) => x.zoom === drawing.zoom);
      return s && !l.partOf && l.kind !== 'route-end' ? [{ id: l.id, kind: l.kind, from: l.from, s }] : [];
    }).sort((a, b) => RANK[a.kind] - RANK[b.kind] || a.from - b.from || (a.id < b.id ? -1 : 1));
    const room = new Room();
    for (const { id, kind, s } of stops) {
      const [x, y] = toPx(s.at, drawing.zoom);
      const box = { x, y, w: s.room[0], h: s.room[1], angle: (s.angle * Math.PI) / 180 };
      for (const other of room.hits(box)) faults.push({ zoom: drawing.zoom, a: other.id, aKind: other.kind, b: id, bKind: kind });
      room.take(box, { id, kind });
    }
  }
  return faults;
}

/** The place-vs-sheet subset of `overlapFaults` (#235 stage 2 room accounting):
 * place boxes are accounted in the same shared room as every sheet label, so
 * these are faults like any other overlap — named here for the report only. */
export function crossKindOverlaps(plan) {
  return overlapFaults(plan).filter((f) => (f.aKind === 'place-name') !== (f.bKind === 'place-name'));
}

// A child counts only if it starts on the next drawing and records why it took over.
function handoverParents(plan) {
  const nextZoom = new Map(plan.drawings.slice(1).map((d, i) => [plan.drawings[i].zoom, d.zoom]));
  const ends = new Map(plan.labels.map((label) => [label.id, label.to]));
  return new Set(plan.labels.filter((child) =>
    child.parent && child.from === nextZoom.get(ends.get(child.parent)) && (child.why || child.stops[0]?.why)
  ).map((child) => child.parent));
}

/**
 * Zooming in only adds. A label on one drawing is on the next, within MOVE_PX of its
 * place and no shorter in wording, unless the plan records why. A label that stops
 * before the last drawing without a label taking over from it is a fault too, unless
 * it is a street name the drawing itself gave up (`loss`, which `planReport` lists).
 */
export function carryFaults(plan) {
  const zooms = plan.drawings.map((d) => d.zoom);
  const last = zooms.at(-1);
  const faults = [];
  const handedOver = handoverParents(plan);
  for (const l of plan.labels) {
    const stops = new Set(l.stops.map((s) => s.zoom));
    for (const z of zooms) if (z > l.from && z < l.to && !stops.has(z)) faults.push({ kind: 'gap', id: l.id, zoom: z });
    l.stops.forEach((s, i) => {
      if (!i || s.why) return;
      if (s.moved > MOVE_PX) faults.push({ kind: 'moved', id: l.id, zoom: s.zoom, px: s.moved });
      const was = l.stops[i - 1].text.replace(/\s+/g, ' ');
      const now = s.text.replace(/\s+/g, ' ');
      if (now.length < was.length) faults.push({ kind: 'shorter', id: l.id, zoom: s.zoom, was, now });
    });
    const lost = l.kind === 'street-name' && l.loss?.reason && l.loss.zoom === zooms[zooms.indexOf(l.to) + 1];
    const bandEnd = l.kind === 'place-name' && l.bandEnd;
    const carried = l.kind === 'route-end' && l.yields?.zoom === zooms[zooms.indexOf(l.to) + 1];
    if (l.to < last && !handedOver.has(l.id) && !lost && !bandEnd && !carried) faults.push({ kind: 'gave-way', id: l.id, zoom: l.to });
  }
  return faults;
}

/**
 * A label's side may change between drawings only with its own recorded reason.
 * A movement reason is not enough: the fault is the reader's landmark crossing the track
 * or the street, and it must name the side and why it could not stay there. Checked
 * for every side-bearing kind: station names, route lists, street names, place names and route ends (#331).
 */
export function sideFaults(plan) {
  const faults = [];
  for (const l of plan.labels) {
    if (!['station-name', 'route-list', 'street-name', 'hall-label', 'place-name', 'route-end'].includes(l.kind)) continue;
    for (let i = 1; i < l.stops.length; i++) {
      const [was, now] = [l.stops[i - 1], l.stops[i]];
      if (was.side && now.side && was.side !== now.side && !now.sideWhy)
        faults.push({ kind: 'side', id: l.id, zoom: now.zoom, from: was.side, to: now.side });
    }
  }
  return faults;
}

/**
 * Labels that end before the last drawing with no label taking over from them: a
 * recorded fit reason explains why they went, but it is not a successor. Listed apart
 * so the plan never passes a disappearance off as a handover.
 */
export function droppedLabels(plan) {
  const last = plan.drawings.at(-1)?.zoom;
  const parents = handoverParents(plan);
  return plan.labels.filter((l) => l.to < last && !parents.has(l.id)).map((l) => ({ id: l.id, kind: l.kind, zoom: l.to, why: l.why ?? null }));
}

/** The carry audit for every neighbouring pair: what stayed, what changed, and why. */
export function transitionReport(plan) {
  const out = [];
  for (let i = 1; i < plan.drawings.length; i++) {
    const from = plan.drawings[i - 1].zoom, to = plan.drawings[i].zoom;
    const at = (zoom) => plan.labels.flatMap((l) => {
      const stop = l.stops.find((s) => s.zoom === zoom);
      return stop ? [{ label: l, stop }] : [];
    });
    const before = at(from), after = at(to);
    const ended = plan.labels.filter((l) => l.to === from);
    out.push({
      from, to, before: before.length, after: after.length,
      carried: after.filter((x) => x.stop.carried).length,
      retained: after.filter((x) => x.stop.retained).length,
      moved: after.filter((x) => x.stop.why?.startsWith('no longer fits')).length,
      handovers: ended.filter((l) => l.why?.startsWith('handover')).length,
      gaveWay: ended.filter((l) => l.loss || l.why?.startsWith('no longer fits')).length,
      added: plan.labels.filter((l) => l.from === to).length,
    });
  }
  return out;
}

/** What a build should print: the plan's size, its counts and both checks, grouped. */
export function planReport(plan) {
  const tally = (list, key) => Object.entries(list.reduce((o, f) => {
    const k = key(f);
    o[k] = (o[k] ?? 0) + 1;
    return o;
  }, {})).sort((a, b) => b[1] - a[1]);
  const overlap = overlapFaults(plan);
  const carry = carryFaults(plan);
  const sides = sideFaults(plan);
  const byKind = {};
  for (const l of plan.labels) byKind[l.kind] = (byKind[l.kind] ?? 0) + 1;
  const bytes = Buffer.byteLength(JSON.stringify(plan));
  return {
    labels: plan.labels.length,
    stops: plan.labels.reduce((n, l) => n + l.stops.length, 0),
    byKind,
    carried: plan.labels.filter((l) => l.parent).length,
    conditional: plan.conditional,
    transitions: transitionReport(plan),
    bytes,
    losses: plan.labels.filter((l) => l.loss).map((l) => ({ id: l.id, text: l.stops.at(-1).text, from: l.to, zoom: l.loss.zoom, at: l.stops.at(-1).at, reason: l.loss.reason })),
    routeEnds: routeEndReport(plan),
    overlap: { count: overlap.length, byPair: tally(overlap, (f) => [f.aKind, f.bKind].sort().join(' / ')), byZoom: tally(overlap, (f) => `z${f.zoom}`) },
    carry: { count: carry.length, byKind: tally(carry, (f) => f.kind), byZoom: tally(carry, (f) => `z${f.zoom}`) },
    sides: { count: sides.length, bySide: tally(sides, (f) => `${f.from} -> ${f.to}`), byZoom: tally(sides, (f) => `z${f.zoom}`) },
  };
}

// --- a picked route's end names (#331) -------------------------------------------

/** Whether a station name feature shows while route `pick` ({ mode, route }) is picked:
 * the build's own tags, read the way the page's `namePlace` and `fixedName` read them
 * (public/js/sheets/style.js). A name placed again for a pick shows only for that pick,
 * the name it replaces gives way for it, and an edge-tagged name never shows. */
export function namedWhilePicked(props, pick) {
  if (String(props?.edge ?? '') !== '') return false;
  const listed = (prop, on) => !!on && String(props?.[prop] ?? '').includes(`|${on}|`);
  const bus = pick?.mode === 'bus' ? pick.route : '';
  const rail = pick?.mode === 'rail' ? pick.route : '';
  const busOk = props?.alt ? listed('alt', bus) : !listed('under', bus);
  const railOk = props?.railAlt ? listed('railAlt', rail) : !listed('railUnder', rail);
  return busOk && railOk;
}

/** An end label's box as the page sets it (style.js, routeEndLayers): 12px semibold,
 * wrapped at 9em, 1.12 line height, its padding all round. */
export function endBox(name) {
  const { size, padding } = ROUTE_END;
  const font = 'Overpass SemiBold';
  const wrap = 9 * size;
  const rows = [];
  for (const word of String(name).split(/\s+/).filter(Boolean)) {
    const line = rows.length ? `${rows.at(-1)} ${word}` : word;
    if (rows.length && textWidth(line, font, size) <= wrap) rows[rows.length - 1] = line;
    else rows.push(word);
  }
  const w = Math.max(...rows.map((r) => textWidth(r, font, size)), 1);
  return [ROUND(w + 2 * padding), ROUND(rows.length * size * 1.12 + 2 * padding)];
}

/** The centre of an end label's ink on side `side` (a MapLibre text anchor: 'top' puts
 * the text below the point), `radial` px from the end, in drawing pixels. */
function endCentre([x, y], side, [w, h], radial) {
  const sx = side.includes('left') ? 1 : side.includes('right') ? -1 : 0;
  const sy = side.startsWith('top') ? 1 : side.startsWith('bottom') ? -1 : 0;
  // A corner anchor's radial offset runs along the diagonal (MapLibre, evaluateVariableOffset).
  const r = sx && sy ? radial * Math.SQRT1_2 : radial;
  return [x + sx * (r + w / 2), y + sy * (r + h / 2)];
}

/**
 * Every picked route's end names as plan labels (#331). One track per end of a route:
 * a stop on each drawing where the end is named, at the side the plan chose for it.
 *
 * - **Station name carries the end.** On a drawing where a station name that shows
 *   while this route is picked says the same place within both radii of the end
 *   (NEAR_END_PX on the drawing, NEAR_END_METRES on the ground; route-ends.js), the end
 *   has no stop: its label would only repeat that name a few pixels away
 *   (Principle 4). The track ends with `yields` naming the station that carries it;
 *   if the end is named again on a closer drawing, a new track starts there with the
 *   old one as its parent and the reason it came back.
 * - **Side.** The end keeps the side it had on the drawing before when that side's box
 *   is clear of every sheet label's ink on this drawing and of the route's other end;
 *   otherwise the first clear side in END_SIDES, with its own reason. When no side is
 *   clear the end keeps its side and its stop is marked `crowded` (reported by
 *   routeEndReport; the page draws it with cooperative collision as before).
 *
 * `drawings` are the plan's drawings with their features (scripts/sheets.mjs);
 * `directory` is directory.json; `plan` is the sheet labels' plan, whose ink the
 * ends keep clear of.
 */
export function routeEndLabels(drawings, directory, plan) {
  const sorted = [...drawings].sort((a, b) => a.zoom - b.zoom);
  // The sheet labels' ink on each drawing, in one room per drawing.
  const rooms = new Map(sorted.map((d) => {
    const room = new Room();
    for (const l of plan?.labels ?? []) {
      if (l.partOf || l.kind === 'route-end') continue;
      const s = l.stops.find((x) => x.zoom === d.zoom);
      if (!s) continue;
      const [x, y] = toPx(s.at, d.zoom);
      room.take({ x, y, w: s.room[0], h: s.room[1], angle: (s.angle * Math.PI) / 180 }, { id: l.id, kind: l.kind });
    }
    return [d.zoom, room];
  }));
  const names = new Map(sorted.map((d) => [d.zoom, d.features.filter((f) => f.properties.kind === 'station' && f.properties.shape === 'name')]));
  const out = [];
  for (const entry of directory?.routes ?? []) {
    const pick = { mode: entry.mode, route: entry.route };
    const ends = routeEndFeatures(entry).features;
    if (!ends.length) continue;
    const tracks = ends.map(() => ({ label: null, side: null, gone: null, n: 0 }));
    for (const d of sorted) {
      const placed = []; // this route's ends already placed on this drawing
      ends.forEach((end, k) => {
        const t = tracks[k];
        const name = end.properties.name;
        const at = end.geometry.coordinates;
        const p = toPx(at, d.zoom);
        const card = routeEnd(name).trim().toLowerCase();
        const scale = endMetresPerPx(at[1], d.zoom);
        const carrier = names.get(d.zoom).find((f) => {
          if (!namedWhilePicked(f.properties, pick) || routeEnd(f.properties.text ?? '').trim().toLowerCase() !== card) return false;
          const q = toPx(f.geometry.coordinates, d.zoom);
          const px = Math.hypot(q[0] - p[0], q[1] - p[1]);
          return px <= NEAR_END_PX && px * scale < NEAR_END_METRES;
        });
        if (carrier) {
          if (t.label) { t.label.yields = { zoom: d.zoom, station: carrier.properties.text }; t.gone = { id: t.label.id, station: carrier.properties.text }; t.label = null; }
          else if (!t.gone) t.gone = { id: null, station: carrier.properties.text };
          return;
        }
        const room = [...endBox(name)];
        const box = (side) => {
          const [x, y] = endCentre(p, side, room, ROUTE_END.offset * ROUTE_END.size);
          return { x, y, w: room[0], h: room[1], angle: 0 };
        };
        // The route's other end is a hard limit (both show together); the sheet lettering is
        // a preference, since the page's cooperative collision still sorts a crowded end.
        const apart = (side) => !placed.some((b) => boxesOverlap(b, box(side)));
        const clear = (side) => apart(side) && !rooms.get(d.zoom).hits(box(side)).length;
        const was = t.side;
        const side = was && clear(was) ? was
          : (END_SIDES.find(clear) ?? (was && apart(was) ? was : END_SIDES.find(apart)) ?? was ?? END_SIDES[0]);
        const crowded = !clear(side);
        const [cx, cy] = [box(side).x, box(side).y];
        const blocker = was && side !== was ? rooms.get(d.zoom).hits(box(was))[0]?.id ?? 'the route’s other end' : null;
        const stop = {
          sheet: d.id, zoom: d.zoom, at: lonlat([cx, cy], d.zoom), anchor: [at[0], at[1]], angle: 0, size: ROUTE_END.size, room, text: name, side,
          ...(blocker ? { sideWhy: `${was} would cover ${blocker} here` } : {}), ...(crowded ? { crowded: true } : {}),
        };
        placed.push(box(side));
        t.side = side;
        if (t.label) { t.label.stops.push(stop); t.label.to = d.zoom; return; }
        t.n += 1;
        const key = `route-end:${endsKey(pick)}:${k}`;
        const back = t.gone;
        t.label = {
          id: `${key}#${t.n}`, kind: 'route-end', key, text: name, partOf: null, route: entry.route, mode: entry.mode,
          from: d.zoom, to: d.zoom, parent: back?.id ?? null,
          ...(back ? { why: `${back.station}'s name no longer sits within ${NEAR_END_PX} px and ${NEAR_END_METRES} m of this end` } : {}),
          stops: [stop],
        };
        t.gone = null;
        out.push(t.label);
      });
    }
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

/** The plan with every route's end names folded in (#331). */
export function withRouteEnds(plan, drawings, directory) {
  const ends = routeEndLabels(drawings, directory, plan);
  if (!ends.length) return plan;
  return { ...plan, labels: [...plan.labels, ...ends].sort((a, b) => a.id.localeCompare(b.id)) };
}

/** The page's copy of the end plan (public/data/route-ends.json): for each route, each
 * end's name, point and the side it takes on each drawing that names it. */
export function routeEndsFile(plan) {
  const routes = {};
  for (const l of plan.labels) {
    if (l.kind !== 'route-end') continue;
    const k = Number(l.key.split(':').at(-1));
    const ends = (routes[`${l.mode}:${l.route}`] ??= []);
    const end = (ends[k] ??= { name: l.text, at: l.stops[0].anchor, sides: {} });
    for (const s of l.stops) end.sides[s.sheet] = s.side;
  }
  for (const ends of Object.values(routes)) for (let i = 0; i < ends.length; i++) ends[i] ??= { name: null, at: null, sides: {} };
  return { version: 1, routes };
}

/**
 * The end-name audit (#331). Ends are drawn one route at a time, so they are held
 * against the sheet labels and against their own route's other end, never against
 * another route's ends. `overlaps` (the route's two ends on one another) are faults;
 * `crowded` ends had no side clear of the sheet labels and are listed; `carried`
 * counts the drawings where a station name says the end instead.
 */
export function routeEndReport(plan) {
  const ends = plan.labels.filter((l) => l.kind === 'route-end');
  const overlaps = [];
  const byRoute = new Map();
  for (const l of ends) byRoute.set(`${l.mode}:${l.route}`, [...(byRoute.get(`${l.mode}:${l.route}`) ?? []), l]);
  for (const [route, labels] of byRoute) {
    for (const d of plan.drawings) {
      const boxes = labels.flatMap((l) => {
        const s = l.stops.find((x) => x.zoom === d.zoom);
        if (!s) return [];
        const [x, y] = toPx(s.at, d.zoom);
        return [{ id: l.id, box: { x, y, w: s.room[0], h: s.room[1], angle: 0 } }];
      });
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++)
        if (boxesOverlap(boxes[i].box, boxes[j].box)) overlaps.push({ zoom: d.zoom, route, a: boxes[i].id, b: boxes[j].id });
    }
  }
  const crowded = ends.flatMap((l) => l.stops.filter((s) => s.crowded).map((s) => ({ id: l.id, zoom: s.zoom })));
  const carried = ends.filter((l) => l.yields).map((l) => ({ id: l.id, zoom: l.yields.zoom, station: l.yields.station }));
  return { labels: ends.length, stops: ends.reduce((n, l) => n + l.stops.length, 0), overlaps, crowded, carried };
}
