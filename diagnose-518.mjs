// Diagnose issue #518 (diagonal bus lines). READ-ONLY: writes only this
// script's report (diagnose-518.txt / .json) and a GTFS cache under
// qa/.scratch/. No code fixes, no build-data run.
//
// Usage: node diagnose-518.mjs
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { loadGtfs, shapePoints, readCsv } from './scripts/lib/gtfs.mjs';

const GTFS_URL = 'https://www.rtd-denver.com/files/gtfs/google_transit.zip';
const DATA = 'public/data';
const lines = [];
const say = (s = '') => { lines.push(s); console.log(s); };

// --- local projection (same kx/ky as geom.mjs projection()) ---------------
const LAT0 = 39.75;
const KX = 111320 * Math.cos((LAT0 * Math.PI) / 180); // ~85700 m/deg lon
const KY = 110540;                                     // m/deg lat (geom.mjs)
const proj = ([lon, lat]) => [lon * KX, lat * KY];     // origin irrelevant for bearings/dists
const distM = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function segLenM(a, b) { const A = proj(a), B = proj(b); return distM(A, B); }
function bearingDeg(a, b) { // 0=N, 90=E
  const A = proj(a), B = proj(b);
  return (Math.atan2(B[0] - A[0], B[1] - A[1]) * 180 / Math.PI + 360) % 360;
}
// degrees off the nearest N-S/E-W axis, undirected: 0 = cardinal, 45 = perfect diagonal
const offAxis = (brg) => { const m = ((brg % 90) + 90) % 90; return Math.min(m, 90 - m) > 45 ? 90 - m : Math.min(m, 90 - m); };
// simpler & unambiguous: distance of (bearing mod 90) from nearest multiple of 90
const offAxis2 = (brg) => { const m = brg % 90; return Math.min(m, 90 - m); };
// smallest angle between two undirected lines, 0..90
const lineAngleDiff = (b1, b2) => {
  let d = Math.abs(b1 - b2) % 180; if (d > 90) d = 180 - d; return d;
};
function closestOnSegmentM(p, a, b) { // p,a,b projected
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  const q = [a[0] + t * dx, a[1] + t * dy];
  return { d: Math.hypot(p[0] - q[0], p[1] - q[1]), q, t };
}
const isDiagonal = (a, b) => { const brg = bearingDeg(a, b); const m = brg % 90; return m >= 15 && m <= 75; };
const fmt = (n, d = 0) => Number(n).toFixed(d);

// --- load GTFS via repo loader ---------------------------------------------
say('=== GTFS ===');
await mkdir('qa/.scratch', { recursive: true });
const cache = 'qa/.scratch/google_transit.zip';
const gtfs = await loadGtfs(GTFS_URL, cache);
say(`sha256=${gtfs.sha256} bytes=${gtfs.bytes} (cache: ${cache})`);
const shapes = shapePoints(gtfs.text); // Map shape_id -> [[lon,lat],...]  (gtfs.mjs:388)
say(`shapes in feed: ${shapes.size}`);
const gtfsRoutes = readCsv(gtfs.text['routes.txt']);
const routeById = new Map(gtfsRoutes.map((r) => [r.route_id, r]));
const shortOf = (routeId) => {
  const r = routeById.get(routeId);
  return (r?.route_short_name || '').trim() || r?.route_id || routeId;
};
say(`gtfs routes.txt rows: ${gtfsRoutes.length}`);

