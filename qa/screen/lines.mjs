// Rail lines and station marks, from pixels (the R pass: rail lines alone on black, one flat colour per route) and from
// the geometry the page and the build give. Pure functions over { w, h, data } images and plain arrays; no browser.
//
// A route is drawn as several pieces (features) side by side along its length. Each piece's geometry from the build's own
// sheet (projected to the screen with the camera, `dataLines`) is the *guide*: at every css px along it the pixels of the
// route's colour are read across the line, and the middle of the run of ink nearest the guide is a point of the traced
// centreline, the run's length the line's width there. The guide only says where to look and in which direction; the
// centreline, the width and the gaps are the pixels'.
import { colourMask, litMask } from './pixels.mjs';

export const L = {
  search: 14,      // css px either side of the guide in which the line's ink is looked for (parallel lanes are offset by up to a few px)
  step: 1,         // css px between samples along a guide
  across: 0.25,    // css px between probes across the line
  edgeSkip: 2,     // css px: samples nearer the screen edge than this are not read
  widthOutlier: 2.5, // a run this many times the median width is a junction or an end, not the line: left out of the centreline
  smooth: 6,       // css px: sigma of the smooth path a traced line is compared with
  chord: 3,        // css px: a chord of the path; turns are the change of heading from one chord to the next
  zigDeg: 10,      // degrees: a turn this large that reverses the one before it is a wobble (pixel noise on a 3 px chord is under 5)
  minRun: 24,      // css px of continuous trace needed to judge a line's shape
  gapMin: 1.5,     // css px of missing ink that counts as a break
  groundShare: 0.5, // share of the path from the ink's end to the badge that must be bare ground for "ground shows"
};

const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
const hypot = Math.hypot;
export const median = (a) => { if (!a.length) return NaN; const s = Float64Array.from(a).sort(); return s[s.length >> 1]; };
const quantile = (a, q) => { if (!a.length) return NaN; const s = Float64Array.from(a).sort(); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };

/** A polyline resampled every `step` px along its length: [{x, y, s}] (s = arc length from the start). */
export function resample(pts, step = 1) {
  const out = [];
  if (!pts?.length) return out;
  out.push({ x: pts[0][0], y: pts[0][1], s: 0 });
  let s = 0, next = step;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1], d = hypot(bx - ax, by - ay);
    if (d === 0) continue;
    while (next <= s + d + 1e-9) { const t = (next - s) / d; out.push({ x: ax + t * (bx - ax), y: ay + t * (by - ay), s: next }); next += step; }
    s += d;
  }
  return out;
}

/** The part of a resampled path (points with x, y) that lies inside the screen, as runs of consecutive points. */
export function insideRuns(path, w, h, pad = 0) {
  const runs = [];
  let cur = [];
  for (const p of path) {
    if (p.x >= pad && p.x <= w - pad && p.y >= pad && p.y <= h - pad) cur.push(p);
    else if (cur.length) { runs.push(cur); cur = []; }
  }
  if (cur.length) runs.push(cur);
  return runs;
}

/** Tangent at index i of a resampled path (over +-2 samples), unit. */
function tangentAt(path, i) {
  const a = path[Math.max(0, i - 2)], b = path[Math.min(path.length - 1, i + 2)];
  const dx = b.x - a.x, dy = b.y - a.y, d = hypot(dx, dy) || 1;
  return [dx / d, dy / d];
}

/**
 * Read one piece's ink across its guide. Returns samples [{x, y, gx, gy, c, width, ink}] one per guide sample inside the
 * screen: (x, y) the middle of the nearest run of ink (null when no ink within `search`), width the run's length.
 */
