// transfer-false (faults 10 and 21, gap 2; LRR18 Trans P, Slip U): the drawing reads as an
// interchange where there is none.
//   passes   a station mark sits on, or within a mark's width of, a drawn line of a route that does not
//            stop there (the line passes without stopping, but the picture says "change here")
//   broken   a route's drawn line ends at a station mark while its real line goes on: a through
//            service drawn broken, so it reads as needing a change
import { toSegment } from '../lib/shape-geo.mjs';
import { sample } from '../../../public/js/sheets/style.js';
import { widthPx } from '../lib/shape-allow.mjs';
import { tol } from '../lib/shape-finding.mjs';
import { SegIndex } from '../lib/shape-geo.mjs';
import { grade, relFinding } from '../lib/relation-common.mjs';

export function detectTransfer(ctx, truth) {
  const { transfer: cfg, grade: g } = ctx.cfg.relation;
  const id = Number(ctx.id);
  const sheet = Number.isFinite(id) ? Math.max(0, Math.min(4, id)) : 2;
  const pitchPx = widthPx(ctx, { kind: 'rail' }) + sample(cfg.gapPx, sheet);
  const rails = ctx.lines.filter((l) => l.kind === 'rail');
  const idx = new SegIndex(Math.max(30 * ctx.m, 60));
  for (const l of rails) idx.addLine(l.pts, { route: l.routes[0], slot: l.slot ?? 0, l });
  const stations = ctx.marks.filter((m) => m.kind === 'station');
  const realMark = new Map(truth.marks.filter((m) => m.kind === 'station').map((m) => [m.id, m]));
  const findings = [];
  let judged = 0;

  // passes
  const seen = new Set();
  for (const m of stations) {
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    judged++;
    const served = new Set(m.routes);
    const best = new Map();
    idx.query(m.p[0], m.p[1], cfg.markPx * ctx.m + 2 * pitchPx * ctx.m, (t) => !served.has(t.route) && truth.routeSet.has(t.route), (r, s) => {
      const len = Math.hypot(s.bx - s.ax, s.by - s.ay) || 1;
      const [rx, ry] = [(s.by - s.ay) / len, -(s.bx - s.ax) / len]; // right of the heading
      const off = s.tag.slot * pitchPx * ctx.m;
      const d = toSegment(m.p[0] - rx * off, m.p[1] - ry * off, s.ax, s.ay, s.bx, s.by).d;
      if (d <= cfg.markPx * ctx.m && (!best.has(s.tag.route) || d < best.get(s.tag.route))) best.set(s.tag.route, d);
    });
    for (const [route, d] of best) {
      const depth = cfg.markPx - d / ctx.m;
      const sev = grade(ctx.cfg, 'transfer-false', depth);
      if (!sev) continue;
      const rm = realMark.get(m.id);
      const real = rm ? truth.railIndex.nearest(rm.p[0], rm.p[1], 400, (t) => t.route === route) : null;
      findings.push(relFinding({
        kind: 'transfer-false', ctx, centre: m.p, severity: sev,
        text: `Line ${route} is drawn through the ${m.name ?? m.id} station mark (${(d / ctx.m).toFixed(1)} px from its centre) but does not stop there${real ? `; its real track passes ${Math.round(real.d)} m from the station` : ''}. It reads as an interchange.`,
        measure: { depthPx: +depth.toFixed(1), realM: real ? Math.round(real.d) : null, rule: 'passes' },
        threshold: g['transfer-false'],
        evidence: { rule: `passes-${m.id}-${route}`, station: m.name ?? m.id, route },
      }));
    }
  }

  // broken
  const ends = [];
  for (const l of rails) {
    const route = l.routes[0];
    ends.push({ l, route, e: l.pts[0], t: dirOut(l.pts, ctx.m, true) }, { l, route, e: l.pts.at(-1), t: dirOut(l.pts, ctx.m, false) });
  }
  const joinM = Math.max(cfg.joinPx * ctx.m, 2);
  for (const x of ends) {
    if (!x.t || !truth.routeSet.has(x.route)) continue;
    const st = stations.find((m) => Math.hypot(m.p[0] - x.e[0], m.p[1] - x.e[1]) <= cfg.brokenNearPx * ctx.m);
    if (!st) continue;
    // another piece of the same route starts here: the line goes on
    let goes = false;
    idx.query(x.e[0], x.e[1], joinM, (t) => t.route === x.route, (r, s) => { if (s.tag.l !== x.l) goes = true; });
    if (goes) continue;
    judged++;
    let rest = 0;
    truth.railIndex.query(x.e[0], x.e[1], Math.max(tol(ctx, 3), 3 * ctx.m), (t) => t.route === x.route, (r, s) => {
      const rec = s.tag;
      rec.cum ??= cum(rec.pts);
      const seg = Math.hypot(s.bx - s.ax, s.by - s.ay);
      const arc = rec.cum[s.i] + r.t * seg;
      const fwd = (s.bx - s.ax) * x.t[0] + (s.by - s.ay) * x.t[1] >= 0;
      rest = Math.max(rest, fwd ? rec.cum.at(-1) - arc : arc);
    });
    const restPx = rest / ctx.m;
    const sev = grade(ctx.cfg, 'transfer-false', restPx - cfg.continuePx + g['transfer-false'].accept);
    if (!sev) continue;
    findings.push(relFinding({
      kind: 'transfer-false', ctx, centre: x.e, severity: sev,
      text: `Line ${x.route} is drawn ending at ${st.name ?? st.id}, but its real line goes on ${Math.round(restPx)} px further: the through service is drawn broken.`,
      measure: { continuesPx: Math.round(restPx), rule: 'broken' },
      threshold: { ...g['transfer-false'], continuePx: cfg.continuePx },
      evidence: { rule: `broken-${x.route}-${st.id}`, station: st.name ?? st.id, route: x.route },
    }));
  }
  return { findings, judged };
}

function cum(pts) {
  const c = [0];
  for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return c;
}

/** Unit direction pointing out of the line's `start` (or end), read over about 3 px (at least 3 m). */
function dirOut(pts, m, start) {
  const at = start ? pts[0] : pts.at(-1);
  const need = Math.max(3 * m, 3);
  for (let i = 1; i < pts.length; i++) {
    const q = start ? pts[i] : pts[pts.length - 1 - i];
    const d = Math.hypot(at[0] - q[0], at[1] - q[1]);
    if (d >= need) return [(at[0] - q[0]) / d, (at[1] - q[1]) / d];
  }
  return null;
}
