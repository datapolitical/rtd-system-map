// #1213 Route lines: how far each picked route's drawn line sits from RTD's own
// route shape, per sheet. A point far from the guide is counted as a departure
// only when a guide runs within 40 px of it; otherwise the guide is absent there
// and the line is following the street (routeLine's sourceGap, by design).
// Reads the built sheets (public/data); no server needed.
// Run: node qa/1213-route-lines/measure.mjs
import fs from 'node:fs';
import { SHEETS, toPx } from '../../scripts/lib/sheets.mjs';

const read = (n) => JSON.parse(fs.readFileSync(new URL(`../../public/data/${n}.geojson`, import.meta.url), 'utf8')).features;
const lines = (g) => (g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []);
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
const nearest = (ls, p) => ls.reduce((best, l) => { for (let i = 1; i < l.length; i++) best = Math.min(best, segDist(p, l[i - 1], l[i])); return best; }, Infinity);

const guides = new Map();
for (const f of read('routes')) if (f.properties.mode === 'bus') for (const l of lines(f.geometry)) (guides.get(String(f.properties.route)) ?? guides.set(String(f.properties.route), []).get(String(f.properties.route))).push(l);

for (const sheet of SHEETS) {
  const file = new URL(`../../public/data/sheet-${sheet.id}-routes.geojson`, import.meta.url);
  if (!fs.existsSync(file)) continue;
  const byRoute = new Map();
  for (const x of JSON.parse(fs.readFileSync(file, 'utf8')).features) {
    if (x.properties.kind !== 'route-line') continue;
    (byRoute.get(x.properties.routes) ?? byRoute.set(x.properties.routes, []).get(x.properties.routes)).push(x.geometry.coordinates.map((c) => toPx(c, sheet.zoom)));
  }
  const rows = [];
  for (const [r, paths] of byRoute) {
    const gl = (guides.get(r) ?? []).map((l) => l.map((c) => toPx(c, sheet.zoom)));
    if (!gl.length) continue;
    let drift = 0, far = 0, gap = 0;
    for (const p of paths) for (const q of p) {
      const d = nearest(gl, q);
      if (d <= 1.5) continue;
      far++;
      if (gl.some((l) => l.some((v, i) => i > 0 && segDist(q, l[i - 1], v) <= 40))) drift = Math.max(drift, d);
      else gap++;
    }
    rows.push({ r, drift, far, gap });
  }
  rows.sort((a, b) => b.drift - a.drift);
  const total = rows.reduce((t, x) => ({ far: t.far + x.far, gap: t.gap + x.gap }), { far: 0, gap: 0 });
  console.log(`sheet ${sheet.id} (z${sheet.zoom}): ${rows.length} picked routes with RTD shapes; points over 1.5 px: ${total.far} (${total.gap} where no guide runs within 40 px)`);
  for (const x of rows.slice(0, 5).filter((x) => x.drift > 0)) console.log(`  ${x.r.padEnd(6)} worst ${x.drift.toFixed(2)} px from a guide that exists; ${x.far} points over 1.5 px, ${x.gap} with no guide near`);
}
