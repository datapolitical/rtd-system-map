// Plain geometry for the shape checks (qa/screen/shape.mjs): a flat projection in metres,
// polylines sampled with a heading, a grid of segments to ask "what is near this point",
// and the half-window cells the checks are reported in. No browser, no RTD facts.

/** Metres per screen pixel (a 512 px world at zoom 0, as the page's map draws it) at a latitude. */
export const mppAt = (zoom, lat) => (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom);

/** A flat projection around one latitude: lon/lat <-> metres. Good to a few cm over a district. */
export function makeProj(lat0) {
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  return { lat0, xy: ([lon, lat]) => [lon * kx, lat * 111320], ll: ([x, y]) => [x / kx, y / 111320] };
}

/** Angle between two axial directions (radians, any range), 0 to pi/2. */
export function axial(a, b) {
  const d = Math.abs(a - b) % Math.PI;
  return Math.min(d, Math.PI - d);
}
export const axialOf = (dx, dy) => ((Math.atan2(dy, dx) % Math.PI) + Math.PI) % Math.PI;

/**
 * Sample a polyline (metres) about every `step` metres. Each sample has the point, the
 * heading of the line over `chord` metres around it (axial, 0 to pi), the signed turn
 * (radians) between the chord behind and the chord ahead, and the length it stands for.
 */
export function samplePath(pts, step, chord) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = cum[cum.length - 1];
  if (!(total > 0)) return [];
  let k = 0;
  const at = (s) => {
    s = Math.max(0, Math.min(total, s));
    while (k > 0 && cum[k] > s) k--;
    while (k < pts.length - 2 && cum[k + 1] < s) k++;
    const span = cum[k + 1] - cum[k] || 1;
    const t = (s - cum[k]) / span;
    return [pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t];
  };
  const n = Math.max(1, Math.round(total / step));
  const out = [];
  for (let i = 0; i < n; i++) {
    const s = ((i + 0.5) * total) / n;
    const [a, b, c, d] = [at(s - chord / 2), at(s + chord / 2), at(s - chord), at(s + chord)];
    const p = at(s);
    const dx = b[0] - a[0], dy = b[1] - a[1];
    if (Math.hypot(dx, dy) < 1e-9) continue;
    const back = Math.atan2(p[1] - c[1], p[0] - c[0]);
    const ahead = Math.atan2(d[1] - p[1], d[0] - p[0]);
    let turn = ahead - back;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn <= -Math.PI) turn += 2 * Math.PI;
    out.push({ x: p[0], y: p[1], h: axialOf(dx, dy), dir: Math.atan2(dy, dx), turn: Math.hypot(p[0] - c[0], p[1] - c[1]) < chord * 0.5 || Math.hypot(d[0] - p[0], d[1] - p[1]) < chord * 0.5 ? 0 : turn, len: total / n, s });
  }
  return out;
}

/** Distance from a point to a segment, with the nearest point and the segment's direction. */
export function toSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  const qx = ax + t * dx, qy = ay + t * dy;
  return { d: Math.hypot(px - qx, py - qy), qx, qy, t };
}

/** Segments in a grid. Each carries a `tag` (route, routes, anything the caller wants to test). */
export class SegIndex {
  constructor(cell = 100) {
    this.cell = cell;
    this.grid = new Map();
    this.count = 0;
  }
  addLine(pts, tag) {
    for (let i = 1; i < pts.length; i++) this.add(pts[i - 1], pts[i], tag, i - 1);
  }
  add(a, b, tag, i = 0) {
    if (a[0] === b[0] && a[1] === b[1]) return;
    const seg = { ax: a[0], ay: a[1], bx: b[0], by: b[1], dir: axialOf(b[0] - a[0], b[1] - a[1]), tag, i };
    const c = this.cell;
    const [x0, x1] = [Math.floor(Math.min(a[0], b[0]) / c), Math.floor(Math.max(a[0], b[0]) / c)];
    const [y0, y1] = [Math.floor(Math.min(a[1], b[1]) / c), Math.floor(Math.max(a[1], b[1]) / c)];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const key = `${x},${y}`;
      (this.grid.get(key) ?? this.grid.set(key, []).get(key)).push(seg);
    }
    this.count++;
  }
  /** Calls fn(info, seg) for each segment within `cap` metres of the point whose tag passes `pred`. A segment in several cells may be reported twice. */
  query(x, y, cap, pred, fn) {
    const c = this.cell;
    const [x0, x1, y0, y1] = [Math.floor((x - cap) / c), Math.floor((x + cap) / c), Math.floor((y - cap) / c), Math.floor((y + cap) / c)];
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) {
      for (const s of this.grid.get(`${i},${j}`) ?? []) {
        if (pred && !pred(s.tag)) continue;
        const r = toSegment(x, y, s.ax, s.ay, s.bx, s.by);
        if (r.d <= cap) fn(r, s);
      }
    }
  }
  /** The nearest segment within cap (or null). */
  nearest(x, y, cap, pred) {
    let best = null;
    this.query(x, y, cap, pred, (r, s) => { if (!best || r.d < best.d) best = { ...r, seg: s }; });
    return best;
  }
  /** All segments with part inside the box (each once). */
  inBox(x0, y0, x1, y1, fn) {
    const seen = new Set();
    const c = this.cell;
    for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) for (let j = Math.floor(y0 / c); j <= Math.floor(y1 / c); j++) {
      for (const s of this.grid.get(`${i},${j}`) ?? []) if (!seen.has(s)) { seen.add(s); fn(s); }
    }
  }
}

/** Do two segments cross? Returns the crossing point or null. */
export function crossing(a, b, c, d) {
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
  const u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return [a[0] + t * r[0], a[1] + t * r[1]];
}

/**
 * Windows are `size` metres square and step by half a window, so a point sits in up to four
 * of them. A window is named by its centre on the half-window grid.
 */
export class Windows {
  constructor(size) {
    this.size = size;
    this.half = size / 2;
  }
  /** Centre grid indices [i, j] of the windows holding the point. */
  holding(x, y) {
    const [ci, cj] = [Math.floor(x / this.half), Math.floor(y / this.half)];
    return [[ci, cj], [ci + 1, cj], [ci, cj + 1], [ci + 1, cj + 1]];
  }
  /** The one window whose centre is nearest the point. */
  nearest(x, y) { return [Math.round(x / this.half), Math.round(y / this.half)]; }
  centre([i, j]) { return [i * this.half, j * this.half]; }
  key([i, j]) { return `${i},${j}`; }
}

// Orientation histograms: 24 bins over 180 degrees, smoothed one bin each way, so two lines a
// few degrees apart still count as the same direction.
export const BINS = 24;
export const histOf = () => new Float64Array(BINS);
export const addHist = (h, dir, w) => { h[Math.min(BINS - 1, Math.floor((dir / Math.PI) * BINS))] += w; };
export function smoothNorm(h) {
  const out = histOf();
  for (let i = 0; i < BINS; i++) out[i] = 0.25 * h[(i + BINS - 1) % BINS] + 0.5 * h[i] + 0.25 * h[(i + 1) % BINS];
  const sum = out.reduce((a, b) => a + b, 0);
  return sum > 0 ? out.map((v) => v / sum) : null;
}
/** 1 minus the total-variation distance between two direction mixes (1: same pattern, 0: nothing in common). */
export function resemblance(drawn, real) {
  const [a, b] = [smoothNorm(drawn), smoothNorm(real)];
  if (!a || !b) return null;
  let tv = 0;
  for (let i = 0; i < BINS; i++) tv += Math.abs(a[i] - b[i]);
  return 1 - tv / 2;
}
