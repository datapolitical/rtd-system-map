// Pixels -> numbers. Reads what capture wrote (PNGs + capture.json), writes record.json, then
// deletes A, B, C and I unless keep. No browser.
import { readFile, writeFile, rm } from 'node:fs/promises';
import { createCanvas } from '@napi-rs/canvas';
import { inkUnion, markLineDistance, measureEnds, measureRail, numberAngle, numbersByClass } from './lines.mjs';
import { decodePng, difference, colourMask, strength, deviates, litMask, dilate, ring, components, lumAt, contrast, median, count, luminance } from './pixels.mjs';

// The existing rail-agreement definition: ignore the antialiased edge and
// recognize the route's ink within the renderer's channel variation.
const RAIL_CORE = 3;
const RAIL_COLOUR_TOLERANCE = 30;

export const T = {
  lostWeight: 1.5, // a lost letter costs half as much again as its pixels: the reader has to guess it from the rest
  letterHit: 0.12, // share of a letter's pixels painted over that loses the whole letter
  cutSlack: 4,    // css px a build box may run past the screen edge before the name counts as cut
  deviate: 40,    // channel difference between A and the label's own colour that counts as painted over
  diff: 8,        // channel difference that counts as "a pixel changed" between A and B
  faint: 3,       // WCAG ratio below which a landed glyph pixel is faint (LB-11)
  gap: 10,        // device px: glyph pieces closer than this (x2) belong to one label
  halo: 9,        // device px a text halo can reach from its glyph
  strayMin: 8,    // device px of unexplained A/B difference that counts as stray ink
  minGlyph: 12,   // device px below which a label is too small to judge (unstable)
  reach: 40,      // css px a feature without a build box may sit from its label and still be it
  hiddenContrast: 3, // WCAG ratio below which a glyph pixel under a control no longer reads (same bar as `faint`)
  coverSamples: 300, // covered pixels sampled per label to say what covers it
  coverNear: 6,   // css px a line may sit from a covered pixel and be what covers it (a bus line is 4 to 8 px wide)
  haloNear: 3,    // device px: another label's glyph this close to a pixel counts as covering it (its halo)
  merge: 0.5,     // share of an unmatched name's build box that must sit on a label's box for the two to be one piece
  attach: 8,      // css px a feature may sit outside a component's box and still be it
};

const r1 = (v) => Math.round(v * 10) / 10, r3 = (v) => Math.round(v * 1000) / 1000;
const area = (b) => Math.max(0, b[2]) * Math.max(0, b[3]);
function overlap(a, b) {
  const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]), h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
  return w > 0 && h > 0 ? w * h : 0;
}
const toCss = (box, dpr) => [r1(box[0] / dpr), r1(box[1] / dpr), r1((box[2] - box[0] + 1) / dpr), r1((box[3] - box[1] + 1) / dpr)];

/** The build box of a name, projected: [x, y, w, h] in css px, or null. */
function builtBox(f) {
  const bx = f.props?.bx;
  if (!bx) return null;
  const [x0, y0, x1, y1] = String(bx).split(',').map(Number);
  return [f.anchor[0] + x0, f.anchor[1] + y0, x1 - x0, y1 - y0];
}
function candidates(f) {
  const out = [f.anchor, ...(f.pts ?? [])];
  const px = f.props?.px;
  if (px) { const [dx, dy] = String(px).split(',').map(Number); out.push([f.anchor[0] + dx, f.anchor[1] + dy]); }
  return out;
}
const inside = (p, box, pad) => p[0] >= box[0] - pad && p[0] <= box[0] + box[2] + pad && p[1] >= box[1] - pad && p[1] <= box[1] + box[3] + pad;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function boxDistance(p, b) {
  const dx = Math.max(b[0] - p[0], 0, p[0] - (b[0] + b[2])), dy = Math.max(b[1] - p[1], 0, p[1] - (b[1] + b[3]));
  return Math.hypot(dx, dy);
}

