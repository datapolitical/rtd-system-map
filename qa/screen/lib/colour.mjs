// qa/screen/lib/colour.mjs — the colour arithmetic the screen checks share.
//
// Parsing CSS colours, sRGB <-> linear <-> XYZ (D65) <-> Lab, CIEDE2000, WCAG
// contrast, alpha compositing, and colour-vision simulation. Pure functions on
// plain arrays; nothing here knows about the map.
//
// Colours are `[r, g, b]` in 0..255 (sRGB, gamma-encoded) unless named
// `linear` (0..1, linear light). `parse` returns `{ rgb, a }`.

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// ---- Parsing ----------------------------------------------------------------

const NAMED = { black: '#000000', white: '#ffffff', transparent: 'rgba(0,0,0,0)' };

function channel(text) {
  const t = String(text).trim();
  return t.endsWith('%') ? (parseFloat(t) / 100) * 255 : parseFloat(t);
}
function alphaOf(text) {
  if (text === undefined) return 1;
  const t = String(text).trim();
  return clamp(t.endsWith('%') ? parseFloat(t) / 100 : parseFloat(t), 0, 1);
}
function hslToRgb(h, s, l) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/** Parse a CSS colour: #rgb, #rgba, #rrggbb, #rrggbbaa, rgb(), rgba(), hsl(), hsla(), black, white. */
export function parse(input) {
  if (Array.isArray(input)) return { rgb: input.slice(0, 3), a: input[3] ?? 1 };
  let s = String(input).trim().toLowerCase();
  if (NAMED[s]) s = NAMED[s];
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
    if (h.length !== 6 && h.length !== 8) throw new Error(`parse: bad hex colour "${input}"`);
    const v = (i) => parseInt(h.slice(i, i + 2), 16);
    return { rgb: [v(0), v(2), v(4)], a: h.length === 8 ? v(6) / 255 : 1 };
  }
  m = /^(rgba?|hsla?)\(\s*([^)]*)\)$/.exec(s);
  if (!m) throw new Error(`parse: not a colour "${input}"`);
  const parts = m[2].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3 || parts.length > 4) throw new Error(`parse: bad colour "${input}"`);
  if (m[1].startsWith('rgb')) {
    return { rgb: parts.slice(0, 3).map((p) => clamp(channel(p), 0, 255)), a: alphaOf(parts[3]) };
  }
  const h = ((parseFloat(parts[0]) % 360) + 360) % 360;
  return { rgb: hslToRgb(h, clamp(parseFloat(parts[1]) / 100, 0, 1), clamp(parseFloat(parts[2]) / 100, 0, 1)), a: alphaOf(parts[3]) };
}

/** `#rrggbb` for an rgb array (alpha dropped). */
export function toHex(rgb) {
  return `#${rgb.map((c) => Math.round(clamp(c, 0, 255)).toString(16).padStart(2, '0')).join('')}`;
}

// ---- sRGB <-> linear <-> XYZ <-> Lab ---------------------------------------

export const toLinear = (rgb) => rgb.map((c) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});
export const fromLinear = (lin) => lin.map((v) => {
  const x = clamp(v, 0, 1);
  return 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
});

const M_RGB_XYZ = [
  [0.4124564, 0.3575761, 0.1804375],
  [0.2126729, 0.7151522, 0.0721750],
  [0.0193339, 0.1191920, 0.9503041],
];
const WHITE = [0.95047, 1, 1.08883]; // D65

const mul = (m, v) => m.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);

export const toXyz = (rgb) => mul(M_RGB_XYZ, toLinear(rgb));

const EPS = 216 / 24389;
const KAPPA = 24389 / 27;
/** CIE Lab (D65) of an sRGB colour. */
export function toLab(rgb) {
  const f = toXyz(rgb).map((v, i) => {
    const t = v / WHITE[i];
    return t > EPS ? Math.cbrt(t) : (KAPPA * t + 16) / 116;
  });
  return [116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])];
}

// ---- CIEDE2000 (Sharma, Wu and Dalal 2005) ----------------------------------

const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

/** CIEDE2000 between two Lab colours. */
export function deltaE2000(lab1, lab2) {
  const [L1, a1, b1] = lab1;
  const [L2, a2, b2] = lab2;
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cbar = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cbar ** 7 / (Cbar ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);
  const hue = (b, a) => (b === 0 && a === 0 ? 0 : (deg(Math.atan2(b, a)) + 360) % 360);
  const h1p = hue(b1, a1p);
  const h2p = hue(b2, a2p);
  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(rad(dhp / 2));
  const Lbp = (L1 + L2) / 2;
  const Cbp = (C1p + C2p) / 2;
  let hbp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) > 180) hbp += h1p + h2p < 360 ? 360 : -360;
    hbp /= 2;
  }
  const T = 1 - 0.17 * Math.cos(rad(hbp - 30)) + 0.24 * Math.cos(rad(2 * hbp)) + 0.32 * Math.cos(rad(3 * hbp + 6)) - 0.2 * Math.cos(rad(4 * hbp - 63));
  const dTheta = 30 * Math.exp(-(((hbp - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lbp - 50) ** 2) / Math.sqrt(20 + (Lbp - 50) ** 2);
  const Sc = 1 + 0.045 * Cbp;
  const Sh = 1 + 0.015 * Cbp * T;
  const Rt = -Math.sin(rad(2 * dTheta)) * Rc;
  return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh));
}

/** CIEDE2000 between two sRGB colours. */
export const deltaE = (rgb1, rgb2) => deltaE2000(toLab(rgb1), toLab(rgb2));

// ---- WCAG -------------------------------------------------------------------

/** WCAG 2 relative luminance of an sRGB colour. */
export function luminance(rgb) {
  const [r, g, b] = toLinear(rgb);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG 2 contrast ratio, 1..21. */
export function contrastRatio(rgb1, rgb2) {
  const [hi, lo] = [luminance(rgb1), luminance(rgb2)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

// ---- Alpha ------------------------------------------------------------------

/** `fg` over `ground` at opacity `alpha` (0..1), composited in sRGB as a browser does. */
export const composite = (fg, ground, alpha = 1) => fg.map((c, i) => alpha * c + (1 - alpha) * ground[i]);

// ---- Colour-vision simulation -----------------------------------------------

/** Machado, Oliveira and Fernandes (2009), severity 1.0, applied to linear RGB. */
export const SIMULATIONS = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritan: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

/** How an sRGB colour looks to someone with `kind` colour-vision deficiency ('protan' | 'deutan' | 'tritan'). */
export function simulate(rgb, kind) {
  const m = SIMULATIONS[kind];
  if (!m) throw new Error(`simulate: unknown kind "${kind}"`);
  return fromLinear(mul(m, toLinear(rgb)));
}