// Map route_short_name -> most-used shape per direction (trips.txt counts)
const trips = readCsv(gtfs.text['trips.txt']);
const useCount = new Map(); // short -> direction -> Map(shape_id -> trips)
const tripCountByShort = new Map();
for (const t of trips) {
  if (!t.shape_id) continue;
  const short = shortOf(t.route_id);
  tripCountByShort.set(short, (tripCountByShort.get(short) ?? 0) + 1);
  const byDir = useCount.get(short) ?? useCount.set(short, new Map()).get(short);
  const byShape = byDir.get(t.direction_id ?? '') ?? byDir.set(t.direction_id ?? '', new Map()).get(t.direction_id ?? '');
  byShape.set(t.shape_id, (byShape.get(t.shape_id) ?? 0) + 1);
}
// mostUsed: short -> [{direction_id, shape_id, trips, pts:[[lon,lat]]}]
const mostUsed = new Map();
for (const [short, byDir] of useCount) {
  const arr = [];
  for (const [dir, byShape] of [...byDir.entries()].sort()) {
    const [shape_id, n] = [...byShape.entries()].sort((a, b) => b[1] - a[1] || (shapes.get(b[0])?.length ?? 0) - (shapes.get(a[0])?.length ?? 0))[0];
    if (shapes.has(shape_id)) arr.push({ direction_id: dir, shape_id, trips: n, pts: shapes.get(shape_id) });
  }
  if (arr.length) mostUsed.set(short, arr);
}
say(`route_short_names with a most-used shape: ${mostUsed.size}`);

// nearest segment (in most-used shapes for `route`) to a lon/lat point, and dist of a point to that shape set
function shapeSegsFor(route) {
  const out = [];
  for (const s of mostUsed.get(route) ?? []) {
    for (let i = 1; i < s.pts.length; i++) out.push({ shape_id: s.shape_id, dir: s.direction_id, a: s.pts[i - 1], b: s.pts[i] });
  }
  return out;
}
const segCache = new Map();
const segsFor = (route) => segCache.get(route) ?? segCache.set(route, shapeSegsFor(route)).get(route);
function nearestShapeSeg(route, midLonLat) {
  const P = proj(midLonLat);
  let best = null;
  for (const s of segsFor(route)) {
    const hit = closestOnSegmentM(P, proj(s.a), proj(s.b));
    if (!best || hit.d < best.d) best = { ...s, d: hit.d, hit };
  }
  return best;
}
function distToShape(route, lonlat) {
  const P = proj(lonlat);
  let best = Infinity;
  for (const s of segsFor(route)) {
    const hit = closestOnSegmentM(P, proj(s.a), proj(s.b));
    if (hit.d < best) best = hit.d;
  }
  return best;
}

// --- load drawn data ---------------------------------------------------------
async function loadGeo(name) {
  return JSON.parse(await readFile(path.join(DATA, name), 'utf8'));
}
function partsOfFeature(f) {
  const g = f.geometry;
  if (!g) return [];
  if (g.type === 'LineString') return [g.coordinates];
  if (g.type === 'MultiLineString') return g.coordinates;
  return [];
}
const allSheetRouteFiles = (await readdir(DATA)).filter((n) => /^sheet-.*-routes\.geojson$/.test(n)).sort();
say(`sheet route files present: ${allSheetRouteFiles.join(', ')}`);
const routesGeo = await loadGeo('routes.geojson');
const streetsGeo = await loadGeo('streets.geojson').catch(() => null);

