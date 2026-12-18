// Compare two captures pixel for pixel (the opening view, before vs after a
// load-speed change). Runs anywhere Node runs; no browser.
//   node qa/post-main-profile/compare.mjs a.png b.png [--tol 0]
// Prints changed pixels, the largest channel difference, and the bounding box
// of the changed area. Exit 1 when anything differs beyond --tol.
import { readFileSync } from 'node:fs';
import { decodePng } from '../screen/pixels.mjs';

const [a, b] = [process.argv[2], process.argv[3]];
const tolAt = process.argv.indexOf('--tol');
const tol = tolAt > 0 ? Number(process.argv[tolAt + 1]) : 0;
if (!a || !b) { console.error('usage: compare.mjs a.png b.png [--tol N]'); process.exit(2); }
const [pa, pb] = await Promise.all([decodePng(readFileSync(a)), decodePng(readFileSync(b))]);
if (pa.w !== pb.w || pa.h !== pb.h) {
  console.log(JSON.stringify({ same: false, reason: `size ${pa.w}x${pa.h} vs ${pb.w}x${pb.h}` }));
  process.exit(1);
}
let changed = 0, max = 0;
let [x0, y0, x1, y1] = [Infinity, Infinity, -1, -1];
for (let y = 0; y < pa.h; y++) {
  for (let x = 0; x < pa.w; x++) {
    const i = (y * pa.w + x) * 4;
    const d = Math.max(Math.abs(pa.data[i] - pb.data[i]), Math.abs(pa.data[i + 1] - pb.data[i + 1]), Math.abs(pa.data[i + 2] - pb.data[i + 2]));
    if (d > tol) {
      changed++;
      if (d > max) max = d;
      if (x < x0) x0 = x; if (y < y0) y0 = y;
      if (x > x1) x1 = x; if (y > y1) y1 = y;
    }
  }
}
const out = { same: changed === 0, changed, of: pa.w * pa.h, maxChannelDiff: max, box: changed ? [x0, y0, x1, y1] : null, tol };
console.log(JSON.stringify(out));
process.exit(out.same ? 0 : 1);
