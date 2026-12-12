// shape-direction, shape-off and the per-window `resemblance` (qa/screen/shape.mjs).
//
//   shape-direction  in a window, the share of drawn bus length that runs more than maxDeg
//                    off the direction of the real streets of its own routes (the nearest real
//                    street to each drawn point, among the routes that line carries)
//   shape-off        drawn bus line farther than `off.px` from every real street of its routes
//   resemblance      0 to 1, per window: 1 minus the total-variation distance between the
//                    mix of directions the drawing shows (drawn length by heading, 24 bins over
//                    180 degrees, smoothed a bin each way) and the mix the real streets of the
//                    routes drawn there have. It answers "does the drawn pattern look like the
//                    real pattern" (a square grid with two diagonals against lines at angles no
//                    street has), and ignores how much was left out, which is allowed.
import { axial, histOf, addHist, resemblance } from '../lib/shape-geo.mjs';
import { makeFinding, thin, tol, windowsFor } from '../lib/shape-finding.mjs';
import { samplePath } from '../lib/shape-geo.mjs';

const DEG = Math.PI / 180;

/** Real directions per cell and route, from the truth lines of the routes the drawing carries. */
function realCells(truth, routes, at, ctx) {
  const cells = new Map();
  for (const l of truth.lines) {
    if (!routes.has(l.route)) continue;
    for (const s of samplePath(l.pts, ctx.step * 2, ctx.chord)) {
      const k = `${Math.floor(s.x / at.half)},${Math.floor(s.y / at.half)}`;
      let byRoute = cells.get(k);
      if (!byRoute) cells.set(k, (byRoute = new Map()));
      let h = byRoute.get(l.route);
      if (!h) byRoute.set(l.route, (h = histOf()));
      addHist(h, s.h, s.len);
    }
  }
  return cells;
}

export function detectDirection(ctx, truth) {
  const { cfg } = ctx;
  const at = windowsFor(ctx);
  const { maxDeg, shareOver, slackM, searchPx, straightDeg } = cfg.direction;
  const acc = new Map();
  const win = (i, j) => {
    const k = `${i},${j}`;
    let w = acc.get(k);
    if (!w) acc.set(k, (w = { win: [i, j], judged: 0, bad: 0, off: 0, offMax: 0, drawn: 0, hist: histOf(), routes: new Map() }));
    return w;
  };
  const routesDrawn = new Set();
  for (const l of ctx.lines) {
    if (l.kind !== 'bus') continue;
    const mine = new Set(l.routes.filter((r) => truth.routeSet.has(r)));
    for (const r of mine) routesDrawn.add(r);
    if (!mine.size) continue;
    const pred = (t) => mine.has(t.route);
    for (const s of l.samples) {
      const cands = [];
      truth.index.query(s.x, s.y, tol(ctx, searchPx) * 2, pred, (r, seg) => cands.push([r.d, seg.dir]));
      let dir = null, dmin = Infinity;
      if (cands.length) {
        dmin = Math.min(...cands.map((c) => c[0]));
        dir = Math.min(...cands.filter((c) => c[0] <= dmin + slackM).map((c) => axial(c[1], s.h)));
      }
      for (const [i, j] of at.holding(s.x, s.y)) {
        const w = win(i, j);
        w.drawn += s.len;
        for (const r of mine) w.routes.set(r, (w.routes.get(r) ?? 0) + s.len);
        if (dir === null) { w.off += s.len; w.offMax = Math.max(w.offMax, tol(ctx, searchPx) * 2); continue; }
        if (dmin > tol(ctx, cfg.off.px)) { w.off += s.len; w.offMax = Math.max(w.offMax, dmin); continue; } // off its street: that is shape-off's, not direction's
        if (Math.abs(s.turn) > straightDeg * DEG) continue; // rounding a corner
        w.judged += s.len;
        addHist(w.hist, s.h, s.len);
        if (dir > maxDeg * DEG) w.bad += s.len;
      }
    }
  }
  const cells = realCells(truth, routesDrawn, at, ctx);
  const windows = [];
  const direction = [];
  const off = [];
  for (const w of acc.values()) {
    if (w.off >= cfg.off.runPx * ctx.m) {
      off.push(makeFinding({
        kind: 'shape-off', ctx, at, win: w.win,
        text: `${Math.round(w.off / ctx.m)} px of drawn bus line lie more than ${Math.round(tol(ctx, cfg.off.px) / ctx.m)} px (${Math.round(tol(ctx, cfg.off.px))} m) from any street its routes use.`,
        measure: { offPx: Math.round(w.off / ctx.m), farthestPx: +(w.offMax / ctx.m).toFixed(1) },
        threshold: { px: cfg.off.px, runPx: cfg.off.runPx, noiseM: cfg.noiseM },
      }));
    }
    if (w.judged < cfg.minJudgedPx * ctx.m) continue;
    const real = histOf();
    for (const [ci, cj] of [[w.win[0] - 1, w.win[1] - 1], [w.win[0], w.win[1] - 1], [w.win[0] - 1, w.win[1]], [w.win[0], w.win[1]]]) {
      for (const [r, h] of cells.get(`${ci},${cj}`) ?? []) if ((w.routes.get(r) ?? 0) >= 3 * ctx.m) for (let b = 0; b < h.length; b++) real[b] += h[b];
    }
    const share = w.bad / w.judged;
    const row = { drawing: ctx.id, win: w.win, centre: ctx.proj.ll(at.centre(w.win)), judgedPx: w.judged / ctx.m, share, offPx: w.off / ctx.m, resemblance: resemblance(w.hist, real) };
    windows.push(row);
    if (share > shareOver) {
      direction.push(makeFinding({
        kind: 'shape-direction', ctx, at, win: w.win,
        text: `${Math.round(share * 100)}% of the drawn bus line here runs more than ${maxDeg} degrees off the direction of the streets those routes really use.`,
        measure: { share: +share.toFixed(3), judgedPx: Math.round(row.judgedPx), resemblance: row.resemblance == null ? null : +row.resemblance.toFixed(3) },
        threshold: { maxDeg, shareOver },
      }));
    }
  }
  return {
    windows,
    findings: [...thin(direction, (f) => f.measure.share), ...thin(off, (f) => f.measure.offPx)],
    raw: { direction: direction.length, off: off.length, windowsWithLines: acc.size },
  };
}