/** Pick the feature a component belongs to: same class, and its build box or anchor on the component. */
export function attach(box, cls, features, taken, reach = T.reach) {
  let best = null, bestScore = Infinity;
  for (const f of features) {
    if (f.cls !== cls) continue;
    const built = builtBox(f);
    let score;
    if (built) {
      const o = overlap(built, box);
      if (o / Math.min(area(built), area(box)) >= 0.25) score = 1 - o / Math.min(area(built), area(box));
    }
    if (score === undefined) {
      // No build box, or the name is drawn away from it (a moved name): the nearest unclaimed feature of the class
      // whose anchor or point sits on the piece. A feature with a build box that missed ranks after one that hit.
      const d = Math.min(...candidates(f).map((p) => boxDistance(p, box)));
      if (d > reach || (taken.has(f) && d > T.attach)) continue;
      score = 2 + d / 100 + (taken.has(f) ? 1 : 0) + (built ? 1 : 0);
    }
    if (score < bestScore) { best = f; bestScore = score; }
  }
  if (best) taken.add(best);
  return best;
}

/** Per-label numbers from the pixels of one glyph mask (local window). */
export function glyphNumbers(A, D, mask, comp, id, win, extra = null) {
  const { w } = A;
  const [x0, y0, x1, y1] = win;
  const lw = x1 - x0 + 1, lh = y1 - y0 + 1;
  const G = new Uint8Array(lw * lh);
  let px = 0, covered = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * w + x;
    if (mask[i] && comp[i] === id) { G[(y - y0) * lw + (x - x0)] = 1; px++; if (!D[i]) covered++; }
  }
  if (!px) return { px: 0, covered: 1, faint: 0, ink: 0 };
  // A letter with a line across it is lost whole, not by the pixels the line happens to hit: a letter
  // (one connected piece of glyph) counts as covered when T.letterHit of its pixels are painted over.
  const letters = components(G, lw, lh), hit = new Int32Array(letters.items.length + 1);
  for (let k = 0; k < G.length; k++) if (G[k] && !D[(y0 + ((k / lw) | 0)) * w + x0 + (k % lw)]) hit[letters.labels[k]]++;
  let lost = 0;
  for (const it of letters.items) if (hit[it.id] / it.count >= T.letterHit) lost += it.count;
  const R = ring(G, lw, lh, 1, 3);
  const lums = [];
  for (let k = 0; k < R.length; k++) if (R[k]) lums.push(lumAt(A, (y0 + ((k / lw) | 0)) * w + x0 + (k % lw)));
  const around = median(lums);
  let landed = 0, faint = 0;
  for (let k = 0; k < G.length; k++) {
    if (!G[k]) continue;
    const i = (y0 + ((k / lw) | 0)) * w + x0 + (k % lw);
    if (!D[i]) continue;
    landed++;
    if (!Number.isNaN(around) && contrast(lumAt(A, i), around) < T.faint) faint++;
  }
  const cov = Math.min(1, (T.lostWeight * lost) / px), fnt = landed ? faint / landed : 0;
  const out = { px, covered: r3(cov), coveredPx: r3(covered / px), faint: r3(fnt), ink: r3((1 - cov) * (1 - fnt)) };
  if (extra) {
    out.hidden = hiddenShare(A, extra.rider, extra.t2, extra.ctrl, G, win, px);
    out.coveredPixels = [];
    for (let k = 0; k < G.length; k++) if (G[k]) { const i = (y0 + ((k / lw) | 0)) * w + x0 + (k % lw); if (!D[i]) out.coveredPixels.push(i); }
  }
  return out;
}

/**
 * The share of a label's text (landed glyph pixels) that a control hides or dims: a glyph pixel
 * inside a control whose rider pixel no longer reads against the control's own ground
 * (T.hiddenContrast). `ctrl` are the controls' boxes in device px; only pixels inside one can
 * change, and the ground is the median of the ring pixels that lie inside a control.
 *
 * A label the rider's picture does not draw at all is not hidden by a control (#1152): the page
 * may have held it off on purpose (its name state), or placement may have dropped it. `t2` is the
 * no-text pass: a glyph pixel outside every control that differs from it is drawn, so a label with
 * none of those is absent and scores 0, where the old A-vs-B test scored it 0 too but a label drawn
 * only under a control could never be told apart from a held one.
 */