// --- main scan: sheet-0-routes + sheet-1-routes (per brief bullet 1) --------
// Dedup identical (route,a,b) across the two sheets; keep list of sheets seen.
const scanFiles = ['sheet-0-routes.geojson', 'sheet-1-routes.geojson'].filter((f) => allSheetRouteFiles.includes(f));
const scanned = new Map(); // key -> row (first sheet)
let totalSegs = 0, diagSegs = 0;
for (const file of scanFiles) {
  const fc = await loadGeo(file);
  for (const f of fc.features) {
    const route = String(f.properties.routes ?? f.properties.route ?? '');
    for (const part of partsOfFeature(f)) {
      for (let i = 1; i < part.length; i++) {
        const a = part[i - 1], b = part[i];
        const len = segLenM(a, b);
        if (len <= 40) continue;
        totalSegs++;
        if (!isDiagonal(a, b)) continue;
        diagSegs++;
        const key = `${route}|${a}|${b}`;
        const prev = scanned.get(key);
        if (prev) { prev.sheets.push(file); continue; }
        const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const brg = bearingDeg(a, b);
        const near = nearestShapeSeg(route, mid);
        scanned.set(key, {
          route, file, a, b, len, brg, off: offAxis2(brg), mid,
          shapeBearing: near ? bearingDeg(near.a, near.b) : null,
          shapeSegLen: near ? segLenM(near.a, near.b) : null,
          shapeDistMid: near ? near.d : null,
          shapeId: near?.shape_id ?? null, shapeDir: near?.dir ?? null,
          shapeA: near?.a ?? null, shapeB: near?.b ?? null,
          bearingDiff: near ? lineAngleDiff(brg, bearingDeg(near.a, near.b)) : null,
          endDistA: distToShape(route, a), endDistB: distToShape(route, b),
          sheets: [file],
        });
      }
    }
  }
}
const rows = [...scanned.values()];
say(`\n=== MAIN SCAN sheet-0/1-routes: segments >40m: ${totalSegs}, diagonal (15-75deg off axis): ${diagSegs} segment instances, ${rows.length} unique (route,endpoints)`);

// Top 40: worst bearing mismatch first (a drawn diagonal whose GTFS shape at its
// midpoint runs a different way), then longest. Also a by-length list is in JSON.
const byMismatch = [...rows].sort((x, y) =>
  ((y.bearingDiff ?? -1) - (x.bearingDiff ?? -1)) || (y.len - x.len));
const TOP = byMismatch.slice(0, 40);
say('\n--- TOP 40 diagonal drawn segments, by bearingDiff desc then length desc ---');
say('route | sheet(s) | lat,lon(mid) | len m | drawn brg | shape brg | brgDiff | shapeSegLen m | distMid-to-shape m | end dists to shape m (a,b) | shape_id/dir | endpoints');
for (const r of TOP) {
  say([
    r.route,
    r.sheets.map((s) => s.replace('sheet-', 'S').replace('-routes.geojson', '')).join('+'),
    `${fmt(r.mid[1], 5)},${fmt(r.mid[0], 5)}`,
    fmt(r.len),
    r.brg == null ? '-' : fmt(r.brg, 1),
    r.shapeBearing == null ? 'NO-SHAPE' : fmt(r.shapeBearing, 1),
    r.bearingDiff == null ? '-' : fmt(r.bearingDiff, 1),
    r.shapeSegLen == null ? '-' : fmt(r.shapeSegLen),
    r.shapeDistMid == null ? '-' : fmt(r.shapeDistMid),
    `${r.endDistA === Infinity ? 'inf' : fmt(r.endDistA)} , ${r.endDistB === Infinity ? 'inf' : fmt(r.endDistB)}`,
    `${r.shapeId ?? ''}/${r.shapeDir ?? ''}`,
    `${JSON.stringify(r.a)}->${JSON.stringify(r.b)}`,
  ].join(' | '));
}
say('\n--- same 40, by length desc (for reference) ---');
for (const r of [...TOP].sort((x, y) => y.len - x.len)) {
  say(`${r.route} len=${fmt(r.len)}m brgDiff=${r.bearingDiff == null ? '-' : fmt(r.bearingDiff, 1)} mid=${fmt(r.mid[1], 5)},${fmt(r.mid[0], 5)} ${JSON.stringify(r.a)}->${JSON.stringify(r.b)}`);
}
// summary stats
const withShape = rows.filter((r) => r.bearingDiff != null);
say(`\nsummary over ${rows.length} unique diagonal segments: with GTFS most-used shape: ${withShape.length}; no shape: ${rows.length - withShape.length}`);
for (const thr of [5, 15, 30, 45]) {
  say(`  bearingDiff > ${thr}deg: ${withShape.filter((r) => r.bearingDiff > thr).length}  (len>500m: ${withShape.filter((r) => r.bearingDiff > thr && r.len > 500).length})`);
}
say(`  routes with no GTFS most-used shape among diagonal segs: ${[...new Set(rows.filter((r) => r.bearingDiff == null).map((r) => r.route))].join(', ') || '(none)'}`);