export function traceGuide(mask, W, H, dpr, guide, opts = L) {
  const path = resample(guide, opts.step);
  const out = [];
  const n = path.length;
  for (let i = 0; i < n; i++) {
    const p = path[i];
    if (p.x < opts.edgeSkip || p.x > W / dpr - opts.edgeSkip || p.y < opts.edgeSkip || p.y > H / dpr - opts.edgeSkip) { out.push({ gx: p.x, gy: p.y, s: p.s, off: true }); continue; }
    const [tx, ty] = tangentAt(path, i), nx = -ty, ny = tx;
    // Probe across the line; find the runs of ink.
    let best = null, runStart = null, last = null;
    const close = (end) => {
      const mid = (runStart + end) / 2, len = end - runStart + opts.across;
      const dist = runStart <= 0 && end >= 0 ? 0 : Math.min(Math.abs(runStart), Math.abs(end));
      if (!best || dist < best.dist || (dist === best.dist && Math.abs(mid) < Math.abs(best.mid))) best = { mid, len, dist };
    };
    for (let t = -opts.search; t <= opts.search + 1e-9; t += opts.across) {
      const x = Math.floor((p.x + nx * t) * dpr), y = Math.floor((p.y + ny * t) * dpr);
      const on = x >= 0 && y >= 0 && x < W && y < H && mask[y * W + x] === 1;
      if (on) { if (runStart === null) runStart = t; last = t; }
      else if (runStart !== null) { close(last); runStart = null; }
    }
    if (runStart !== null) close(last);
    if (!best) out.push({ gx: p.x, gy: p.y, s: p.s, ink: false });
    else out.push({ gx: p.x, gy: p.y, s: p.s, ink: true, x: p.x + nx * best.mid, y: p.y + ny * best.mid, c: best.mid, width: best.len });
  }
  return out;
}

/** Break a piece's samples into runs of centreline points: consecutive samples with ink whose width is the line's. */
export function centreRuns(samples, medianWidth, opts = L) {
  const runs = [];
  let cur = [];
  for (const s of samples) {
    if (s.ink && (!(medianWidth > 0) || s.width <= opts.widthOutlier * medianWidth)) cur.push(s);
    else if (cur.length) { runs.push(cur); cur = []; }
  }
  if (cur.length) runs.push(cur);
  return runs;
}

/** Gaussian-smoothed copy of a path of {x, y} (points about `step` apart), sigma in px; the ends (3 sigma) are left unsmoothed (null). */
export function smoothPath(path, sigma = L.smooth) {
  const k = Math.ceil(3 * sigma), out = new Array(path.length).fill(null);
  const wts = []; for (let j = -k; j <= k; j++) wts.push(Math.exp(-(j * j) / (2 * sigma * sigma)));
  for (let i = k; i < path.length - k; i++) {
    let sx = 0, sy = 0, sw = 0;
    for (let j = -k; j <= k; j++) { const q = path[i + j], wv = wts[j + k]; sx += q.x * wv; sy += q.y * wv; sw += wv; }
    out[i] = { x: sx / sw, y: sy / sw };
  }
  return out;
}

/** A path re-sampled every `step` px of arc length from points that are about 1 px apart. */
function chords(path, step) {
  const pts = path.map((p) => [p.x, p.y]);
  return resample(pts, step);
}

/**
 * The shape of one continuous path (points {x, y}, at least minRun px long).
 *   altLen  length (px) at vertices where the heading turns by zigDeg or more and the turn before it went the other way
 *           (back and forth within one chord), so a clean curve or one sharp corner scores 0
 *   devs    sideways departures (px) from the Gaussian-smoothed path
 */
export function shapeOf(path, opts = L) {
  const len = path.length > 1 ? path[path.length - 1].s ?? path.length - 1 : 0;
  const c = chords(path, opts.chord);
  const heading = [];
  for (let i = 0; i + 1 < c.length; i++) heading.push(Math.atan2(c[i + 1].y - c[i].y, c[i + 1].x - c[i].x));
  const turn = [];
  for (let i = 0; i + 1 < heading.length; i++) { let d = heading[i + 1] - heading[i]; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; turn.push((d * 180) / Math.PI); }
  let alt = 0;
  for (let i = 1; i < turn.length; i++) if (Math.abs(turn[i]) >= opts.zigDeg && Math.abs(turn[i - 1]) >= opts.zigDeg && Math.sign(turn[i]) !== Math.sign(turn[i - 1])) alt += opts.chord;
  const sm = smoothPath(path, opts.smooth), devs = [];
  for (let i = 0; i < path.length; i++) if (sm[i]) devs.push(hypot(path[i].x - sm[i].x, path[i].y - sm[i].y));
  const totalTurn = turn.reduce((a, b) => a + Math.abs(b), 0);
  return { len, altLen: alt, devs, totalTurn };
}

/** Pool the shapes of several paths into one route's numbers. */
export function poolShapes(shapes) {
  const len = shapes.reduce((a, s) => a + s.len, 0);
  const devs = shapes.flatMap((s) => s.devs);
  return {
    len: r1(len), wobble: len ? r2(shapes.reduce((a, s) => a + s.altLen, 0) / len) : null,
    maxDev: devs.length ? r2(Math.max(...devs)) : null, p95Dev: devs.length ? r2(quantile(devs, 0.95)) : null,
    turnPer100: len ? r1((shapes.reduce((a, s) => a + s.totalTurn, 0) / len) * 100) : null,
  };
}

