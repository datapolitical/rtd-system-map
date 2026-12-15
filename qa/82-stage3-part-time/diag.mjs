// #82 stage 3, part-time excursions: how far a part-time route's drawn line
// sits from the all-day line it shares, before and after snapPartTime.
// node qa/82-stage3-part-time/diag.mjs
import { readFile } from 'node:fs/promises';
import { partsOf, projection, segmentDistance } from '../../scripts/lib/geom.mjs';
import { snapPartTime } from '../../scripts/lib/parttime.mjs';

const routes = JSON.parse(await readFile(new URL('../../public/data/routes.geojson', import.meta.url), 'utf8'));
const bus = routes.features.filter((f) => f.properties.mode === 'bus');
const ALL_DAY = new Set(['frequent', 'every30', 'hourly', 'infrequent']);
const isAllDay = (f) => ALL_DAY.has(f.properties.tier);
const isPartTime = (f) => !ALL_DAY.has(f.properties.tier);

const after = snapPartTime(bus, { precision: 5 });
const change = bus.map((f, i) => (JSON.stringify(f.geometry) !== JSON.stringify(after[i].geometry) ? f.properties.route : null)).filter(Boolean);

// The all-day lines, in metres, and each part-time point's distance to them.
const first = bus.find((f) => partsOf(f.geometry).some((p) => p.length >= 2));
const { project } = projection(partsOf(first.geometry).find((p) => p.length >= 2)[0], 5);
const targets = bus.filter(isAllDay).flatMap((f) => partsOf(f.geometry).filter((p) => p.length >= 2).map((p) => p.map(project)));
const offset = (f) => {
  const ds = [];
  for (const part of partsOf(f.geometry)) for (const p of part.map(project)) {
    let d = Infinity;
    for (const line of targets) for (let i = 1; i < line.length; i++) d = Math.min(d, segmentDistance(p, line[i - 1], line[i]));
    ds.push(d);
  }
  return ds;
};
const stats = (features) => {
  const ds = features.filter(isPartTime).flatMap(offset);
  ds.sort((a, b) => a - b);
  const at = (q) => Math.round(ds[Math.floor(ds.length * q)] * 10) / 10;
  return { n: ds.length, over12: ds.filter((d) => d > 12).length, p50: at(0.5), p90: at(0.9), max: Math.round(ds.at(-1) * 10) / 10 };
};
const b = stats(bus);
const a = stats(after);
const line = (label, s) => `${label}: ${s.n} part-time points; >12 m from an all-day line ${s.over12}; p50 ${s.p50} m, p90 ${s.p90} m, max ${s.max} m`;
console.log(line('before', b));
console.log(line('after ', a));
console.log(`features changed: ${change.length}${change.length ? ` (${change.slice(0, 30).join(' ')})` : ''}`);
// Invariants: a route keeps its pieces and its part ends where it did.
let movedEnds = 0;
let morePieces = 0;
bus.forEach((f, i) => {
  const before = partsOf(f.geometry);
  const now = partsOf(after[i].geometry);
  if (now.length > before.length) morePieces++;
  before.forEach((p, k) => {
    for (const [a0, a1] of [[p[0], now[k]?.[0]], [p.at(-1), now[k]?.at(-1)]]) {
      if (!a1) continue;
      const [x, y] = project(a0);
      const [u, v] = project(a1);
      if (Math.hypot(x - u, y - v) > 1) movedEnds++;
    }
  });
});
console.log(`invariants: part ends moved ${movedEnds}; routes in more pieces ${morePieces}`);
