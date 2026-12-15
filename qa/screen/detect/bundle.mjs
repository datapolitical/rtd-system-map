// bundle-flip (fault 19, LRR18 Slip F), bundle-join (fault 20, LRR18 Slip J) and bundle-gap (#159).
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
//   bundle-gap   two lines run together at a steadier slot difference under one pitch for a long
//                stretch, so their ink is closer than the designed gap (exact rail-gap geometry, #159)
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
        partners.set(seg.tag.route, { d: r.d, rel: Math.abs(diff) < cfg.tie ? 0 : Math.sign(diff), diff });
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
  // The gap arm asks at every close sample (thousands on a fine drawing's bundles), so it uses a
  // memoised verdict by junction cell and pair; flips and joins keep the exact question above.
  const membershipMemo = new Map();
  const membershipChangedNear = (x, y, routes) => {
    const key = `${routes.join('|')}@${cellOf(x, y)}`;
    if (membershipMemo.has(key)) return membershipMemo.get(key);
    const v = membershipChanges(x, y, routes);
    membershipMemo.set(key, v);
    return v;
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

  // Gaps (#159): partners sit one pitch apart by design (style.js: centre distance is one pitch,
  // clear gap is GAP). A long stretch at a steadier difference under one pitch draws the ink
  // touching or overlapping. The run must hold its difference (an easing join slides through every
  // difference) and stay away from any place a line joins or leaves.
  const atZoom = (table, zoom) => {
    const zs = cfg.sheetZooms;
    if (zoom <= zs[0]) return table[0];
    if (zoom >= zs.at(-1)) return table[zs.length - 1];
    const i = zs.findIndex((z, k) => k && zoom < z) - 1;
    const t = (zoom - zs[i]) / (zs[i + 1] - zs[i]);
    return table[i] + (table[i + 1] - table[i]) * t;
  };
  const widthPx = atZoom(cfg.railPx, ctx.zoom), designGapPx = atZoom(cfg.gapPx, ctx.zoom), pitchPx = widthPx + designGapPx;
  const gapPlaces = new Map();
  for (const l of rails) {
    let run = null;
    const flush = () => {
      if (!run) return;
      let len = 0;
      for (let i = 1; i < run.samples.length; i++) len += Math.hypot(run.samples[i].x - run.samples[i - 1].x, run.samples[i].y - run.samples[i - 1].y);
      const runPx = len / ctx.m, spread = Math.max(...run.diffs) - Math.min(...run.diffs);
      if (runPx >= cfg.gapRunPx && spread <= 0.1) {
        judged++;
        const midO = run.samples[Math.floor(run.samples.length / 2)];
        const pk = `${Math.round(midO.x / (2 * fM))},${Math.round(midO.y / (2 * fM))}`;
        const place = gapPlaces.get(pk) ?? gapPlaces.set(pk, { mid: [midO.x, midO.y], pairs: new Map() }).get(pk);
        const key = `${l.routes[0]}|${run.b}`, rec = { diff: Math.min(...run.diffs), runPx }, prev = place.pairs.get(key);
        if (!prev || rec.diff < prev.diff) place.pairs.set(key, rec);
      }
      run = null;
    };
    for (const o of l.rs) {
      let cont = null;
      for (const [b, pr] of o.partners) {
        if (b < o.route) continue; // each pair once, from the first route's samples
        const ad = Math.abs(pr.diff);
        if (ad < 1 - cfg.gapTie && !membershipChangedNear(o.x, o.y, [o.route, b])) { cont = { b, ad }; break; }
      }
      if (cont && run && run.b === cont.b) { run.samples.push(o); run.diffs.push(cont.ad); } else { flush(); if (cont) run = { b: cont.b, samples: [o], diffs: [cont.ad] }; }
    }
    flush();
  }
  for (const place of gapPlaces.values()) {
    const n = place.pairs.size;
    const sev = grade(ctx.cfg, 'bundle-gap', n);
    if (!sev) continue;
    const worst = [...place.pairs.entries()].sort((a, b) => a[1].diff - b[1].diff)[0];
    const gapPx = worst[1].diff * pitchPx - widthPx;
    findings.push(relFinding({
      kind: 'bundle-gap', ctx, centre: place.mid, severity: sev,
      text: `Lines ${worst[0].replace('|', ' and ')} run ${worst[1].diff.toFixed(2)} pitches apart here for ${Math.round(worst[1].runPx)} px, so their ink sits ${gapPx.toFixed(1)} px apart instead of the designed ${designGapPx.toFixed(1)} px.`,
      measure: { pairs: n, rule: 'gap', gapPx: +gapPx.toFixed(2), designGapPx: +designGapPx.toFixed(2), pitchPx: +pitchPx.toFixed(2) },
      threshold: g['bundle-gap'],
      evidence: { rule: `gap-${worst[0]}`, pairs: [...place.pairs.keys()].map((k) => k.replace('|', ' and ')) },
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
