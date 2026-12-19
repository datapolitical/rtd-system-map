// #948: measure rendered label contrast from the fresh before/after phone captures.
// For each label and theme: the box is a tight rectangle around the rendered words;
// the background is the dominant colour inside the box; glyph pixels are the colours
// along the blend from that background to the label's ink (antialiased edges included).
// The reported ratio is the WCAG contrast of the strongest rendered glyph colour
// against the background (glyph core), and mean glyph contrast is shown as a check.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng } from '../screen/pixels.mjs';
import { contrastRatio } from '../screen/lib/colour.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TARGET = 4.5;
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const INKS = {
  before: {
    light: { place: '#8b8f98', street: '#8a8d95', bus: '#73777f', hall: '#8b8f98' },
    dark: { place: '#5f6b82', street: '#5c6780', bus: '#7b869b', hall: '#5f6b82' },
  },
  after: {
    light: { place: '#4a4f59', street: '#4a4f59', bus: '#444953', hall: '#333842' },
    dark: { place: '#a0abc0', street: '#a0abc0', bus: '#aab6cf', hall: '#c5cfe0' },
  },
};
// Tight text boxes (device pixels in the 1170x1992 captures). The same camera and
// label layout in before and after puts each label in the same box.
const LABELS = [
  { name: 'LAKEWOOD', type: 'place word (town)', view: 'regional', ink: 'place', box: [130, 1108, 352, 1140] },
  { name: 'WHEAT RIDGE', type: 'place word (town)', view: 'z10', ink: 'place', box: [178, 842, 317, 908] },
  { name: 'Auraria', type: 'place word (neighborhood)', view: 'auraria', ink: 'place', box: [856, 615, 1052, 643] },
  { name: 'West Colfax', type: 'place word (neighborhood)', view: 'west-colfax', ink: 'place', box: [390, 1010, 554, 1074] },
  { name: 'West Colfax (z13)', type: 'place word (neighborhood)', view: 'villa-park', ink: 'place', box: [380, 1100, 540, 1175] },
  { name: 'Villa Park', type: 'place word (neighborhood)', view: 'villa-park', ink: 'place', box: [388, 1485, 505, 1560] },
  { name: 'Yale Ave', type: 'bus street name', view: 'yale', ink: 'bus', box: [536, 988, 636, 1010] },
  { name: 'Umatilla St', type: 'street name', view: 'auraria', ink: 'street', box: [548, 1524, 570, 1632] },
  { name: 'W Colfax Ave', type: 'bus street name', view: 'west-colfax', ink: 'bus', box: [650, 925, 840, 955] },
  { name: 'BUS CONCOURSE', type: 'hall label', view: 'hall', ink: 'hall', box: [470, 880, 705, 1115] },
];

function modeColour(img, box) {
  const [x0, y0, x1, y1] = box;
  const counts = new Map();
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = (y * img.w + x) * 4;
    const key = `${img.data[i]},${img.data[i + 1]},${img.data[i + 2]}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const [key, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return { rgb: key.split(',').map(Number), count };
}

function measure(img, box, inkHex) {
  const [x0, y0, x1, y1] = box;
  const bg = modeColour(img, box);
  const ink = hexRgb(inkHex);
  const dir = ink.map((v, i) => v - bg.rgb[i]);
  const len2 = dir.reduce((s, v) => s + v * v, 0);
  let best = null, n = 0, sum = [0, 0, 0];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = (y * img.w + x) * 4;
    const p = [img.data[i], img.data[i + 1], img.data[i + 2]];
    const q = p.map((v, j) => v - bg.rgb[j]);
    const alpha = q.reduce((s, v, j) => s + v * dir[j], 0) / len2;
    if (alpha < 0.2 || alpha > 1.1) continue;
    const proj = bg.rgb.map((v, j) => v + alpha * dir[j]);
    const residual = Math.hypot(...p.map((v, j) => v - proj[j]));
    if (residual > 4) continue;
    n++;
    sum = sum.map((v, j) => v + p[j]);
    const ratio = contrastRatio(p, bg.rgb);
    if (!best || ratio > best.ratio) best = { ratio, rgb: p, x, y, alpha: +alpha.toFixed(3), residual: +residual.toFixed(2) };
  }
  const mean = sum.map((v) => Math.round(v / Math.max(1, n)));
  return {
    background: bg.rgb,
    backgroundShare: +(bg.count / ((x1 - x0 + 1) * (y1 - y0 + 1))).toFixed(3),
    glyphPixels: n,
    coreRgb: best?.rgb, coreContrast: best ? +best.ratio.toFixed(2) : null,
    meanGlyphRgb: mean, meanGlyphContrast: +(n ? contrastRatio(mean, bg.rgb) : 0).toFixed(2),
  };
}

const out = [];
for (const phase of ['before', 'after']) {
  for (const theme of ['light', 'dark']) {
    for (const label of LABELS) {
      const file = path.join(HERE, phase, `${label.view}-${theme}.png`);
      const img = await decodePng(readFileSync(file));
      const inkHex = INKS[phase][theme][label.ink];
      const m = measure(img, label.box, inkHex);
      out.push({ phase, theme, label: label.name, type: label.type, view: label.view, ink: inkHex, target: TARGET, ...m });
    }
  }
}
await writeFileSync(path.join(HERE, 'measurements.json'), JSON.stringify(out, null, 2) + '\n');
console.log('label | type | theme | before core | after core | target | pass');
for (const label of LABELS) {
  for (const theme of ['light', 'dark']) {
    const get = (phase) => out.find((r) => r.phase === phase && r.theme === theme && r.label === label.name);
    const b = get('before'), a = get('after');
    const pass = a.coreContrast >= TARGET ? 'PASS' : 'FAIL';
    console.log(`${label.name} | ${label.type} | ${theme} | ${b.coreContrast} | ${a.coreContrast} | ${TARGET} | ${pass}`);
  }
}
