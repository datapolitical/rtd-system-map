// The one vehicle marker, for Live and Go (markers-capsule). A horizontal capsule that never rotates, with the route's
// text in it (always level), and a separate small pointer that orbits it to the vehicle's bearing. Fill is the
// service's colour (rail's own colour, a bus's tier in the data's order); the text is white and its contrast is checked.
// Principle 2 (everything can be read): white text on a fill darkened until it reaches 4.5:1. Principle 1: the marker sits
// at the reported position and heading, always. Principle 6: one shape for every mode, so the map looks designed.

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const lin = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
export const luminance = (c) => { const [r, g, b] = hex(c).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** WCAG contrast ratio of two #rrggbb colours. */
export function contrast(a, b) { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }
export const WHITE_TEXT = 4.5;
/** `fill`, darkened toward black just far enough that white text on it reads at 4.5:1 or better. */
export function readableFill(fill, min = WHITE_TEXT) {
  let rgb = hex(fill), out = fill;
  for (let k = 0; k < 40 && contrast(out, '#ffffff') < min; k++) {
    rgb = rgb.map((v) => Math.round(v * 0.94));
    out = `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  }
  return out;
}

const SHADOW = 'rgba(0,0,0,0.38)';
/** The capsule: 36 x 20 px (a one-character route is nearly round), a thin outline (dark on the light map, light on the dark one)
 * and a slight shadow below, so vehicles stacked at one place read as separate marks. Drawn at 2x; stretches to its text. */
export function pillImage(fill, theme) {
  const canvas = document.createElement('canvas'); canvas.width = 88; canvas.height = 56;
  const ctx = canvas.getContext('2d'); ctx.scale(2, 2);
  ctx.beginPath(); ctx.arc(14, 14, 10, Math.PI / 2, -Math.PI / 2); ctx.arc(30, 14, 10, -Math.PI / 2, Math.PI / 2); ctx.closePath(); // two arcs (roundRect is missing from older Safari)
  ctx.shadowColor = SHADOW; ctx.shadowOffsetY = 3; ctx.shadowBlur = 3; // shadow units are image px
  ctx.fillStyle = fill; ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.lineJoin = 'round'; ctx.lineWidth = 1.25; ctx.strokeStyle = theme === 'dark' ? 'rgba(240,244,250,0.92)' : 'rgba(12,18,26,0.9)'; ctx.stroke();
  return ctx.getImageData(0, 0, 88, 56);
}
export const PILL_STRETCH = { pixelRatio: 2, stretchX: [[28, 60]], stretchY: [[26, 30]], content: [16, 12, 72, 44] };
/** The small round body used where a capsule would crowd (low zoom): same outline and shadow, fill and no text. */
export function dotImage(fill, theme, r = 4.5) {
  const box = 20, canvas = document.createElement('canvas'); canvas.width = canvas.height = box * 2;
  const ctx = canvas.getContext('2d'); ctx.scale(2, 2);
  ctx.beginPath(); ctx.arc(box / 2, box / 2, r, 0, Math.PI * 2);
  ctx.shadowColor = SHADOW; ctx.shadowOffsetY = 2; ctx.shadowBlur = 2;
  ctx.fillStyle = fill; ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.lineWidth = 1.25; ctx.strokeStyle = theme === 'dark' ? 'rgba(240,244,250,0.92)' : 'rgba(12,18,26,0.9)'; ctx.stroke();
  return ctx.getImageData(0, 0, box * 2, box * 2);
}
/** A white pointer with a dark outline, drawn about the image's centre; a layer's icon-offset slides it out past the body's edge
 * on the side the vehicle is heading, and rotates it with the vehicle's bearing. */
export function tipImage() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 40;
  const ctx = canvas.getContext('2d'); ctx.scale(2, 2);
  ctx.beginPath(); ctx.moveTo(10, 5.5); ctx.lineTo(4.5, 14); ctx.lineTo(15.5, 14); ctx.closePath();
  ctx.lineJoin = 'round'; ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(12,18,26,0.9)'; ctx.stroke(); ctx.fillStyle = '#ffffff'; ctx.fill();
  return ctx.getImageData(0, 0, 40, 40);
}
export const TIP_IMAGE = 'live-go-tip-white';
/** Text sizes (px) of a vehicle's route in its capsule on the live map. The route is the dominant element. */
export const LIVE_TEXT = { bus: 12, rail: 13 };
/** Round bodies at low zoom: radius in px and the pointer's offset in the pointer image's own units (scale `DOT_TIP`). */
export const DOT = { bus: 4.5, rail: 6 };
export const DOT_TIP = 0.6;
export const dotTipOffset = (r) => [0, -(r + 1 + 3) / DOT_TIP];

/** Gives each vehicle point what its capsule needs: the image (`pillOf(route)` -> name or null), the route's text, its size and the
 * pointer (`tipFor`). Only properties are added; a point's coordinates and bearing are never touched (Principle 1). */
export function decorateVehicles(data, pillOf, tipFor, sizes = LIVE_TEXT) {
  for (const f of data.features) {
    const p = f.properties, pill = pillOf(p.route), size = sizes[p.mode] ?? sizes.bus;
    if (!pill) { delete p.pill; continue; }
    Object.assign(p, { pill, text: String(p.route), size }, tipFor(String(p.route), p.bearing, size));
  }
  return data;
}
