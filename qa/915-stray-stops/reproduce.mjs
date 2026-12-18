// The district stop pass's findings on the current build, classified (#915).
//
//   node qa/915-stray-stops/reproduce.mjs [--theme dark] [--json out.json]
//
// A stop is reported when no drawn line of any route it carries comes within
// 50 px at z17 AND at z16 (qa/drawn/marks.mjs consistentStops). For each one
// this prints the ground distance, how far the stop is from its own routes'
// source shapes (public/data/routes.geojson), from its drawn lines, and from
// the nearest line of any other route; the lines its departures actually show;
// and whether it stands inside a terminal hall. Everything is read from the
// build's data, so nothing about the network is written down here.
import fs from 'node:fs';
import { openModel } from '../drawn/model.mjs';
import { consistentStops, stopFaults } from '../drawn/marks.mjs';
import { toLonLat } from '../drawn/mercator.mjs';
import { chunkOf } from '../../public/js/panel/departures.js';

const arg = (name, fallback) => { const at = process.argv.indexOf(`--${name}`); return at > 0 && process.argv[at + 1] ? process.argv[at + 1] : fallback; };
const THEME = arg('theme', 'dark');
const OUT = arg('json', null);
const ROOT = new URL('../../', import.meta.url);
const read = (name) => JSON.parse(fs.readFileSync(new URL(`public/data/${name}.geojson`, ROOT), 'utf8'));
const stops = read('stops');
const routes = read('routes');
const terminals = read('terminals');
const departures = JSON.parse(fs.readFileSync(new URL('public/data/departures/index.json', ROOT), 'utf8'));

const routesOf = (v) => String(v ?? '').split(/\s+/).filter(Boolean);
const partsOf = (g) => (g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []);
const seg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy; const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
const minTo = (p, parts) => { let d = Infinity; for (const part of parts) for (let i = 1; i < part.length; i++) d = Math.min(d, seg(p, part[i - 1], part[i])); return d; };
// A stop's own local metres, so degrees and world px compare on the ground.
const ground = ([lon, lat]) => (p) => [(p[0] - lon) * 111320 * Math.cos((lat * Math.PI) / 180), (p[1] - lat) * 110540];
const inRing = (p, ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const insideTerminal = (p) => terminals.features.some((f) => {
  const g = f.geometry;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return polys.some((poly) => inRing(p, poly[0]));
});

const model = await openModel({ theme: THEME });
const at16 = model.zoom(16);
const at17 = model.zoom(17);
const faults16 = new Map(stopFaults(at16).filter((f) => f.id != null).map((f) => [String(f.id), f]));
const faults17 = new Map(stopFaults(at17).filter((f) => f.id != null).map((f) => [String(f.id), f]));
const hits = consistentStops([{ z: 16, frame: at16 }, { z: 17, frame: at17 }]);
const marks = new Map(at17.marks.filter((m) => m.properties?.id != null).map((m) => [String(m.properties.id), m]));

const rows = hits.map((f) => {
  const mark = marks.get(String(f.id));
  const [lon, lat] = toLonLat(f.px, 17);
  const mpp = (40075016.686 / (512 * 2 ** 17)) * Math.cos((lat * Math.PI) / 180);
  const toM = ground([lon, lat]);
  const mine = new Set(routesOf(mark?.properties?.lines));
  const rawParts = routes.features.filter((r) => routesOf(r.properties.route).some((x) => mine.has(x))).map((r) => partsOf(r.geometry).map((part) => part.map(toM))).flat();
  const rawM = rawParts.length ? minTo([0, 0], rawParts) : null;
  let drawnM = Infinity, otherM = Infinity, otherRoutes = null;
  for (const line of at17.lines) {
    const px = minTo(f.px, line.parts ?? []);
    const lineRoutes = routesOf(line.route ?? line.properties?.routes);
    if (lineRoutes.some((x) => mine.has(x))) drawnM = Math.min(drawnM, px);
    else if (px < otherM) { otherM = px; otherRoutes = lineRoutes; }
  }
  const chunk = chunkOf(String(f.id), departures.files);
  const record = JSON.parse(fs.readFileSync(new URL(`public/data/departures/${chunk}.json`, ROOT), 'utf8'))[String(f.id)];
  const departed = new Set((record?.d ?? []).map(([pattern]) => departures.patterns[pattern][0]));
  const stop = stops.features.find((s) => String(s.properties.id) === String(f.id));
  return {
    id: f.id,
    name: mark?.properties?.name ?? stop?.properties?.name ?? null,
    lines: mark?.properties?.lines ?? null,
    lon, lat,
    px16: Math.round(faults16.get(String(f.id)).msg.match(/(\d+) px/)[1]),
    px17: Math.round(faults17.get(String(f.id)).msg.match(/(\d+) px/)[1]),
    m16: Math.round(faults16.get(String(f.id)).msg.match(/(\d+) px/)[1] * (40075016.686 / (512 * 2 ** 16)) * Math.cos((lat * Math.PI) / 180)),
    m17: Math.round(faults17.get(String(f.id)).msg.match(/(\d+) px/)[1] * mpp),
    rawRouteM: rawM == null ? null : Math.round(rawM),
    drawnM: Math.round(drawnM * mpp),
    otherRouteM: Math.round(otherM * mpp),
    otherRoutes,
    departedLines: [...departed].join(' '),
    insideTerminal: insideTerminal([lon, lat]),
  };
});

console.log(`${rows.length} stops stray at both z16 and z17 (theme ${THEME})`);
console.log('name | id | lines | z16 / z17 px (m) | source shape | drawn line | other route | departures | in terminal');
for (const r of rows) {
  console.log(`${r.name} | ${r.id} | ${r.lines} | ${r.px16}/${r.px17} px (${r.m16}/${r.m17} m) | ${r.rawRouteM} m | ${r.drawnM} m | ${r.otherRouteM} m [${r.otherRoutes}] | ${r.departedLines} | ${r.insideTerminal}`);
}
if (OUT) fs.writeFileSync(OUT, JSON.stringify(rows, null, 2));
