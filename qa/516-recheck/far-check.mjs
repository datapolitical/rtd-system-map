// #516 recheck: is route 20 west (lon -105.020..-105.015, lat 39.743..39.751)
// a divided road drawn on its far centreline at z14 (#81, scripts/lib/streets.mjs
// "A divided road is one line out to MERGED_UNTIL and its two carriageways from
// there in")? Measure its GTFS points against far-only and near-only streets.
import { readFile } from 'node:fs/promises';
const R = 6371000, LAT = 39.735 * Math.PI / 180;
const met = ([x, y]) => [x * R * Math.cos(LAT) * Math.PI / 180, y * R * Math.PI / 180];
const segD = (p, a, b) => { const dx=b[0]-a[0], dy=b[1]-a[1], l=dx*dx+dy*dy; const t=l?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l)):0; return Math.hypot(p[0]-(a[0]+dx*t), p[1]-(a[1]+dy*t)); };
const linesOf = (g) => g.type === 'LineString' ? [g.coordinates] : g.coordinates;
const inBox = (c) => c[0] > -105.020 && c[0] < -105.015 && c[1] > 39.743 && c[1] < 39.751;
const routes = JSON.parse(await readFile(new URL('../../public/data/routes.geojson', import.meta.url), 'utf8'));
const pts = [];
for (const f of routes.features) { if (f.properties.route !== '20') continue;
  for (const line of linesOf(f.geometry)) for (const c of line) if (inBox(c)) pts.push(c); }
const streets = JSON.parse(await readFile(new URL('../../public/data/streets.geojson', import.meta.url), 'utf8'));
for (const zoom of ['far', 'near']) {
  const segs = [];
  for (const f of streets.features) {
    if (f.properties.zoom !== zoom || !String(f.properties.routes).split(' ').includes('20')) continue;
    for (const line of linesOf(f.geometry)) { const m = line.map(met); for (let i=1;i<m.length;i++) segs.push([m[i-1], m[i]]); }
  }
  const ds = pts.map((c) => Math.min(...segs.map(([a,b]) => segD(met(c), a, b))));
  console.log(`${zoom}: segs=${segs.length} n=${ds.length} max=${Math.max(...ds).toFixed(1)}m mean=${(ds.reduce((s,x)=>s+x,0)/ds.length).toFixed(1)}m over20=${ds.filter((x)=>x>20).length}`);
}
