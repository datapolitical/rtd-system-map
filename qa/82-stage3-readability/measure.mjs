// #82 stage3 / #516 remainder measurement: routes.geojson bus vertices downtown
// vs nearest drawn segment carrying the route, in sheet-3 and sheet-4.
// node qa/82-stage3-readability/measure.mjs [label]
import { readFile } from 'node:fs/promises';

const label = process.argv[2] ?? 'current';
const BBOX = { lo: -105.02, hi: -104.96, lat0: 39.70, lat1: 39.77 };
const MX = 111320 * Math.cos((39.735 * Math.PI) / 180), MY = 110540;
const met = ([x, y]) => [x * MX, y * MY];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function segD(p, a, b) { const dx=b[0]-a[0], dy=b[1]-a[1], l=dx*dx+dy*dy; const t=l?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l)):0; return dist(p,[a[0]+dx*t,a[1]+dy*t]); }
const linesOf = (g) => g.type==='LineString' ? [g.coordinates] : g.coordinates;

const routes = JSON.parse(await readFile(new URL('../../public/data/routes.geojson', import.meta.url), 'utf8'));
const pts = [];
for (const f of routes.features) {
  if (f.properties.mode !== 'bus') continue;
  for (const line of linesOf(f.geometry)) for (const c of line)
    if (c[0]>=BBOX.lo && c[0]<=BBOX.hi && c[1]>=BBOX.lat0 && c[1]<=BBOX.lat1)
      pts.push({ route: String(f.properties.route), at: c });
}
async function measure(file) {
  const drawn = JSON.parse(await readFile(new URL(`../../public/data/${file}`, import.meta.url), 'utf8'));
  const byRoute = new Map();
  for (const f of drawn.features) {
    if (f.properties.kind !== 'bus') continue;
    const rs = String(f.properties.routes).split(',').map((s) => s.trim());
    for (const line of linesOf(f.geometry)) {
      const m = line.map(met);
      for (let i=1;i<m.length;i++) for (const r of rs) (byRoute.get(r) ?? byRoute.set(r, []).get(r)).push([m[i-1], m[i]]);
    }
  }
  const rows = pts.map((p) => {
    const segs = byRoute.get(p.route) ?? [];
    const pm = met(p.at);
    let d = Infinity; for (const [a,b] of segs) { const x=segD(pm,a,b); if (x<d) d=x; }
    return { ...p, d };
  });
  const ds = rows.map((r) => r.d).sort((a,b)=>a-b);
  const over = rows.filter((r) => r.d > 20);
  console.log(`${label} ${file}: n=${rows.length} mean=${(ds.reduce((s,x)=>s+x,0)/ds.length).toFixed(1)} p90=${ds[Math.floor(ds.length*0.9)].toFixed(1)} >20m=${over.length}`);
  over.sort((a,b)=>b.d-a.d);
  for (const r of over.slice(0,25)) console.log(`  ${r.route} ${r.d.toFixed(1)}m lon=${r.at[0]} lat=${r.at[1]}`);
  const named = { 'Downing/29th (28/38)': (r)=>['28','38'].includes(r.route) && Math.abs(r.at[0]+104.9737)<0.002 && Math.abs(r.at[1]-39.7588)<0.002,
    'FreeRide Union': (r)=>r.route==='FreeRide' && r.at[0]<-105.002 && r.at[1]>39.754,
    '0/11 I-25': (r)=>['0','11'].includes(r.route) && Math.abs(r.at[0]+104.9898)<0.002 && Math.abs(r.at[1]-39.7014)<0.002 };
  for (const [name, fn] of Object.entries(named)) { const hit = rows.filter(fn); if (hit.length) console.log(`  ${name}: max ${Math.max(...hit.map((r)=>r.d)).toFixed(1)}m over ${hit.length} pts`); }
  return { file, over: over.length };
}
await measure('sheet-3.geojson');
await measure('sheet-4.geojson');