export function hiddenShare(A, rider, t2, ctrl, G, win, px) {
  if (!rider || !ctrl.length) return 0;
  const { w } = A;
  const [x0, y0, x1] = win, lw = x1 - x0 + 1, lh = G.length / lw;
  const inCtrl = (x, y) => ctrl.some((c) => x >= c[0] && x < c[2] && y >= c[1] && y < c[3]);
  // Drawn in the rider's picture: outside every control, a glyph pixel the no-text pass (t2)
  // does not have, and either A does not have it either (the page held the label between the
  // rider's picture and A) or the rider's pixel is A's own (the label is in both); under a
  // control, a pixel A has and the rider's control changed (the label was drawn and is
  // covered). A pixel where only another label paints over a held one differs from both t2
  // and A, and does not make this label drawn.
  const chanDiff = (a, b, i) => { const j = i * 4; return Math.max(Math.abs(a.data[j] - b.data[j]), Math.abs(a.data[j + 1] - b.data[j + 1]), Math.abs(a.data[j + 2] - b.data[j + 2])); };
  let drawn = false;
  for (let k = 0; k < G.length && !drawn; k++) {
    if (!G[k]) continue;
    const x = x0 + (k % lw), y = y0 + ((k / lw) | 0), i = y * w + x;
    if (!t2) continue;
    const rT2 = chanDiff(rider, t2, i) > T.diff, aT2 = chanDiff(A, t2, i) > T.diff, rA = chanDiff(rider, A, i) > T.diff;
    if (inCtrl(x, y) ? aT2 && rA : rT2 && (!aT2 || !rA)) drawn = true;
  }
  if (!drawn) return 0;
  const R = ring(G, lw, lh, 1, 3), lums = [];
  for (let k = 0; k < R.length; k++) if (R[k]) { const x = x0 + (k % lw), y = y0 + ((k / lw) | 0); if (inCtrl(x, y)) lums.push(lumAt(rider, y * w + x)); }
  if (!lums.length) return 0;
  const aroundR = median(lums);
  let hid = 0;
  for (let k = 0; k < G.length; k++) {
    if (!G[k]) continue;
    const x = x0 + (k % lw), y = y0 + ((k / lw) | 0), i = y * w + x;
    if (!inCtrl(x, y)) continue;
    if (contrast(lumAt(rider, i), aroundR) < T.hiddenContrast) hid++;
  }
  return r3(hid / px);
}

/** Edges a label is cut by: its glyphs touch the screen edge, or its build box runs past it. */
function cutEdges(gbox, f, size) {
  const { w, h, dpr } = size, seen = new Set();
  if (gbox[0] <= 1) seen.add('left');
  if (gbox[2] >= w * dpr - 2) seen.add('right');
  if (gbox[1] <= 1) seen.add('top');
  if (gbox[3] >= h * dpr - 2) seen.add('bottom');
  const built = f && builtBox(f);
  if (built) {
    if (built[0] < -T.cutSlack) seen.add('left');
    if (built[0] + built[2] > w + T.cutSlack) seen.add('right');
    if (built[1] < -T.cutSlack) seen.add('top');
    if (built[1] + built[3] > h + T.cutSlack) seen.add('bottom');
  }
  return seen.size ? [...seen].join(',') : null;
}

/**
 * What covers the pixels of a label that were painted over: another label's glyph (or its halo), or the
 * nearest drawn line within T.coverNear css px, named by the kind its layer says; else something the record
 * has no geometry for. Returns shares of the sampled pixels.
 */
