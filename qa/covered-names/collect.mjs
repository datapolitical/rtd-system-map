// #1137: every station name, route number and rail letter whose box met a page control in
// the screen-suite run, cropped from its rider.png for the report. Writes rows.json beside the
// crops; the report is written from it.
//   node qa/covered-names/collect.mjs <run dir> <out dir> [before|after]
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import path from 'node:path';

const [run, out, phase = 'before'] = process.argv.slice(2);
if (!run || !out) throw new Error('usage: collect.mjs <run dir> <out dir> [before|after]');
const KEEP = new Set(['name', 'bus-number', 'bus-stack', 'bus-number-homeless', 'letter', 'letter-chip']);
const slug = (s) => String(s || 'label').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'label';
const rows = [];
for (const theme of (await readdir(run)).sort()) {
  const themeDir = path.join(run, theme);
  if (!(await readdir(themeDir).catch(() => null))) continue;
  for (const view of (await readdir(themeDir)).sort()) {
    const dir = path.join(themeDir, view);
    const record = await readFile(path.join(dir, 'record.json'), 'utf8').then(JSON.parse).catch(() => null);
    if (!record) continue;
    const rider = await loadImage(await readFile(path.join(dir, 'rider.png')));
    const dpr = rider.width / record.size.w;
    let i = 0;
    for (const label of record.labels) {
      if (!label.under?.length || !KEEP.has(label.cls)) continue;
      i++;
      const [x, y, w, h] = label.box;
      const pad = 8, scale = 3;
      const sx = Math.max(0, Math.round((x - pad) * dpr)), sy = Math.max(0, Math.round((y - pad) * dpr));
      const sw = Math.min(rider.width - sx, Math.round((w + 2 * pad) * dpr)), sh = Math.min(rider.height - sy, Math.round((h + 2 * pad) * dpr));
      if (!(sw > 0 && sh > 0)) continue;
      const canvas = createCanvas(Math.round(sw * scale), Math.round(sh * scale));
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(rider, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      const file = `${phase}/${theme}/${view}-${String(i).padStart(2, '0')}-${slug(label.text)}.png`;
      await mkdir(path.dirname(path.join(out, file)), { recursive: true });
      await writeFile(path.join(out, file), await canvas.encode('png'));
      rows.push({ phase, theme, view, cls: label.cls, text: label.text, box: label.box, under: label.under, hidden: label.hidden, nid: label.nid, picture: file });
    }
  }
}
await writeFile(path.join(out, `${phase}-rows.json`), JSON.stringify(rows, null, 1));
console.log(`${rows.length} covered labels -> ${out}/${phase}`);
