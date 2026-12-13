import { readFileSync } from 'node:fs';
const KX = 111320 * Math.cos(39.7 * Math.PI / 180), KY = 111320;
const spots = [
  { name: 'Bound sheet0', route: 'Bound', at: [-105.27105, 40.0085] },
  { name: '48/ART sheet0', route: '48', at: [-104.99136, 39.77355] },
  { name: 'FF sheet1', route: 'FF', at: [-105.12407, 39.94007] },
];
const lines = (g) => g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
const distM = (a, b) => Math.hypot((a[0]-b[0])*KX, (a[1]-b[1])*KY);
const lenM = (c) => { let n=0; for (let i=1;i<c.length;i++) n+=distM(c[i-1],c[i]); return Math.round(n); };
const near = (c, at) => c.some((p) => distM(p, at) < 120);
const has = (r, route) => String(r ?? '').split(/[ ,]+/).includes(route);
const dump = (label, file, filter) => {
  let feats; try { feats = JSON.parse(readFileSync(file, 'utf8')).features; } catch (e) { console.log(label, 'MISSING', e.message); return; }
  for (const s of spots) {
    const hits = feats.filter((f) => filter(f) && has(f.properties.routes ?? f.properties.route, s.route) && lines(f.geometry).some((c) => near(c, s.at)));
    console.log(`\n${label} ${s.name} route=${s.route} hits=${hits.length}`);
    for (const f of hits.slice(0, 6)) for (const c of lines(f.geometry)) if (near(c, s.at))
      console.log(`  routes=${f.properties.routes ?? f.properties.route} len=${lenM(c)}m pts=${c.length} ends=${JSON.stringify(c[0])}..${JSON.stringify(c.at(-1))}`);
  }
};
dump('streets.geojson', 'public/data/streets.geojson', () => true);
for (const id of [0, 1]) dump(`sheet-${id}.geojson(bus)`, `public/data/sheet-${id}.geojson`, (f) => f.properties.kind === 'bus' || !f.properties.kind);
