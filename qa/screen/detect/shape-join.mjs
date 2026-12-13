// shape-join and shape-side (qa/screen/shape.mjs).
//
//   shape-join  lines (or a line and a station mark) meet on the drawing where their routes do
//               not meet in fact; or routes that do meet (cross, or both stop at a station)
//               are drawn apart.
//   shape-side  a mark (rail station or bus stop) is drawn on the other side of the line of its
//               route from where it really is.
//
// "Meet in fact" uses RTD's route lines: two routes meet at a point when both have a real line
// within `join.meetPx` of it. Four kinds of event are counted; each window with any is one finding.
import { crossing, axial, toSegment } from '../lib/shape-geo.mjs';
import { makeAllow, widthPx } from '../lib/shape-allow.mjs';

const DEG = Math.PI / 180;
import { makeFinding, thin, tol, windowsFor } from '../lib/shape-finding.mjs';

const cross2 = (ax, ay, bx, by) => ax * by - ay * bx;

/** Every place two different routes' real lines cross (once per pair and place). Built once per run. */
export function truthJunctions(truth, wanted, { sameWayDeg = 25 } = {}) {
  const out = [];
  const seen = new Set();
  for (const l of truth.lines) {
    if (!wanted.has(l.route)) continue;
    for (let i = 1; i < l.pts.length; i++) {
      const [a, b] = [l.pts[i - 1], l.pts[i]];
      truth.index.inBox(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), (s) => {
        const o = s.tag;
        if (o.route <= l.route || !wanted.has(o.route)) return;
        const p = crossing(a, b, [s.ax, s.ay], [s.bx, s.by]);
        if (!p) return;
        // Two routes that cross at a shallow angle run the same way: members of one corridor (a divided road, a street and its ramp), not a junction.
        if (axial(Math.atan2(b[1] - a[1], b[0] - a[0]), s.dir) < sameWayDeg * DEG) return;
        const k = `${l.route}|${o.route}|${Math.round(p[0] / 30)},${Math.round(p[1] / 30)}`;
        if (seen.has(k)) return;
        seen.add(k);
        out.push({ p, a: l.route, b: o.route });
      });
    }
  }
  return out;
}

