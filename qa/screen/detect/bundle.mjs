// bundle-flip (fault 19, LRR18 Slip F) and bundle-join (fault 20, LRR18 Slip J).
//
// The map draws lines that share track as separate lines on one centre line, each set sideways by its
// `slot` (the page offsets it by slot x pitch px, to the right of the line's own direction; a line
// drawn the other way round has the opposite hand). So "which line is where in the bundle" is the
// slots, read in one line's frame (a partner drawn the other way round has its slot negated).
//
//   bundle-flip  two lines run together and their order across the bundle changes (a is right of b,
//                then within `flipPx` left of it), at a place where no line joins or leaves the bundle
//   bundle-join  a line leaves (or enters) a bundle toward one side but sits on the other, so it has to
//                cross the lines that stay to do it
import { SegIndex } from '../lib/shape-geo.mjs';
import { grade, relFinding } from '../lib/relation-common.mjs';

export function detectBundle(ctx, truth) {
  const { bundle: cfg, grade: g } = ctx.cfg.relation;
  const rails = ctx.lines.filter((l) => l.kind === 'rail' && l.slot != null);
  const idx = new SegIndex(Math.max(30 * ctx.m, 60));
  for (const l of rails) idx.addLine(l.pts, { route: l.routes[0], slot: l.slot });
  const nearM = Math.max(cfg.nearPx * ctx.m, cfg.nearMinM);
  const jM = cfg.junctionPx * ctx.m, fM = cfg.flipPx * ctx.m;
  const grid = new Map();
  const cellOf = (x, y) => `${Math.floor(x / jM)},${Math.floor(y / jM)}`;
  for (const l of rails) {
    const route = l.routes[0];
    l.rs = l.samples.map((s) => {
      const partners = new Map();
      idx.query(s.x, s.y, nearM, (t) => t.route !== route, (r, seg) => {
        const prev = partners.get(seg.tag.route);
        if (prev && prev.d <= r.d) return;
        const sigma = Math.cos(s.dir) * (seg.bx - seg.ax) + Math.sin(s.dir) * (seg.by - seg.ay) >= 0 ? 1 : -1;
        const diff = l.slot - sigma * seg.tag.slot; // > 0: this line is to the right of that one (in this line's own frame)
        partners.set(seg.tag.route, { d: r.d, rel: Math.abs(diff) < cfg.tie ? 0 : Math.sign(diff) });
      });
      const o = { x: s.x, y: s.y, dir: s.dir, route, partners };
      const k = cellOf(s.x, s.y);
      (grid.get(k) ?? grid.set(k, []).get(k)).push(o);
      return o;
    });
  }
  const around = (x, y, r) => {
    const out = [];
    const [cx, cy] = [Math.floor(x / jM), Math.floor(y / jM)];
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cy - 1; j <= cy + 1; j++) for (const o of grid.get(`${i},${j}`) ?? []) if (Math.hypot(o.x - x, o.y - y) <= r) out.push(o);
    return out;
  };
  const membershipChanges = (x, y, routes) => {
    const near = around(x, y, jM);
    for (const r of routes) {
      const sets = new Set(near.filter((o) => o.route === r).map((o) => [...o.partners.keys()].sort().join('+')));
      if (sets.size > 1) return true;
    }
    return false;
  };
  const findings = [];
  let judged = 0;

  // Flips: per pair, samples of the first route that see the second, split by which side they are on.
  const pairs = new Map();
  for (const l of rails) for (const o of l.rs) for (const [b, pr] of o.partners) {
    if (!pr.rel || o.route > b) continue;
    const key = `${o.route}|${b}`;
    let m = pairs.get(key);
    if (!m) pairs.set(key, (m = new Map()));
    const ck = `${Math.floor(o.x / fM)},${Math.floor(o.y / fM)}`;
    (m.get(ck) ?? m.set(ck, []).get(ck)).push({ x: o.x, y: o.y, rel: pr.rel });
  }
  const places = new Map();
  for (const [key, cells] of pairs) {
    judged++;
    for (const [ck, list] of cells) {
      const [ci, cj] = ck.split(',').map(Number);
      for (const s of list) for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const t of cells.get(`${i},${j}`) ?? []) {
        if (t.rel === s.rel || Math.hypot(t.x - s.x, t.y - s.y) > fM) continue;
        const mid = [(s.x + t.x) / 2, (s.y + t.y) / 2];
        const [a, b] = key.split('|');
        if (membershipChanges(mid[0], mid[1], [a, b])) continue; // a line joins or leaves here: a junction
        const pk = `${Math.round(mid[0] / (2 * fM))},${Math.round(mid[1] / (2 * fM))}`;
        const place = places.get(pk) ?? places.set(pk, { mid, pairs: new Map() }).get(pk);
        place.pairs.set(key, mid);
      }
    }
  }
  for (const place of places.values()) {
    const n = place.pairs.size;
    const sev = grade(ctx.cfg, 'bundle-flip', n);
    if (!sev) continue;
    const names = [...place.pairs.keys()].map((k) => k.replace('|', ' and '));
    findings.push(relFinding({
      kind: 'bundle-flip', ctx, centre: place.mid, severity: sev,
      text: `Lines ${names.slice(0, 3).join('; ')} swap sides in the bundle here, where no line joins or leaves it.`,
      measure: { pairs: n, rule: 'flip' },
      threshold: g['bundle-flip'],
      evidence: { rule: `flip-${names.join(',')}`, pairs: names },
    }));
  }

  // Joins and leaves: a line whose partners appear (or vanish) along its length.
  const e = Math.max(2, Math.ceil((cfg.exitPx * ctx.m) / Math.max(ctx.step, 1e-6)));
  const found = new Set();
  const judge = (rs, k, back) => {
    const P = rs[k];
    const Q = rs[back ? Math.max(0, k - e) : Math.min(rs.length - 1, k + e)];
    const v = [Q.x - P.x, Q.y - P.y];
    const len = Math.hypot(v[0], v[1]);
    if (len < (cfg.exitPx * ctx.m) / 2) return;
    const H = rs[back ? Math.min(rs.length - 1, k + 4) : Math.max(0, k - 4)]; // the bundle's heading, read a little inside it (the corner itself is where the line turns)
    const d = back ? [-Math.cos(H.dir), -Math.sin(H.dir)] : [Math.cos(H.dir), Math.sin(H.dir)];
    const cross = d[0] * v[1] - d[1] * v[0];
    if (Math.abs(cross) / len < cfg.exitSin) return;
    const left = cross > 0;
    const ahead = [P.x + d[0] * ((cfg.exitPx * ctx.m) / 2), P.y + d[1] * ((cfg.exitPx * ctx.m) / 2)];
    judged++;
    const crossed = [];
    for (const [b, pr] of P.partners) {
      const rel = back ? -pr.rel : pr.rel; // right of the other line, in the direction of leaving
      if (!rel || (left ? rel < 0 : rel > 0)) continue; // the leaving line is on the outside already
      if (!idx.nearest(ahead[0], ahead[1], 3 * nearM, (t) => t.route === b)) continue; // the other line goes too
      crossed.push(b);
    }
    const sev = grade(ctx.cfg, 'bundle-join', crossed.length);
    if (!sev) return;
    const key = `${P.route}|${Math.round(P.x / (6 * ctx.m))},${Math.round(P.y / (6 * ctx.m))}`;
    if (found.has(key)) return;
    found.add(key);
    findings.push(relFinding({
      kind: 'bundle-join', ctx, centre: [P.x, P.y], severity: sev,
      text: `Line ${P.route} ${back ? 'enters' : 'leaves'} the bundle toward the ${left ? 'left' : 'right'} but sits on the other side of ${crossed.join(', ')}, so it has to cross ${crossed.length > 1 ? 'them' : 'it'}.`,
      measure: { crosses: crossed.length, rule: back ? 'enter' : 'leave' },
      threshold: g['bundle-join'],
      evidence: { rule: `${back ? 'enter' : 'leave'}-${P.route}`, route: P.route, crossed },
    }));
  };
  for (const l of rails) {
    const rs = l.rs;
    for (let k = 1; k < rs.length; k++) {
      const has = (i) => i >= 0 && i < rs.length && rs[i].partners.size > 0;
      if (has(k - 1) && !has(k) && !has(k + 1) && !has(k + 2)) judge(rs, k - 1, false);
      if (!has(k - 1) && !has(k - 2) && !has(k - 3) && has(k)) judge(rs, k, true);
    }
  }
  return { findings, judged };
}