export function coveredBy(covered, self, owner, w, h, dpr, lines) {
  if (!covered.length) return null;
  const step = Math.max(1, Math.floor(covered.length / T.coverSamples)), res = { label: 0, bus: 0, street: 0, rail: 0, other: 0 };
  let n = 0;
  const segs = [];
  for (const l of lines ?? []) {
    const kind = /rail/.test(l.layer ?? l.cls ?? '') ? 'rail' : /street/.test(l.layer ?? l.cls ?? '') ? 'street' : 'bus';
    for (let k = 0; k + 1 < l.px.length; k++) segs.push([l.px[k], l.px[k + 1], kind]);
  }
  for (let k = 0; k < covered.length; k += step) {
    const i = covered[k], x = i % w, y = (i / w) | 0;
    n++;
    let other = false;
    for (let dy = -T.haloNear; dy <= T.haloNear && !other; dy++) for (let dx = -T.haloNear; dx <= T.haloNear; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const o = owner[ny * w + nx];
      if (o >= 0 && o !== self) { other = true; break; }
    }
    if (other) { res.label++; continue; }
    const px = x / dpr, py = y / dpr;
    let best = Infinity, kind = null;
    for (const [a, b, kd] of segs) {
      const d = segDist(px, py, a, b);
      if (d < best) { best = d; kind = kd; }
    }
    if (best <= T.coverNear) res[kind]++; else res.other++;
  }
  for (const k of Object.keys(res)) res[k] = r3(res[k] / n);
  return res;
}
function segDist(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / l2)) : 0;
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}

/**
 * A control's text as the rider's picture shows it: its ground (median colour of the box), its ink (the mean
 * of the few per cent of pixels furthest in lightness from the ground), the WCAG ratio of the two, and the
 * map behind it (median of the same box in the map alone) with the ratio against that.
 */
export function controlText(t, rider, A, dpr) {
  const x0 = Math.max(0, Math.round(t.box[0] * dpr)), y0 = Math.max(0, Math.round(t.box[1] * dpr));
  const x1 = Math.min(rider.w, Math.round((t.box[0] + t.box[2]) * dpr)), y1 = Math.min(rider.h, Math.round((t.box[1] + t.box[3]) * dpr));
  const px = [], behind = [[], [], []], ground = [[], [], []];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const j = (y * rider.w + x) * 4;
    px.push([rider.data[j], rider.data[j + 1], rider.data[j + 2]]);
    for (let c = 0; c < 3; c++) { ground[c].push(rider.data[j + c]); behind[c].push(A.data[j + c]); }
  }
  if (px.length < 12) return { ...t, ratio: null };
  const med = (a) => median(a);
  const bg = ground.map(med), map = behind.map(med), lb = luminance(...bg);
  const dist = px.map((p) => Math.abs(luminance(...p) - lb));
  const order = dist.map((d, i) => [d, i]).sort((a, b) => b[0] - a[0]).slice(0, Math.max(3, Math.round(px.length * 0.03)));
  const fg = [0, 1, 2].map((c) => Math.round(order.reduce((s, [, i]) => s + px[i][c], 0) / order.length));
  const rg = (v) => v.map((x) => Math.round(x));
  return { ...t, fg, bg: rg(bg), map: rg(map), ratio: r3(contrast(luminance(...fg), lb)), ratioMap: r3(contrast(luminance(...fg), luminance(...map))) };
}

