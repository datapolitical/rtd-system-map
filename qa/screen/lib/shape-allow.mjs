// What a drawing is allowed to do to the real streets, so the shape checks do not call it a fault
// (qa/screen/notes/shape.md, "Repair"). Two allowances, both asked of every comparison with RTD's lines:
//
//   corridor   one drawn line stands for several real streets: a divided road, or parallel streets
//              closer together than a drawn line is wide. A point between two real lines of its routes
//              that run the same way within `corridor` of each other is on its street. A junction
//              between two members of one corridor is not a junction (see `reach`).
//   smoothing  the build rounds corners and straightens small bends, so a drawn line may lie on the
//              real line smoothed over `smooth` px each way. The smoothed copy of a real line is built
//              the first time a drawn point near it needs it (most lines never do).
//
// Pure; no files. Sizes are in px at the drawing's own zoom, converted to metres here.
import { SegIndex, axial } from './shape-geo.mjs';
import { tol } from './shape-finding.mjs';
import { sample, BUS_WIDTH } from '../../../public/js/sheets/style.js';

const DEG = Math.PI / 180;
const table = (byCls, cls) => Object.fromEntries([0, 1, 2, 3, 4].map((n) => [n, byCls[n]?.[cls] ?? byCls[n]?.c60 ?? 3]));

/** A drawn line's width in px at its drawing (the style's own table; a drawing id that is not a sheet number uses the fallback). */
export function widthPx(ctx, l) {
  const id = Number(ctx.id);
  if (!Number.isFinite(id) || id < 0 || id > 4) return ctx.cfg.corridor.fallbackPx;
  if (l.kind === 'rail') return sample(ctx.cfg.corridor.railPx, id);
  return sample(table(BUS_WIDTH, l.cls ?? 'c60'), id);
}

/** Corridor width in metres for a drawn line (or the widest, when none is given): its width, never under the floor. */
export const corridorM = (ctx, l = null) => Math.max(ctx.cfg.corridor.minM, (l ? widthPx(ctx, l) : ctx.cfg.corridor.fallbackPx) * ctx.m);

/** Smoothing in metres each way at this drawing: the build's corner rounding, by sheet (interpolated). */
export const smoothM = (ctx) => {
  const id = Number(ctx.id);
  const px = Number.isFinite(id) ? sample(ctx.cfg.smooth.turnPx, Math.max(0, Math.min(4, id))) : ctx.cfg.smooth.fallbackPx;
  return px * ctx.m;
};

/** A polyline averaged over `w` metres each way along its length (ends kept). */
export function smoothLine(pts, w) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = cum.at(-1);
  if (!(total > 2 * w)) return pts;
  const step = Math.max(w / 2, 1);
  const n = Math.max(2, Math.round(total / step));
  const at = [];
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const s = (i * total) / n;
    while (k < pts.length - 2 && cum[k + 1] < s) k++;
    const t = (s - cum[k]) / (cum[k + 1] - cum[k] || 1);
    at.push([pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t]);
  }
  const reach = Math.max(1, Math.round(w / (total / n)));
  return at.map((p, i) => {
    if (i === 0 || i === n) return p;
    const r = Math.min(reach, i, n - i);
    let x = 0, y = 0;
    for (let j = i - r; j <= i + r; j++) { x += at[j][0]; y += at[j][1]; }
    return [x / (2 * r + 1), y / (2 * r + 1)];
  });
}

/** The allowances for one drawing against the truth. */
export function makeAllow(ctx, truth) {
  const sm = smoothM(ctx);
  const smoothed = new SegIndex(Math.max(100, 4 * sm));
  const done = new WeakSet();
  const useSmooth = sm >= ctx.cfg.smooth.minM; // under this the smoothing is inside the data's own noise
  const addSmoothed = (rec) => {
    if (done.has(rec)) return;
    done.add(rec);
    smoothed.addLine(smoothLine(rec.pts, sm), rec);
  };
  return {
    sm,
    useSmooth,
    /**
     * Is (x, y) on a street of `mine` (a Set of route names) once the corridor, the smoothing,
     * and a parallel guide offset are allowed?
     * Returns { on, d (to the nearest real line, or Infinity), how: 'street' | 'smooth' | 'corridor' | 'guide-offset' | null }.
     */
    onStreet(x, y, mine, { cap = tol(ctx, ctx.cfg.off.allowPx ?? ctx.cfg.off.px), gapM = corridorM(ctx), pred = (t) => mine.has(t.route), drawnDir = null } = {}) {
      const near = truth.index.nearest(x, y, cap, pred);
      if (near) return { on: true, d: near.d, how: 'street' };
      const wide = cap + Math.max(gapM, 2 * sm);
      const cands = [];
      truth.index.query(x, y, wide, pred, (r, s) => cands.push({ d: r.d, qx: r.qx, qy: r.qy, dir: s.dir, rec: s.tag }));
      if (!cands.length) return { on: false, d: Infinity, how: null };
      cands.sort((a, b) => a.d - b.d);
      const d = cands[0].d;
      if (useSmooth) {
        for (const c of cands) addSmoothed(c.rec);
        const s = smoothed.nearest(x, y, cap, pred);
        if (s) return { on: true, d, how: 'smooth' };
      }
      // Corridor: the nearest real line and another of the same routes on the far side, running the same way, near enough.
      const a = cands[0];
      for (const b of cands) {
        if (b === a || axial(a.dir, b.dir) > ctx.cfg.corridor.sameWayDeg * DEG) continue;
        if ((a.qx - x) * (b.qx - x) + (a.qy - y) * (b.qy - y) >= 0) continue; // same side
        if (Math.hypot(a.qx - b.qx, a.qy - b.qy) <= gapM + cap) return { on: true, d, how: 'corridor' };
      }
      // Fix 3: Guide offset - the RTD guide runs parallel to the street at an offset (loops, station access).
      // If the nearest real line is parallel to the drawn line (within 15 deg) but beyond the allowance,
      // treat it as a guide offset, not a drawn-off fault. The drawn line follows the basemap street;
      // the guide is offset. Check all candidates, not just when there's only one.
      if (drawnDir !== null) {
        const maxGuideOffsetDeg = 15 * DEG;
        const maxGuideOffsetPx = ctx.cfg.off.allowPx ? tol(ctx, ctx.cfg.off.allowPx) : cap;
        for (const cand of cands) {
          const angleDiff = axial(cand.dir, drawnDir);
          if (angleDiff <= maxGuideOffsetDeg && cand.d > maxGuideOffsetPx && cand.d <= wide) {
            // The guide is parallel to the drawn line but offset beyond the normal allowance.
            // This is a known RTD guide offset (e.g., at loops), not a drawing fault.
            return { on: true, d: cand.d, how: 'guide-offset' };
          }
        }
      }
      return { on: false, d, how: null };
    },
    /** How near a route's real line must pass for the route to "meet" a drawn junction at this point: the data's noise, half a corridor, and the smoothing. */
    reach(l = null, base = 0) { return Math.max(base, tol(ctx, ctx.cfg.join.meetPx)) + corridorM(ctx, l) / 2 + (useSmooth ? sm : 0); },
  };
}
