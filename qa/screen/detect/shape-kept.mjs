// shape-kept (a note): a street with frequent service has no drawn line near it, while a street
// with less service in the same window is drawn. Leaving things out is allowed; leaving out the
// busier street and keeping the quieter one contradicts what the map is for.
import { makeFinding, thin, tol, windowsFor } from '../lib/shape-finding.mjs';
import { samplePath } from '../lib/shape-geo.mjs';

export function detectKept(ctx, truth) {
  const { kept: cfg } = ctx.cfg;
  const at = windowsFor(ctx);
  const best = new Map(); // route -> best (smallest) headway
  for (const l of truth.lines) if (l.mode === 'bus' && l.wk != null) best.set(l.route, Math.min(best.get(l.route) ?? Infinity, l.wk));
  const acc = new Map();
  const get = (i, j) => {
    const k = `${i},${j}`;
    let w = acc.get(k);
    if (!w) acc.set(k, (w = { win: [i, j], missing: 0, kept: 0, routes: new Set(), hw: Infinity }));
    return w;
  };
  const isDrawn = (t) => t.kind === 'bus';
  for (const l of truth.lines) {
    if (l.mode !== 'bus' || l.wk == null || l.wk > cfg.frequentMin) continue;
    for (const s of samplePath(l.pts, ctx.step * 2, ctx.chord)) {
      if (ctx.index.nearest(s.x, s.y, tol(ctx, cfg.nearPx), isDrawn)) continue;
      for (const [i, j] of at.holding(s.x, s.y)) {
        const w = get(i, j);
        w.missing += s.len;
        w.routes.add(l.route);
        w.hw = Math.min(w.hw, l.wk);
      }
    }
  }
  for (const l of ctx.lines) {
    if (l.kind !== 'bus') continue;
    const hs = l.routes.map((r) => best.get(r)).filter((x) => x != null);
    if (!hs.length || Math.min(...hs) < cfg.quietMin) continue;
    for (const s of l.samples) for (const [i, j] of at.holding(s.x, s.y)) if (acc.has(`${i},${j}`)) acc.get(`${i},${j}`).kept += s.len;
  }
  const out = [];
  for (const w of acc.values()) {
    if (w.missing < cfg.runPx * ctx.m || w.kept < cfg.runPx * ctx.m) continue;
    out.push(makeFinding({
      kind: 'shape-kept', ctx, at, win: w.win, severity: 'note',
      text: `${Math.round(w.missing / ctx.m)} px of streets with a bus every ${w.hw} minutes or better have no drawn line, while ${Math.round(w.kept / ctx.m)} px of streets with a bus every ${cfg.quietMin} minutes or less often are drawn.`,
      measure: { missingPx: Math.round(w.missing / ctx.m), keptQuietPx: Math.round(w.kept / ctx.m), bestHeadway: w.hw, routes: w.routes.size },
      threshold: { frequentMin: cfg.frequentMin, quietMin: cfg.quietMin, nearPx: cfg.nearPx, runPx: cfg.runPx },
      evidence: { routes: [...w.routes].slice(0, 12) },
    }));
  }
  return { findings: thin(out, (f) => f.measure.missingPx), windows: [] };
}
