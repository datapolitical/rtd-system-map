// Where an alert's mark sits so it never covers a name (#366). A route's badge, a closed stop's X
// and an elevator badge are drawn at a point on the map; a station, place or street name beside
// that point used to be covered by it. Each mark takes the nearest spot, from its own preferred
// corner outward, whose box misses every name the map has placed; a mark with no clear spot
// within reach is left out (`hide`), because the name wins. All geometry is in screen px.

import { isBadgeDisc } from './live-numbers.js';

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

/** First offset whose box misses every name (`hits(box)` is true when it meets one), else null. */
export function chooseOffset(x, y, kind, hits, taken = []) {
  const half = HALF[kind] ?? 10;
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
export function placeAlerts(map, features, { tagFrom = [1.1, -0.4], em = 10 } = {}) {
  const layers = nameLayerIds(map.getStyle?.());
  const c = map.getCanvas?.();
  if (!c || !map.project || !map.queryRenderedFeatures) return 0;
  const W = c.clientWidth, H = c.clientHeight;
  const hits = (b) => layers.length > 0 && map.queryRenderedFeatures([[b[0], b[1]], [b[2], b[3]]], { layers }).length > 0;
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

/** The train pin's own size (the live-trains layer's icon-size and text-size at `zoom`), to turn a px offset into the tag's ems. */
export const trainScale = (zoom) => {
  const k = Math.max(0, Math.min(1, (zoom - 9.75) / (16 - 9.75)));
  return { icon: 0.85 + 0.3 * k, text: 9 + 4 * k };
};

/**
 * Trains that sit on each other (a station's platforms, a terminal) are fanned into a ring so each one's
 * letter reads (#366: "W G A E" printed over each other at one station). Trains within `near` px of
 * one another make a group; a group of two sits side by side, a larger one on a ring. Sets `spread` (the
 * pin's px offset; `off` stays the off-track flag that dims a train, before the layer's icon scale) and `toff` (the letter's offset in ems) on each member and
 * clears them on a train that is alone. Returns how many trains changed.
 */
export function spreadTrains(map, features, { near = 42, gap = 42 } = {}) {
  const c = map.getCanvas?.();
  if (!c || !map.project) return 0;
  const W = c.clientWidth, H = c.clientHeight;
  const { icon, text } = trainScale(map.getZoom?.() ?? 12);
  const seen = features.filter((f) => f.properties.mode === 'rail').map((f) => ({ f, ...map.project(f.geometry.coordinates) }))
    .filter(({ x, y }) => x > -60 && y > -60 && x < W + 60 && y < H + 60);
  const group = seen.map((_, i) => i);
  const find = (i) => (group[i] === i ? i : (group[i] = find(group[i])));
  for (let i = 0; i < seen.length; i++) for (let j = i + 1; j < seen.length; j++) {
    if (Math.hypot(seen[i].x - seen[j].x, seen[i].y - seen[j].y) < near) group[find(j)] = find(i);
  }
  const members = new Map();
  seen.forEach((s, i) => { const g = find(i); if (!members.has(g)) members.set(g, []); members.get(g).push(s); });
  let changed = 0;
  // The layer turns each pin by its bearing and the pin's offset turns with it, so the offset stored for the
  // pin is the wanted one turned back by the bearing; the letter (not turned) takes the wanted one.
  const put = (f, off) => {
    const p = f.properties;
    const th = ((Number(p.bearing) || 0) * Math.PI) / 180, cos = Math.cos(th), sin = Math.sin(th);
    const pin = off && [Math.round((off[0] * cos + off[1] * sin) * 10) / 10, Math.round((off[1] * cos - off[0] * sin) * 10) / 10];
    const same = pin ? p.spread?.[0] === pin[0] && p.spread?.[1] === pin[1] : p.spread === undefined;
    if (same) return;
    if (pin) { p.spread = pin; p.toff = [(off[0] * icon) / text, (off[1] * icon) / text]; } else { delete p.spread; delete p.toff; }
    changed++;
  };
  // Each group starts on a ring around its place (a pair side by side); then every pin that is still within
  // `gap` of another is pushed off it, so pins of neighbouring groups never sit on each other either.
  // A train alone stays where it is and the others make way for it.
  const pts = [];
  for (const list of members.values()) {
    // The same order every time, so a train keeps its spot between updates.
    list.sort((a, b) => String(a.f.properties.id).localeCompare(String(b.f.properties.id)));
    const n = list.length;
    const r = n === 2 ? gap / 2 : Math.max(gap * 0.7, gap / (2 * Math.sin(Math.PI / n)));
    list.forEach((s, i) => {
      const a = n === 2 ? (i ? 0 : Math.PI) : -Math.PI / 2 + (i * 2 * Math.PI) / n;
      pts.push({ f: s.f, hx: s.x, hy: s.y, x: n === 1 ? s.x : s.x + r * Math.cos(a), y: n === 1 ? s.y : s.y + r * Math.sin(a), fixed: n === 1 });
    });
  }
  for (let pass = 0; pass < 40; pass++) {
    let moved = false;
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      const A = pts[i], B = pts[j];
      if (A.fixed && B.fixed) continue;
      let dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy);
      if (d >= gap - 0.5) continue;
      if (d < 0.01) { const t = (i * 7 + j) % 12; dx = Math.cos(t); dy = Math.sin(t); d = 1; }
      const push = (gap - d) / (A.fixed || B.fixed ? 1 : 2) / d;
      if (!A.fixed) { A.x -= dx * push; A.y -= dy * push; }
      if (!B.fixed) { B.x += dx * push; B.y += dy * push; }
      moved = true;
    }
    if (!moved) break;
  }
  for (const q of pts) {
    const off = [Math.round(q.x - q.hx), Math.round(q.y - q.hy)];
    put(q.f, off[0] === 0 && off[1] === 0 ? null : off);
  }
  return changed;
}

/**
 * What Live does to its marks once the map has placed its names (the idle step). Steps run in the order they always did; each step is guarded, so one that throws (train de-crowding, say)
 * is logged and never stops the others. Returns the names of the steps that threw.
 */
export function settleMarks(map, { positions, alertData, setVehicles, setAlerts, trainsFrom, numbersFrom, numbers }) {
  const failed = [];
  const guard = (name, fn) => { try { fn(); } catch (e) { failed.push(name); console.warn(`Live: ${name} failed`, e); } };
  const z = map.getZoom();
  guard('trains', () => { if (z >= trainsFrom && positions.features.length && spreadTrains(map, positions.features)) setVehicles(); });
  guard('numbers', () => {
    if (z >= numbersFrom && positions.features.length) {
      const radius = 5.5 + 2 * Math.min(1, (z - numbersFrom) / 4);
      if (numbers(map, positions.features, radius)) setVehicles();
    }
  });
  guard('alerts', () => { if (z >= trainsFrom && alertData.features.length && placeAlerts(map, alertData.features)) setAlerts(); });
  return failed;
}
