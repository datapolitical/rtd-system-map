// Crop and upscale named regions from the committed views for reading detail.
// Usage: node qa/scorecard-1219/crop.mjs <in.png> <x> <y> <w> <h> <scale> <out.png>
import { loadImage, createCanvas } from '@napi-rs/canvas';
import { readFile, writeFile } from 'node:fs/promises';

const [src, x, y, w, h, scale, out] = process.argv.slice(2);
const img = await loadImage(await readFile(src));
const s = Number(scale);
const canvas = createCanvas(Math.round(Number(w) * s), Math.round(Number(h) * s));
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = true;
ctx.imageSmoothingQuality = 'high';
ctx.drawImage(img, Number(x), Number(y), Number(w), Number(h), 0, 0, canvas.width, canvas.height);
await writeFile(out, canvas.toBuffer('image/png'));
console.log(`${out} (${canvas.width}x${canvas.height})`);