export function detectJoin(ctx, truth, junctions) {
  const { join: cfg } = ctx.cfg;
  const at = windowsFor(ctx);
  const acc = new Map();
  const note = (kind, p, detail) => {
    const [i, j] = at.nearest(p[0], p[1]);
    const k = `${i},${j}`;
    let w = acc.get(k);
    if (!w) acc.set(k, (w = { win: [i, j], events: [] }));
    w.events.push({ kind, ...detail });
  };
  const allow = makeAllow(ctx, truth);
  const bus = ctx.lines.filter((l) => l.kind === 'bus');
  bus.forEach((l, n) => { l.n = n; });
  const near = (p, route, cap) => truth.index.nearest(p[0], p[1], cap, (t) => t.route === route);
  const judgeable = (l) => l.routes.filter((r) => truth.routeSet.has(r));

  // 1. Drawn lines that meet: an end touching another line, or two crossing.
  const meets = new Map();
  const touch = (a, b, p) => {
    if (a === b) return;
    const [x, y] = a.n < b.n ? [a, b] : [b, a];
    const k = `${x.n}|${y.n}|${Math.round(p[0] / (4 * ctx.m))},${Math.round(p[1] / (4 * ctx.m))}`;
    if (!meets.has(k)) meets.set(k, { a: x, b: y, p });
  };
  const isBus = (t) => t.kind === 'bus';
  for (const a of bus) {
    for (const e of [a.pts[0], a.pts.at(-1)]) {
      ctx.index.query(e[0], e[1], cfg.touchPx * ctx.m, isBus, (r, s) => touch(a, s.tag, [r.qx, r.qy]));
    }
    for (let i = 1; i < a.pts.length; i++) {
      const [p, q] = [a.pts[i - 1], a.pts[i]];
      ctx.index.inBox(Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1]), (s) => {
        if (s.tag === a || !isBus(s.tag) || s.tag.n < a.n) return;
        const x = crossing(p, q, [s.ax, s.ay], [s.bx, s.by]);
        if (x) touch(a, s.tag, x);
      });
    }
  }
  for (const { a, b, p } of meets.values()) {
    if (a.routes.some((r) => b.routes.includes(r))) continue; // the same route runs on through
    const [ra, rb] = [judgeable(a), judgeable(b)];
    if (!ra.length || !rb.length) continue;
    const cap = Math.max(allow.reach(a), allow.reach(b)); // each drawn line stands for its corridor, rounded
    if (!ra.some((x) => near(p, x, cap) && rb.some((y) => near(p, y, cap)))) {
      note('false-junction', p, { routesA: a.routes.slice(0, 6), routesB: b.routes.slice(0, 6) });
    }
  }

  // 2. Routes that really cross, drawn apart: each drawn near the crossing, but the two drawn lines
  //    neither cross nor touch (edges meeting counts: the gap is measured between the drawn lines, not
  //    from the real crossing point, which the drawing may have moved a few px).
  const drawnAll = (route, p, cap) => {
    const out = [];
    ctx.index.query(p[0], p[1], cap, (t) => t.kind === 'bus' && t.routes.includes(route), (r, s) => out.push(s));
    return out;
  };
  for (const j of junctions) {
    const cap = tol(ctx, cfg.apartNearPx);
    const [la, lb] = [drawnAll(j.a, j.p, cap), drawnAll(j.b, j.p, cap)];
    if (!la.length || !lb.length) continue; // one of them is left out here: allowed
    if (la.some((s) => s.tag.routes.includes(j.b)) || lb.some((s) => s.tag.routes.includes(j.a))) continue; // one drawn line carries both
    let gap = Infinity;
    for (const sa of la) for (const sb of lb) {
      if (crossing([sa.ax, sa.ay], [sa.bx, sa.by], [sb.ax, sb.ay], [sb.bx, sb.by])) { gap = 0; break; }
      for (const [q, u, v] of [[[sa.ax, sa.ay], sb, 0], [[sa.bx, sa.by], sb, 0], [[sb.ax, sb.ay], sa, 0], [[sb.bx, sb.by], sa, 0]]) gap = Math.min(gap, toSegment(q[0], q[1], u.ax, u.ay, u.bx, u.by).d);
    }
    // lines whose edges touch are joined: the gap must exceed the two lines' half widths together
    const joinedM = ((widthPx(ctx, la[0].tag) + widthPx(ctx, lb[0].tag)) / 2) * ctx.m;
    if (gap > Math.max(tol(ctx, cfg.apartPx), joinedM)) {
      note('drawn-apart', j.p, { routesA: [j.a], routesB: [j.b], gapPx: +(gap / ctx.m).toFixed(1) });
    }
  }

  // 3. Stations: a bus the station really has but drawn apart from it, or a line touching a
  //    station mark whose routes do not go there.
  const truthMark = new Map(truth.marks.map((m) => [`${m.kind}:${m.id}`, m]));
  for (const m of ctx.marks) {
    if (m.kind !== 'station') continue;
    const t = truthMark.get(`station:${m.id}`);
    if (!t) continue;
    for (const r of m.buses.filter((x) => truth.routeSet.has(x))) {
      if (!near(t.p, r, 2 * tol(ctx, cfg.meetPx))) continue;
      const d = drawnNear(r, m.p, tol(ctx, cfg.apartNearPx));
      if (d && d.d > tol(ctx, cfg.apartPx)) note('station-apart', m.p, { station: m.name, route: r, gapPx: +(d.d / ctx.m).toFixed(1) });
    }
    ctx.index.query(m.p[0], m.p[1], cfg.touchPx * 2 * ctx.m, isBus, (r, s) => {
      const rs = judgeable(s.tag);
      if (!rs.length || rs.some((x) => m.buses.includes(x))) return;
      const far = rs.every((x) => !near(t.p, x, allow.reach(s.tag, tol(ctx, cfg.stationFarPx))));
      if (far) note('station-false', m.p, { station: m.name, routes: s.tag.routes.slice(0, 6) });
    });
  }

  const out = [];
  for (const w of acc.values()) {
    const kinds = {};
    for (const e of w.events) kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
    const first = w.events[0];
    out.push(makeFinding({
      kind: 'shape-join', ctx, at, win: w.win,
      text: Object.entries(kinds).map(([k, n]) => `${n} ${{ 'false-junction': 'lines meet that no real routes meet at', 'drawn-apart': 'real crossings drawn apart', 'station-apart': 'buses that serve a station drawn apart from it', 'station-false': 'lines touching a station their routes do not serve' }[k]}`).join('; ') + '.',
      measure: { ...kinds, count: w.events.length },
      threshold: { touchPx: cfg.touchPx, meetPx: cfg.meetPx, apartPx: cfg.apartPx },
      evidence: { events: w.events.slice(0, 6), first },
    }));
  }
  return { findings: thin(out, (f) => f.measure.count), windows: [] };
}

