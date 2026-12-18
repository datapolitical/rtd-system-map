// shape-direction, shape-off and the per-window `resemblance` (qa/screen/shape.mjs).
//
//   shape-direction  in a window (judged at two sizes, a half screen and a quarter screen, so a
//                    small wrong place is not diluted by a large right area; a place's finding
//                    carries the size whose share is farthest over its own threshold), the share of drawn bus length that runs more than maxDeg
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
import { makeFinding, thin, tol } from '../lib/shape-finding.mjs';
import { samplePath, Windows } from '../lib/shape-geo.mjs';
import { makeAllow, corridorM } from '../lib/shape-allow.mjs';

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
  const { maxDeg, slackM, searchPx, straightDeg } = cfg.direction;
  // The two judging sizes: the half screen (cfg.windowPx) and the quarter screen (cfg.direction.quarter).
  const sizes = [
    { name: 'half', px: cfg.windowPx, minJudgedPx: cfg.minJudgedPx, shareOver: cfg.direction.shareOver },
    { name: 'quarter', px: cfg.direction.quarter.windowPx, minJudgedPx: cfg.direction.quarter.minJudgedPx, shareOver: cfg.direction.quarter.shareOver },
  ].map((z) => ({ ...z, at: new Windows(z.px * ctx.m), acc: new Map() }));
  const newWin = (i, j) => ({ win: [i, j], judged: 0, bad: 0, off: 0, offMax: 0, hist: histOf(), routes: new Map() });
  const routesDrawn = new Set();
  const allow = makeAllow(ctx, truth);
  // Noise floor in px at this drawing: 12 m (cfg.noiseM) converted to px
  const noisePx = cfg.noiseM / ctx.m;
  for (const l of ctx.lines) {
    if (l.kind !== 'bus') continue;
    const mine = new Set(l.routes.filter((r) => truth.routeSet.has(r)));
    for (const r of mine) routesDrawn.add(r);
    if (!mine.size) continue;
    const pred = (t) => mine.has(t.route);
    for (const s of l.samples) {
      const cands = [];
      truth.index.query(s.x, s.y, tol(ctx, searchPx) * 2, pred, (r, seg) => cands.push({ d: r.d, dir: seg.dir, route: seg.tag.route }));
      let dir = null, dmin = Infinity;
      if (cands.length) {
        // The direction is that of the street the line is actually on: the nearest candidate,
        // and any other within slackM of it (a bundle's several routes, or a divided road).
        // Not the best-matching direction among every candidate in the search radius: that lets
        // a far-away street running the way the drawing is drawn excuse a real fault. #880 did
        // that and lost the known downtown direction faults at drawings 1 and 1.5 (pins
        // d01/d02, qa/screen-1216), 28 findings in all.
        dmin = Math.min(...cands.map((c) => c.d));
        dir = Math.min(...cands.filter((c) => c.d <= dmin + slackM).map((c) => axial(c.dir, s.h)));
      }
      const isOff = dir === null || dmin > tol(ctx, cfg.off.px); // not judged for direction
      // shape-off asks the same with the corridor, smoothing, and guide-offset allowed (lib/shape-allow.mjs)
      const lost = isOff && !allow.onStreet(s.x, s.y, mine, { gapM: corridorM(ctx, l), drawnDir: s.h }).on;
      const reach = dir === null ? tol(ctx, searchPx) * 2 : dmin;
      const straight = Math.abs(s.turn) <= straightDeg * DEG;
      for (const z of sizes) {
        for (const [i, j] of z.at.holding(s.x, s.y)) {
          const k = `${i},${j}`;
          let w = z.acc.get(k);
          if (!w) z.acc.set(k, (w = newWin(i, j)));
          for (const r of mine) w.routes.set(r, (w.routes.get(r) ?? 0) + s.len);
          if (isOff) { if (lost) { w.off += s.len; w.offMax = Math.max(w.offMax, reach); } continue; } // off its street: shape-off's, not direction's
          if (!straight) continue; // rounding a corner
          w.judged += s.len;
          addHist(w.hist, s.h, s.len);
          if (dir > maxDeg * DEG) w.bad += s.len;
        }
      }
    }
  }
  const windows = [];
  const direction = [];
  const off = [];
  for (const z of sizes) {
    const cells = realCells(truth, routesDrawn, z.at, ctx);
    for (const w of z.acc.values()) {
      if (z.name === 'half' && w.off >= cfg.off.runPx * ctx.m) {
        off.push(makeFinding({
          kind: 'shape-off', ctx, at: z.at, win: w.win,
          text: `${Math.round(w.off / ctx.m)} px of drawn bus line lie more than ${Math.round(tol(ctx, cfg.off.px) / ctx.m)} px (${Math.round(tol(ctx, cfg.off.px))} m) from any street its routes use.`,
          measure: { offPx: Math.round(w.off / ctx.m), farthestPx: +(w.offMax / ctx.m).toFixed(1) },
          threshold: { px: cfg.off.px, runPx: cfg.off.runPx, noiseM: cfg.noiseM },
        }));
      }
      if (w.judged < z.minJudgedPx * ctx.m) continue;
      const real = histOf();
      for (const [ci, cj] of [[w.win[0] - 1, w.win[1] - 1], [w.win[0], w.win[1] - 1], [w.win[0] - 1, w.win[1]], [w.win[0], w.win[1]]]) {
        for (const [r, h] of cells.get(`${ci},${cj}`) ?? []) if ((w.routes.get(r) ?? 0) >= 3 * ctx.m) for (let b = 0; b < h.length; b++) real[b] += h[b];
      }
      const share = w.bad / w.judged;
      const row = { drawing: ctx.id, size: z.name, win: w.win, centre: ctx.proj.ll(z.at.centre(w.win)), judgedPx: w.judged / ctx.m, share, ratio: share / z.shareOver, offPx: w.off / ctx.m, resemblance: resemblance(w.hist, real) };
      windows.push(row);
      if (share > z.shareOver) {
        direction.push(makeFinding({
          kind: 'shape-direction', ctx, at: z.at, win: w.win,
          text: `${Math.round(share * 100)}% of the drawn bus line in this ${z.name}-screen window runs more than ${maxDeg} degrees off the direction of the streets those routes really use.`,
          measure: { share: +share.toFixed(3), ratio: +(share / z.shareOver).toFixed(2), size: z.name, judgedPx: Math.round(row.judgedPx), resemblance: row.resemblance == null ? null : +row.resemblance.toFixed(3) },
          threshold: { maxDeg, shareOver: z.shareOver, windowPx: z.px, minJudgedPx: z.minJudgedPx },
          evidence: { size: z.name },
        }));
      }
    }
  }
  // One finding per place: the window farthest over its own threshold, whichever size; a finding
  // inside a kept one's half-window is the same place.
  const reach = (cfg.windowPx * ctx.m) / 2;
  const kept = [];
  for (const f of [...direction].sort((a, b) => b.measure.ratio - a.measure.ratio)) {
    const [x, y] = ctx.proj.xy([f.view.lon, f.view.lat]);
    if (kept.some((k) => Math.abs(k.xy[0] - x) <= reach && Math.abs(k.xy[1] - y) <= reach)) continue;
    kept.push({ f, xy: [x, y] });
  }
  return {
    windows,
    findings: [...kept.map((k) => k.f), ...thin(off, (f) => f.measure.offPx)],
    raw: { direction: direction.length, off: off.length, windowsWithLines: sizes[0].acc.size },
  };
}
