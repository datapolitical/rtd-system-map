// Geometry helpers for comparing what two built bus drawings assert.
// Coordinates are projected to spherical Mercator metres; the tolerance is
// expressed at the coarse zoom in CSS pixels, matching MapLibre's 512px tiles.
const R = 6378137;
const DEG = Math.PI / 180;

export function project([lon, lat]) {
  return [R * lon * DEG, R * Math.log(Math.tan(Math.PI / 4 + lat * DEG / 2))];
}

export function unproject([x, y]) {
  return [x / R / DEG, (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) / DEG];
}

export function pixelTolerance(zoom, pixels) {
  return pixels * 2 * Math.PI * R / (512 * 2 ** zoom);
}

export function distanceToSegment(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const denom = dx * dx + dy * dy;
  const t = denom ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / denom)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

export function closestPointOnSegment(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], denom = dx * dx + dy * dy;
  const t = denom ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / denom)) : 0;
  return [a[0] + t * dx, a[1] + t * dy];
}

// The grid indexes each segment in every cell it intersects. It is deliberately
// conservative at cell boundaries: exact distances are checked after lookup.
export class SegmentIndex {
  constructor(cellSize) { this.cellSize = cellSize; this.cells = new Map(); this.segments = []; }
  add(a, b) {
    const segment = [a, b];
    this.segments.push(segment);
    const c = this.cellSize;
    for (let x = Math.floor(Math.min(a[0], b[0]) / c); x <= Math.floor(Math.max(a[0], b[0]) / c); x++) {
      for (let y = Math.floor(Math.min(a[1], b[1]) / c); y <= Math.floor(Math.max(a[1], b[1]) / c); y++) {
        const key = `${x},${y}`;
        if (!this.cells.has(key)) this.cells.set(key, []);
        this.cells.get(key).push(segment);
      }
    }
  }
  nearest(p, limit = Infinity) {
    if (!this.segments.length) return null;
    if (!Number.isFinite(limit)) {
      const c = this.cellSize, cx = Math.floor(p[0] / c), cy = Math.floor(p[1] / c), seen = new Set();
      let best = Infinity;
      // Search nearby cells first. If the nearest possible point outside the
      // searched square is farther than best, the result is exact. Fall back
      // to a full scan for a very remote route instead of growing forever.
      for (let ring = 0; ring <= 16; ring++) {
        for (let x = cx - ring; x <= cx + ring; x++) for (let y = cy - ring; y <= cy + ring; y++) {
          if (ring && Math.abs(x - cx) !== ring && Math.abs(y - cy) !== ring) continue;
          for (const segment of this.cells.get(`${x},${y}`) ?? []) {
            if (seen.has(segment)) continue;
            seen.add(segment);
            best = Math.min(best, distanceToSegment(p, ...segment));
          }
        }
        const outside = Math.min(p[0] - (cx - ring) * c, (cx + ring + 1) * c - p[0], p[1] - (cy - ring) * c, (cy + ring + 1) * c - p[1]);
        if (best <= outside) return best;
      }
      for (const [a, b] of this.segments) best = Math.min(best, distanceToSegment(p, a, b));
      return best;
    }
    const c = this.cellSize, seen = new Set();
    let best = Infinity;
    for (let x = Math.floor((p[0] - limit) / c); x <= Math.floor((p[0] + limit) / c); x++) {
      for (let y = Math.floor((p[1] - limit) / c); y <= Math.floor((p[1] + limit) / c); y++) {
        for (const segment of this.cells.get(`${x},${y}`) ?? []) {
          if (seen.has(segment)) continue;
          seen.add(segment);
          best = Math.min(best, distanceToSegment(p, ...segment));
        }
      }
    }
    return best <= limit ? best : Infinity;
  }
  nearSegment(a, b, limit) {
    const c = this.cellSize, seen = new Set();
    for (let x = Math.floor((Math.min(a[0], b[0]) - limit) / c); x <= Math.floor((Math.max(a[0], b[0]) + limit) / c); x++) {
      for (let y = Math.floor((Math.min(a[1], b[1]) - limit) / c); y <= Math.floor((Math.max(a[1], b[1]) + limit) / c); y++) {
        for (const segment of this.cells.get(`${x},${y}`) ?? []) seen.add(segment);
      }
    }
    return seen;
  }
  closestPoint(p) {
    const distance = this.nearest(p);
    if (distance == null) return null;
    const segments = distance <= 16 * this.cellSize ? this.nearSegment(p, p, distance + 1e-6) : this.segments;
    let closest = null, best = Infinity;
    for (const [a, b] of segments) {
      const q = closestPointOnSegment(p, a, b), d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d < best) { best = d; closest = q; }
    }
    return closest;
  }
}

// Intersections of a segment with the tolerance capsule around another
// segment, represented as intervals of t on a + t*(b-a). The capsule is the
// union of its rectangular middle and circular ends.
function capsuleIntervals(a, b, c, d, radius) {
  const dx = b[0] - a[0], dy = b[1] - a[1], ux = d[0] - c[0], uy = d[1] - c[1];
  const result = [], aa = dx * dx + dy * dy;
  const circle = (center) => {
    const x = a[0] - center[0], y = a[1] - center[1];
    if (!aa) { if (x * x + y * y <= radius * radius) result.push([0, 1]); return; }
    const bb = 2 * (x * dx + y * dy), cc = x * x + y * y - radius * radius;
    const discriminant = bb * bb - 4 * aa * cc;
    if (discriminant < 0) return;
    const root = Math.sqrt(discriminant), lo = Math.max(0, (-bb - root) / (2 * aa)), hi = Math.min(1, (-bb + root) / (2 * aa));
    if (lo <= hi) result.push([lo, hi]);
  };
  circle(c);
  circle(d);
  const length2 = ux * ux + uy * uy;
  if (!length2) return result;
  let lo = 0, hi = 1;
  const clip = (value, slope, min, max) => {
    if (Math.abs(slope) < 1e-15) return value >= min && value <= max;
    const t1 = (min - value) / slope, t2 = (max - value) / slope;
    lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2));
    return lo <= hi;
  };
  const x = a[0] - c[0], y = a[1] - c[1], length = Math.sqrt(length2);
  if (clip((x * ux + y * uy) / length2, (dx * ux + dy * uy) / length2, 0, 1)
    && clip((x * uy - y * ux) / length, (dx * uy - dy * ux) / length, -radius, radius)) result.push([lo, hi]);
  return result;
}

/** Exact uncovered intervals of one segment against a buffered segment set. */
export function uncoveredIntervals(a, b, index, radius) {
  const covered = [];
  for (const [c, d] of index.nearSegment(a, b, radius)) covered.push(...capsuleIntervals(a, b, c, d, radius));
  covered.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const uncovered = [];
  let end = 0;
  for (const [lo, hi] of covered) {
    if (lo > end + 1e-10) uncovered.push([end, lo]);
    end = Math.max(end, hi);
    if (end >= 1) break;
  }
  if (end < 1 - 1e-10) uncovered.push([end, 1]);
  return uncovered;
}

export function addLine(index, coordinates) {
  const points = coordinates.map(project);
  for (let i = 1; i < points.length; i++) index.add(points[i - 1], points[i]);
}

// Sample both endpoints and the interior, even for a single very long segment.
export function sampleLine(coordinates, spacing) {
  const points = coordinates.map(project), out = [];
  if (!points.length) return out;
  out.push(points[0]);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / spacing));
    for (let j = 1; j <= steps; j++) out.push([a[0] + (b[0] - a[0]) * j / steps, a[1] + (b[1] - a[1]) * j / steps]);
  }
  return out;
}