/** The same numbers for the build's geometry as drawn on this screen (no pixels): the guide's runs inside the screen. */
export function dataShape(guides, w, h, opts = L) {
  const shapes = [];
  for (const g of guides) {
    const path = resample(g, 1);
    for (const run of insideRuns(path, w, h, 1)) {
      if (run.length < opts.minRun) continue;
      const s0 = run[0].s;
      shapes.push(shapeOf(run.map((p) => ({ x: p.x, y: p.y, s: p.s - s0 })), opts));
    }
  }
  return poolShapes(shapes);
}

/** Closest point of a polyline-ish set of points (traced samples) to (x, y): { d, x, y }. */
export function nearestPoint(points, x, y) {
  let best = null;
  for (const p of points) { const d = hypot(p.x - x, p.y - y); if (!best || d < best.d) best = { d, x: p.x, y: p.y }; }
  return best;
}

/**
 * Everything about the rail lines of one view. `R` is the rail pass image, `routeColours` route -> '#rrggbb', `dataLines`
 * [{route, i, px, slot}], `stations` [{id, lines, px}] on screen, size css px {w, h, dpr}.
 * Returns { rail: [{route, ...}], traces: route -> [points] (kept for marks and ends), samples }.
 */
export function measureRail({ R, routeColours, dataLines, stations, size }, opts = L) {
  const { w: cw, h: ch, dpr } = size;
  const out = [], traces = {}, pieces = {};
  for (const [route, hex] of Object.entries(routeColours)) {
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const mask = colourMask(R, rgb);
    const guides = dataLines.filter((d) => d.route === route);
    const per = guides.map((g) => ({ g, samples: traceGuide(mask, R.w, R.h, dpr, g.px, opts) }));
    const widths = per.flatMap((p) => p.samples.filter((s) => s.ink).map((s) => s.width));
    const mw = median(widths);
    pieces[route] = per;
    // Centreline: runs of ink samples of line width.
    const shapes = [], pts = [], onRuns = [];
    for (const { samples } of per) {
      for (const run of centreRuns(samples, mw, opts)) {
        // Arc length of the trace itself, from its own points.
        let s = 0;
        const path = run.map((q, k) => { if (k) s += hypot(q.x - run[k - 1].x, q.y - run[k - 1].y); return { x: q.x, y: q.y, s }; });
        pts.push(...path);
        if (s >= opts.minRun) { shapes.push(shapeOf(path, opts)); onRuns.push(path); }
      }
    }
    traces[route] = pts;
    const inkWidths = per.flatMap((p) => p.samples.filter((s) => s.ink && s.width <= opts.widthOutlier * mw).map((s) => s.width));
    const st = (stations ?? []).filter((s) => String(s.lines ?? '').split(/\s+/).includes(route));
    // Gaps: guide samples inside the screen with no ink, between two of the route's stations that are on screen.
    const gaps = [];
    for (const { samples } of per) {
      let k = 0;
      while (k < samples.length) {
        if (samples[k].ink || samples[k].off) { k++; continue; }
        let j = k;
        while (j < samples.length && !samples[j].ink && !samples[j].off) j++;
        const len = samples[j - 1].s - samples[k].s + 1;
        const a = samples[k], b = samples[j - 1], mx = (a.gx + b.gx) / 2, my = (a.gy + b.gy) / 2;
        // Both ends of the gap have ink next to them (k > 0 and j < n), and a station of the route lies on each side.
        const edgeA = k > 0 && !samples[k - 1].off, edgeB = j < samples.length && !samples[j].off;
        if (len >= opts.gapMin && edgeA && edgeB) {
          const sides = st.map((q) => [q.px[0] - mx, q.px[1] - my]);
          const between = sides.some((u, ui) => sides.some((v, vi) => vi > ui && u[0] * v[0] + u[1] * v[1] < 0));
          gaps.push({ at: [r1(mx), r1(my)], len: r1(len), betweenStations: between });
        }
        k = j;
      }
    }
    const data = dataShape(guides.map((g) => g.px), cw, ch, opts);
    out.push({
      route, color: hex, len: r1(pts.length ? pts.length : 0), onScreen: pts.length > 0 || widths.length > 0,
      width: widths.length ? { median: r2(median(inkWidths.length ? inkWidths : widths)), least: r2(Math.min(...(inkWidths.length ? inkWidths : widths))), most: r2(Math.max(...(inkWidths.length ? inkWidths : widths))) } : null,
      trace: poolShapes(shapes), data, gaps,
      // A thin copy of the centreline for the crops: every 4th point.
      centre: onRuns.map((run) => run.filter((_, k) => k % 4 === 0).map((q) => [r1(q.x), r1(q.y)])),
    });
  }
  return { rail: out, traces, pieces };
}

