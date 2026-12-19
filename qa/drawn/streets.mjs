// Street alignment faults (issue #46): a route line that leaves the streets
// it is supposed to run on.
//
// The basemap's own street centrelines come from the same frame as the lines
// (qa/drawn/model.mjs reads the page's vector tiles); a route vertex farther
// than `maxOff` px from every street centreline is off the street grid. The
// route geometry is the build's unshifted centreline — the strand offset the
// style applies is cosmetic and would otherwise be measured as a fault.

const cell = 32;

// The cells a street segment may be kept in: every cell its bounding box
// touches. A street is beside a route vertex, not only in the vertex's own
// cell, so the caller's set of near cells holds the vertex's neighbours too
// (nearCells).
export function nearBox(near, size, [x0, y0, x1, y1]) {
  for (let x = Math.floor(x0 / size); x <= Math.floor(x1 / size); x++) {
    for (let y = Math.floor(y0 / size); y <= Math.floor(y1 / size); y++) if (near.has(`${x},${y}`)) return true;
  }
  return false;
}

// The cells within reach of each vertex: its own and the ring around it. A
// vertex at the edge of its cell has a street a few px away in the next cell;
// with only the vertex's own cell that street was dropped and the vertex read
// as off every street.
export function nearCells(parts, size = 64) {
  const near = new Set();
  for (const part of parts) for (const [x, y] of part ?? []) {
    const cx = Math.floor(x / size), cy = Math.floor(y / size);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) near.add(`${cx + dx},${cy + dy}`);
  }
  return near;
}

function gridOf(streets) {
  const grid = new Map();
  for (const s of streets) {
    for (const part of s.parts ?? []) {
      for (let i = 1; i < part.length; i++) {
        const [a, b] = [part[i - 1], part[i]];
        const x0 = Math.floor(Math.min(a[0], b[0]) / cell);
        const x1 = Math.floor(Math.max(a[0], b[0]) / cell);
        const y0 = Math.floor(Math.min(a[1], b[1]) / cell);
        const y1 = Math.floor(Math.max(a[1], b[1]) / cell);
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
          const k = `${x},${y}`;
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push([a, b]);
        }
      }
    }
  }
  return grid;
}

const distToSeg = ([px, py], a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / L)) : 0;
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
};

const isRoute = (l) => l.route != null || String(l.properties?.routes ?? '').trim() !== '';

/**
 * Route vertices that are off every street in the frame.
 * @param {{lines: Array, basemap?: {streets: Array}}} frame
 * @param {{maxOff?: number, minRun?: number}} opts px from the nearest street
 *   centreline; the shortest run reported (2 by default: one stray vertex is a
 *   clipped end or a corner off the tile; the two-zoom district pass may ask
 *   for 1, since a vertex must then be off at both zooms)
 */
export function streetFaults(frame, { maxOff = 12, minRun = 2, bounded = false } = {}) {
  const grid = gridOf(frame.basemap?.streets ?? []);
  // A bus inside a terminal or on a platform is where it should be; the
  // street grid does not run through the building.
  const inside = (p, b) => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];
  const facility = [];
  for (const a of frame.areas ?? []) {
    if (!/terminal|platform/i.test(a.layer)) continue;
    const xs = [], ys = [];
    for (const part of a.parts ?? []) for (const p of part) { xs.push(p[0]); ys.push(p[1]); }
    if (xs.length) facility.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
  }
  const faults = [];
  for (const line of frame.lines) {
    if (/-(casing|edge|outline)$/.test(line.layer) || line.source === 'flexride' || !isRoute(line)) continue;
    // A train in its own corridor is not on a street; only street-running
    // routes are judged against the street grid.
    if (/^rail|(^|-)rail(-|$)/.test(line.layer)) continue;
    for (const part of line.parts ?? []) {
      const ds = part.map((p) => {
        let best = Infinity;
        const cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell);
        for (let dx = -1; dx <= 2 && best > 2; dx++) for (let dy = -1; dy <= 2; dy++) {
          for (const [a, b] of grid.get(`${cx + dx},${cy + dy}`) ?? []) {
            const d = distToSeg(p, a, b);
            if (d < best) best = d;
          }
        }
        return facility.some((b) => inside(p, b)) ? 0 : best;
      });
      let run = [];
      const flush = () => {
        // One stray vertex is a clipped end or a corner off the tile; a run
        // of two or more is a stretch of route with no street under it.
        if (run.length >= minRun) {
          // A bounded run leaves and rejoins the street grid: the district
          // pass asks for that, so a route missing from OSM for a long way
          // (no street near either end) is not reported as a slot.
          const boundedOk = !bounded || (() => {
            const a = run[0].i, b = run.at(-1).i, near = maxOff / 2;
            return ds.slice(Math.max(0, a - 2), a).some((d) => d <= near) && ds.slice(b + 1, b + 3).some((d) => d <= near);
          })();
          if (boundedOk) {
            const worst = run.reduce((a, b) => (b.d > a.d ? b : a));
            faults.push({
              kind: 'off-street',
              layer: line.layer,
              route: line.route ?? line.properties?.routes ?? null,
              px: worst.p,
              off: worst.d,
              msg: `route runs ${run.length} vertices, up to ${worst.d.toFixed(0)} px, off every street`,
            });
          }
        }
        run = [];
      };
      for (let i = 0; i < part.length; i++) {
        if (ds[i] > maxOff) run.push({ i, p: part[i], d: ds[i] }); else flush();
      }
      flush();
    }
  }
  // The same vertex is drawn by several layers of one route (its fill and its
  // strands); it is one fault, not one per layer. Keep the worst at a place.
  const once = new Map();
  for (const f of faults) {
    const k = `${f.route ?? f.layer}|${f.px[0].toFixed(1)},${f.px[1].toFixed(1)}`;
    const had = once.get(k);
    if (!had || (f.off ?? 0) > (had.off ?? 0)) once.set(k, f);
  }
  return [...once.values()];
}


/**
 * The street faults a whole-district pass should report: the same route
 * vertex off every street at both z16 and z17. A real gap keeps its ground
 * position at every zoom, so its px double from z16 to z17; a finding only
 * just over the px rule at one zoom is not reported.
 * @param {Array<{z: number, frame: {lines: Array, areas?: Array, basemap?: {streets: Array}}}>} layers
 * @returns {Array} street faults tagged with the zoom they are reported at
 */
export function consistentStreetFaults(layers, opts) {
  // The same fault is the same layer of the same route at both zooms. A
  // vertex's exact px differ with the drawing's density, so position is not
  // part of the identity; the two-zoom requirement is the noise control.
  const at = (z) => layers.find((l) => l.z === z);
  const a = at(16), b = at(17);
  if (!a || !b) return [];
  const key = (f) => (f.route ? String(f.route) : f.layer);
  const one = { ...opts, minRun: 1, bounded: true };
  const lower = new Set(streetFaults(a.frame, one).map(key));
  // One row per route, at its worst vertex: the district summary says
  // which line is off the grid, not every vertex or drawing of it.
  const worst = new Map();
  for (const f of streetFaults(b.frame, one)) {
    const k = key(f);
    if (!lower.has(k)) continue;
    const had = worst.get(k);
    if (!had || (f.off ?? 0) > (had.off ?? 0)) worst.set(k, f);
  }
  return [...worst.values()].map((f) => ({ ...f, zoom: 17 }));
}
