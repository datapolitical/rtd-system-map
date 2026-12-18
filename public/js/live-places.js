// Where an alert's mark sits so it never covers a name (#366). A route's badge, a closed stop's X
// and an elevator badge are drawn at a point on the map; a station, place or street name beside
// that point used to be covered by it. Each mark takes the nearest spot, from its own preferred
// corner outward, whose box misses every name the map has placed; a mark with no clear spot
// within reach is left out (`hide`), because the name wins. All geometry is in screen px.

import { isBadgeDisc } from './live-numbers.js';
import { chooseTexts } from './live-markers.js';

/** Preferred offset (px) for each kind of mark, as the layers draw it when nothing is in the way. */
export const HOME = { route: [0, 0], closed: [10, -10], elevator: [10, 10] };
const RINGS = [12, 20, 28, 38];
const DIRS = 8;

/** Half the box a mark fills, in px (the icon's body, with a little air). */
export const HALF = { route: 10, closed: 9, elevator: 10 };

/** Offsets to try, nearest first: the preferred corner, then rings around it, starting at that corner's direction. */
export function candidates(kind) {
  const [hx, hy] = HOME[kind] ?? [0, 0];
  const start = Math.atan2(hy, hx || (hy ? 0 : 1));
  const out = [[hx, hy]];
  for (const r of RINGS) for (let i = 0; i < DIRS; i++) {
    const a = start + (i * 2 * Math.PI) / DIRS;
    out.push([Math.round(hx + r * Math.cos(a)), Math.round(hy + r * Math.sin(a))]);
  }
  return out;
}

/** The route badge's letter sits to the right of its icon, so the box a route mark fills reaches that far too. */
export const TAG = { route: 18 };
export const boxAt = (x, y, [ox, oy], half, tag = 0) => [x + ox - half, y + oy - half, x + ox + half + tag, y + oy + half];
const meets = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/** Air a mark keeps from a name, so it never even touches the glyphs or their halo (#445:
 * a closed-stop X at Alameda, z11 in Go, drew flush against the label). */
export const AIR = 6;
/** First offset whose box misses every name (`hits(box)` is true when it meets one), else null. */
export function chooseOffset(x, y, kind, hits, taken = []) {
  const half = (HALF[kind] ?? 10) + AIR;
  for (const off of candidates(kind)) {
    const box = boxAt(x, y, off, half, TAG[kind] ?? 0);
    if (!hits(box) && !taken.some((t) => meets(box, t))) return off;
  }
  return null;
}

/** Layers that carry words, and the line badges' discs: names and badges, not Live's own marks or the invisible keep-off ones. */
export function nameLayerIds(style) {
  return (style?.layers ?? []).filter((l) => isBadgeDisc(l) || (l.type === 'symbol' && !l.id.startsWith('live-') && !l.id.startsWith('keep-off')
    && l.layout?.['text-field'] && l.paint?.['text-opacity'] !== 0 && l.layout?.visibility !== 'none')).map((l) => l.id);
}

/**
 * Sets `off` ([x, y] px for the icon) and `toff` (the tag's offset in ems) and `hide` on each alert
 * mark in view; returns how many changed. A mark outside the view keeps what it had.
 */
