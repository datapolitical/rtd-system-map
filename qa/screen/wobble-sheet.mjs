// One sheet of the rail lines that wobble most and least, from saved records, for checking the detector by eye (worst ten, best ten),
// and a per-drawing table of the numbers at the bottom, middle and top of each band.
//   node qa/screen/wobble-sheet.mjs OUT.jpg RUN_DIR [RUN_DIR...]
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { loadRecords } from './inputs.mjs';
import { CONFIG } from './config.mjs';

/** One number for ranking: the largest of the three wobble tests, each over its threshold. */
export function score(r, c = CONFIG.lines) {
  const t = r.trace;
  return Math.max((t.wobble ?? 0) / c.wobbleShare, (t.maxDev ?? 0) / c.wobbleDev, ((t.maxDev ?? 0) - (r.data?.maxDev ?? 0)) / c.wobbleExcess);
}

/** Where along a thin centreline (points ~4 px apart) the path departs most from the mean of its neighbours. */
export function worstPoint(centre) {
  let best = null;
  for (const run of centre) for (let i = 2; i + 2 < run.length; i++) {
    const mx = (run[i - 2][0] + run[i + 2][0]) / 2, my = (run[i - 2][1] + run[i + 2][1]) / 2, d = Math.hypot(run[i][0] - mx, run[i][1] - my);
    if (!best || d > best.d) best = { d, at: run[i] };
  }
  if (best) return best.at;
  const run = centre.sort((a, b) => b.length - a.length)[0];
  return run ? run[run.length >> 1] : null;
}

export async function sheet(items, file) {
  const CW = 240, CH = 150, COLS = 5, pad = 14, rows = Math.ceil(items.length / COLS);
  const cv = createCanvas(COLS * CW, rows * (CH + pad)), cx = cv.getContext('2d');
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.font = '10px sans-serif';
  for (const [i, it] of items.entries()) {
    const x0 = (i % COLS) * CW, y0 = Math.floor(i / COLS) * (CH + pad);
    cx.fillStyle = '#000'; cx.fillText(it.caption.slice(0, 58), x0 + 2, y0 + 10);
    const img = await loadImage(await readFile(`${it.rec.dir}/rider.png`)), d = img.width / it.rec.size.w;
    const k = 0.5, sw = CW / k, sh = CH / k; // 1 css px = 1.5 device px at half scale
    const sx = Math.round(Math.max(0, Math.min(img.width - sw, it.at[0] * d - sw / 2))), sy = Math.round(Math.max(0, Math.min(img.height - sh, it.at[1] * d - sh / 2)));
    cx.drawImage(img, sx, sy, sw, sh, x0, y0 + pad, CW - 1, CH - 1);
    cx.strokeStyle = '#ff2d55'; cx.lineWidth = 1; cx.beginPath(); cx.arc(x0 + (it.at[0] * d - sx) * k, y0 + pad + (it.at[1] * d - sy) * k, 14, 0, 6.3); cx.stroke();
  }
  let q = 62, buf;
  do { buf = cv.toBuffer('image/jpeg', q); q -= 6; } while (buf.length > 150_000 && q > 20);
  await writeFile(file, buf);
  return buf.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [out, ...dirs] = process.argv.slice(2);
  const recs = (await Promise.all(dirs.map(loadRecords))).flat().filter((r) => r.theme === 'dark');
  const rows = [];
  for (const rec of recs) for (const r of rec.rail ?? []) {
    if (!r.trace || r.trace.maxDev == null || r.trace.len < 100) continue;
    const at = worstPoint(r.centre.map((c) => c.slice()));
    if (at) rows.push({ rec, r, at, s: score(r) });
  }
  rows.sort((a, b) => b.s - a.s);
  // The best ten: lowest scores among distinct lines (one per route and drawing), on lines of at least 150 px.
  const seen = new Set(), pick = (list, n) => { const o = []; for (const x of list) { const k = `${x.r.route}|${x.rec.drawing}`; if (seen.has(k)) continue; seen.add(k); o.push(x); if (o.length === n) break; } return o; };
  const worst = pick(rows, 10), best = pick(rows.filter((x) => x.r.trace.len >= 150).reverse(), 10);
  const cap = (x, tag) => ({ ...x, caption: `${tag} ${x.r.route} d${x.rec.drawing} z${(x.rec.camera.actual?.zoom ?? x.rec.camera.requested.zoom).toFixed(1)} dev ${x.r.trace.maxDev}/${x.r.data.maxDev} zig ${x.r.trace.wobble} s ${x.s.toFixed(2)}` });
  const bytes = await sheet([...worst.map((x) => cap(x, 'W')), ...best.map((x) => cap(x, 'B'))], out);
  console.log(JSON.stringify({ out, bytes, worst: worst.map((x) => [x.rec.id, x.r.route, +x.s.toFixed(2)]), best: best.map((x) => [x.rec.id, x.r.route, +x.s.toFixed(2)]) }));
}
