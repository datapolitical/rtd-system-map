// #1065: the labels still sitting under the phone's controls at rest, with captures.
//
// Reads the pin run written by `npm run check:screen -- --set pins --only p05,p06`
// (default qa/1065-names-off-chrome/screen) and, for every label-under-control
// finding, cuts a context crop around the label from the view's rider.png
// (dpr 3), outlines the measured box, copies the run's own before/after pair
// crop, and writes overlaps.json with one judgement per finding.
//
//   node qa/1065-names-off-chrome/overlaps.mjs [--screen qa/1065-names-off-chrome/screen]
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : fallback; };
const SCREEN = path.resolve(ROOT, arg('screen', 'qa/1065-names-off-chrome/screen'));
const OUT = path.join(HERE, 'overlaps');
const DPR = 3;
const PAD = { x: 90, y: 60 }; // css px of context around the label box

// One judgement per finding, keyed as the screen run keys them (kind|drawing|target).
// Reason first: what a rider loses, and whether anything wrong is left.
const JUDGED = {
  'label-under-control|0|T#121':
    ['acceptable', 'A line-end chip behind the credit text at the screen\'s bottom edge. On the whole-district sheet the chip is deliberately kept at its station even when its name is dropped (#925), and the line stays drawn and pickable; only a rim of the disc shows between the credit words, not a letter that could be misread, and a pan brings it clear.'],
  'label-under-control|1.5|express-shield:?@39.82,-105.00':
    ['acceptable', 'A basemap expressway shield, 97% hidden by the Live pill. It is ground decoration, not transit information, nothing partial is legible, and it returns on pan.'],
  'label-under-control|1.5|freeway:?@39.82,-104.98':
    ['acceptable', 'A basemap freeway name under the search bar (77% hidden). Ground decoration, not what a rider acts on; the search bar is translucent and the name returns on pan.'],
  'label-under-control|1.5|freeway:?@39.84,-104.98':
    ['acceptable', 'A basemap freeway name under the Live pill (84% hidden). Same as the search-bar case: decoration, no transit information lost.'],
  'label-under-control|1.5|letter:B@39.82,-105.02':
    ['acceptable', 'A line-end letter chip, 100% under the Live pill. The rider loses the chip, not a station name: the line is still drawn and tappable, the key names it, and nothing partial is served. The project rule only makes station names faults (qa/screen/config.mjs, control.faultClasses).'],
  'label-under-control|1.5|letter:C@39.62,-105.00':
    ['acceptable', 'A letter chip 86% under the zoom buttons. Only the disc rim shows; no wrong letter is legible, and the line stays drawn. Same rule as the other chips.'],
  'label-under-control|1.5|letter:C@39.66,-105.00':
    ['acceptable', 'A letter chip fully under the locate button. Nothing partial is shown; the line is still drawn and the chip returns on pan. Same rule as the other chips.'],
  'label-under-control|1.5|letter:E@39.70,-104.98':
    ['acceptable', 'A letter chip 96% under the Key pill. Effectively fully hidden, no misleading fragment, the line stays drawn. Same rule as the other chips.'],
  'label-under-control|1.5|letter:G@39.80,-105.04':
    ['acceptable', 'A letter chip 85% under the Network pill: the visible part is the disc beside the pill, not the letter. Same rule as the other chips.'],
  'label-under-control|1.5|letter:N@39.84,-104.94':
    ['acceptable', 'A letter chip fully under the search bar. Nothing partial is shown; the line is still drawn and pickable. Same rule as the other chips.'],
  'label-under-control|2|freeway:?@39.78,-105.00':
    ['acceptable', 'A basemap freeway name 99% under the search bar. Ground decoration, effectively hidden, returns on pan.'],
  'label-under-control|2|letter:C@39.72,-105.00':
    ['acceptable', 'A letter chip 92% under the locate button. Only the rim shows, the line stays drawn. Same rule as the other chips.'],
  'label-under-control|2|letter:E@39.74,-105.00':
    ['acceptable', 'A letter chip 88% under the zoom buttons. Only the rim shows, the line stays drawn. Same rule as the other chips.'],
};

await mkdir(OUT, { recursive: true });
const doc = JSON.parse(await readFile(path.join(SCREEN, 'findings.json'), 'utf8'));
const under = doc.findings.filter((f) => f.kind === 'label-under-control');
const rows = [];
for (const [i, f] of under.entries()) {
  const key = `${f.kind}|${f.drawing}|${f.target}`;
  const [verdict, reason] = JUDGED[key] ?? ['UNJUDGED', 'no judgement written'];
  const rider = path.join(SCREEN, 'dark', f.view.id, 'rider.png');
  const img = await loadImage(rider);
  const [x, y, w, h] = f.box.map((v) => v * DPR);
  const cw = (PAD.x * 2 + w / DPR) * DPR, ch = (PAD.y * 2 + h / DPR) * DPR;
  const sx = Math.max(0, Math.min(img.width - cw, x + w / 2 - cw / 2));
  const sy = Math.max(0, Math.min(img.height - ch, y + h / 2 - ch / 2));
  const canvas = createCanvas(cw, ch);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, sx, sy, cw, ch, 0, 0, cw, ch);
  ctx.strokeStyle = '#ff2d2d';
  ctx.lineWidth = 4;
  ctx.strokeRect(x - sx - 4, y - sy - 4, w + 8, h + 8);
  const name = `${String(i + 1).padStart(2, '0')}-${f.view.id}-${f.cls.replace(/[^a-z-]/gi, '')}.png`;
  await writeFile(path.join(OUT, name), canvas.toBuffer('image/png'));
  const pair = `pair-${String(i + 1).padStart(2, '0')}-${f.view.id}-${f.cls.replace(/[^a-z-]/gi, '')}.png`;
  await copyFile(path.join(SCREEN, f.crop), path.join(OUT, pair));
  rows.push({
    view: f.view, cls: f.cls, hidden: f.measure.hidden, control: f.measure.control,
    text: f.text, link: f.link, crop: `overlaps/${name}`, pair: `overlaps/${pair}`,
    verdict, reason,
  });
  console.log(`${i + 1}. ${f.view.id} ${f.cls} ${Math.round(f.measure.hidden * 100)}% under ${f.measure.control}: ${verdict}`);
}
await writeFile(path.join(HERE, 'overlaps.json'), JSON.stringify({ at: new Date().toISOString(), screen: path.relative(ROOT, SCREEN), count: rows.length, findings: rows }, null, 1) + '\n');
console.log(`wrote ${rows.length} overlaps to ${path.relative(ROOT, OUT)} and overlaps.json`);