/**
 * The line ends on screen. For each terminal end of a route (from the build's geometry): where the ink stops, and its
 * distances to the end station's mark and to its badge; whether ground shows between ink and badge.
 *   ends     [{route, i, px, toward}] terminal ends of the build's pieces
 *   pieces   route -> [{g, samples}] from measureRail
 *   stations [{id, lines, px, end}] the build's station marks projected (all on screen or near)
 *   badges   [{route, id, cx, cy, r, box}] the end badges found on screen
 *   markBoxes id -> [x, y, w, h] the drawn mark of a station
 *   inkMask  Uint8Array (device px) of every thing a rider sees as the line or its marks: rail ink and icons
 */
export function measureEnds({ ends, pieces, stations, badges, markBoxes, inkMask, size }, opts = L) {
  const { w: cw, h: ch, dpr } = size, W = Math.round(cw * dpr), H = Math.round(ch * dpr);
  const out = [];
  for (const e of ends ?? []) {
    if (e.px[0] < 0 || e.px[0] > cw || e.px[1] < 0 || e.px[1] > ch) continue;
    const per = (pieces[e.route] ?? []).find((p) => p.g.i === e.i);
    if (!per) continue;
    // Ink end: the guide sample nearest the build's end that has ink, walking in from the end. Samples run from the
    // piece's first point; the end is the first or the last one, whichever is nearer.
    const samples = per.samples;
    if (!samples.length) continue;
    const first = samples[0], last = samples[samples.length - 1];
    const atStart = hypot(first.gx - e.px[0], first.gy - e.px[1]) <= hypot(last.gx - e.px[0], last.gy - e.px[1]);
    const order = atStart ? samples : samples.slice().reverse();
    // The ink ends where, walking in from the build's end, ink begins and stays for 3 px (a speck does not count).
    let ink = null;
    for (let k = 0; k < order.length; k++) {
      if (order[k].ink && order.slice(k, k + 3).every((q) => q.ink || q.off)) { ink = order[k]; break; }
    }
    // The end station: the nearest station of the route to the build's end.
    const st = (stations ?? []).filter((s) => String(s.lines ?? '').split(/\s+/).includes(e.route))
      .map((s) => ({ s, d: hypot(s.px[0] - e.px[0], s.px[1] - e.px[1]) })).sort((a, b) => a.d - b.d)[0];
    const sid = st && st.d < 30 ? st.s.id : null;
    const badge = sid == null ? null : badges.filter((b) => b.route === e.route && b.id === sid)
      .map((b) => ({ b, d: hypot(b.cx - e.px[0], b.cy - e.px[1]) })).sort((a, b) => a.d - b.d)[0]?.b ?? null;
    const row = { route: e.route, end: [r1(e.px[0]), r1(e.px[1])], station: sid, ink: ink ? [r1(ink.x ?? ink.gx), r1(ink.y ?? ink.gy)] : null, inkShort: null, toBadge: null, toMark: null, ground: null, badge: badge ? { at: [r1(badge.cx), r1(badge.cy)], r: r1(badge.r) } : null };
    if (ink) {
      const ix = ink.x ?? ink.gx, iy = ink.y ?? ink.gy;
      row.inkShort = r1(hypot(ix - e.px[0], iy - e.px[1]));
      const mb = sid != null ? markBoxes?.get?.(sid) ?? markBoxes?.[sid] : null;
      if (mb) { const dx = Math.max(mb[0] - ix, 0, ix - (mb[0] + mb[2])), dy = Math.max(mb[1] - iy, 0, iy - (mb[1] + mb[3])); row.toMark = r1(hypot(dx, dy)); }
      if (badge) {
        const dc = hypot(badge.cx - ix, badge.cy - iy), gap = Math.max(0, dc - badge.r);
        row.toBadge = r1(gap);
        // Ground between: probe the straight way from the ink's end to the badge's edge for pixels that show neither the
        // line, nor an icon, nor the badge.
        if (gap > 0.5) {
          const n = Math.max(2, Math.round(gap * dpr)), ux = (badge.cx - ix) / dc, uy = (badge.cy - iy) / dc;
          let bare = 0;
          for (let k = 1; k < n; k++) {
            const t = (gap * k) / n, x = Math.floor((ix + ux * t) * dpr), y = Math.floor((iy + uy * t) * dpr);
            if (!(x >= 0 && y >= 0 && x < W && y < H && inkMask[y * W + x])) bare++;
          }
          row.ground = r2(bare / (n - 1));
        } else row.ground = 0;
      }
    }
    out.push(row);
  }
  return out;
}

