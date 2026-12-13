// relation-position (fault 8, gap 1; G11/R23): which station lies which way from which.
//   pair      two stations drawn in one screen whose drawn compass bearing differs from the real one
//             (drawn west of, really south of)
//   nearest   a station's nearest drawn neighbour is not among its real nearest few
import { grade, relFinding } from '../lib/relation-common.mjs';

const DEG = 180 / Math.PI;
const bearing = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]) * DEG; // compass: from north, clockwise
const diff = (x, y) => { const d = Math.abs(x - y) % 360; return d > 180 ? 360 - d : d; };

export function detectPosition(ctx, truth) {
  const { position: cfg, grade: g } = ctx.cfg.relation;
  const real = new Map(truth.marks.filter((m) => m.kind === 'station').map((m) => [m.id, m]));
  const seen = new Set();
  const st = [];
  for (const m of ctx.marks) {
    if (m.kind !== 'station' || seen.has(m.id) || !real.has(m.id)) continue;
    seen.add(m.id);
    st.push({ id: m.id, name: m.name, d: m.p, r: real.get(m.id).p });
  }
  const findings = [];
  let pairs = 0, nearestJudged = 0;
  const maxM = cfg.maxPx * ctx.m, minM = cfg.minPx * ctx.m;
  for (let a = 0; a < st.length; a++) for (let b = a + 1; b < st.length; b++) {
    const [A, B] = [st[a], st[b]];
    const dd = Math.hypot(B.d[0] - A.d[0], B.d[1] - A.d[1]);
    const rd = Math.hypot(B.r[0] - A.r[0], B.r[1] - A.r[1]);
    if (dd > maxM || dd < minM || rd < cfg.realMinM) continue;
    pairs++;
    const e = diff(bearing(A.d, B.d), bearing(A.r, B.r));
    const sev = grade(ctx.cfg, 'relation-position', e);
    if (!sev) continue;
    const mid = [(A.d[0] + B.d[0]) / 2, (A.d[1] + B.d[1]) / 2];
    findings.push(relFinding({
      kind: 'relation-position', ctx, centre: mid, points: [A.d, B.d], severity: sev,
      text: `${A.name ?? A.id} is drawn ${Math.round(bearing(A.d, B.d))} degrees (compass) from ${B.name ?? B.id}; in fact it lies ${Math.round(bearing(A.r, B.r))}: ${Math.round(e)} degrees apart.`,
      measure: { bearingErrorDeg: +e.toFixed(1), rule: 'pair' },
      threshold: { accept: g['relation-position'].accept, refuse: g['relation-position'].refuse },
      evidence: { rule: `pair-${A.id}-${B.id}`, stations: [A.name ?? A.id, B.name ?? B.id], drawnDeg: Math.round(bearing(A.d, B.d)), realDeg: Math.round(bearing(A.r, B.r)) },
    }));
  }
  if (st.length >= cfg.minStations) {
    for (const A of st) {
      const others = st.filter((o) => o !== A);
      const nd = others.map((o) => ({ o, d: Math.hypot(o.d[0] - A.d[0], o.d[1] - A.d[1]) })).sort((x, y) => x.d - y.d)[0];
      if (nd.d > maxM) continue;
      nearestJudged++;
      const byReal = others.map((o) => ({ o, d: Math.hypot(o.r[0] - A.r[0], o.r[1] - A.r[1]) })).sort((x, y) => x.d - y.d);
      const rank = byReal.findIndex((x) => x.o === nd.o) + 1;
      const sev = grade(ctx.cfg, 'relation-position', rank, g['relation-position'].nearest);
      if (!sev) continue;
      findings.push(relFinding({
        kind: 'relation-position', ctx, centre: A.d, points: [A.d, nd.o.d], severity: sev,
        text: `${nd.o.name ?? nd.o.id} is drawn nearest to ${A.name ?? A.id}, but is its number ${rank} nearest in fact.`,
        measure: { realRank: rank, rule: 'nearest' },
        threshold: g['relation-position'].nearest,
        evidence: { rule: `nearest-${A.id}`, stations: [A.name ?? A.id, nd.o.name ?? nd.o.id] },
      }));
    }
  }
  return { findings, judged: pairs + nearestJudged, pairs, nearestJudged };
}