export async function measureView(dir, { keep = false } = {}) {
  const cap = JSON.parse(await readFile(`${dir}/capture.json`, 'utf8'));
  const [A, B, T_, C, K, I, R, rider] = await Promise.all(['A', 'B', 'T2', 'C', 'K', 'I', 'R', 'rider'].map((n) => readFile(`${dir}/${n}.png`).then(decodePng)));
  const { w, h } = A, dpr = cap.size.dpr;
  const ctrl = cap.controls.map((c) => [c.box[0] * dpr, c.box[1] * dpr, (c.box[0] + c.box[2]) * dpr, (c.box[1] + c.box[3]) * dpr]);
  const owner = new Int32Array(w * h).fill(-1), pixels = [];
  // The map alone, kept as a JPEG for the crops (collect puts it beside the rider's picture).
  { const cv = createCanvas(w, h), cx = cv.getContext('2d'); cx.putImageData(new (await import('@napi-rs/canvas')).ImageData(new Uint8ClampedArray(A.data.buffer, A.data.byteOffset, A.data.length), w, h), 0, 0); await writeFile(`${dir}/map.jpg`, cv.toBuffer('image/jpeg', 82)); }
  const D = difference(A, B, T.diff);
  const lit = litMask(C), litI = litMask(I);
  const labels = [], taken = new Set();
  const names = cap.labels;
  const stationMarks = cap.marks.filter((m) => m.cls === 'station' && m.props?.id != null);
  let n = 0;
  for (const [cls, info] of Object.entries(cap.classes)) {
    const mask = colourMask(C, info.colour);
    const dev = deviates(A, T_, K, mask, strength(C, info.colour), T.deviate);
    const landed = mask.map((v, i) => (v && !dev[i] ? 1 : 0));
    const { labels: comp, items } = components(dilate(mask, w, h, T.gap), w, h);
    for (const item of items) {
      // The glyph pixels (not the dilation) inside this piece.
      const win = [Math.max(0, item.box[0] - 2), Math.max(0, item.box[1] - 2), Math.min(w - 1, item.box[2] + 2), Math.min(h - 1, item.box[3] + 2)];
      const g = glyphNumbers(A, landed, mask, comp, item.id, win, { rider, ctrl, t2: T_ });
      if (g.px < 3) continue;
      // Tight glyph box from the glyph pixels.
      let bx0 = w, by0 = h, bx1 = -1, by1 = -1;
      for (let y = win[1]; y <= win[3]; y++) for (let x = win[0]; x <= win[2]; x++) {
        const i = y * w + x;
        if (mask[i] && comp[i] === item.id) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
      }
      const gbox = [bx0, by0, bx1, by1], box = toCss(gbox, dpr);
      const f = attach(box, cls, names, taken, cap.plant?.reach ?? T.reach);
      const p = f?.props ?? {};
      const under = cap.controls.map((c) => ({ sel: c.sel, share: r3(overlap(box, c.box) / area(box)) })).filter((u) => u.share > 0);
      const lab = {
        ...(cls === 'bus-number' || cls === 'bus-stack' ? { busCls: p.cls ?? null, angle: cls === 'bus-number' ? numberAngle(box, f?.pts) : null, propAngle: p.angle ?? null } : {}),
        key: `${cls}|${f?.text ?? '?'}|${Math.round(box[0])},${Math.round(box[1])}`, cls, layer: f?.layer ?? null,
        text: f?.text ?? null, id: p.id ?? p.stationId ?? null, nid: p.nid ?? null,
        ...(p.lines != null ? { lines: p.lines } : {}), ...(p.route != null ? { routes: p.route } : {}),
        minor: p.minor ?? null, end: p.end ?? null, hub: p.hub ?? null,
        anchor: f?.anchor ?? null, box, px: g.px, ink: g.ink, covered: g.covered, coveredPx: g.coveredPx, faint: g.faint,
        hidden: g.hidden, under, cut: cutEdges(gbox, f, cap.size), mark: null, stable: g.px >= T.minGlyph, _gbox: gbox,
      };
      // Keep this label's glyph pixels (for overlaps) and the pixels painted over (for what covers it).
      const own = [];
      for (let y = win[1]; y <= win[3]; y++) for (let x = win[0]; x <= win[2]; x++) { const i = y * w + x; if (mask[i] && comp[i] === item.id) { own.push(i); owner[i] = labels.length; } }
      pixels.push({ own, covered: g.coveredPixels ?? [] });
      if (p.shape === 'name' && p.id != null) {
        const own = stationMarks.find((m) => m.props.id === p.id);
        const others = stationMarks.filter((m) => m.props.id !== p.id);
        if (own) {
          let other = null;
          for (const m of others) { const d = boxDistance(m.anchor, box); if (!other || d < other.d) other = { id: m.props.id, d: r1(d) }; }
          lab.mark = { id: p.id, d: r1(boxDistance(own.anchor, box)), other };
        }
      }
      labels.push(lab);
      n++;
    }
  }
  // Which other labels' text meets this one's (glyph pixels within a device px), and what is painted over it.
  const near8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
  labels.forEach((lab, a) => {
    const hits = new Map();
    for (const i of pixels[a].own) {
      const x = i % w, y = (i / w) | 0, seen = new Set();
      for (const [dx, dy] of near8) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const o = owner[ny * w + nx];
        if (o >= 0 && o !== a && !seen.has(o)) { seen.add(o); hits.set(o, (hits.get(o) ?? 0) + 1); }
      }
    }
    lab.overlaps = [...hits].map(([o, n]) => ({ key: labels[o].key, text: labels[o].text, share: r3(Math.min(1, n / lab.px)) })).filter((x) => x.share >= 0.01).sort((p, q) => q.share - p.share);
    lab.coveredBy = coveredBy(pixels[a].covered, a, owner, w, h, dpr, cap.lines);
  });
  // Names the page lists that no piece took: the same piece merged with a neighbour of its class when their boxes meet.
  for (const f of names) {
    if (taken.has(f)) continue;
    const bb = builtBox(f);
    if (!bb) continue;
    const host = labels.find((l) => l.cls === f.cls && l.text !== f.text && overlap(l.box, bb) / area(bb) >= T.merge);
    if (host) { (host.merged ??= []).push(f.text); (host.mergedGap ??= []).push(r1(Math.hypot(Math.max(host.box[0] - (bb[0] + bb[2]), bb[0] - (host.box[0] + host.box[2]), 0), Math.max(host.box[1] - (bb[1] + bb[3]), bb[1] - (host.box[1] + host.box[3]), 0)))); }
  }
  // Stray ink: A differs from B where neither a text glyph (with its halo) nor an icon explains it.
  const explained = dilate(lit, w, h, T.halo), explainedI = dilate(litI, w, h, 3);
  const stray = new Uint8Array(D.length);
  for (let i = 0; i < D.length; i++) if (D[i] && !explained[i] && !explainedI[i]) stray[i] = 1;
  const strays = components(dilate(stray, w, h, 2), w, h).items.filter((s) => s.count >= T.strayMin).map((s) => toCss(s.box, dpr));
  for (const lab of labels) {
    const near = [lab.box[0] - 10, lab.box[1] - 10, lab.box[2] + 20, lab.box[3] + 20];
    if (strays.some((s) => overlap(s, near) > 0)) lab.stable = false;
    delete lab._gbox;
  }
  // Marks (icons): how much of each shows.
  const marks = [];
  // The mark's body, not its halo: the halo is the ground's colour (dark in the dark theme, light in the light one), lit in I and never different from the ground in A,
  // so the pixels of the icon within 3 device px (the halo's width) of its edge are left out.
  const litMark = erodeBy(litI, w, h, 3);
  const iComp = components(dilate(litMark, w, h, 2), w, h);
  for (const item of iComp.items) {
    const box = toCss(item.box, dpr);
    let cov = 0, px = 0;
    for (let y = item.box[1]; y <= item.box[3]; y++) for (let x = item.box[0]; x <= item.box[2]; x++) { const i = y * w + x; if (litMark[i]) { px++; if (!D[i]) cov++; } }
    if (px < 6) continue;
    const pad = cap.plant?.shift ? cap.plant.reach : 6; // a planted mark moved off its anchor is still its own
    // A held mark (a pointing name's arrow, #579) is drawn at its anchor plus its `px` offset,
    // not at its anchor: candidates() already carries that point for labels; use it here too,
    // or no pointer mark is ever recognised and label-far's leader check can never fire (#685).
    const nearD = (m) => Math.min(...candidates(m).map((p) => boxDistance(p, box)));
    const near = cap.marks.filter((m) => candidates(m).some((p) => inside(p, box, pad))).sort((a, b) => nearD(a) - nearD(b))[0] ?? cap.labels.find((m) => m.cls === 'letter-chip' && candidates(m).some((q) => inside(q, box, 6)));
    marks.push({ key: `${near?.layer ?? 'icon'}|${Math.round(box[0])},${Math.round(box[1])}`, cls: near?.cls ?? null, id: near?.props?.id ?? null, lines: near?.props?.lines ?? null, box, ink: r3(1 - cov / px) });
  }
  // Rail lines (the R pass), their ends, and the marks' distance to their lines.
  const rail = measureRail({ R, routeColours: cap.routeColours ?? {}, dataLines: cap.dataLines ?? [], stations: cap.stations ?? [], size: cap.size });
  for (const m of marks) if (m.cls === 'station' && m.lines) { const ld = markLineDistance(m, rail.traces, cap.dataLines ?? []); if (ld) m.line = ld; }
  const badges = [];
  for (const lab of labels) {
    if (!/^letter/.test(lab.cls) || !lab.routes) continue;
    const cx = lab.box[0] + lab.box[2] / 2, cy = lab.box[1] + lab.box[3] / 2;
    const disc = marks.find((m) => m.cls === 'letter-chip' && cx >= m.box[0] && cx <= m.box[0] + m.box[2] && cy >= m.box[1] && cy <= m.box[1] + m.box[3]);
    const b = disc?.box ?? lab.box;
    badges.push({ route: String(lab.routes), id: lab.id, cx: r1(b[0] + b[2] / 2), cy: r1(b[1] + b[3] / 2), r: r1(Math.max(b[2], b[3]) / 2), box: b });
  }
  const markBoxes = new Map(marks.filter((m) => m.cls === 'station' && m.id != null).map((m) => [m.id, m.box]));
  const ends = measureEnds({ ends: cap.ends ?? [], pieces: rail.pieces, stations: cap.stations ?? [], badges, markBoxes, inkMask: inkUnion(R, I, w, h), size: cap.size });
  // Bus numbers: per class, the length of line on screen and the numbers shown (only in a drawing that sets them).
  const busLines = cap.lines.filter((l) => /^bus-\d/.test(l.layer)).map((l) => ({ cls: l.cls, px: l.px }));
  const numbers = { available: Boolean(cap.classes['bus-number']), byClass: cap.classes['bus-number'] ? numbersByClass(busLines, labels.filter((l) => l.cls === 'bus-number' || l.cls === 'bus-stack').map((l) => ({ cls: l.busCls })), cap.size.w, cap.size.h) : {} };
  // The R pass against the plain picture: where R shows a route's ink (eroded), A shows that route's colour; and the share
  // of A's pixels of a route's exact colour that R shows.
  const agree = railAgreement(A, R, cap.routeColours ?? {});
  const record = {
    version: 1, id: cap.id, set: cap.set, why: cap.why, theme: cap.theme, viewport: cap.viewport, size: cap.size,
    camera: cap.camera, ...(cap.picked ? { picked: cap.picked } : {}), ...(cap.plant ? { plant: cap.plant } : {}), drawing: cap.drawingSheet ?? cap.drawingOnScreen ?? cap.drawing, env: cap.env, seconds: cap.seconds,
    rail: rail.rail, ends, badges, numbers, railAgree: agree,
    controls: cap.controls.map((c) => ({ ...c, texts: (c.texts ?? []).map((t) => controlText(t, rider, A, dpr)) })), labels, marks,
    lines: cap.lines.map((l, i) => ({ key: `${l.layer}|${i}`, cls: l.cls ?? l.layer, routes: l.route, color: l.color, width: null, px: l.px })),
    unmatchedFeatures: cap.labels.filter((f) => !taken.has(f)).map((f) => ({ layer: f.layer, text: f.text, anchor: f.anchor })),
    strays, summary: { labels: labels.length, unstable: labels.filter((l) => !l.stable).length, strays: strays.length },
  };
  await writeFile(`${dir}/record.json`, JSON.stringify(record));
  if (!keep) await Promise.all(['A', 'B', 'T', 'T2', 'C', 'K', 'I', 'R'].map((n) => rm(`${dir}/${n}.png`, { force: true })));
  return record;
}

