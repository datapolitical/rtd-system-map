// Crops for a model, cut from the 3x capture at full resolution (never from a 1x picture or a JPEG): PNG files.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';

/** Pixel window (device px) for a css box with a css margin, kept inside a w x h picture. Pure. */
export function windowFor(box, margin, dpr, w, h) {
  const x0 = Math.max(0, Math.floor((box[0] - margin) * dpr)), y0 = Math.max(0, Math.floor((box[1] - margin) * dpr));
  const x1 = Math.min(w, Math.ceil((box[0] + box[2] + margin) * dpr)), y1 = Math.min(h, Math.ceil((box[1] + box[3] + margin) * dpr));
  return { sx: x0, sy: y0, sw: Math.max(1, x1 - x0), sh: Math.max(1, y1 - y0) };
}

/** Cut `box` (css px) plus `margin` out of a PNG and write it as a PNG. `outline` draws a red frame on the box. */
export async function cropFile(src, box, { margin = 8, dpr = 3, out, outline = false } = {}) {
  const img = await loadImage(await readFile(src));
  const { sx, sy, sw, sh } = windowFor(box, margin, dpr, img.width, img.height);
  const cv = createCanvas(sw, sh), cx = cv.getContext('2d');
  cx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  if (outline) { cx.strokeStyle = '#ff2d55'; cx.lineWidth = 3; cx.strokeRect(box[0] * dpr - sx - 1.5, box[1] * dpr - sy - 1.5, box[2] * dpr + 3, box[3] * dpr + 3); }
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, cv.toBuffer('image/png'));
  return out;
}
