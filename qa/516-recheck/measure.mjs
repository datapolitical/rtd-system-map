// #516 recheck measurement: same method as qa/issue516-after10/REPORT.md
// Bbox lon -105.02..-104.96, lat 39.70..39.77; every routes.geojson bus vertex
// vs nearest drawn segment carrying its route (streets, sheet-3, sheet-3.5,
// sheet-4); equirectangular metres at lat 39.735 with R=6371000 (the
// issue516-before projection). Usage: node qa/516-recheck/measure.mjs [label] [out.json]
import { readFile, writeFile } from 'node:fs/promises';

const label = process.argv[2] ?? 'current';
const outPath = process.argv[3] ?? null;
const BBOX = { lo: -105.02, hi: -104.96, lat0: 39.70, lat1: 39.77 };
const R = 6371000, LAT = 39.735 * Math.PI / 180;
const met = ([x, y]) => [x * R * Math.cos(LAT) * Math.PI / 180, y * R * Math.PI / 180];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function segD(p, a, b) { const dx=b[0]-a[0], dy=b[1]-a[1], l=dx*dx+dy*dy; const t=l?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l)):0; return dist(p,[a[0]+dx*t,a[1]+dy*t]); }
const linesOf = (g) => g.type === 'LineString' ? [g.coordinates] : g.coordinates;
const parseRoutes = (s) => String(s).split(/[,\s]+/).filter(Boolean);

const routes = JSON.parse(await readFile(new URL('../../public/data/routes.geojson', import.meta.url), 'utf8'));
const pts = [];
for (const f of routes.features) {
  if (f.properties.mode !== 'bus') continue;
  for (const line of linesOf(f.geometry)) for (const c of line)
    if (c[0] >= BBOX.lo && c[0] <= BBOX.hi && c[1] >= BBOX.lat0 && c[1] <= BBOX.lat1)
      pts.push({ route: String(f.properties.route), at: c });
}
console.log(`${label}: n=${pts.length} routes=${new Set(pts.map(p=>p.route)).size}`);

function summarise(rows) {
  const ds = rows.map(r => r.d).sort((a,b)=>a-b);
  const pct = (q) => ds[Math.min(ds.length-1, Math.floor(q*ds.length))];
  const over = rows.filter(r => r.d > 20).sort((a,b)=>b.d-a.d);
  // Geographic clusters of >20m points on a ~0.002deg grid (matches after10 scale)
  const grid = new Map();
  for (const r of over) {
    const k = `${Math.round(r.at[0]/0.002)},${Math.round(r.at[1]/0.002)}`;
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(r);
  }
  const clusters = [...grid.values()].map(g => {
    const routes = [...new Set(g.map(r=>r.route))].sort();
    return [Math.max(...g.map(r=>r.d)), g.length, routes,
      g.reduce((s,r)=>s+r.at[0],0)/g.length, g.reduce((s,r)=>s+r.at[1],0)/g.length];
  }).sort((a,b)=>b[0]-a[0]);
  return {
    median: pct(0.5), mean: ds.reduce((s,x)=>s+x,0)/ds.length, p90: pct(0.9),
    max: ds.at(-1), over20: over.length, clusters,
    worst: over.slice(0,30).map(r=>[r.d, r.route, r.at[0], r.at[1]]),
  };
}

async function measureStreets() {
  const drawn = JSON.parse(await readFile(new URL('../../public/data/streets.geojson', import.meta.url), 'utf8'));
  const byRoute = new Map();
  for (const f of drawn.features) {
    const rs = parseRoutes(f.properties.routes ?? '');
    for (const line of linesOf(f.geometry)) {
      const m = line.map(met);
      for (let i=1;i<m.length;i++) for (const r of rs) (byRoute.get(r) ?? byRoute.set(r, []).get(r)).push([m[i-1], m[i]]);
    }
  }
  return pts.map(p => {
    const segs = byRoute.get(p.route) ?? []; const pm = met(p.at);
    let d = Infinity; for (const [a,b] of segs) { const x=segD(pm,a,b); if (x<d) d=x; }
    return { ...p, d };
  });
}
async function measureSheet(file) {
  const drawn = JSON.parse(await readFile(new URL(`../../public/data/${file}`, import.meta.url), 'utf8'));
  const byRoute = new Map();
  for (const f of drawn.features) {
    if (f.properties.kind !== 'bus') continue;
    const rs = parseRoutes(f.properties.routes ?? '');
    for (const line of linesOf(f.geometry)) {
      const m = line.map(met);
      for (let i=1;i<m.length;i++) for (const r of rs) (byRoute.get(r) ?? byRoute.set(r, []).get(r)).push([m[i-1], m[i]]);
    }
  }
  return pts.map(p => {
    const segs = byRoute.get(p.route) ?? []; const pm = met(p.at);
    let d = Infinity; for (const [a,b] of segs) { const x=segD(pm,a,b); if (x<d) d=x; }
    return { ...p, d };
  });
}

const result = {};
for (const [name, rows] of [['streets', await measureStreets()],
                            ['sheet-3', await measureSheet('sheet-3.geojson')],
                            ['sheet-3.5', await measureSheet('sheet-3.5.geojson')],
                            ['sheet-4', await measureSheet('sheet-4.geojson')]]) {
  const s = summarise(rows);
  result[name] = { ...s, rows: rows.map(r=>[r.d, r.route, r.at[0], r.at[1]]) };
  console.log(`${label} ${name}: median=${s.median.toFixed(1)} mean=${s.mean.toFixed(1)} p90=${s.p90.toFixed(1)} max=${s.max.toFixed(1)} >20m=${s.over20}`);
  for (const c of s.clusters.slice(0,15))
    console.log(`  cluster max=${c[0].toFixed(1)}m n=${c[1]} routes=${c[2].join(',')} at ${c[3].toFixed(5)},${c[4].toFixed(5)}`);
  // Named places from after10 / #688, same windows as qa/82-stage3-readability/measure.mjs
  const named = { 'Downing/29th (28/38)': (r)=>['28','38'].includes(r.route) && Math.abs(r.at[0]+104.9737)<0.002 && Math.abs(r.at[1]-39.7588)<0.002,
    'FreeRide Union': (r)=>r.route==='FreeRide' && r.at[0]<-105.002 && r.at[1]>39.754,
    'FreeRide Civic': (r)=>r.route==='FreeRide' && Math.abs(r.at[0]+104.9871)<0.002 && Math.abs(r.at[1]-39.7410)<0.002,
    '0/11 I-25': (r)=>['0','11'].includes(r.route) && Math.abs(r.at[0]+104.9898)<0.002 && Math.abs(r.at[1]-39.7014)<0.002,
    'Speer/Broadway (3L/83D/83L)': (r)=>['3L','83D','83L'].includes(r.route) && Math.abs(r.at[0]+104.9848)<0.002 && Math.abs(r.at[1]-39.7253)<0.002 };
  for (const [nm, fn] of Object.entries(named)) { const hit = rows.filter(fn); if (hit.length) console.log(`  ${nm}: max ${Math.max(...hit.map(r=>r.d)).toFixed(1)}m over ${hit.length} pts`); }
}
if (outPath) await writeFile(outPath, JSON.stringify({ label, n: pts.length, ...result }, null, 1));