// --- specific checks -----------------------------------------------------------
say('\n=== SPECIFIC CHECKS ===');
const TARGET_SEG = [[-104.97335, 39.75951], [-104.99338, 39.74427]];
function eqPt(a, b) { return Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9; }

say('\n-- exact target segment [-104.97335,39.75951]->[-104.99338,39.74427] in every sheet-*-routes file --');
for (const file of allSheetRouteFiles) {
  const fc = await loadGeo(file);
  for (const f of fc.features) {
    for (const part of partsOfFeature(f)) {
      for (let i = 1; i < part.length; i++) {
        const a = part[i - 1], b = part[i];
        if ((eqPt(a, TARGET_SEG[0]) && eqPt(b, TARGET_SEG[1])) || (eqPt(b, TARGET_SEG[0]) && eqPt(a, TARGET_SEG[1]))) {
          say(`  FOUND ${file} route=${f.properties.routes} ${JSON.stringify(a)}->${JSON.stringify(b)} len=${fmt(segLenM(a, b))}m brg=${fmt(bearingDeg(a, b), 1)}`);
        }
      }
    }
  }
}

function ptsNear(part, lon, lat, halfDeg = 0.012) {
  const idx = [];
  part.forEach((p, i) => { if (Math.abs(p[0] - lon) <= halfDeg && Math.abs(p[1] - lat) <= halfDeg) idx.push(i); });
  return idx;
}
function printStageNear(title, features, routePred, lon, lat) {
  say(`  [${title}]`);
  let any = false;
  features.forEach((f, fi) => {
    if (!routePred(f.properties)) return;
    partsOfFeature(f).forEach((part, pi) => {
      const idx = ptsNear(part, lon, lat);
      if (!idx.length) return;
      any = true;
      const lo = Math.max(0, Math.min(...idx) - 4), hi = Math.min(part.length - 1, Math.max(...idx) + 4);
      say(`    feat#${fi} props=${JSON.stringify(f.properties)} part${pi} (${part.length} pts) window ${lo}..${hi}:`);
      for (let i = lo; i <= hi; i++) {
        const seg = i > lo ? ` segLen=${fmt(segLenM(part[i - 1], part[i]))}m brg=${fmt(bearingDeg(part[i - 1], part[i]), 1)}` : '';
        say(`      [${i}] ${JSON.stringify(part[i])}${seg}`);
      }
    });
  });
  if (!any) say('    (no points within 0.012deg box)');
}
function diagonalSegsNear(title, features, routePred, lon, lat, halfDeg = 0.006) {
  say(`  [${title}] diagonal segs >40m with midpoint in box:`);
  const hits = [];
  features.forEach((f, fi) => {
    if (!routePred(f.properties)) return;
    partsOfFeature(f).forEach((part, pi) => {
      for (let i = 1; i < part.length; i++) {
        const a = part[i - 1], b = part[i], len = segLenM(a, b);
        if (len <= 40 || !isDiagonal(a, b)) continue;
        const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (Math.abs(mid[0] - lon) <= halfDeg && Math.abs(mid[1] - lat) <= halfDeg) {
          hits.push({ len, fi, pi, i, props: f.properties, a, b, brg: bearingDeg(a, b) });
        }
      }
    });
  });
  hits.sort((x, y) => y.len - x.len);
  if (!hits.length) say('    (none)');
  for (const h of hits.slice(0, 25)) {
    say(`    len=${fmt(h.len)}m brg=${fmt(h.brg, 1)} feat#${h.fi} part${h.pi}[${h.i - 1}->${h.i}] props=${JSON.stringify(h.props)} ${JSON.stringify(h.a)}->${JSON.stringify(h.b)}`);
  }
  return hits;
}

