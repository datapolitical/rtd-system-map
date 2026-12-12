// qa/screen/lib/style-lines.mjs — the drawn line classes of each drawing, without a browser.
//
// The page builds its style in public/js/sheets/style.js (`sheetStyle`), which is plain
// JavaScript with no DOM, so Node can build it. Its paint is data-driven: a rail line's
// colour is a `match` on the feature's `color`, a bus street's colour a `case` on class,
// express and airport. This evaluates those expressions, at the middle of the drawing's
// zoom range, with @maplibre/maplibre-gl-style-spec (the library the map itself uses),
// against one sample feature per distinct class in public/data/sheet-<id>.geojson.
//
// Nothing about RTD is named here: line letters, colours, classes and drawings all come
// out of the style and the data.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as spec from '@maplibre/maplibre-gl-style-spec';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

// A line layer counts as ink when its id (without the drawing's suffix) is one of these:
// the layers that put a line's own colour on the map. Rims, casings, pick layers, the
// dashes that sit on an already-inked street and the hall outline are not a line's colour.
const INK = /^(rail|bus|bus-spine|bus-over|bus-over-spine|pair-air|pair-air-spine)$/;
const KINDS = new Set(['rail', 'bus', 'bus-pair']);

const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const idOf = (n) => String(n);

function compile(value, key, propertySpec, state) {
  const result = spec.expression.createPropertyExpression(value, key, propertySpec, state);
  if (result.result === 'error') throw new Error(`style-lines: cannot compile ${key}: ${JSON.stringify(result.value)}`);
  return result.value;
}
const evaluate = (expression, zoom, feature) => expression.evaluate({ zoom }, feature);

function colourOf(value) {
  // A style-spec Color is premultiplied 0..1; the page's inks are opaque or carry alpha here.
  if (value && typeof value === 'object' && 'r' in value) {
    const a = value.a;
    const rgb = a > 0 ? [value.r, value.g, value.b].map((c) => (c / a) * 255) : [0, 0, 0];
    return { rgb, a };
  }
  throw new Error(`style-lines: not a colour: ${JSON.stringify(value)}`);
}

/** Mercator pixels at `zoom` (512-pixel tiles, as MapLibre). */
function project([lon, lat], zoom) {
  const scale = 512 * 2 ** zoom;
  const s = Math.sin((lat * Math.PI) / 180);
  return [((lon + 180) / 360) * scale, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale];
}
const linesOf = (g) => (g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []);

function segmentDistance(a, b) {
  // Distance between segments a = [x1,y1,x2,y2] and b; 0 when they cross.
  const [ax1, ay1, ax2, ay2] = a;
  const [bx1, by1, bx2, by2] = b;
  const cross = (px, py, qx, qy, rx, ry) => (qx - px) * (ry - py) - (qy - py) * (rx - px);
  const d1 = cross(ax1, ay1, ax2, ay2, bx1, by1);
  const d2 = cross(ax1, ay1, ax2, ay2, bx2, by2);
  const d3 = cross(bx1, by1, bx2, by2, ax1, ay1);
  const d4 = cross(bx1, by1, bx2, by2, ax2, ay2);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  const point = (px, py, x1, y1, x2, y2) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len)) : 0;
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  };
  return Math.min(point(ax1, ay1, bx1, by1, bx2, by2), point(ax2, ay2, bx1, by1, bx2, by2), point(bx1, by1, ax1, ay1, ax2, ay2), point(bx2, by2, ax1, ay1, ax2, ay2));
}

/**
 * Which line classes come within `within` screen pixels of each other (touching, crossing
 * or running alongside) at `zoom`. `segments`: [{ id, xy: [[x,y],...] }]. Returns a Set of
 * `idA~idB` keys with the two ids sorted.
 */
export function meetingPairs(segments, zoom, within = 12) {
  const cell = within;
  const grid = new Map();
  const items = [];
  for (const { id, xy } of segments) {
    for (let i = 0; i + 1 < xy.length; i++) {
      const seg = [xy[i][0], xy[i][1], xy[i + 1][0], xy[i + 1][1]];
      const item = { id, seg };
      items.push(item);
      const [x0, x1] = [Math.min(seg[0], seg[2]), Math.max(seg[0], seg[2])];
      const [y0, y1] = [Math.min(seg[1], seg[3]), Math.max(seg[1], seg[3])];
      for (let cx = Math.floor(x0 / cell); cx <= Math.floor(x1 / cell); cx++) for (let cy = Math.floor(y0 / cell); cy <= Math.floor(y1 / cell); cy++) {
        const key = `${cx},${cy}`;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(item);
      }
    }
  }
  const found = new Set();
  const pair = (a, b) => (a < b ? `${a}~${b}` : `${b}~${a}`);
  for (const item of items) {
    const [x0, x1] = [Math.min(item.seg[0], item.seg[2]) - within, Math.max(item.seg[0], item.seg[2]) + within];
    const [y0, y1] = [Math.min(item.seg[1], item.seg[3]) - within, Math.max(item.seg[1], item.seg[3]) + within];
    for (let cx = Math.floor(x0 / cell); cx <= Math.floor(x1 / cell); cx++) for (let cy = Math.floor(y0 / cell); cy <= Math.floor(y1 / cell); cy++) {
      for (const other of grid.get(`${cx},${cy}`) ?? []) {
        if (other.id === item.id || other === item) continue;
        const key = pair(item.id, other.id);
        if (found.has(key)) continue;
        if (segmentDistance(item.seg, other.seg) <= within) found.add(key);
      }
    }
  }
  return found;
}

