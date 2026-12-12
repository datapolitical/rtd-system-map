// clutter and clutter-jump: how crowded a view is, and how sharply that changes at a hand-over between drawings.
//
// Measure: subband entropy after Rosenholtz, Li and Nakano (2007), "Measuring visual clutter", Journal of Vision 7(2):17. The picture is
// taken to CIE Lab; each channel is split into wavelet subbands (here a three-level Haar transform, three orientations per level, nine
// subbands per channel: the paper used a steerable pyramid, so the numbers are of the same kind but not the paper's); the coefficients of
// each subband are binned (width `bin`, one just-noticeable difference of the channel) and the entropy of the bin counts taken; a
// channel's number is the mean over its subbands; the picture's number is luminance 0.84 + each chroma channel 0.08 (the weights are
// from memory of the paper's coder, not checked against its text: the paper was not opened in this job). Units are bits.
// Higher is more cluttered. A blank picture is 0.
//
// The sources give no pass mark for a map (RCLUT05, T15, HTC16; survey section 5 lists none). HTC16 says image measures depend on the
// image's resolution, so every view is taken at one fixed size (the phone's css px, 402 x 654; `boxDown` brings a 3x capture to it).
// Both kinds are notes.
import { make } from '../detect/common.mjs';
import { mean, r3, sd } from './lib.mjs';

export const CLUTTER = { levels: 3, bin: [2.0, 4.0, 4.0], weight: [0.84, 0.08, 0.08] }; // bins in Lab units: a JND is about 2 in L, a few in a and b

/** An RGBA image reduced by an integer factor, each output pixel the mean of its block. */
export function boxDown(img, f) {
  if (f === 1) return img;
  const w = Math.floor(img.w / f), h = Math.floor(img.h / f), data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = [0, 0, 0];
    for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) { const i = ((y * f + dy) * img.w + x * f + dx) * 4; s[0] += img.data[i]; s[1] += img.data[i + 1]; s[2] += img.data[i + 2]; }
    const o = (y * w + x) * 4;
    data[o] = s[0] / (f * f); data[o + 1] = s[1] / (f * f); data[o + 2] = s[2] / (f * f); data[o + 3] = 255;
  }
  return { w, h, data };
}

const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
/** sRGB bytes -> [L, a, b] arrays (D65). */
export function toLab(img) {
  const n = img.w * img.h, L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = lin(img.data[i * 4]), g = lin(img.data[i * 4 + 1]), b = lin(img.data[i * 4 + 2]);
    const X = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047, Y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b, Z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
    const fx = f(X), fy = f(Y), fz = f(Z);
    L[i] = 116 * fy - 16; A[i] = 500 * (fx - fy); B[i] = 200 * (fy - fz);
  }
  return [L, A, B];
}

/** One Haar step: returns the half-size approximation and the three detail subbands. */
function haar(src, w, h) {
  const w2 = w >> 1, h2 = h >> 1, ll = new Float32Array(w2 * h2), lh = new Float32Array(w2 * h2), hl = new Float32Array(w2 * h2), hh = new Float32Array(w2 * h2);
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
    const a = src[2 * y * w + 2 * x], b = src[2 * y * w + 2 * x + 1], c = src[(2 * y + 1) * w + 2 * x], d = src[(2 * y + 1) * w + 2 * x + 1], o = y * w2 + x;
    ll[o] = (a + b + c + d) / 4; lh[o] = (a + b - c - d) / 4; hl[o] = (a - b + c - d) / 4; hh[o] = (a - b - c + d) / 4;
  }
  return { ll, lh, hl, hh, w: w2, h: h2 };
}
/** Shannon entropy (bits) of coefficients binned at `bin`. */
export function entropy(values, bin) {
  const counts = new Map();
  for (let i = 0; i < values.length; i++) { const k = Math.round(values[i] / bin); counts.set(k, (counts.get(k) ?? 0) + 1); }
  let h = 0;
  for (const c of counts.values()) { const p = c / values.length; h -= p * Math.log2(p); }
  return h;
}
/** The clutter number of a picture (RGBA { w, h, data }). */
export function clutterOf(img, opts = CLUTTER) {
  const chans = toLab(img);
  let total = 0;
  chans.forEach((ch, ci) => {
    let cur = ch, w = img.w, h = img.h;
    const hs = [];
    for (let l = 0; l < opts.levels; l++) {
      const s = haar(cur, w, h);
      for (const sub of [s.lh, s.hl, s.hh]) hs.push(entropy(sub, opts.bin[ci]));
      cur = s.ll; w = s.w; h = s.h;
    }
    total += opts.weight[ci] * mean(hs);
  });
  return r3(total);
}

/** The spread of the clutter numbers of each drawing across the views of a set of records: { drawing: { n, mean, sd } }. */
export function spreadByDrawing(records) {
  const by = new Map();
  for (const r of records) if (r.phone?.clutter != null && r.phone.role === 'view') (by.get(String(r.drawing)) ?? by.set(String(r.drawing), []).get(String(r.drawing))).push(r.phone.clutter);
  return Object.fromEntries([...by].map(([d, v]) => [d, { n: v.length, mean: r3(mean(v)), sd: r3(sd(v)) }]));
}

/** clutter: a view far from its drawing's usual number (2 sd above: crowded; 2 sd below: empty). A note: no source gives a pass mark. */
export function clutter(records, config) {
  const sp = spreadByDrawing(records), out = [];
  for (const r of records) {
    if (r.phone?.clutter == null || r.phone.role !== 'view') continue;
    const s = sp[String(r.drawing)];
    if (!s || s.n < 6 || !(s.sd > 0)) continue;
    const z = (r.phone.clutter - s.mean) / s.sd;
    if (Math.abs(z) < 2) continue;
    out.push(make(rec(r), config, { kind: 'clutter', rule: 'RCLUT05 subband entropy', level: z > 0 ? 'crowded' : 'empty', target: `view:${r.id}`, severity: 'note',
      text: `This view's clutter (subband entropy ${r.phone.clutter} bits) is ${Math.abs(r3(z))} spreads ${z > 0 ? 'above' : 'below'} the drawing's mean of ${s.mean} (spread ${s.sd}).`,
      measure: { clutter: r.phone.clutter, z: r3(z), mean: s.mean, sd: s.sd }, threshold: { z: 2 } }));
  }
  return out;
}
const rec = (r) => r;

/** clutter-jump: across a hand-over (0.05 below and above a drawing's start, same place) the number changes by more than the drawing's spread. */
export function clutterJump(records, config) {
  const sp = spreadByDrawing(records), out = [];
  for (const r of records) {
    const j = r.phone?.jump;
    if (!j) continue;
    const s = sp[String(j.to.drawing)];
    if (!s) continue;
    const d = j.to.clutter - j.from.clutter;
    if (Math.abs(d) <= s.sd) continue;
    out.push(make(r, config, { kind: 'clutter-jump', rule: 'DTD16 clutter across scales', level: d > 0 ? 'denser' : 'sparser', target: `d${j.to.drawing}@${j.place}`, severity: 'note',
      text: `At the hand-over to drawing ${j.to.drawing} (zoom ${j.from.zoom} to ${j.to.zoom}) the clutter goes from ${j.from.clutter} to ${j.to.clutter} bits (${d > 0 ? '+' : ''}${r3(d)}), more than that drawing's spread of ${s.sd}.`,
      measure: { from: j.from.clutter, to: j.to.clutter, delta: r3(d), spread: s.sd }, threshold: { spread: s.sd } }));
  }
  return out;
}
