// Contact sheets for judging false alarms by eye: per kind, N findings drawn at random (seeded) from findings.json,
// each as the rider's crop with its box, numbered. node qa/screen/sheet.mjs RUN_DIR OUT_DIR [--n 25] [--seed S] [--kind k]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { hashSeed, mulberry32, shuffle } from './grid.mjs';
import { loadRecords } from './inputs.mjs';

let CELL = [300, 150], COLS = 4;
export function sample(findings, n, seed) {
  const rand = mulberry32(hashSeed(seed));
  return shuffle(findings, rand).slice(0, n);
}

export async function makeSheet(items, recFor, file, { maxBytes = 150_000, cell = null, cols = null } = {}) {
  if (cell) CELL = cell;
  if (cols) COLS = cols;
  const rows = Math.ceil(items.length / COLS), pad = 14;
  const cv = createCanvas(COLS * CELL[0], rows * (CELL[1] + pad)), cx = cv.getContext('2d');
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
  cx.font = '11px sans-serif';
  for (let [i, f] of items.entries()) {
    if (!f) continue; // a blank cell pads a kind to whole rows
    const x0 = (i % COLS) * CELL[0], y0 = Math.floor(i / COLS) * (CELL[1] + pad);
    const rec = recFor(f);
    cx.fillStyle = '#000'; cx.fillText(`${f.kind.replace(/^(line|mark|number|end)-/, '$1 ').slice(0, 12)} ${i + 1}. ${f.target}`.slice(0, Math.round(CELL[0] / 5.2)), x0 + 2, y0 + 10);
    if (!rec) continue;
    const img = await loadImage(await readFile(`${rec.dir}/rider.png`)), dpr = rec.size.dpr;
    let sx, sy, sw, sh, k;
    if (f.box) {
      // A name far from its mark needs the mark in the picture: widen the crop by the distance.
      const ext = f.kind === 'label-far' ? (f.measure?.own ?? 0) + 14 : 0;
      f = { ...f, box: [f.box[0] - ext, f.box[1] - ext, f.box[2] + 2 * ext, f.box[3] + 2 * ext], _own: f.box };
      const cxp = (f.box[0] + f.box[2] / 2) * dpr, cyp = (f.box[1] + f.box[3] / 2) * dpr;
      k = Math.min(1, (CELL[0] - 8) / Math.max(1, f.box[2] * dpr + 60), (CELL[1] - 8) / Math.max(1, f.box[3] * dpr + 60)); // shrink when the box is big
      sw = Math.round(CELL[0] / k); sh = Math.round(CELL[1] / k);
      sx = Math.round(Math.max(0, Math.min(img.width - sw, cxp - sw / 2))); sy = Math.round(Math.max(0, Math.min(img.height - sh, cyp - sh / 2)));
    } else { k = Math.min(CELL[0] / img.width, CELL[1] / img.height); sx = 0; sy = 0; sw = img.width; sh = img.height; }
    cx.drawImage(img, sx, sy, sw, sh, x0, y0 + pad, Math.min(CELL[0], sw * k), Math.min(CELL[1], sh * k));
    if (f.box) { const b = f._own ?? f.box; cx.strokeStyle = '#ff2d55'; cx.lineWidth = 1.5; cx.strokeRect(x0 + (b[0] * dpr - sx) * k - 1, y0 + pad + (b[1] * dpr - sy) * k - 1, b[2] * dpr * k + 2, b[3] * dpr * k + 2); }
    cx.strokeStyle = '#999'; cx.lineWidth = 1; cx.strokeRect(x0, y0 + pad, CELL[0] - 1, CELL[1] - 1);
  }
  let q = 70, buf;
  do { buf = cv.toBuffer('image/jpeg', q); q -= 8; } while (buf.length > maxBytes && q > 20);
  await writeFile(file, buf);
  return { file, bytes: buf.length, quality: q + 8 };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), get = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
  const [run, outDir] = a;
  const doc = JSON.parse(await readFile(`${run}/findings.json`, 'utf8'));
  const recs = await loadRecords(run);
  const byId = new Map(recs.map((r) => [`${r.theme}|${r.id}`, r]));
  await mkdir(outDir, { recursive: true });
  const kinds = get('--kind') ? get('--kind').split(',') : [...new Set(doc.findings.map((f) => f.kind))];
  const judged = {};
  if (get('--group')) {
    // Several kinds on one sheet, each padded to whole rows: --group sheetname --cell 190x95 --cols 5
    const [cw, ch] = (get('--cell', '190x95')).split('x').map(Number), cols = +get('--cols', 5), items = [];
    for (const kind of kinds) {
      const pool = doc.findings.filter((f) => f.kind === kind);
      const pick = sample(pool, +get('--n', 25), `${get('--seed', 'judge')}|${kind}`);
      judged[kind] = { pool: pool.length, sampled: pick.length, keys: pick.map((f) => f.key) };
      items.push(...pick); while (items.length % cols) items.push(null);
    }
    const res = await makeSheet(items, (f) => byId.get(`${f.theme}|${f.view.id}`), `${outDir}/${get('--group')}.jpg`, { cell: [cw, ch], cols });
    await writeFile(`${outDir}/${get('--group')}.json`, JSON.stringify({ kinds: judged, sheet: res }, null, 1));
    console.log(get('--group'), JSON.stringify(judged), res);
    process.exit(0);
  }
  for (const kind of kinds) {
    const pool = doc.findings.filter((f) => f.kind === kind);
    const items = sample(pool, +get('--n', 25), `${get('--seed', 'judge')}|${kind}`);
    const res = await makeSheet(items, (f) => byId.get(`${f.theme}|${f.view.id}`), `${outDir}/${kind}.jpg`);
    judged[kind] = { pool: pool.length, sampled: items.length, keys: items.map((f) => f.key), sheet: res };
    console.log(kind, pool.length, items.length, res.bytes);
  }
  await writeFile(`${outDir}/sample.json`, JSON.stringify(judged, null, 1));
}
