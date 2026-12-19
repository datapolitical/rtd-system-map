// Temporary sweep for #927: render the downtown pair pictures at the three pinned places
// for the current build. Run after `node scripts/sheets.mjs` with a cap variant in the env.
//   node qa/927-sweep.mjs qa/927-sweep/<variant>
import { mkdir, writeFile } from 'node:fs/promises';
import { runShape } from './screen/shape.mjs';
import { pairPicture, sheetOf } from './screen/lib/shape-pairs.mjs';

const out = process.argv[2];
if (!out) { console.error('usage: node qa/927-sweep.mjs OUTDIR'); process.exit(64); }

const PLACES = {
  'd1-39.74577,-104.99811': [39.74577, -104.99811],
  'd1.5-39.74556,-105.00538': [39.74556, -105.00538],
  'd1.5-39.75991,-104.99811': [39.75991, -104.99811],
};

const r = await runShape({ drawings: ['1', '1.5'], feed: false, log: (s) => console.error(s) });
await mkdir(out, { recursive: true });
// The nearest judged windows to each place, per drawing, in the summary.
const summary = {};
for (const [name, [lat, lon]] of Object.entries(PLACES)) {
  const shots = [];
  const rows = [];
  for (const id of r.order) {
    const ctx = await r.rebuild(id);
    const [cx, cy] = ctx.proj.xy([lon, lat]);
    const half = (ctx.cfg.windowPx * ctx.m) / 2;
    const near = (size) => r.drawings[id].windows.filter((x) => x.size === size)
      .map((x) => ({ x, d: Math.hypot(...ctx.proj.xy(x.centre).map((v, i) => v - [cx, cy][i])) }))
      .sort((a, b) => a.d - b.d)[0]?.x;
    const [w, q] = [near('half'), near('quarter')];
    rows.push({ drawing: id, half: w ? +w.share.toFixed(3) : null, quarter: q ? +q.share.toFixed(3) : null, halfResemblance: w ? +w.resemblance.toFixed(3) : null });
    shots.push(pairPicture({ ctx, truth: r.truth, box: [cx - half, cy - half, cx + half, cy + half], title: `drawing ${id} at zoom ${r.drawings[id].top.toFixed(1)} · ${lat}, ${lon}${w ? ` · half ${Math.round(w.share * 100)}%${q ? `, quarter ${Math.round(q.share * 100)}%` : ''}` : ''}` }));
  }
  summary[name] = rows;
  await writeFile(`${out}/${name}.jpg`, sheetOf(shots));
}
await writeFile(`${out}/summary.json`, JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary, null, 1));