/**
 * R against the plain picture A. `inR`: of R's ink pixels (three device px in from the edge), the share where A shows one colour,
 * the route's own as drawn (the median of A over the route's core, within 30 on every channel: the page lightens dark route colours
 * in the dark theme, so the colour in the data is not the colour on screen); anything else there is something drawn over the line or
 * another line on top. `inA`: of A's pixels of that median colour (within 6), the share R also shows. Both near 1 mean the pass drew
 * the same lines.
 */
export function railAgreement(A, R, routeColours) {
  const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  let rIn = 0, rAgree = 0, aIn = 0, aAlsoR = 0;
  const { w, h } = A, lit = litMask(R);
  for (const flat of Object.values(routeColours)) {
    const core = erodeBy(colourMask(R, hexRgb(flat)), w, h, RAIL_CORE), idx = [];
    for (let i = 0; i < core.length; i++) if (core[i]) idx.push(i);
    if (idx.length < 20) continue;
    const med = [0, 1, 2].map((c) => median(idx.map((i) => A.data[i * 4 + c])));
    const near = (i, tol) => Math.max(Math.abs(A.data[i * 4] - med[0]), Math.abs(A.data[i * 4 + 1] - med[1]), Math.abs(A.data[i * 4 + 2] - med[2])) <= tol;
    for (const i of idx) { rIn++; if (near(i, RAIL_COLOUR_TOLERANCE)) rAgree++; }
    for (let i = 0; i < core.length; i++) if (near(i, 6)) { aIn++; if (lit[i]) aAlsoR++; }
  }
  return { inR: rIn ? r3(rAgree / rIn) : null, inA: aIn ? r3(aAlsoR / aIn) : null, n: [rIn, aIn] };
}

