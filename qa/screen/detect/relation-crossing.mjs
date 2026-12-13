// relation-crossing (fault 9, gap 4; BSS07/ISO19157 topological consistency): the rail lines of
// different routes cross or touch on the drawing where the tracks do not, or a real crossing is
// drawn as no crossing.
//
// "Cross" means a transverse crossing (above `crossing.angleDeg`): lines that run together on shared
// track are a bundle, not a crossing (bundle-* judges those). "Where the tracks do" uses the same
// reach as shape-join: both routes' real tracks pass within the data's noise plus half a corridor plus
// the smoothing of the drawn point (lib/shape-allow.mjs).
import { crossing, axial, toSegment } from '../lib/shape-geo.mjs';
import { makeAllow } from '../lib/shape-allow.mjs';
import { tol } from '../lib/shape-finding.mjs';
import { grade, relFinding } from '../lib/relation-common.mjs';

const DEG = Math.PI / 180;

/** Every place two different routes' real rail lines cross transversally (once per pair and place). */
export function railJunctions(truth, angleDeg = 25) {
  const out = [], seen = new Set();
  for (const l of truth.lines) {
    if (l.mode !== 'rail') continue;
    for (let i = 1; i < l.pts.length; i++) {
      const [a, b] = [l.pts[i - 1], l.pts[i]];
      truth.railIndex.inBox(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), (s) => {
        const o = s.tag;
        if (o.route <= l.route) return;
        const p = crossing(a, b, [s.ax, s.ay], [s.bx, s.by]);
        if (!p || axial(Math.atan2(b[1] - a[1], b[0] - a[0]), s.dir) < angleDeg * DEG) return;
        const k = `${l.route}|${o.route}|${Math.round(p[0] / 40)},${Math.round(p[1] / 40)}`;
        if (!seen.has(k)) { seen.add(k); out.push({ p, a: l.route, b: o.route }); }
      });
    }
  }
  return out;
}

export function detectCrossing(ctx, truth, junctions) {
  const { crossing: cfg, grade: g } = ctx.cfg.relation;
  const allow = makeAllow(ctx, truth);
  const rails = ctx.lines.filter((l) => l.kind === 'rail');
  rails.forEach((l, n) => { l.n = n; });
  const isRail = (t) => t.kind === 'rail';
  const findings = [];
  let judged = 0;
  const railNear = (p, route, cap) => truth.railIndex.nearest(p[0], p[1], cap, (t) => t.route === route);

  // 1. Drawn crossings and touches of different routes, where the tracks do not meet.
  const meets = new Map();
  const add = (a, b, p) => {
    if (a.routes[0] === b.routes[0]) return;
    const [x, y] = a.n < b.n ? [a, b] : [b, a];
    const k = `${x.routes[0]}|${y.routes[0]}|${Math.round(p[0] / (6 * ctx.m))},${Math.round(p[1] / (6 * ctx.m))}`;
    if (!meets.has(k)) meets.set(k, { a: x, b: y, p });
  };
  for (const a of rails) {
    for (const e of [a.pts[0], a.pts.at(-1)]) ctx.index.query(e[0], e[1], cfg.touchPx * ctx.m, isRail, (r, s) => add(a, s.tag, [r.qx, r.qy]));
    for (let i = 1; i < a.pts.length; i++) {
      const [p, q] = [a.pts[i - 1], a.pts[i]];
      ctx.index.inBox(Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1]), (s) => {
        if (s.tag === a || !isRail(s.tag) || s.tag.n < a.n) return;
        const x = crossing(p, q, [s.ax, s.ay], [s.bx, s.by]);
        if (x && axial(Math.atan2(q[1] - p[1], q[0] - p[0]), s.dir) >= cfg.angleDeg * DEG) add(a, s.tag, x);
      });
    }
  }
  for (const { a, b, p } of meets.values()) {
    const [ra, rb] = [a.routes[0], b.routes[0]];
    if (!truth.routeSet.has(ra) || !truth.routeSet.has(rb)) continue;
    judged++;
    const cap = Math.max(allow.reach(a), allow.reach(b));
    const [na, nb] = [railNear(p, ra, 6 * cap), railNear(p, rb, 6 * cap)];
    const far = Math.max(na ? na.d : 6 * cap, nb ? nb.d : 6 * cap);
    const over = (far - cap) / ctx.m;
    const sev = grade(ctx.cfg, 'relation-crossing', over);
    if (!sev) continue;
    findings.push(relFinding({
      kind: 'relation-crossing', ctx, centre: p, severity: sev,
      text: `Lines ${ra} and ${rb} cross or touch here on the drawing; their real tracks pass ${Math.round(far)} m apart (within ${Math.round(cap)} m they would meet).`,
      measure: { excessPx: +over.toFixed(1), realM: Math.round(far), rule: 'false-crossing' },
      threshold: g['relation-crossing'],
      evidence: { rule: `false-${ra}-${rb}`, routes: [ra, rb] },
    }));
  }

  // 2. Real crossings drawn as none: both routes drawn near it, the drawn lines neither cross nor touch.
  const drawnAll = (route, p, cap) => {
    const out = [];
    ctx.index.query(p[0], p[1], cap, (t) => t.kind === 'rail' && t.routes[0] === route, (r, s) => out.push(s));
    return out;
  };
  for (const j of junctions) {
    const cap = Math.max(tol(ctx, cfg.nearPx), allow.reach());
    const [la, lb] = [drawnAll(j.a, j.p, cap), drawnAll(j.b, j.p, cap)];
    if (!la.length || !lb.length) continue;
    judged++;
    let gap = Infinity;
    for (const sa of la) for (const sb of lb) {
      if (crossing([sa.ax, sa.ay], [sa.bx, sa.by], [sb.ax, sb.ay], [sb.bx, sb.by])) { gap = 0; break; }
      for (const [q, u] of [[[sa.ax, sa.ay], sb], [[sa.bx, sa.by], sb], [[sb.ax, sb.ay], sa], [[sb.bx, sb.by], sa]]) gap = Math.min(gap, toSegment(q[0], q[1], u.ax, u.ay, u.bx, u.by).d);
      if (gap === 0) break;
    }
    const over = (gap - Math.max(cfg.apartPx * ctx.m, ctx.cfg.noiseM)) / ctx.m;
    const sev = grade(ctx.cfg, 'relation-crossing', over);
    if (!sev) continue;
    findings.push(relFinding({
      kind: 'relation-crossing', ctx, centre: j.p, severity: sev,
      text: `Lines ${j.a} and ${j.b} really cross here but are drawn ${Math.round(gap / ctx.m)} px apart, with no crossing.`,
      measure: { excessPx: +over.toFixed(1), gapPx: +(gap / ctx.m).toFixed(1), rule: 'missing-crossing' },
      threshold: g['relation-crossing'],
      evidence: { rule: `missing-${j.a}-${j.b}`, routes: [j.a, j.b] },
    }));
  }
  return { findings, judged };
}