export function detectSide(ctx, truth) {
  const { side: cfg } = ctx.cfg;
  const at = windowsFor(ctx);
  const truthMark = new Map(truth.marks.map((m) => [`${m.kind}:${m.id}`, m]));
  const acc = new Map();
  let judged = 0;
  for (const m of ctx.marks) {
    const t = truthMark.get(`${m.kind}:${m.id}`);
    if (!t) continue;
    const mine = new Set(m.routes.filter((r) => truth.routeSet.has(r)));
    if (!mine.size) continue;
    const want = m.kind === 'station' ? 'rail' : 'bus';
    const dl = ctx.index.nearest(m.p[0], m.p[1], cfg.nearPx * ctx.m, (l) => l.kind === want && l.routes.some((r) => mine.has(r)));
    const tl = truth.index.nearest(t.p[0], t.p[1], tol(ctx, cfg.nearPx) * 3, (l) => mine.has(l.route) && l.mode === want);
    if (!dl || !tl) continue;
    judged++;
    const [s, u] = [dl.seg, tl.seg];
    const offDrawn = cross2(s.bx - s.ax, s.by - s.ay, m.p[0] - dl.qx, m.p[1] - dl.qy) / Math.hypot(s.bx - s.ax, s.by - s.ay);
    let offReal = cross2(u.bx - u.ax, u.by - u.ay, t.p[0] - tl.qx, t.p[1] - tl.qy) / Math.hypot(u.bx - u.ax, u.by - u.ay);
    if ((s.bx - s.ax) * (u.bx - u.ax) + (s.by - s.ay) * (u.by - u.ay) < 0) offReal = -offReal; // the two lines run opposite ways
    if (Math.abs(offDrawn) < cfg.drawnMinPx * ctx.m || Math.abs(offReal) < Math.max(cfg.realMinPx * ctx.m, cfg.realMinM)) continue;
    if (Math.sign(offDrawn) === Math.sign(offReal)) continue;
    const [i, j] = at.nearest(m.p[0], m.p[1]);
    const k = `${i},${j}`;
    let w = acc.get(k);
    if (!w) acc.set(k, (w = { win: [i, j], marks: [] }));
    w.marks.push({ id: m.id, kind: m.kind, name: m.name, drawnPx: +(Math.abs(offDrawn) / ctx.m).toFixed(1), realM: +Math.abs(offReal).toFixed(1) });
  }
  const out = [];
  for (const w of acc.values()) {
    out.push(makeFinding({
      kind: 'shape-side', ctx, at, win: w.win,
      text: `${w.marks.length} ${w.marks[0].kind}${w.marks.length > 1 ? 's are' : ' is'} drawn on the other side of the line from where ${w.marks.length > 1 ? 'they really are' : 'it really is'}.`,
      measure: { count: w.marks.length, worstDrawnPx: Math.max(...w.marks.map((x) => x.drawnPx)) },
      threshold: { drawnMinPx: cfg.drawnMinPx, realMinPx: cfg.realMinPx, realMinM: cfg.realMinM },
      evidence: { marks: w.marks.slice(0, 6) },
    }));
  }
  return { findings: thin(out, (f) => f.measure.count), windows: [], judged };
}