/** Rail cores visible with text transparent (T), but obscured when text is drawn (A).
 * A bounding-box intersection alone cannot establish that a line was hidden: its
 * antialiased edge can touch a word's halo while its core stays plainly visible.
 * Uses the same core and colour tolerance as railAgreement. The style supplies
 * each route's ink; T confirms it was visible before text. Station marks or a
 * long label therefore cannot become the route's colour reference.
 */
export function railTextOcclusion(A, T, R, routeColours, routeInks) {
  const { w, h } = R;
  if ([A, T].some((img) => img.w !== w || img.h !== h)) throw new Error('rail visibility images differ in size');
  const mask = new Uint8Array(w * h), routes = [];
  const near = (img, i, rgb) => rgb.every((v, c) => Math.abs(img.data[i * 4 + c] - v) <= RAIL_COLOUR_TOLERANCE);
  for (const [route, flat] of Object.entries(routeColours)) {
    const rgb = [1, 3, 5].map((i) => parseInt(flat.slice(i, i + 2), 16));
    const core = erodeBy(colourMask(R, rgb), w, h, RAIL_CORE), idx = [];
    for (let i = 0; i < core.length; i++) if (core[i]) idx.push(i);
    if (!idx.length) continue;
    const colour = routeInks[route];
    if (!/^#[0-9a-f]{6}$/i.test(colour ?? '')) throw new Error(`missing rail ink for ${route}`);
    const ink = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
    let visible = 0, obscured = 0;
    for (const i of idx) if (near(T, i, ink)) {
      visible++;
      if (!near(A, i, ink)) { mask[i] = 1; obscured++; }
    }
    routes.push({ route, ink, visible, obscured });
  }
  return { mask, w, h, routes };
}
function erodeBy(mask, w, h, n) { let m = mask; for (let k = 0; k < n; k++) m = erode(m, w, h); return m; }
function erode(mask, w, h) {
  const out = new Uint8Array(mask.length);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (mask[i] && mask[i - 1] && mask[i + 1] && mask[i - w] && mask[i + w]) out[i] = 1;
  }
  return out;
}
