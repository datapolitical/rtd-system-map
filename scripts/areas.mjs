// Writes public/data/areas.geojson from the committed base map and the built
// landmarks (#1007). Run after the landmarks exist: `node scripts/areas.mjs`.
// The full build writes the same file (scripts/build-data.mjs).
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPack } from './lib/basemap.mjs';
import { areaSet } from './lib/areas.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'public', 'data');
const pack = await readPack();
if (!pack) {
  console.error('areas: no ground in basemap/');
  process.exit(1);
}
let landmarks;
try {
  landmarks = JSON.parse(await readFile(path.join(DATA, 'landmarks.geojson'), 'utf8'));
} catch {
  console.error('areas: no public/data/landmarks.geojson; run `npm run build:data` first');
  process.exit(1);
}
const features = areaSet(pack, landmarks.features ?? []);
const file = path.join(DATA, 'areas.geojson');
await writeFile(file, `${JSON.stringify({ type: 'FeatureCollection', features })}\n`);
console.log(`areas: ${features.length} searchable area${features.length === 1 ? '' : 's'}${features.length ? ` (${features.map((f) => f.properties.name).join(', ')})` : ''}`);
console.log(`Wrote ${path.relative(ROOT, file)}`);