const checks = [
  { route: '43', lon: -104.983, lat: 39.752, note: 'MLK Blvd (route 43), target segment above' },
  { route: '38', lon: -104.983, lat: 39.752, note: 'West 38th Avenue, same place' },
  { route: 'ART', lon: -104.981, lat: 39.762, note: 'route ART at 39.762,-104.981' },
];
for (const c of checks) {
  say(`\n--- route ${c.route} near lat ${c.lat}, lon ${c.lon} (${c.note}) ---`);
  // GTFS most-used shapes
  const used = mostUsed.get(c.route);
  say(`  GTFS most-used shapes for route_short_name=${c.route}: ${used ? used.map((s) => `${s.shape_id} dir=${s.direction_id} trips=${s.trips} pts=${s.pts.length}`).join('; ') : 'NONE (no route_short_name match)'}`);
  if (!used) {
    // show any gtfs route containing this short name
    const nearNames = gtfsRoutes.filter((r) => (r.route_short_name || '').includes(c.route) || r.route_id.includes(c.route));
    say(`    gtfs routes.txt rows matching: ${JSON.stringify(nearNames.slice(0, 10))}`);
  } else {
    for (const s of used) {
      const idx = ptsNear(s.pts, c.lon, c.latmirror ?? c.lat, 0.012);
      const idx2 = ptsNear(s.pts, c.lon, c.lat, 0.012);
      say(`    shape ${s.shape_id} dir=${s.direction_id}: points near (${idx2.length} in box):`);
      if (idx2.length) {
        const lo = Math.max(0, Math.min(...idx2) - 4), hi = Math.min(s.pts.length - 1, Math.max(...idx2) + 4);
        for (let i = lo; i <= hi; i++) {
          const seg = i > lo ? ` segLen=${fmt(segLenM(s.pts[i - 1], s.pts[i]))}m brg=${fmt(bearingDeg(s.pts[i - 1], s.pts[i]), 1)}` : '';
          say(`      [${i}] ${JSON.stringify(s.pts[i])}${seg}`);
        }
      } else {
        // nearest point on shape
        let best = null;
        s.pts.forEach((p, i) => { const d = segLenM([c.lon, c.lat], p); if (!best || d < best.d) best = { d, i, p }; });
        say(`      (none in box; nearest pt [${best.i}] ${JSON.stringify(best.p)} ${fmt(best.d)}m away)`);
      }
    }
    const mid = [c.lon, c.lat];
    const near = nearestShapeSeg(c.route, mid);
    if (near) {
      say(`    GTFS nearest seg to midpoint: shape=${near.shape_id} dir=${near.dir} ${JSON.stringify(near.a)}->${JSON.stringify(near.b)} len=${fmt(segLenM(near.a, near.b))}m brg=${fmt(bearingDeg(near.a, near.b), 1)} dist=${fmt(near.d)}m`);
      say(`    GTFS dist from sheet target endpoints (if route 43): A=${fmt(distToShape(c.route, TARGET_SEG[0]))}m B=${fmt(distToShape(c.route, TARGET_SEG[1]))}m mid=${fmt(distToShape(c.route, [(TARGET_SEG[0][0] + TARGET_SEG[1][0]) / 2, (TARGET_SEG[0][1] + TARGET_SEG[1][1]) / 2]))}m (route=${c.route} most-used shapes)`);
    }
  }
  // routes.geojson
  printStageNear('routes.geojson', routesGeo.features, (p) => p.route === c.route, c.lon, c.lat);
  // streets.geojson
  if (streetsGeo) printStageNear('streets.geojson', streetsGeo.features, (p) => String(p.routes ?? '').split(' ').includes(c.route), c.lon, c.lat);
  // sheet bus (sheet-0.geojson kind=bus)
  const s0 = await loadGeo('sheet-0.geojson').catch(() => null);
  if (s0) printStageNear('sheet-0.geojson (kind=bus)', s0.features, (p) => p.kind === 'bus' && String(p.routes ?? '').split(/[, ]+/).includes(c.route), c.lon, c.lat);
  const s1 = await loadGeo('sheet-1.geojson').catch(() => null);
  if (s1) printStageNear('sheet-1.geojson (kind=bus)', s1.features, (p) => p.kind === 'bus' && String(p.routes ?? '').split(/[, ]+/).includes(c.route), c.lon, c.lat);
  // sheet routes
  const s0r = await loadGeo('sheet-0-routes.geojson').catch(() => null);
  if (s0r) printStageNear('sheet-0-routes.geojson', s0r.features, (p) => String(p.routes ?? '') === c.route, c.lon, c.lat);
  // diagonal summary per stage at this midpoint
  say(`  diagonal-seg summary near midpoint (${c.route}):`);
  diagonalSegsNear('routes.geojson', routesGeo.features, (p) => p.route === c.route, c.lon, c.lat);
  if (streetsGeo) diagonalSegsNear('streets.geojson', streetsGeo.features, (p) => String(p.routes ?? '').split(' ').includes(c.route), c.lon, c.lat);
  if (s0) diagonalSegsNear('sheet-0.geojson bus', s0.features, (p) => p.kind === 'bus' && String(p.routes ?? '').split(/[, ]+/).includes(c.route), c.lon, c.lat);
  if (s0r) diagonalSegsNear('sheet-0-routes', s0r.features, (p) => String(p.routes ?? '') === c.route, c.lon, c.lat);
  if (used) {
    const fakeFeats = used.map((s) => ({ properties: { route: c.route, shape_id: s.shape_id, dir: s.direction_id }, geometry: { type: 'LineString', coordinates: s.pts } }));
    diagonalSegsNear('GTFS most-used shapes', fakeFeats, () => true, c.lon, c.lat);
  }
}

