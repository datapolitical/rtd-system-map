// Small shared helpers of the phone checks: boxes, the device's size of a millimetre, a seeded pick. Pure.
import { CONFIG } from '../config.mjs';

/** css px in one millimetre on the assumed device (ppi is device pixels per inch, dpr device pixels per css px). */
export const pxPerMm = (device = CONFIG.phone.device) => (device.ppi / device.dpr) / 25.4;
export const mmOf = (px, device = CONFIG.phone.device) => px / pxPerMm(device);

export const r1 = (v) => Math.round(v * 10) / 10;
export const r2 = (v) => Math.round(v * 100) / 100;
export const r3 = (v) => Math.round(v * 1000) / 1000;

/** Gap between two boxes [x, y, w, h]: 0 when they touch or overlap. */
export function boxGap(a, b) {
  const dx = Math.max(0, b[0] - (a[0] + a[2]), a[0] - (b[0] + b[2]));
  const dy = Math.max(0, b[1] - (a[1] + a[3]), a[1] - (b[1] + b[3]));
  return Math.hypot(dx, dy);
}
/** Distance from a point to a box (0 inside). */
export const pointBoxGap = (x, y, b) => Math.hypot(Math.max(0, b[0] - x, x - (b[0] + b[2])), Math.max(0, b[1] - y, y - (b[1] + b[3])));
export const centre = (b) => [b[0] + b[2] / 2, b[1] + b[3] / 2];
export const overlapArea = (a, b) => Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));

export function mean(a) { return a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN; }
export function sd(a) { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)); }
