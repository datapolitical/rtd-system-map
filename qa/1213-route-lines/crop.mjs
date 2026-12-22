// #1213: crop the centre of each capture (the place the view is centred on) and
// enlarge it, so the bus line's own ink can be judged by pixels.
// Run: node qa/1213-route-lines/crop.mjs
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const BOX = 300; // CSS px around the centre, kept at the capture's 2x scale
const SCALE = 2;
for (const round of ['before', 'after']) {
  for (const name of readdirSync(path.join(here, round)).filter((n) => n.endsWith('.png') && !n.includes('-crop'))) {
    const img = await loadImage(path.join(here, round, name));
    const box = BOX * 2;
    const sx = Math.round(img.width / 2 - box / 2), sy = Math.round(img.height / 2 - box / 2);
    const out = createCanvas(box * SCALE, box * SCALE);
    const ctx = out.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, sx, sy, box, box, 0, 0, box * SCALE, box * SCALE);
    const file = path.join(here, round, name.replace(/\.png$/, '-crop.png'));
    writeFileSync(file, out.toBuffer('image/png'));
    console.log(file);
  }
}
