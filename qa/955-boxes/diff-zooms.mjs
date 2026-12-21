// Compare a before and an after capture set (#955 z13-16 pass), without a
// browser: per pair, the changed-pixel count, the mean channel difference, and
// a side-by-side before|after composite. Needs sharp installed (the maintainer's
// node_modules has it; it is not a package.json dependency).
//
//   node qa/955-boxes/diff-zooms.mjs --before DIR --after DIR
import sharp from 'sharp';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const before = opt('--before') ?? 'qa/955-boxes/zooms/before';
const after = opt('--after') ?? 'qa/955-boxes/zooms/after';
const out = opt('--out') ?? 'qa/955-boxes/zooms/pairs';
const W = 390, H = 844;
await mkdir(out, { recursive: true });

const files = (await readdir(before)).filter((f) => f.endsWith('.png')).sort();
const rows = [];
for (const file of files) {
  const [b, a] = await Promise.all([
    sharp(path.join(before, file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
    sharp(path.join(after, file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
  ]);
  if (b.info.width !== a.info.width || b.info.height !== a.info.height) throw new Error(`${file}: sizes differ`);
  let changed = 0, sum = 0, worst = 0;
  for (let i = 0; i < b.data.length; i += 4) {
    const d = Math.max(
      Math.abs(b.data[i] - a.data[i]),
      Math.abs(b.data[i + 1] - a.data[i + 1]),
      Math.abs(b.data[i + 2] - a.data[i + 2]),
    );
    if (d > 8) changed++;
    sum += d; if (d > worst) worst = d;
  }
  const pixels = b.info.width * b.info.height;
  rows.push({ file, pixels, changed, changedShare: +(changed / pixels).toFixed(5), mean: +(sum / pixels).toFixed(3), worst });
  await sharp({ create: { width: W * 2 + 8, height: H, channels: 4, background: '#ffffff' } })
    .composite([{ input: path.join(before, file), left: 0, top: 0 }, { input: path.join(after, file), left: W + 8, top: 0 }])
    .png().toFile(path.join(out, file));
}
await writeFile(path.join(out, 'diff.json'), JSON.stringify(rows, null, 2) + '\n');
for (const r of rows) console.log(`${r.file}: changed=${r.changed} (${(r.changedShare * 100).toFixed(2)}%) mean=${r.mean} worst=${r.worst}`);