export const VEHICLE_LAYERS = ['live-trains', 'live-buses', 'live-go-pill', 'live-train-dots', 'live-bus-dots', 'live-bus-dot-headings'];
export function placeAlerts(map, features, { tagFrom = [1.1, -0.4], em = 10, layers = nameLayerIds(map.getStyle?.()) } = {}) {
  const c = map.getCanvas?.();
  if (!c || !map.project || !map.queryRenderedFeatures) return 0;
  const W = c.clientWidth, H = c.clientHeight;
  // Vehicle capsules carry their route letter, so an alert mark on one hides that letter (#366:
  // X marks over train letters at Union). Marks step off vehicles as they step off names; the
  // vehicle itself never moves (Principle 1). Scoped to marks only, never to the map at large.
  // Bodies are per-drawing copies (`live-buses-2.5`, #622): find the copies the map actually has.
  const order = typeof map.getLayersOrder === 'function' ? map.getLayersOrder() : VEHICLE_LAYERS;
  const vehicleIds = order.filter((id) => VEHICLE_LAYERS.some((base) => id === base || id.startsWith(`${base}-`)));
  const allLayers = [...new Set([...layers, ...vehicleIds])];
  const hits = (b) => { const ids = allLayers.filter((id) => !map.getLayer || map.getLayer(id)); return ids.length > 0 && map.queryRenderedFeatures([[b[0], b[1]], [b[2], b[3]]], { layers: ids }).length > 0; };
  let changed = 0;
  const taken = []; // boxes the marks before this one took, so marks never sit on each other
  for (const f of features) {
    const kind = f.properties.kind;
    if (!(kind in HOME)) continue;
    const { x, y } = map.project(f.geometry.coordinates);
    if (x < -40 || y < -40 || x > W + 40 || y > H + 40) continue;
    const off = chooseOffset(x, y, kind, hits, taken);
    if (off) taken.push(boxAt(x, y, off, (HALF[kind] ?? 10) + 1, TAG[kind] ?? 0));
    const p = f.properties;
    const next = off ?? HOME[kind];
    const toff = [tagFrom[0] + (next[0] - HOME[kind][0]) / em, tagFrom[1] + (next[1] - HOME[kind][1]) / em];
    const hide = off === null;
    if (hide !== Boolean(p.hide) || p.off?.[0] !== next[0] || p.off?.[1] !== next[1]) {
      p.off = next; p.toff = toff; p.hide = hide; changed++;
    }
  }
  return changed;
}

/**
 * Keeps route text only where it does not pile: a capsule whose text would meet a capsule
 * drawn over it or another text already kept draws its same capsule with no text (`plain`).
 * Every vehicle keeps its body, its size and its reported point; only text drops. Works from
 * the current camera, so it needs no rendered-label query and can run on each new position.
 * Returns how many capsules changed.
 */
export function settleText(map, features) {
  const c = map.getCanvas?.();
  if (!c || !map.project || !Array.isArray(features)) return 0;
  const W = c.clientWidth, H = c.clientHeight;
  const items = [], at = [];
  features.forEach((f, i) => {
    const p = f?.properties ?? {};
    if (!p.pill || !Array.isArray(p.box)) return;
    const { x, y } = map.project(f.geometry.coordinates);
    if (x < -80 || y < -40 || x > W + 80 || y > H + 40) return; // off screen: no pile to read
    const [hw, hh, tw, th] = p.box;
    items.push({ x, y, hw, hh, tw, th, order: p.z ?? -f.geometry.coordinates[1], id: p.id });
    at.push(i);
  });
  const keep = chooseTexts(items);
  let changed = 0;
  at.forEach((fi, k) => {
    const p = features[fi].properties, next = !keep.has(k);
    if (Boolean(p.plain) === next) return;
    if (next) p.plain = true; else delete p.plain;
    changed++;
  });
  return changed;
}

/**
 * What Live does to its marks once the map has placed its names (the idle step). Steps run in the order they always did; each step is guarded, so one that throws (number placement, say)
 * is logged and never stops the others. Returns the names of the steps that threw.
 */
export function settleMarks(map, { positions, alertData, setVehicles, setAlerts, trainsFrom, numbersFrom, numbers, nameLayers }) {
  const failed = [];
  const guard = (name, fn) => { try { fn(); } catch (e) { failed.push(name); console.warn(`Live: ${name} failed`, e); } };
  const z = map.getZoom();
  // No numbers step (#485): a vehicle's route number is in its capsule image, and no layer
  // reads the `side` placeNumbers used to set beside a pin. Running it after every feed
  // update cost a storm of queryRenderedFeatures plus a second setData redraw cycle for a
  // property nothing draws. placeNumbers itself stays (tested pure logic, live-numbers.js).
  guard('alerts', () => { if (z >= trainsFrom && alertData.features.length && placeAlerts(map, alertData.features, { layers: nameLayers })) setAlerts(); });
  return failed;
}
