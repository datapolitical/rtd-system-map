// Issue #1003: for the six bus-direction places, the drawn lines (left) beside
// the streets the routes really use (right: RTD route lines plus GTFS shapes),
// at the finding's own drawing and scale. One picture per place and phase.
//
//   node qa/1003-pairs.mjs before|after
//
// Reads public/data (RTD_DATA_DIR overrides) and the feed shapes, like
// qa/screen/shape.mjs. Writes qa/1003-pairs/<phase>/<place>.png.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHAPE_CONFIG } from './screen/lib/shape-config.mjs';
import { buildDrawn } from './screen/lib/shape-ctx.mjs';
import { pairPicture } from './screen/lib/shape-pairs.mjs';
import { bands, loadTruth } from './screen/shape.mjs';

const label = process.argv[2];
if (!['before', 'after'].includes(label)) { console.error('usage: node qa/1003-pairs.mjs before|after'); process.exit(64); }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = process.env.RTD_DATA_DIR ?? path.join(ROOT, 'public/data');
const PLACES = [
  { id: 'new-broomfield-1.5-39.93665,-105.12690', drawing: '1.5', lat: 39.93665, lon: -105.12690 },
  { id: 'new-broomfield-1-39.93029,-105.13481', drawing: '1', lat: 39.93029, lon: -105.13481 },
  { id: 'new-commerce-1-39.78819,-104.94291', drawing: '1', lat: 39.78819, lon: -104.94291 },
  { id: 'downtown-1-39.74577,-104.99811', drawing: '1', lat: 39.74577, lon: -104.99811 },
  { id: 'downtown-1.5-39.75991,-104.99811', drawing: '1.5', lat: 39.75991, lon: -104.99811 },
  { id: 'downtown-1.5-39.74556,-105.00538', drawing: '1.5', lat: 39.74556, lon: -105.00538 },
];
const OUT = path.join(ROOT, `qa/1003-pairs/${label}`);
await mkdir(OUT, { recursive: true });
const { truth, lat0, source } = await loadTruth({});
console.log('truth:', source);
const bandOf = new Map(bands().map((b) => [String(b.id), b]));
for (const p of PLACES) {
  const id = p.drawing;
  const b = bandOf.get(id);
  const features = JSON.parse(await readFile(path.join(DATA, `sheet-${id}.geojson`), 'utf8')).features;
  const ctx = buildDrawn({ id, features, proj: truth.proj, zoom: b.top, lat0, cfg: SHAPE_CONFIG });
  const [cx, cy] = ctx.proj.xy([p.lon, p.lat]);
  const half = 120 * ctx.m;
  const cv = pairPicture({
    ctx, truth, box: [cx - half, cy - half, cx + half, cy + half], panel: 360,
    title: `#1003 ${label} · drawing ${id} at zoom ${b.top.toFixed(1)} · ${p.lat.toFixed(5)},${p.lon.toFixed(5)}`,
  });
  await writeFile(path.join(OUT, `${p.id}.png`), cv.toBuffer('image/png'));
  console.log(p.id, 'drawn', id, 'ok');
}
