// #1100 round 2: what blocks the split pieces at 17th & Lawrence, and which plan
// labels the carry audit calls unrecorded. Working material; not part of the fix.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { toPx } from '../scripts/lib/sheets.mjs';
import { carryFaults, overlapFaults, planReport } from '../scripts/lib/lettering-plan.mjs';

const dir = path.resolve('public/data');
const stopsFile = JSON.parse(await readFile(path.join(dir, 'route-stops.geojson'), 'utf8'));
const stops = (stopsFile.features ?? []).flatMap((f) => {
  const p = f.properties ?? {};
  if (p.mode && p.mode !== 'bus') return [];
  const [lon, lat] = f.geometry?.coordinates ?? [];
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return [];
  const routes = new Set(String(p.routes ?? p.lines ?? '').split(/[ ,]+/).filter(Boolean));
  return routes.size ? [{ lon, lat, routes: routes.size, name: p.name ?? '' }] : [];
}).sort((a, b) => b.routes - a.routes || a.name.localeCompare(b.name));
const metres = (a, b) => {
  const dx = (a.lon - b.lon) * 111320 * Math.cos((a.lat * Math.PI) / 180);
  const dy = (a.lat - b.lat) * 110540;
  return Math.hypot(dx, dy);
};
const places = [];
for (const s of stops) {
  if (places.length >= 5) break;
  if (places.every((p) => metres(p, s) >= 900)) places.push(s);
}
console.log('places:', places.map((p) => `${p.name} (${p.routes})`).join(' | '));
const place = places[0];
console.log('first place:', JSON.stringify(place));

const plan = JSON.parse(await readFile(path.join(dir, 'lettering-plan.json'), 'utf8'));
const report = planReport(plan);
console.log('plan report:', JSON.stringify({ overlap: report.overlap, carry: report.carry, sides: report.sides, losses: report.losses.length }));
console.log('carry faults:');
for (const f of carryFaults(plan)) console.log('  ', JSON.stringify(f));
console.log('overlap faults:');
for (const f of overlapFaults(plan)) console.log('  ', JSON.stringify(f));

for (const id of [3, 3.5, 4]) {
  const sheet = JSON.parse(await readFile(path.join(dir, `sheet-${id}.geojson`), 'utf8'));
  const zoom = { 3: 14, 3.5: 15, 4: 16 }[id];
  const at = toPx([place.lon, place.lat], zoom);
  const labels = sheet.features.filter((f) => ['bus-label', 'bus-stack'].includes(f.properties.kind));
  const near = [];
  for (const f of labels) {
    const g = f.geometry;
    let pts;
    if (g.type === 'Point') pts = [toPx(g.coordinates, zoom)];
    else pts = g.coordinates.map((c) => toPx(c, zoom));
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const mid = g.type === 'Point' ? pts[0] : [(xs[0] + xs.at(-1)) / 2, (ys[0] + ys.at(-1)) / 2];
    const d = Math.hypot(mid[0] - at[0], mid[1] - at[1]);
    if (d < 520) near.push({ kind: f.properties.kind, label: f.properties.label, side: f.properties.side, homeless: f.properties.homeless, d: Math.round(d), mid: mid.map(Math.round), n: f.properties.n });
  }
  console.log(`\nsheet ${id} z${zoom}: ${labels.length} route-list labels, ${near.length} within 520px of ${place.name} at ${at.map(Math.round).join(',')}`);
  for (const x of near.sort((a, b) => a.d - b.d)) console.log('  ', JSON.stringify(x));
}