/**
 * The drawn line classes of every drawing for one theme.
 * Returns [{ drawing, zoom, ground, lines: [{ id, cls, color, width, opacity }], meets: Set }].
 * `meets` is left out (null) when `geometry` is false.
 */
export async function drawingLines({ root = ROOT, theme, geometry = true, only = null } = {}) {
  const { sheetStyle, DRAWINGS, HIGHEST } = await import(path.join(root, 'public/js/sheets/style.js'));
  const sheets = read(path.join(root, 'public/data/sheets.json'));
  const style = sheetStyle(theme, sheets.stations, sheets.colors, { district: sheets.district, lists: sheets.lists ?? {}, drawingLists: sheets.drawingLists, continuous: true });
  const state = Object.fromEntries(Object.entries(style.state ?? {}).map(([k, v]) => [k, v.default]));
  const ground = colourOf(compile(style.layers.find((l) => l.id === 'ground').paint['background-color'], 'background-color', spec.latest.paint_background['background-color'], state).evaluate({ zoom: 0 }, {})).rgb;
  const out = [];
  DRAWINGS.forEach((drawing, i) => {
    if (only && !only.map(String).includes(idOf(drawing.id))) return;
    const zoom = (drawing.zoom + (DRAWINGS[i + 1]?.zoom ?? HIGHEST)) / 2;
    const features = read(path.join(root, `public/data/sheet-${drawing.id}.geojson`)).features.filter((f) => KINDS.has(f.properties.kind));
    const layers = style.layers
      .filter((l) => l.type === 'line' && l.source === `sheet-${drawing.id}` && l.id.endsWith(`-${drawing.id}`) && INK.test(l.id.slice(0, -`-${drawing.id}`.length)))
      .map((l) => ({
        id: l.id,
        filter: spec.featureFilter(l.filter, 'filter', state).filter,
        color: compile(l.paint['line-color'], 'line-color', spec.latest.paint_line['line-color'], state),
        width: compile(l.paint['line-width'] ?? 1, 'line-width', spec.latest.paint_line['line-width'], state),
        opacity: compile(l.paint['line-opacity'] ?? 1, 'line-opacity', spec.latest.paint_line['line-opacity'], state),
      }));
    // One class per distinct kind of line the data holds.
    const classOf = (p) => {
      if (p.kind === 'rail') return { id: String(p.route), cls: 'rail', key: `rail|${p.route}|${p.color}` };
      if (p.kind === 'bus-pair') return { id: `bus-pair-${p.acls ?? p.cls}`, cls: `bus-pair-${p.acls ?? p.cls}`, key: `pair|${p.acls ?? p.cls}` };
      const c = p.xcls ?? p.cls;
      const tag = [p.express === true ? 'express' : '', p.airport === true && p.express !== true ? 'airport' : '', p.tier ? `tier-${p.tier}` : ''].filter(Boolean).join('-');
      const id = `bus-${c}${tag ? `-${tag}` : ''}`;
      return { id, cls: id, key: id };
    };
    const lines = new Map();
    for (const f of features) {
      const c = classOf(f.properties);
      if (lines.has(c.key)) continue;
      const feature = { type: 2, properties: f.properties };
      const hits = layers.filter((l) => l.filter({ zoom }, feature));
      if (!hits.length) continue;
      const top = hits.at(-1);
      const { rgb, a } = colourOf(evaluate(top.color, zoom, feature));
      lines.set(c.key, {
        id: c.id,
        cls: c.cls,
        color: rgb,
        width: Math.max(...hits.map((l) => Number(evaluate(l.width, zoom, feature)) || 0)),
        opacity: a * (Number(evaluate(top.opacity, zoom, feature)) ?? 1),
        layer: top.id,
      });
    }
    let meets = null;
    if (geometry) {
      const segments = [];
      const idOfFeature = new Map([...lines.values()].map((l) => [l.id, true]));
      for (const f of features) {
        const c = classOf(f.properties);
        if (!idOfFeature.has(c.id)) continue;
        for (const part of linesOf(f.geometry)) segments.push({ id: c.id, xy: part.map((pt) => project(pt, zoom)) });
      }
      meets = meetingPairs(segments, zoom);
    }
    out.push({ drawing: idOf(drawing.id), zoom, ground, lines: [...lines.values()], meets });
  });
  return out;
}
