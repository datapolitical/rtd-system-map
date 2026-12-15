// shape-rail: a rail line in a drawing departs sideways from the true track, or bends where
// the true track does not (the wobble seen at the regional view). Each drawn rail sample is
// compared with the nearest real rail line of any route (rail lines share corridors, so any
// track will do): its distance, and its turn over `chord` against the largest turn the real
// track has within two chords of it.
import { samplePath } from '../lib/shape-geo.mjs';
import { makeFinding, thin, tol, windowsFor } from '../lib/shape-finding.mjs';

const DEG = Math.PI / 180;

export function detectRail(ctx, truth) {
  const { rail: cfg } = ctx.cfg;
  const at = windowsFor(ctx);
  const cell = ctx.chord * 3;
  const grid = new Map();
  for (const l of truth.lines) {
    if (l.mode !== 'rail') continue;
    for (const s of samplePath(l.pts, ctx.step, ctx.chord)) {
      const k = `${Math.floor(s.x / cell)},${Math.floor(s.y / cell)}`;
      (grid.get(k) ?? grid.set(k, []).get(k)).push(Math.abs(s.turn), s.x, s.y); // read in triples below
    }
  }
  const truthTurn = (x, y) => {
    let best = 0, any = false;
    const [cx, cy] = [Math.floor(x / cell), Math.floor(y / cell)];
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cy - 1; j <= cy + 1; j++) {
      const a = grid.get(`${i},${j}`);
      if (!a) continue;
      for (let n = 0; n < a.length; n += 3) {
        if (Math.hypot(a[n + 1] - x, a[n + 2] - y) <= ctx.chord * 2) { best = Math.max(best, a[n]); any = true; }
      }
    }
    return any ? best : null;
  };
  const acc = new Map();
  const get = (i, j) => {
    const k = `${i},${j}`;
    let w = acc.get(k);
    if (!w) acc.set(k, (w = { win: [i, j], side: 0, sideMax: 0, bends: 0, worstBend: 0 }));
    return w;
  };
  const strays = [];
  for (const l of ctx.lines) {
    if (l.kind !== 'rail') continue;
    let inBend = false;
    // Per-line stray tally (class A): a whole short piece far from any real track never reaches
    // the window rule's runPx, however far off it sits. Judged separately below, at a much
    // larger distance (cfg.farPx, beyond the ~10 px smoothing the triage judged fine).
    let total = 0, far = 0, farMax = 0, farAt = null;
    for (const s of l.samples) {
      const near = truth.railIndex.nearest(s.x, s.y, tol(ctx, cfg.sidewaysPx) * 6);
      const d = near ? near.d : tol(ctx, cfg.sidewaysPx) * 6;
      total += s.len;
      if (d > tol(ctx, cfg.farPx) && (farAt === null || d > farMax)) { farAt = s; farMax = d; }
      if (d > tol(ctx, cfg.farPx)) far += s.len;
      const t = truthTurn(s.x, s.y);
      const excess = t === null ? 0 : Math.abs(s.turn) - t;
      const bend = excess > cfg.bendDeg * DEG;
      for (const [i, j] of at.holding(s.x, s.y)) {
        const w = get(i, j);
        if (d > tol(ctx, cfg.sidewaysPx)) { w.side += s.len; w.sideMax = Math.max(w.sideMax, d); }
        if (bend) { if (!inBend) w.bends++; w.worstBend = Math.max(w.worstBend, excess); }
      }
      inBend = bend;
    }
    if (farAt && total > 0 && far >= cfg.farRunPx * ctx.m && far / total >= cfg.farShare) {
      strays.push(makeFinding({
        kind: 'shape-rail', ctx, at, win: at.nearest(farAt.x, farAt.y),
        text: `A short drawn rail piece sits far from the true track: ${Math.round(far / ctx.m)} px of it (most of the piece) is more than ${Math.round(tol(ctx, cfg.farPx) / ctx.m)} px from any real rail line (up to ${(farMax / ctx.m).toFixed(1)} px).`,
        measure: { sidewaysPx: Math.round(far / ctx.m), farthestPx: +(farMax / ctx.m).toFixed(1), bends: 0, worstBendDeg: 0, strayPiece: true },
        threshold: { sidewaysPx: cfg.sidewaysPx, runPx: cfg.runPx, bendDeg: cfg.bendDeg, bends: cfg.bends, farPx: cfg.farPx, farRunPx: cfg.farRunPx, farShare: cfg.farShare },
      }));
    }
  }
  const out = [];
  for (const w of acc.values()) {
    const sideways = w.side >= cfg.runPx * ctx.m;
    const bends = w.bends >= cfg.bends;
    if (!sideways && !bends) continue;
    const why = [];
    if (sideways) why.push(`${Math.round(w.side / ctx.m)} px of it sit more than ${Math.round(tol(ctx, cfg.sidewaysPx) / ctx.m)} px from the true track (up to ${(w.sideMax / ctx.m).toFixed(1)} px)`);
    if (bends) why.push(`it bends ${w.bends} times where the true track is straighter (by up to ${Math.round(w.worstBend / DEG)} degrees)`);
    out.push(makeFinding({
      kind: 'shape-rail', ctx, at, win: w.win,
      text: `A drawn rail line departs from the true track: ${why.join('; ')}.`,
      measure: { sidewaysPx: Math.round(w.side / ctx.m), farthestPx: +(w.sideMax / ctx.m).toFixed(1), bends: w.bends, worstBendDeg: Math.round(w.worstBend / DEG) },
      threshold: { sidewaysPx: cfg.sidewaysPx, runPx: cfg.runPx, bendDeg: cfg.bendDeg, bends: cfg.bends },
    }));
  }
  // A stray outranks a window finding at the same place: both can fire on one piece (300 m of
  // it is past the window run too), and thinning would otherwise keep the window one and drop
  // the stray, which is the finding that names the fault.
  return { findings: thin([...out, ...strays], (f) => (f.measure.strayPiece ? 1000 : 0) + f.measure.sidewaysPx + 20 * f.measure.bends), windows: [] };
}
