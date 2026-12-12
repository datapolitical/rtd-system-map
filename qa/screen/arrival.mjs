// How a view is reached changes what is drawn (symbol placement keeps what it placed before). Two runs of the same views,
// one with `--arrive move` (the page opened elsewhere, the camera set after load) and one with `--arrive link` (the address
// loaded fresh), are compared record by record: any label or station mark present one way and not the other is a finding
// of kind `arrival-differs`, with both crops side by side.
//   node qa/screen/arrival.mjs MOVE_DIR LINK_DIR OUT_DIR
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { loadRecords } from './inputs.mjs';
import { CONFIG } from './config.mjs';

const dist = (a, b) => Math.hypot(a[0] + a[2] / 2 - b[0] - b[2] / 2, a[1] + a[3] / 2 - b[1] - b[3] / 2);
const sq = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();

/** Labels and marks in one record and not in the other. `reach` css px: the same thing may sit this far apart. Pure. */
export function differences(move, link, { reach = 6, minPx = 12 } = {}) {
  const out = [];
  const diff = (items, others, same, side, kind) => {
    for (const x of items) if (!others.some((y) => same(x, y))) out.push({ kind, side, cls: x.cls, text: sq(x.text) || null, id: x.id ?? null, box: x.box });
  };
  const lab = (r) => r.labels.filter((l) => l.stable !== false && l.px >= minPx);
  const sameLab = (x, y) => x.cls === y.cls && sq(x.text) === sq(y.text) && dist(x.box, y.box) <= reach;
  diff(lab(move), lab(link), sameLab, 'move only', 'label');
  diff(lab(link), lab(move), sameLab, 'link only', 'label');
  // Marks: a station mark or badge or icon, by class, id and place.
  const marks = (r) => r.marks.filter((m) => m.ink > 0.3);
  const sameMark = (x, y) => x.cls === y.cls && (x.id ?? null) === (y.id ?? null) && dist(x.box, y.box) <= reach;
  diff(marks(move), marks(link), sameMark, 'move only', 'mark');
  diff(marks(link), marks(move), sameMark, 'link only', 'mark');
  return out;
}

async function crop(file, box, k = 1, pad = 24) {
  const img = await loadImage(await readFile(file)), d = img.width / 402;
  const [x, y, w, h] = box;
  const sx = Math.max(0, Math.floor((x - pad) * d)), sy = Math.max(0, Math.floor((y - pad) * d));
  const sw = Math.min(img.width - sx, Math.ceil((w + 2 * pad) * d)), sh = Math.min(img.height - sy, Math.ceil((h + 2 * pad) * d));
  const cv = createCanvas(sw * k, sh * k), cx = cv.getContext('2d');
  cx.drawImage(img, sx, sy, sw, sh, 0, 0, sw * k, sh * k);
  cx.strokeStyle = '#ff2d55'; cx.lineWidth = 2; cx.strokeRect((x * d - sx) * k - 2, (y * d - sy) * k - 2, w * d * k + 4, h * d * k + 4);
  return cv;
}

/** The sentence for one difference: what was drawn one way and not the other, and nothing about why. Pure. */
export function arrivalText(d) {
  const what = d.kind === 'label' ? `The ${d.cls} name "${d.text}"` : `A ${d.cls ?? 'icon'} mark${d.id != null ? ` (id ${d.id})` : ''}`;
  return d.side === 'move only'
    ? `${what} is drawn when the camera is moved to this view, and is not drawn when this view's address is loaded fresh.`
    : `${what} is drawn when this view's address is loaded fresh, and is not drawn when the camera is moved to this view.`;
}

export async function compareRuns(moveDir, linkDir, outDir) {
  const A = await loadRecords(moveDir), B = await loadRecords(linkDir);
  await mkdir(`${outDir}/crops`, { recursive: true });
  const findings = [], perView = [];
  for (const a of A) {
    const b = B.find((r) => r.id === a.id && r.theme === a.theme);
    if (!b) continue;
    const ds = differences(a, b);
    const z = a.camera.actual?.zoom ?? a.camera.requested.zoom;
    perView.push({ id: a.id, zoom: z, drawing: a.drawing, labels: ds.filter((d) => d.kind === 'label').length, marks: ds.filter((d) => d.kind === 'mark').length });
    let n = 0;
    for (const d of ds) {
      const f = { kind: 'arrival-differs', view: a.id, theme: a.theme, zoom: z, drawing: a.drawing, ...d };
      f.text = arrivalText(d); f.key = `arrival-differs|${a.drawing}|${a.id}|${d.kind}|${d.text ?? d.cls}${d.id != null ? `#${d.id}` : ''}|${d.side}`; f.severity = CONFIG.severity['arrival-differs'] ?? 'fault';
      if (n++ < 6) {
        const [l, r] = await Promise.all([crop(`${a.dir}/rider.png`, d.box), crop(`${b.dir}/rider.png`, d.box)]);
        const cv = createCanvas(l.width + r.width + 8, Math.max(l.height, r.height)), cx = cv.getContext('2d');
        cx.fillStyle = '#888'; cx.fillRect(0, 0, cv.width, cv.height);
        cx.drawImage(l, 0, 0); cx.drawImage(r, l.width + 8, 0);
        f.crop = `crops/${a.id}-${d.kind}-${n}.png`;
        await writeFile(`${outDir}/${f.crop}`, cv.toBuffer('image/png'));
        f.files = [`${outDir}/crops/${a.id}-${a.theme}-${d.kind}-${n}-move.png`, `${outDir}/crops/${a.id}-${a.theme}-${d.kind}-${n}-link.png`];
        await writeFile(f.files[0], l.toBuffer('image/png')); await writeFile(f.files[1], r.toBuffer('image/png'));
      }
      findings.push(f);
    }
  }
  const doc = { version: 1, perView, findings };
  await writeFile(`${outDir}/arrival.json`, JSON.stringify(doc, null, 1));
  return doc;
}

/** Crops (PNG files) with captions on one JPEG under `maxBytes`, `cols` to a row. */
export async function contact(items, file, { cols = 2, maxBytes = 150_000, scale = 0.8 } = {}) {
  const imgs = await Promise.all(items.map(async (it) => ({ ...it, img: await loadImage(await readFile(it.file)) })));
  const cw = Math.round(Math.max(...imgs.map((i) => i.img.width)) * scale), ch = Math.round(Math.max(...imgs.map((i) => i.img.height)) * scale) + 14;
  const rows = Math.ceil(imgs.length / cols), cv = createCanvas(cols * (cw + 6), rows * ch + 6), cx = cv.getContext('2d');
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.font = '11px sans-serif'; cx.fillStyle = '#000';
  imgs.forEach((it, i) => { const x = (i % cols) * (cw + 6), y = Math.floor(i / cols) * ch; cx.fillText(it.caption, x + 2, y + 11); cx.drawImage(it.img, x, y + 14, it.img.width * scale, it.img.height * scale); });
  let q = 70, buf;
  do { buf = cv.toBuffer('image/jpeg', q); q -= 8; } while (buf.length > maxBytes && q > 20);
  await writeFile(file, buf);
  return buf.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [a, b, out] = process.argv.slice(2);
  compareRuns(a, b, out).then((d) => { console.table(d.perView); console.log(`${d.findings.length} differences`); });
}
