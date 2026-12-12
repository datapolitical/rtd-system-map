// Sheets for a person to check the checker: 25 audited findings (one per kind first, then the biggest kinds), the crop pair side by side,
// the sentence on top, the model's answer NOT shown. node qa/screen/look/mine-sheets.mjs AUDIT_DIR [--n 25] [--per 5]
import { readFile, writeFile } from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { hashSeed, mulberry32, shuffle } from '../grid.mjs';

export function pickCheck(index, n = 25, seed = 'mine-W50') {
  const rand = mulberry32(hashSeed(seed)), kinds = Object.keys(index).filter((k) => index[k].length), out = [];
  const pools = Object.fromEntries(kinds.map((k) => [k, shuffle(index[k], rand)]));
  for (const k of shuffle(kinds, rand)) if (out.length < n) out.push(pools[k].shift());
  const by = kinds.sort((a, b) => index[b].length - index[a].length);
  while (out.length < n && by.some((k) => pools[k].length)) for (const k of by) if (out.length < n && pools[k].length) out.push(pools[k].shift());
  return out;
}
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [dir, ...rest] = process.argv.slice(2), get = (k, d) => { const i = rest.indexOf(k); return i >= 0 ? +rest[i + 1] : d; };
  const index = JSON.parse(await readFile(`${dir}/index.json`, 'utf8')), items = pickCheck(index, get('--n', 25)), per = get('--per', 5);
  await writeFile(`${dir}/mine-items.json`, JSON.stringify(items.map((x) => x.id)));
  for (let s = 0; s * per < items.length; s++) {
    const chunk = items.slice(s * per, s * per + per), W = 1400, rows = [];
    for (const it of chunk) rows.push([await loadImage(await readFile(it.files[0])), await loadImage(await readFile(it.files[1])), it]);
    const k = 0.5, hs = rows.map(([a]) => Math.min(380, Math.round(a.height * k)) + 26), H = hs.reduce((x, y) => x + y, 0);
    const cv = createCanvas(W, H), cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, W, H); cx.font = '14px sans-serif';
    let y = 0;
    for (const [i, [a, b, it]] of rows.entries()) {
      cx.fillStyle = '#000'; cx.fillText(`${it.id}  ${it.sentence}`.slice(0, 190), 4, y + 16);
      const sc = Math.min(k, 380 / a.height); cx.drawImage(a, 0, y + 22, a.width * sc, a.height * sc); cx.drawImage(b, 700, y + 22, b.width * sc, b.height * sc);
      y += hs[i];
    }
    await writeFile(`${dir}/mine-${s}.png`, cv.toBuffer('image/png'));
  }
  console.log(items.map((x) => x.id).join('\n'));
}
