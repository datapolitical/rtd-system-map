// spacing-off (fault 23, gap 12; BSS07 pattern/distribution, ZAS08): along one rail line the
// drawn distance between consecutive stations, over the real distance, departs from that line's own
// median ratio by more than a factor.
//
// Consecutive stations of a route are those next to each other along one of the route's real rail lines
// (each station projected on it, within `spacing.atStationM`). A pair is judged when its real distance is
// at least `minRealM` and the drawn spacing differs from the real by at least `minDiffPx` px.
import { grade, relFinding } from '../lib/relation-common.mjs';

const cum = (pts) => { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return c; };

export function detectSpacing(ctx, truth) {
  const { spacing: cfg, grade: g } = ctx.cfg.relation;
  const real = new Map(truth.marks.filter((m) => m.kind === 'station').map((m) => [m.id, m]));
  const drawn = new Map();
  for (const m of ctx.marks) if (m.kind === 'station' && real.has(m.id) && !drawn.has(m.id)) drawn.set(m.id, m);
  const byRoute = new Map();
  for (const m of drawn.values()) for (const r of m.routes) if (truth.routeSet.has(r)) (byRoute.get(r) ?? byRoute.set(r, []).get(r)).push(m);
  const findings = [];
  let judged = 0, lines = 0;
  for (const [route, ms] of byRoute) {
    if (ms.length < 3) continue;
    const pairs = new Map();
    for (const rec of truth.lines) {
      if (rec.route !== route || rec.mode !== 'rail') continue;
      rec.cum ??= cum(rec.pts);
      const on = [];
      for (const m of ms) {
        const rp = real.get(m.id).p;
        const near = truth.railIndex.nearest(rp[0], rp[1], cfg.atStationM, (t) => t === rec);
        if (near) on.push({ m, arc: rec.cum[near.seg.i] + near.t * Math.hypot(near.seg.bx - near.seg.ax, near.seg.by - near.seg.ay) });
      }
      if (on.length < 2) continue;
      on.sort((a, b) => a.arc - b.arc);
      for (let i = 1; i < on.length; i++) {
        const [A, B] = [on[i - 1].m, on[i].m];
        const k = [A.id, B.id].sort().join('|');
        if (pairs.has(k)) continue;
        const [ra, rb] = [real.get(A.id).p, real.get(B.id).p];
        const rd = Math.hypot(ra[0] - rb[0], ra[1] - rb[1]);
        const dd = Math.hypot(A.p[0] - B.p[0], A.p[1] - B.p[1]);
        pairs.set(k, { A, B, rd, dd });
      }
    }
    const list = [...pairs.values()].filter((p) => p.rd >= cfg.minRealM && p.dd > 0);
    if (list.length < 3) continue;
    lines++;
    const ratios = list.map((p) => p.dd / p.rd).sort((a, b) => a - b);
    const med = ratios[Math.floor(ratios.length / 2)];
    for (const p of list) {
      judged++;
      const r = p.dd / p.rd;
      const factor = Math.max(r / med, med / r);
      if (Math.abs(p.dd - p.rd * med) < cfg.minDiffPx * ctx.m) continue;
      const sev = grade(ctx.cfg, 'spacing-off', factor);
      if (!sev) continue;
      findings.push(relFinding({
        kind: 'spacing-off', ctx, centre: [(p.A.p[0] + p.B.p[0]) / 2, (p.A.p[1] + p.B.p[1]) / 2], points: [p.A.p, p.B.p], severity: sev,
        text: `On line ${route}, ${p.A.name ?? p.A.id} to ${p.B.name ?? p.B.id} is drawn ${Math.round(p.dd / ctx.m)} px apart for ${Math.round(p.rd)} m (the line's usual drawn-to-real ratio is ${med.toFixed(2)}): ${factor.toFixed(1)} times off.`,
        measure: { factor: +factor.toFixed(2), drawnPx: Math.round(p.dd / ctx.m), realM: Math.round(p.rd), medianRatio: +med.toFixed(2) },
        threshold: g['spacing-off'],
        evidence: { rule: `spacing-${route}-${p.A.id}-${p.B.id}`, route, stations: [p.A.name ?? p.A.id, p.B.name ?? p.B.id] },
      }));
    }
  }
  return { findings, judged, lines };
}
