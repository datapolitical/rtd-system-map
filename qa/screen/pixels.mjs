// Pixels -> masks and numbers. Pure functions over { w, h, data } (RGBA bytes) and
// Uint8Array masks (1 = in). Only decodePng touches a library (@napi-rs/canvas).
import { createCanvas, loadImage } from '@napi-rs/canvas';

export async function decodePng(buffer) {
  const image = await loadImage(buffer);
  const canvas = createCanvas(image.width, image.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const { data } = ctx.getImageData(0, 0, image.width, image.height);
  return { w: image.width, h: image.height, data: new Uint8Array(data.buffer, data.byteOffset, data.length) };
}

export const makeImage = (w, h, fill = [0, 0, 0, 255]) => {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set(fill, i * 4);
  return { w, h, data };
};
export const setPx = (img, x, y, rgb) => img.data.set([rgb[0], rgb[1], rgb[2], 255], (y * img.w + x) * 4);

/** 1 where the largest channel difference between two images is above `tol`. */
export function difference(a, b, tol = 8) {
  if (a.w !== b.w || a.h !== b.h) throw new Error('images differ in size');
  const out = new Uint8Array(a.w * a.h);
  for (let i = 0; i < out.length; i++) {
    const j = i * 4;
    const d = Math.max(Math.abs(a.data[j] - b.data[j]), Math.abs(a.data[j + 1] - b.data[j + 1]), Math.abs(a.data[j + 2] - b.data[j + 2]));
    if (d > tol) out[i] = 1;
  }
  return out;
}

/**
 * Pixels whose colour is `color` seen at 50% to 100% strength over black: the same direction
 * (within `hue`) and brightness at least half. Edge pixels of a glyph fall below half and are
 * left out, so the mask is the glyph core.
 */
export function colourMask(img, color, { hue = 0.12, min = 0.55 } = {}) {
  const out = new Uint8Array(img.w * img.h);
  const norm = Math.hypot(...color);
  const u = color.map((v) => v / norm);
  for (let i = 0; i < out.length; i++) {
    const r = img.data[i * 4], g = img.data[i * 4 + 1], b = img.data[i * 4 + 2];
    const m = Math.hypot(r, g, b);
    if (m < norm * min || m > norm * 1.1) continue;
    const d = Math.hypot(r / m - u[0], g / m - u[1], b / m - u[2]);
    if (d <= hue) out[i] = 1;
  }
  return out;
}

/** Pixels brighter than `min` in any channel (anything painted on black). */
export function litMask(img, min = 24) {
  const out = new Uint8Array(img.w * img.h);
  for (let i = 0; i < out.length; i++) {
    if (img.data[i * 4] > min || img.data[i * 4 + 1] > min || img.data[i * 4 + 2] > min) out[i] = 1;
  }
  return out;
}

/** Chebyshev (square) dilation by r pixels, done as two passes. */
export function dilate(mask, w, h, r) {
  if (r <= 0) return mask.slice();
  const tmp = new Uint8Array(mask.length), out = new Uint8Array(mask.length);
  for (let y = 0; y < h; y++) {
    let last = -1e9;
    // run-length sweep: distance to the nearest set pixel on each side
    const row = y * w;
    const near = new Int32Array(w).fill(1e9);
    for (let x = 0; x < w; x++) { if (mask[row + x]) last = x; near[x] = x - last; }
    last = 1e9;
    for (let x = w - 1; x >= 0; x--) { if (mask[row + x]) last = x; near[x] = Math.min(near[x], last - x); tmp[row + x] = near[x] <= r ? 1 : 0; }
  }
  for (let x = 0; x < w; x++) {
    const near = new Int32Array(h).fill(1e9);
    let last = -1e9;
    for (let y = 0; y < h; y++) { if (tmp[y * w + x]) last = y; near[y] = y - last; }
    last = 1e9;
    for (let y = h - 1; y >= 0; y--) { if (tmp[y * w + x]) last = y; near[y] = Math.min(near[y], last - y); out[y * w + x] = near[y] <= r ? 1 : 0; }
  }
  return out;
}

/** Pixels within `outer` of the mask but not within `inner` of it (inner 0 = not in the mask). */
export function ring(mask, w, h, inner, outer) {
  const big = dilate(mask, w, h, outer), small = inner > 0 ? dilate(mask, w, h, inner) : mask;
  const out = new Uint8Array(mask.length);
  for (let i = 0; i < out.length; i++) out[i] = big[i] && !small[i] ? 1 : 0;
  return out;
}

export const and = (a, b) => a.map((v, i) => (v && b[i] ? 1 : 0));
export const count = (m) => { let n = 0; for (let i = 0; i < m.length; i++) n += m[i]; return n; };

/**
 * 8-connected components. Returns { labels: Int32Array (0 = none, 1.. = component),
 * items: [{ id, count, box: [x0, y0, x1, y1] }] } (box inclusive).
 */
export function components(mask, w, h) {
  const labels = new Int32Array(mask.length), items = [];
  const stack = [];
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || labels[s]) continue;
    const id = items.length + 1;
    let n = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
    labels[s] = id; stack.push(s);
    while (stack.length) {
      const p = stack.pop(), x = p % w, y = (p / w) | 0;
      n++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (mask[q] && !labels[q]) { labels[q] = id; stack.push(q); }
      }
    }
    items.push({ id, count: n, box: [x0, y0, x1, y1] });
  }
  return { labels, items };
}

/** WCAG relative luminance of an sRGB colour (0-255 channels). */
export function luminance(r, g, b) {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
/** WCAG contrast ratio of two luminances (1 to 21). */
export const contrast = (l1, l2) => (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);

export const lumAt = (img, i) => luminance(img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]);

/** Median of an array of numbers (NaN if empty). */
export function median(values) {
  if (!values.length) return NaN;
  const s = Float64Array.from(values).sort();
  return s[s.length >> 1];
}

/** Bounding box [x0,y0,x1,y1] (inclusive) of the set pixels, or null. */
export function maskBox(mask, w) {
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const x = i % w, y = (i / w) | 0;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : [x0, y0, x1, y1];
}

/** Per pixel, how strongly `color` shows in an image on black (0 to about 1). */
export function strength(img, color) {
  const norm = Math.hypot(...color), out = new Float32Array(img.w * img.h);
  for (let i = 0; i < out.length; i++) out[i] = Math.hypot(img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]) / norm;
  return out;
}

/**
 * Glyph pixels (mask) where the text is not what a rider reads: A does not show the label's own
 * colour over the ground, or A is no different from the ground. `ground` is the map with this
 * label's text hidden (icons kept), `K` the label alone on black in its own colours, `s` the glyph's
 * strength (coverage) in the flat-colour picture: expected = K + (1 - s) * ground, the ink
 * composited over what is behind it. A pixel that differs from that is painted over; a pixel that
 * equals the ground (within `eq`) has no text on it a rider can tell apart, whatever painted it:
 * a dark line over dark text is as lost as a white one.
 */
export function deviates(A, ground, K, mask, s, tol = 40, eq = 12) {
  const out = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const j = i * 4, k = Math.min(1, s[i]);
    let d = 0, same = 0;
    for (let c = 0; c < 3; c++) {
      d = Math.max(d, Math.abs(A.data[j + c] - (K.data[j + c] + (1 - k) * ground.data[j + c])));
      same = Math.max(same, Math.abs(A.data[j + c] - ground.data[j + c]));
    }
    if (d > tol || same <= eq) out[i] = 1;
  }
  return out;
}
