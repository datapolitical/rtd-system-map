// Build the before/now side-by-side pictures the report names.
// usage: node qa/resurfaced-1218/compose.mjs manifest.json
// Each manifest row: { out, height?, panels: [{ file, caption }] }
import { readFile, writeFile } from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const manifest = JSON.parse(await readFile(process.argv[2] ?? new URL('./pairs.json', import.meta.url), 'utf8'));
const PAD = 18, GAP = 14, CAP = 42;
for (const row of manifest) {
  const images = await Promise.all(row.panels.map((p) => loadImage(p.file)));
  const H = row.height ?? 760;
  const widths = images.map((im) => Math.round((im.width * H) / im.height));
  const W = PAD * 2 + widths.reduce((a, b) => a + b, 0) + GAP * (images.length - 1);
  const canvas = createCanvas(W, H + CAP + PAD * 2);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#111318';
  ctx.fillRect(0, 0, W, canvas.height);
  let x = PAD;
  images.forEach((im, i) => {
    ctx.drawImage(im, x, PAD, widths[i], H);
    ctx.fillStyle = '#e8e8e8';
    ctx.font = '600 19px sans-serif';
    ctx.fillText(row.panels[i].caption ?? '', x + 2, PAD + H + 28);
    x += widths[i] + GAP;
  });
  await writeFile(row.out, canvas.toBuffer('image/png'));
  console.log(`${row.out}  ${W}x${canvas.height}`);
}
