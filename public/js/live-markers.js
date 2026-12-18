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

const SHADOW = 'rgba(0,0,0,0.26)';
const FONT = (size) => `800 ${size}px Overpass, system-ui, sans-serif`;
export const FONT_CHECK = FONT(12);
/** The route text a capsule carries: short names stay; a long one (FreeRide, MetroRide) becomes its capital letters (FR, MR; the
 * departures map's FMR), else its first four characters. Derived from the text, so a route RTD adds needs no change here. */
export function shortRoute(text) {
  const t = String(text);
  if (t.length <= 4) return t;
  const caps = t.match(/[A-Z]/g) ?? [];
  return caps.length >= 2 ? caps.join('') : t.slice(0, 4);
}
/** Text colour on a fill: white when it reads at 4.5:1, else the dark ink (a gold or light-blue line keeps its own colour). */
export function inkOn(fill) {
  if (contrast(fill, '#ffffff') >= WHITE_TEXT) return '#ffffff';
  return contrast(fill, '#0c121a') >= contrast(fill, '#ffffff') ? '#0c121a' : '#ffffff';
}
/** One capsule with its text drawn into it, so stacked vehicles hide each other's text like their bodies (a symbol layer draws all
 * icons before all text). The route text sets the width, with even padding; a one-character route is nearly round. A thin outline
 * (dark on the light map, light on the dark one) and a slight shadow below. Returns the pixels and the capsule's size in CSS px. */
export function capsuleImage(text, { fill, ink, theme, size, ring = null }, ratio = 2) {
  const probe = document.createElement('canvas').getContext('2d'); probe.font = FONT(size);
  // Principles 2 and 5: hug the route without reducing its type; keep equal room on both sides.
  const tw = probe.measureText(text).width, h = Math.round(size * 1.6), w = Math.max(h, Math.ceil(tw + h * 0.56)), m = 5;
  const canvas = document.createElement('canvas'); canvas.width = Math.round((w + 2 * m) * ratio); canvas.height = Math.round((h + 2 * m) * ratio);
  const ctx = canvas.getContext('2d'); ctx.scale(ratio, ratio);
  const r = h / 2, y = m + r;
  ctx.beginPath(); ctx.arc(m + r, y, r, Math.PI / 2, -Math.PI / 2); ctx.arc(m + w - r, y, r, -Math.PI / 2, Math.PI / 2); ctx.closePath(); // two arcs (roundRect is missing from older Safari)
  ctx.shadowColor = SHADOW; ctx.shadowOffsetY = 1.5 * ratio; ctx.shadowBlur = 2.5 * ratio; // shadow units are image px
  ctx.fillStyle = fill; ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.lineJoin = 'round'; ctx.lineWidth = ring ? 2.4 : 1.1; ctx.strokeStyle = ring ?? (theme === 'dark' ? 'rgba(240,244,250,0.92)' : 'rgba(12,18,26,0.85)'); ctx.stroke(); // a gold ring (Go, #535) replaces the usual ring: readable on light and dark, still a ring, not a fill
  ctx.font = FONT(size); ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, m + w / 2, y + size * 0.355);
  return { data: ctx.getImageData(0, 0, canvas.width, canvas.height), pixelRatio: ratio, hw: w / 2, hh: h / 2, tw, th: size };
}
/** A small service-colour body, with an attached nose when heading is known. The circle stays centred on the reported position.
 * Principles 2 and 5: a softer dark rim balances the field without fading the fill; one joined silhouette avoids detached white grit. */