/** The union of everything a rider reads as line or mark: rail ink and icons, dilated a device px. */
export function inkUnion(R, I, w, h) {
  const a = litMask(R), b = litMask(I);
  const out = new Uint8Array(a.length);
  for (let i = 0; i < out.length; i++) out[i] = a[i] || b[i] ? 1 : 0;
  return out;
}

/**
 * Per station mark: the distance from its centre to the nearest centreline (traced ink) of any of its lines, and the mark's
 * radius (half its longer side). Marks are { box, lines, ... } in css px.
 */
export function markLineDistance(mark, traces, data) {
  const routes = String(mark.lines ?? '').split(/\s+/).filter(Boolean);
  if (!routes.length) return null;
  const cx = mark.box[0] + mark.box[2] / 2, cy = mark.box[1] + mark.box[3] / 2;
  let best = null;
  for (const r of routes) {
    const near = nearestPoint(traces[r] ?? [], cx, cy);
    if (near && (!best || near.d < best.d)) best = { d: near.d, route: r, from: 'ink' };
  }
  if (!best) {
    for (const r of routes) {
      for (const g of data.filter((q) => q.route === r)) {
        const near = nearestPoint(resample(g.px, 1), cx, cy);
        if (near && (!best || near.d < best.d)) best = { d: near.d, route: r, from: 'data' };
      }
    }
  }
  return best ? { d: r1(best.d), route: best.route, from: best.from, radius: r1(Math.max(mark.box[2], mark.box[3]) / 2) } : null;
}

/** The angle of a bus number from horizontal, 0 to 90 degrees (text is read upright, so a line's direction is folded). */
export function numberAngle(box, pts, fallback = null) {
  if (!pts?.length || pts.length < 2) return fallback;
  const cx = box[0] + box[2] / 2, cy = box[1] + box[3] / 2;
  let best = null;
  for (let k = 0; k + 1 < pts.length; k++) {
    const [ax, ay] = pts[k], [bx, by] = pts[k + 1];
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    if (!l2) continue;
    const t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / l2));
    const d = hypot(cx - (ax + t * dx), cy - (ay + t * dy));
    if (!best || d < best.d) best = { d, a: (Math.atan2(dy, dx) * 180) / Math.PI };
  }
  if (!best) return fallback;
  let a = Math.abs(best.a); if (a > 90) a = 180 - a;
  return r1(a);
}

/** Length (css px) of a polyline inside the screen, by its segments' midpoints. */
export function lengthOnScreen(px, w, h) {
  let len = 0;
  for (let k = 0; k + 1 < px.length; k++) {
    const mx = (px[k][0] + px[k + 1][0]) / 2, my = (px[k][1] + px[k + 1][1]) / 2;
    if (mx >= 0 && mx <= w && my >= 0 && my <= h) len += hypot(px[k + 1][0] - px[k][0], px[k + 1][1] - px[k][1]);
  }
  return len;
}

/** Per class: on-screen length of its lines, the numbers shown, and the length per number. */
export function numbersByClass(lines, numbers, w, h) {
  const by = {};
  for (const l of lines) { const k = l.cls; if (!k) continue; (by[k] ??= { len: 0, n: 0 }).len += lengthOnScreen(l.px, w, h); }
  for (const n of numbers) { if (!n.cls || !by[n.cls]) continue; by[n.cls].n++; }
  for (const v of Object.values(by)) { v.len = r1(v.len); v.perNumber = v.n ? r1(v.len / v.n) : null; }
  return by;
}

/** Where along a thin centreline (runs of points about 4 px apart) the path departs most from the mean of its neighbours: [x, y] or null. */
export function worstPoint(centre) {
  let best = null;
  for (const run of centre) for (let i = 2; i + 2 < run.length; i++) {
    const mx = (run[i - 2][0] + run[i + 2][0]) / 2, my = (run[i - 2][1] + run[i + 2][1]) / 2, d = hypot(run[i][0] - mx, run[i][1] - my);
    if (!best || d > best.d) best = { d, at: run[i] };
  }
  if (best) return best.at;
  const run = [...centre].sort((a, b) => b.length - a.length)[0];
  return run ? run[run.length >> 1] : null;
}
