// Centre crops (2x PNG -> 1.3x of the CSS view's middle) for the #82 recheck:
// the JUMP school loop, Civic Center hall, Union Station hall, and the
// Federal & Colfax terminal loop. No map content is changed.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const OUT = path.dirname(new URL(import.meta.url).pathname);
const jobs = [
  ['r82-jump-loop-z16-40.01431_-105.19872-light.png', 'crops/jump-loop-light.png'],
  ['r82-civic-center-z16-39.7406_-104.9868-light.png', 'crops/civic-center-light.png'],
  ['r82-union-z16-39.7542_-105.0017-light.png', 'crops/union-hall-light.png'],
  ['r82-federal-colfax-z16-39.7405_-105.0252-light.png', 'crops/federal-colfax-loop-light.png'],
];
await mkdir(path.join(OUT, 'crops'), { recursive: true });
for (const [src, dest] of jobs) {
  const image = await loadImage(path.join(OUT, src));
  const size = Math.min(760, image.width, image.height);
  const x = Math.round((image.width - size) / 2);
  const y = Math.round((image.height - size) / 2);
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, x, y, size, size, 0, 0, size, size);
  await writeFile(path.join(OUT, dest), canvas.toBuffer('image/png'));
  console.log(`${dest}: ${size}x${size} from ${src} at ${x},${y}`);
}
