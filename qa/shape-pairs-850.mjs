// Bus shape faults, session rtd-system-map-850: the pair picture for each open
// shape-off / shape-direction group -- the drawing's lines on the left, the
// streets the routes really use (RTD route lines plus GTFS shapes) on the right,
// at the finding's own view and scale.
//
//   node qa/shape-pairs-850.mjs
//
// Reads public/data (RTD_DATA_DIR overrides) and the feed shapes, like
// qa/screen/shape.mjs. Writes qa/faults-850-pairs/<group>.png.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHAPE_CONFIG } from './screen/lib/shape-config.mjs';
import { buildDrawn } from './screen/lib/shape-ctx.mjs';
import { pairPicture } from './screen/lib/shape-pairs.mjs';
import { bands, loadTruth } from './screen/shape.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = process.env.RTD_DATA_DIR ?? path.join(ROOT, 'public/data');
const PLACES = JSON.parse(await readFile(path.join(ROOT, 'qa/faults-850-places.json'), 'utf8'));
const OUT = path.join(ROOT, 'qa/faults-850-pairs');
await mkdir(OUT, { recursive: true });

const { truth, lat0, source } = await loadTruth({});
console.log('truth:', source);
const bandOf = new Map(bands().map((b) => [String(b.id), b]));
const byDrawing = new Map();
for (const p of PLACES) {
  if (!byDrawing.has(String(p.drawing))) byDrawing.set(String(p.drawing), []);
  byDrawing.get(String(p.drawing)).push(p);
}
for (const [id, ps] of byDrawing) {
  const b = bandOf.get(id);
  const features = JSON.parse(await readFile(path.join(DATA, `sheet-${id}.geojson`), 'utf8')).features;
  const ctx = buildDrawn({ id, features, proj: truth.proj, zoom: b.top, lat0, cfg: SHAPE_CONFIG });
  for (const p of ps) {
    const [cx, cy] = ctx.proj.xy([p.lon, p.lat]);
    const half = 120 * ctx.m;
    const cv = pairPicture({
      ctx, truth, box: [cx - half, cy - half, cx + half, cy + half], panel: 360,
      title: `${p.group} · ${p.kind} · drawing ${id} at zoom ${b.top.toFixed(1)} · ${p.lat.toFixed(5)},${p.lon.toFixed(5)}`,
    });
    await writeFile(path.join(OUT, `${p.group}.png`), cv.toBuffer('image/png'));
    console.log(p.group, 'drawn', id, 'ok');
  }
}
