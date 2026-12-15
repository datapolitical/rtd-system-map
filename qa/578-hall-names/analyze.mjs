// #578 hall names: measure each after/before pair by pixels.
// The after shot is the page as built; the before shot is the same page with the
// hall-label layers hidden (below zoom 14 nothing else changed, so the pair differs
// only by what the hall name does). For each pair: pixels only the hall name added
// and pixels it took from something else, their boxes, and how far they stand from
// the hall (the camera is centred on it). Writes a crop around the hall of both.
// Usage: node qa/578-hall-names/analyze.mjs <dir>
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { difference, components, count, maskBox } from '../screen/pixels.mjs';

const dir = process.argv[2] ?? 'qa/578-hall-names';
const files = readdirSync(dir).filter((f) => /^(before|after)-.*\.png$/.test(f));
const views = new Map();
for (const f of files) {
  const m = f.match(/^(before|after)-(.*)\.png$/);
  const key = m[2];
  views.set(key, { ...(views.get(key) ?? {}), [m[1]]: f });
}
const CENTRE = [390, 844]; // device px of the hall: the 390x844 view at dpr 2, camera centred on it
const rows = [];
for (const [key, { before, after }] of [...views].sort()) {
  if (!before || !after) continue;
  const A = await loadImage(path.join(dir, after));
  const B = await loadImage(path.join(dir, before));
  if (A.width !== B.width || A.height !== B.height) { console.log(`${key}: sizes differ, skipped`); continue; }
  const w = A.width, h = A.height;
  const data = (img) => { const c = createCanvas(w, h); const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, w, h); return { w, h, data: d.data }; };
  const a = data(A), b = data(B);
  const diff = difference(a, b, 10);
  const added = diff.map((v, i) => (v && a.data[i * 4] + a.data[i * 4 + 1] + a.data[i * 4 + 2] > b.data[i * 4] + b.data[i * 4 + 1] + b.data[i * 4 + 2] ? 1 : 0));
  const removed = diff.map((v, i) => (v && !added[i] ? 1 : 0));
  const box = (m) => { const bx = maskBox(m, w); return bx ? bx.map((v) => Math.round(v / 2)) : null; }; // CSS px
  const at = (bx) => bx ? Math.round(Math.hypot(bx[0] + (bx[2] - bx[0]) / 2 - CENTRE[0] / 2, bx[1] + (bx[3] - bx[1]) / 2 - CENTRE[1] / 2)) : null;
  const clusters = components(added, w, h).length;
  const row = { key, added: count(added), removed: count(removed), addedCss: box(added), removedCss: box(removed), addedFromHall: at(box(added)), removedFromHall: at(box(removed)), glyphClusters: clusters };
  rows.push(row);
  console.log(JSON.stringify(row));
  // A crop 360x300 CSS px around the hall (device px doubled), from after then before.
  const cw = 720, ch = 600;
  const x0 = Math.max(0, Math.min(w - cw, CENTRE[0] - cw / 2)), y0 = Math.max(0, Math.min(h - ch, CENTRE[1] - ch / 2));
  for (const [tag, img] of [['after', A], ['before', B]]) {
    const c = createCanvas(cw, ch);
    const g = c.getContext('2d');
    g.drawImage(img, x0, y0, cw, ch, 0, 0, cw, ch);
    writeFileSync(path.join(dir, `crop-${tag}-${key}.png`), c.toBuffer('image/png'));
  }
}
writeFileSync(path.join(dir, 'pixels.json'), JSON.stringify(rows, null, 2));