// deviation of routes.geojson intermediate points from the sheet straight target line (route 43)
say('\n--- deviation: routes.geojson route-43 part7 intermediates vs sheet target straight line ---');
{
  const f43 = routesGeo.features.find((f) => f.properties.route === '43');
  const part = partsOfFeature(f43).find((p) => p.some((q) => eqPt(q, TARGET_SEG[0])) && p.some((q) => eqPt(q, TARGET_SEG[1])));
  if (part) {
    const A = proj(TARGET_SEG[0]), B = proj(TARGET_SEG[1]);
    const i0 = part.findIndex((q) => eqPt(q, TARGET_SEG[0])), i1 = part.findIndex((q) => eqPt(q, TARGET_SEG[1]));
    say(`  part indices ${i0}..${i1} of ${part.length}:`);
    for (let i = i0; i <= i1; i++) {
      const P = proj(part[i]);
      const hit = closestOnSegmentM(P, A, B);
      say(`    [${i}] ${JSON.stringify(part[i])} dist-to-sheet-line=${fmt(hit.d, 1)}m t=${fmt(hit.t, 3)}`);
    }
  } else say('  (no single routes.geojson part contains both target endpoints)');
}

// --- verdict helpers: for target segment, first stage where endpoints join in ONE segment
say('\n=== STAGE CHECK for target segment (route 43) ===');
say('GTFS: nearest seg to mid printed above; routes/streets/sheet-0 bus/sheet-0-routes diagonal summaries above.');
say('See diagnose-518.txt sections SPECIFIC CHECKS route 43 for per-stage windows.');

await writeFile('diagnose-518.txt', lines.join('\n') + '\n');
await writeFile('diagnose-518.json', JSON.stringify({
  gtfsSha256: gtfs.sha256, gtfsBytes: gtfs.bytes,
  totalSegsOver40m: totalSegs, diagonalSegInstances: diagSegs, uniqueDiagonal: rows.length,
  top40ByMismatch: TOP,
  allUniqueDiagonalSortedByLen: [...rows].sort((a, b) => b.len - a.len),
}, null, 1));
say('\nwrote diagnose-518.txt and diagnose-518.json');
