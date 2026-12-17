// qa/screen/lib/steady-style.mjs — what the style paints, per theme and drawing, without a browser.
//
// Like style-lines.mjs (which it leaves alone) it builds the page's style (public/js/sheets/style.js, plain
// JavaScript) and evaluates its data-driven colours with @maplibre/maplibre-gl-style-spec. This one reads more:
//   lines   each distinct drawn line class (bus classes, rail lines): ink colour, opacity, width
//   marks   station marks, stop dots and route badges (letter chips) with their colours
//   grounds the flat colours things are drawn over: land, park, landmark, water, river, street, building, hall
// Nothing about RTD is named: classes, colours and drawings come out of the style and the data.
import fs from 'node:fs';
import path from 'node:path';
import * as spec from '@maplibre/maplibre-gl-style-spec';
import { ROOT } from './style-lines.mjs';

const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const compile = (value, key, propertySpec, state) => {
  const r = spec.expression.createPropertyExpression(value, key, propertySpec, state);
  if (r.result === 'error') throw new Error(`steady-style: cannot compile ${key}: ${JSON.stringify(r.value)}`);
  return r.value;
};
const rgbaOf = (v) => {
  if (v && typeof v === 'object' && 'r' in v) return { rgb: v.a > 0 ? [v.r, v.g, v.b].map((c) => (c / v.a) * 255) : [0, 0, 0], a: v.a };
  throw new Error(`steady-style: not a colour: ${JSON.stringify(v)}`);
};
const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;
/** Every plain colour string inside an expression. */
const literals = (e, out = new Set()) => {
  if (typeof e === 'string') { if (HEX.test(e)) out.add(e.toLowerCase()); }
  else if (Array.isArray(e)) for (const x of e) literals(x, out);
  return out;
};
const INK = /^(rail|bus|bus-spine|bus-over|bus-over-spine|pair-air|pair-air-spine)$/;
const KINDS = new Set(['rail', 'bus', 'bus-pair']);
const linesOf = (g) => (g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []);
void linesOf;

/** How a line feature's class is named (the same naming as style-lines.mjs, so tables agree). */
export function classOf(p) {
  if (p.kind === 'rail') return { id: String(p.route), cls: 'rail', rail: true };
  if (p.kind === 'bus-pair') return { id: `bus-pair-${p.acls ?? p.cls}`, cls: `bus-pair-${p.acls ?? p.cls}` };
  const c = p.xcls ?? p.cls;
  const tag = [p.express === true ? 'express' : '', p.airport === true && p.express !== true ? 'airport' : '', p.tier ? `tier-${p.tier}` : ''].filter(Boolean).join('-');
  const id = `bus-${c}${tag ? `-${tag}` : ''}`;
  return { id, cls: id };
}

/**
 * The zoom one drawing is read at: the middle of its band, kept out of the crossfade at a drawing edge
 * (style.js LETTER_FADE) so a fading mark is measured at its settled opacity, never partway through.
 * The finest drawing is where the middle misses: its band runs to HIGHEST (16.6), past its fade-in (16.5),
 * so the middle, 16.3, reads a letter chip at 0.8 and a 3:1 badge as 2.85-2.99:1 instead of 3.77-4.13:1.
 */
export function sampleZoom(drawing, next, { highest, fade }) {
  const middle = (drawing.zoom + (next?.zoom ?? highest)) / 2;
  const settledFrom = drawing.zoom + fade;
  const settledTo = next ? next.zoom - fade : highest;
  return Math.min(Math.max(middle, settledFrom), settledTo);
}

/**
 * For one theme: [{ drawing, zoom, grounds: [{role, hex}], lines: [{id, cls, rail, color, alpha, width, layer}],
 * marks: [{id, kind, color, alpha, over?}] }] for every drawing. `colorOfRoute` is returned per rail line
 * (the feature's own `color` property is read too, to compare it with what the style paints).
 */
