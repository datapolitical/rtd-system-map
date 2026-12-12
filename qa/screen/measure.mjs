// Pixels -> numbers. Reads what capture wrote (PNGs + capture.json), writes record.json, then
// deletes A, B, C and I unless keep. No browser.
import { readFile, writeFile, rm } from 'node:fs/promises';
import { decodePng, difference, colourMask, strength, deviates, litMask, dilate, ring, components, lumAt, contrast, median, count } from './pixels.mjs';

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
export function attach(box, cls, features, taken) {
  let best = null, bestScore = Infinity;
  for (const f of features) {
    if (f.cls !== cls) continue;
    const built = builtBox(f);
    let score;
    if (built) {
      const o = overlap(built, box);
      if (o / Math.min(area(built), area(box)) < 0.25) continue;
      score = 1 - o / Math.min(area(built), area(box));
    } else {
      const d = Math.min(...candidates(f).map((p) => boxDistance(p, box)));
      // A label with no build box may sit off its anchor (variable placement): nearest unclaimed feature wins.
      if (d > T.reach || (taken.has(f) && d > T.attach)) continue;
      score = 1 + d / 100 + (taken.has(f) ? 1 : 0);
    }
    if (score < bestScore) { best = f; bestScore = score; }
  }
  if (best) taken.add(best);
  return best;
}

/** Per-label numbers from the pixels of one glyph mask (local window). */
export function glyphNumbers(A, D, mask, comp, id, win) {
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
  return { px, covered: r3(cov), coveredPx: r3(covered / px), faint: r3(fnt), ink: r3((1 - cov) * (1 - fnt)) };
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

export async function measureView(dir, { keep = false } = {}) {
  const cap = JSON.parse(await readFile(`${dir}/capture.json`, 'utf8'));
  const [A, B, T_, C, K, I] = await Promise.all(['A', 'B', 'T', 'C', 'K', 'I'].map((n) => readFile(`${dir}/${n}.png`).then(decodePng)));
  const { w, h } = A, dpr = cap.size.dpr;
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
      const g = glyphNumbers(A, landed, mask, comp, item.id, win);
      if (g.px < 3) continue;
      // Tight glyph box from the glyph pixels.
      let bx0 = w, by0 = h, bx1 = -1, by1 = -1;
      for (let y = win[1]; y <= win[3]; y++) for (let x = win[0]; x <= win[2]; x++) {
        const i = y * w + x;
        if (mask[i] && comp[i] === item.id) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
      }
      const gbox = [bx0, by0, bx1, by1], box = toCss(gbox, dpr);
      const f = attach(box, cls, names, taken);
      const p = f?.props ?? {};
      const under = cap.controls.map((c) => ({ sel: c.sel, share: r3(overlap(box, c.box) / area(box)) })).filter((u) => u.share > 0);
      const lab = {
        key: `${cls}|${f?.text ?? '?'}|${Math.round(box[0])},${Math.round(box[1])}`, cls, layer: f?.layer ?? null,
        text: f?.text ?? null, id: p.id ?? p.stationId ?? null, nid: p.nid ?? null,
        ...(p.lines != null ? { lines: p.lines } : {}), ...(p.route != null ? { routes: p.route } : {}),
        minor: p.minor ?? null, end: p.end ?? null, hub: p.hub ?? null,
        anchor: f?.anchor ?? null, box, px: g.px, ink: g.ink, covered: g.covered, coveredPx: g.coveredPx, faint: g.faint,
        under, cut: cutEdges(gbox, f, cap.size), mark: null, stable: g.px >= T.minGlyph, _gbox: gbox,
      };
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
  const iComp = components(dilate(litI, w, h, 2), w, h);
  for (const item of iComp.items) {
    const box = toCss(item.box, dpr);
    let cov = 0, px = 0;
    for (let y = item.box[1]; y <= item.box[3]; y++) for (let x = item.box[0]; x <= item.box[2]; x++) { const i = y * w + x; if (litI[i]) { px++; if (!D[i]) cov++; } }
    if (px < 6) continue;
    const near = cap.marks.find((m) => inside(m.anchor, box, 6)) ?? cap.labels.find((m) => m.cls === 'letter-chip' && candidates(m).some((q) => inside(q, box, 6)));
    marks.push({ key: `${near?.layer ?? 'icon'}|${Math.round(box[0])},${Math.round(box[1])}`, cls: near?.cls ?? null, id: near?.props?.id ?? null, lines: near?.props?.lines ?? null, box, ink: r3(1 - cov / px) });
  }
  const record = {
    version: 1, id: cap.id, set: cap.set, why: cap.why, theme: cap.theme, viewport: cap.viewport, size: cap.size,
    camera: cap.camera, drawing: cap.drawingOnScreen ?? cap.drawing, env: cap.env, seconds: cap.seconds,
    controls: cap.controls, labels, marks,
    lines: cap.lines.map((l, i) => ({ key: `${l.layer}|${i}`, cls: l.cls ?? l.layer, routes: l.route, color: l.color, width: null, px: l.px })),
    unmatchedFeatures: cap.labels.filter((f) => !taken.has(f)).map((f) => ({ layer: f.layer, text: f.text, anchor: f.anchor })),
    strays, summary: { labels: labels.length, unstable: labels.filter((l) => !l.stable).length, strays: strays.length },
  };
  await writeFile(`${dir}/record.json`, JSON.stringify(record));
  if (!keep) await Promise.all(['A', 'B', 'T', 'C', 'K', 'I'].map((n) => rm(`${dir}/${n}.png`, { force: true })));
  return record;
}
