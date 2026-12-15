// Places where the line-ends terminal rule (#78) changed the drawn set:
// halls added or dropped between base and head terminals.geojson.
// node places.mjs <head-terminals> <base-terminals> <out.json>
import { readFile, writeFile } from 'node:fs/promises';
const load = async (p) => JSON.parse(await readFile(p, 'utf8')).features;
const head = await load(process.argv[2]);
const base = await load(process.argv[3]);
const names = (fs) => new Map(fs.map((f) => [f.properties.name, f]));
const H = names(head), B = names(base);
const centroid = (f) => {
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  const ring = polys[0][0];
  return [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
};
const places = [];
for (const [name, f] of H) if (!B.has(name)) places.push({ name, change: 'added', at: centroid(f) });
for (const [name, f] of B) if (!H.has(name)) places.push({ name, change: 'dropped', at: centroid(f) });
places.sort((a, b) => a.name.localeCompare(b.name));
if (!places.length) {
  for (const [name, f] of H) places.push({ name, change: 'kept', at: centroid(f) });
  places.sort((a, b) => a.name.localeCompare(b.name));
}
await writeFile(process.argv[4], JSON.stringify({ places: places.slice(0, 6) }, null, 2) + '\n');
console.log(places.map((p) => `${p.change} ${p.name}`).join('\n') || 'no terminal set change');