export async function steadyStyle({ root = ROOT, theme, only = null } = {}) {
  const { sheetStyle, DRAWINGS, HIGHEST, LETTER_FADE } = await import(path.join(root, 'public/js/sheets/style.js'));
  const sheets = read(path.join(root, 'public/data/sheets.json'));
  const style = sheetStyle(theme, sheets.stations, sheets.colors, { district: sheets.district, lists: sheets.lists ?? {}, drawingLists: sheets.drawingLists, continuous: true });
  const state = Object.fromEntries(Object.entries(style.state ?? {}).map(([k, v]) => [k, v.default]));
  const out = [];
  for (let i = 0; i < DRAWINGS.length; i++) {
    const drawing = DRAWINGS[i];
    if (only && !only.map(String).includes(String(drawing.id))) continue;
    const zoom = sampleZoom(drawing, DRAWINGS[i + 1], { highest: HIGHEST, fade: LETTER_FADE });
    const sfx = `-${drawing.id}`;
    const features = read(path.join(root, `public/data/sheet-${drawing.id}.geojson`)).features;
    const mine = (l) => l.source === `sheet-${drawing.id}` && l.id.endsWith(sfx);
    const base = (l) => l.id.slice(0, -sfx.length);
    const prep = (l, prop, key) => (l.paint?.[prop] === undefined ? null : compile(l.paint[prop], prop, spec.latest[key][prop], state));
    const filterOf = (l) => spec.featureFilter(l.filter, 'filter', state).filter;

    // grounds: the style's flat colours on the ground source and the halls
    const grounds = [];
    const seen = new Set();
    for (const l of style.layers) {
      const role = l.id.replace(/-\d+(\.\d+)?$/, '');
      const roadsOrBase = l.type === 'background' ? 'ground' : l.source === 'ground' && !l.id.includes('-') ? l.id : l.source === 'ground' && /^(roads|buildings)-/.test(l.id) && l.id.endsWith(sfx) ? role : mine(l) && base(l) === 'hall' ? 'hall' : null;
      if (!roadsOrBase) continue;
      const prop = l.type === 'background' ? 'background-color' : l.type === 'fill' ? 'fill-color' : l.type === 'line' ? 'line-color' : null;
      if (!prop || l.paint?.[prop] === undefined) continue;
      for (const hex of literals(l.paint[prop])) {
        const key = `${roadsOrBase}|${hex}`;
        if (seen.has(key)) continue;
        seen.add(key);
        grounds.push({ role: roadsOrBase === 'ground' ? 'land' : roadsOrBase === 'roads' ? 'street' : roadsOrBase, hex: hex.slice(0, 7), ...(hex.length > 7 ? { a: parseInt(hex.slice(7), 16) / 255 } : {}) });
      }
    }

    // lines
    const inkLayers = style.layers.filter((l) => l.type === 'line' && mine(l) && INK.test(base(l))).map((l) => ({
      id: l.id, filter: filterOf(l), color: prep(l, 'line-color', 'paint_line'), width: prep(l, 'line-width', 'paint_line'), opacity: prep(l, 'line-opacity', 'paint_line'),
    }));
    const casingLayer = style.layers.find((l) => l.type === 'line' && mine(l) && base(l) === 'rail-casing');
    const casingOf = casingLayer ? { filter: filterOf(casingLayer), color: prep(casingLayer, 'line-color', 'paint_line') } : null;
    const lines = new Map();
    const marks = new Map();
    const w = (e, f) => (e ? Number(e.evaluate({ zoom }, f)) || 0 : 1);
    for (const f of features) {
      const p = f.properties;
      if (KINDS.has(p.kind)) {
        const c = classOf(p);
        const key = c.rail ? `${c.id}|${p.color}` : c.id;
        if (lines.has(key)) continue;
        const feature = { type: 2, properties: p };
        const hits = inkLayers.filter((l) => l.filter({ zoom }, feature));
        if (!hits.length) { lines.set(key, { ...c, drawn: false, own: p.color ?? null }); continue; }
        const top = hits.at(-1);
        const { rgb, a } = rgbaOf(top.color.evaluate({ zoom }, feature));
        // A pale rail line keeps RTD's colour and is drawn over a darker same-hue casing
        // (decision log 2026-11-01; style.js railInk/LIGHT_SHADE_MOST): expose it so the
        // contrast check measures what the rider sees, the same as a station mark's halo.
        let casing = null;
        try { if (c && casingOf && casingOf.color && casingOf.filter({ zoom }, feature)) casing = rgbaOf(casingOf.color.evaluate({ zoom }, feature)).rgb; } catch { casing = null; }
        lines.set(key, { ...c, drawn: true, color: rgb, alpha: a * (top.opacity ? Number(top.opacity.evaluate({ zoom }, feature)) : 1), width: Math.max(...hits.map((l) => w(l.width, feature))), layer: top.id, own: p.color ?? null, ...(casing ? { casing } : {}) });
      }
    }
    // marks: one per distinct (layer, colour)
    const markLayers = [
      { base: 'station', kind: 'station', prop: 'icon-color', key: 'paint_symbol', geom: 'station' },
      { base: 'letter-chip', kind: 'badge', prop: 'icon-color', key: 'paint_symbol', geom: 'letter' },
      { base: 'letter', kind: 'badge-text', prop: 'text-color', key: 'paint_symbol', geom: 'letter' },
      { base: 'stop', kind: 'stop', prop: 'circle-color', key: 'paint_circle', geom: 'stop' },
    ];
    for (const m of markLayers) {
      const l = style.layers.find((x) => mine(x) && base(x) === m.base);
      if (!l || l.paint?.[m.prop] === undefined) continue;
      const colour = compile(l.paint[m.prop], m.prop, spec.latest[m.key][m.prop], state);
      const op = l.paint['icon-opacity'] !== undefined && m.kind !== 'stop' && m.kind !== 'badge-text' ? compile(l.paint['icon-opacity'], 'icon-opacity', spec.latest.paint_symbol['icon-opacity'], state) : null;
      // the outline: a station mark's halo, a stop dot's stroke, a letter disc's casing rim
      // (badgeCasing in style.js: the line's casing where it has one, else the ground)
      const outline = m.kind === 'station' ? ['icon-halo-color', 'paint_symbol'] : m.kind === 'badge' ? ['icon-halo-color', 'paint_symbol'] : m.kind === 'stop' ? ['circle-stroke-color', 'paint_circle'] : null;
      const haloExpr = outline && l.paint[outline[0]] !== undefined ? compile(l.paint[outline[0]], outline[0], spec.latest[outline[1]][outline[0]], state) : null;
      const filter = filterOf(l);
      let n = 0;
      for (const f of features) {
        if (f.properties.kind !== m.geom) continue;
        const feature = { type: 1, properties: f.properties };
        if (!filter({ zoom }, feature)) continue;
        const { rgb, a } = rgbaOf(colour.evaluate({ zoom }, feature));
        const alpha = a * (op ? Number(op.evaluate({ zoom }, feature)) : 1);
        const hex = rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('');
        const halo = haloExpr ? rgbaOf(haloExpr.evaluate({ zoom }, feature)).rgb : null;
        const key = `${m.kind}|${hex}|${f.properties.route ?? ''}|${halo ? halo.join() : ''}`;
        if (!marks.has(key)) marks.set(key, { id: `${m.kind}${f.properties.route ? `-${f.properties.route}` : ''}`, kind: m.kind, color: rgb, alpha, halo, route: f.properties.route ?? null, ink: f.properties.ink ?? null });
        if (++n > 400 && m.kind !== 'badge' && m.kind !== 'badge-text') break;
      }
    }
    out.push({ drawing: String(drawing.id), zoom, grounds, lines: [...lines.values()], marks: [...marks.values()] });
  }
  return out;
}
