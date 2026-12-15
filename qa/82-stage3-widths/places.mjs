// Places where the widths-near-stations rule changed a class: head streets
// whose geometry matches a base street (same routes) but whose cls differs.
// node places.mjs <head streets.geojson> <base streets.geojson> <out.json>
import { readFile, writeFile } from 'node:fs/promises';

const [headP, baseP, outP] = process.argv.slice(2);
const head = JSON.parse(await readFile(headP, 'utf8')).features;
const base = JSON.parse(await readFile(baseP, 'utf8')).features;
const key = (f) => `${f.properties.routes}|${JSON.stringify(f.geometry.coordinates)}`;
const byKey = new Map(base.map((f) => [key(f), f]));
const rev = (f) => `${f.properties.routes}|${JSON.stringify([...f.geometry.coordinates].reverse())}`;
const changed = [];
for (const f of head) {
  const b = byKey.get(key(f)) ?? byKey.get(rev(f));
  if (b && b.properties.cls !== f.properties.cls) {
    const c = f.geometry.coordinates;
    changed.push({ routes: f.properties.routes, from: b.properties.cls, to: f.properties.cls, len: f.properties.len, at: c[Math.floor(c.length / 2)] });
  }
}
changed.sort((a, b2) => a.at[1] - b2.at[1]);
const places = [];
for (const c of changed) {
  if (places.some((p) => Math.hypot((p.at[0] - c.at[0]) * 84000, (p.at[1] - c.at[1]) * 110540) < 1500)) continue;
  places.push(c);
  if (places.length >= 6) break;
}
console.log(`class changes: ${changed.length}; places: ${places.map((p) => `${p.routes} ${p.from}->${p.to}`).join('; ')}`);
await writeFile(outP, `${JSON.stringify({ changed: changed.length, places }, null, 2)}\n`);
