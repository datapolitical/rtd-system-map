// #82 stage 3, terminal loops from where RTD's lines end (#78): the street
// graph built on this checkout's data with and without the line ends, and
// what changes. Runs in a job worktree with public/data prepared.
// node qa/82-stage3-terminal-ends/diag.mjs
import { readFile } from 'node:fs/promises';
import { buildStreets } from '../../scripts/lib/streets.mjs';

const read = async (f) => JSON.parse(await readFile(new URL(`../../public/data/${f}`, import.meta.url), 'utf8'));
const routes = await read('routes.geojson');
const directory = await read('directory.json');
const stations = await read('stations.geojson');
const facilities = await read('facilities.geojson');
const stops = await read('stops.geojson');

const bus = routes.features.filter((f) => f.properties.mode === 'bus');
const ends = directory.routes
  .filter((r) => r.mode === 'bus')
  .flatMap((r) => (r.goes ?? []).filter((g) => g.at).map((g) => ({ route: String(r.route), at: g.at, name: g.name })));
const places = [...stations.features, ...facilities.features].map((f) => f.geometry.coordinates);
const stopPoints = stops.features.map((f) => f.geometry.coordinates);

const run = (withEnds) =>
  buildStreets(bus, new Map(), {
    precision: 5,
    places,
    stops: stopPoints,
    ends: withEnds ? ends : [],
  });

const before = run(false);
const after = run(true);

// Metres near Denver: enough to compare drawn points with line ends.
const MX = 111320 * Math.cos((39.7 * Math.PI) / 180);
const MY = 110540;
const metres = ([x, y]) => [x * MX, y * MY];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function segD(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return dist(p, [a[0] + dx * t, a[1] + dy * t]);
}
const linesOf = (g) => (g.type === 'LineString' ? [g.coordinates] : g.coordinates);
const byRoute = (out) => {
  const map = new Map();
  for (const f of out) {
    const rs = String(f.properties.routes).split(' ').filter(Boolean);
    for (const line of linesOf(f.geometry)) for (const r of rs) (map.get(r) ?? map.set(r, []).get(r)).push(line.map(metres));
  }
  return map;
};
const nearest = (segs, p) => {
  let best = Infinity;
  for (const line of segs) for (let i = 1; i < line.length; i++) best = Math.min(best, segD(p, line[i - 1], line[i]));
  return best;
};

const summary = (out) => {
  const map = byRoute(out);
  const rows = ends.map((e) => ({ ...e, d: nearest(map.get(e.route) ?? [], metres(e.at)) }));
  const ds = rows.map((r) => r.d).sort((a, b) => a - b);
  return {
    drawn: out.length,
    length: Math.round(out.reduce((s, f) => s + (f.properties.len ?? 0), 0)),
    within20: rows.filter((r) => r.d <= 20).length,
    within60: rows.filter((r) => r.d <= 60).length,
    median: ds.length ? Math.round(ds[Math.floor(ds.length / 2)] * 10) / 10 : null,
    p90: ds.length ? Math.round(ds[Math.floor(ds.length * 0.9)] * 10) / 10 : null,
    rows,
  };
};
const b = summary(before.streets);
const a = summary(after.streets);
const line = (label, s) => `${label}: drawn ${s.drawn} streets, ${s.length} m; line ends within 20 m ${s.within20}, within 60 m ${s.within60}/${ends.length}; median ${s.median} m, p90 ${s.p90} m`;
console.log(line('before', b));
console.log(line('after ', a));
console.log(`loose ends: before ${before.report.ends} (near own route ${before.report.nearOwn}), after ${after.report.ends} (near own route ${after.report.nearOwn})`);
const byName = new Map(b.rows.map((r) => [`${r.route}|${r.name}`, r]));
const improved = a.rows
  .map((r) => ({ ...r, was: byName.get(`${r.route}|${r.name}`)?.d ?? null }))
  .filter((r) => r.was != null && r.was - r.d > 10)
  .sort((x, y) => y.was - y.d - (x.was - x.d));
console.log(`line ends brought >10 m closer: ${improved.length}`);
for (const r of improved.slice(0, 40)) console.log(`  ${r.route} ${r.name}: ${Math.round(r.was)} -> ${Math.round(r.d)} m (moved ${Math.round(r.was - r.d)} m)`);
// Invariant: no route in more pieces than before.
const pieces = (out) => {
  const map = new Map();
  for (const f of out) for (const r of String(f.properties.routes).split(' ').filter(Boolean)) map.set(r, (map.get(r) ?? 0) + 1);
  return map;
};
const pb = pieces(before.streets), pa = pieces(after.streets);
const more = [...pa].filter(([r, n]) => n > (pb.get(r) ?? 0));
console.log(`routes in more pieces after: ${more.length}${more.length ? ` (${more.map(([r, n]) => `${r} ${pb.get(r) ?? 0}->${n}`).join(', ')})` : ''}`);