export function dotImage(fill, r = 4.5, { theme = 'light', heading = false } = {}) {
  const box = 20, canvas = document.createElement('canvas'); canvas.width = canvas.height = box * 2;
  const ctx = canvas.getContext('2d'); ctx.scale(2, 2);
  const c = box / 2;
  ctx.beginPath();
  if (heading) {
    ctx.moveTo(c, c - r - 2.25);
    ctx.arc(c, c, r, -Math.PI / 4, Math.PI * 1.25);
    ctx.closePath();
  } else ctx.arc(c, c, r, 0, Math.PI * 2);
  if (theme !== 'dark' && !heading) { ctx.shadowColor = SHADOW; ctx.shadowOffsetY = 2; ctx.shadowBlur = 3; } // a rotating nose must not rotate a shadow
  ctx.fillStyle = fill; ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.lineJoin = 'round'; ctx.lineWidth = theme === 'dark' ? 1 : 1.5;
  ctx.strokeStyle = theme === 'dark' ? '#8995a5' : 'rgba(255,255,255,0.96)'; ctx.stroke();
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
export const LIVE_TEXT = { bus: 12, rail: 12 }; // Live: one pill size for bus and rail alike (#535). Go keeps its own near-trip tiers (go.js MARKER_TEXT).
/** Round bodies at low zoom: radius in px and the pointer's offset in the pointer image's own units (scale `DOT_TIP`). */
export const DOT = { bus: 4.5, rail: 6 };
export const DOT_TIP = 0.5;
export const dotTipOffset = (r) => [0, -(r + 3.2) / DOT_TIP];

/** Gives each vehicle point what its capsule needs: the image (`pillOf(route, text, size)` -> { name, hw, hh } or null), the route's text and
 * the pointer (`tipFor`, from the capsule's own measured size), and a draw order. Only properties are added; a point's coordinates and
 * bearing are never touched (Principle 1). */
export function decorateVehicles(data, pillOf, tipFor, sizes = LIVE_TEXT) {
  for (const f of data.features) {
    const p = f.properties, size = sizes[p.mode] ?? sizes.bus, text = shortRoute(p.route), made = pillOf(p.route, text, size);
    if (!made) { delete p.pill; delete p.dot; delete p.dotHeading; delete p.box; continue; }
    // `box` is what chooseTexts needs to tell a readable badge from one in a pile: the
    // capsule's half size and the text's own measured width and height.
    Object.assign(p, {
      pill: made.name, dot: made.dot, text, z: -f.geometry.coordinates[1],
      box: [made.hw, made.hh, made.tw ?? text.length * size * 0.64, made.th ?? size],
    }, tipFor(text, p.bearing, size, [made.hw, made.hh])); // further south draws over: a pile reads like a stack
    if (made.dotHeading && p.headingKnown !== false && Number.isFinite(p.bearing)) p.dotHeading = made.dotHeading;
    else delete p.dotHeading;
  }
  return data;
}

const meets = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/** Which capsules in a pile keep their route text. Every vehicle keeps its body and its
 * reported point; only the text inside a capsule may drop (Principle 1: nothing a rider acts
 * on moves; #418/#422: text yields, marks do not). Taken in draw order, topmost first, a
 * capsule keeps its text when the text box meets no capsule body drawn over it and no text
 * already kept; the rest draw the same capsule without text. `items` are
 * { x, y, hw, hh, tw, th, order, id }; returns the indexes that keep text. */
export function chooseTexts(items) {
  const textBox = (it) => [it.x - it.tw / 2 - 1, it.y - it.th * 0.55, it.x + it.tw / 2 + 1, it.y + it.th * 0.45];
  const bodyBox = (it) => [it.x - it.hw, it.y - it.hh, it.x + it.hw, it.y + it.hh];
  const order = items.map((_, i) => i).sort((a, b) => (items[b].order - items[a].order) || String(items[a].id ?? '').localeCompare(String(items[b].id ?? '')));
  const bodies = [], texts = [], keep = new Set();
  for (const i of order) {
    const it = items[i], box = textBox(it);
    if (!bodies.some((b) => meets(box, b)) && !texts.some((t) => meets(box, t))) { keep.add(i); texts.push(box); }
    bodies.push(bodyBox(it));
  }
  return keep;
}
