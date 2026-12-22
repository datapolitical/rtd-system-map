// Does every drawn line's weight/tier match its real GTFS headways? (#590)
//
//   node qa/frequency.mjs [--data DIR] [--gtfs ZIP]   (npm run check:frequency)
//   node qa/frequency.mjs --plant                     (recall proof, below)
//
// No browser. The GTFS feed (RTD_GTFS_ZIP, else qa/.scratch/gtfs.zip, downloaded
// there once) is re-measured with the build's own rules, read from the build
// modules, never copied here: routeFrequency + tierOf (scripts/lib/gtfs.mjs,
// the weekday 9am-3pm window and its 15/30/60 breaks), busStretches
// (scripts/lib/stretches.mjs, frequency by stretch along the drawn line) and
// buildStreets (scripts/lib/streets.mjs, buses per hour along a street, classed
// by classOf in public/js/frequency.js). Those GTFS-implied values are compared
// with what the built data carries, level by level:
//
// - route:   routes.geojson `route_tier`/`route_wk` against routeFrequency's
//            weekday tier/headway for that route (exact). A route the build
//            draws from another agency's feed (meta.json sources' `drawn`, the
//            HOP) is not judged: this check reads RTD's feed only;
// - stretch: each bus stretch's `tier` against busStretches re-run on the
//            shipped stretches' geometry, sampled along the stretch (a
//            mismatch needs most samples to disagree: stretch joins move);
// - street:  streets.geojson `cls`/`n`/`tier` against buildStreets re-run
//            (buses per hour merged from actual departures, so the class
//            agrees to within one class; two or more classes out is a fault),
//            plus `cls` within one class of classOf(`bph`) (`bph` is written
//            rounded, which alone can move it one class at a boundary), and
//            only on a street at least CLASS_MIN metres long: shorter pieces
//            may take a neighbour's class by the drawing's smoothing rule
//            (scripts/lib/streets.mjs, smoothClasses). A
//            street with fewer than two samples (under about 500 m) is not
//            judged against the re-run: re-cutting the shipped stretches
//            shifts run boundaries by more than that; its routes are still
//            judged above, and its sheet pieces below.
// - sheet:   sheet-*.geojson bus lines' `cls` and `tier` against the
//            GTFS-implied values of the shipped street each piece was drawn
//            from (found by place within the sheet's own fold distance,
//            mergeMetresAt in scripts/lib/sheets.mjs; the street level above
//            is what ties that street to GTFS). A piece shorter than the
//            drawing's blip (SIZES.busBlip) may legitimately take the class
//            of the stretches it joins, so its class is not judged; its tier
//            still is. bus-pair lines are judged the same way on
//            `acls`/`xcls` against the street's `split`.
//
// Representative dates are the build's own (meta.json `dates`), rebuilt from
// the feed's calendar, so a clean build compares clean. If the feed on disk
// is not the feed meta.json says the build used (sha256), the check exits 2:
// rebuild the data first. Exit 1 when any mismatch is found.
//
// --plant proves recall on the live build's data: a clean control must pass,
// then three faults are planted in copies (a frequent route's stretch drawn
// hourly, an hourly street drawn frequent on a sheet, a part-time street drawn
// all-day on a sheet) and each must be caught. Targets are picked by the
// properties above, never by route number.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGtfs, readCsv, representativeDates, routeFrequency, tierOf } from '../scripts/lib/gtfs.mjs';
import { busStretches } from '../scripts/lib/stretches.mjs';
import { buildStreets, CLASS_MIN } from '../scripts/lib/streets.mjs';
import { airportRoutes, mergeMetresAt, metresPerPixel, SIZES } from '../scripts/lib/sheets.mjs';
import { classOf, STREET_CLASSES } from '../public/js/frequency.js';
import { DRAWINGS } from '../public/js/sheets/style.js';
import { partsOf } from '../scripts/lib/geom.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GTFS_URL = 'https://www.rtd-denver.com/files/gtfs/google_transit.zip';
// Strongest first in STREET_CLASSES; rank here weakest (0) to strongest, the
// order the sheets use, derived from that table rather than restated.
const CLASS_RANK = Object.fromEntries([...STREET_CLASSES].reverse().map((c, i) => [c.id, i]));
const SAMPLE_STEP = 250; // metres between samples along a feature
const NEAR_METRES = 150; // a re-measured feature this far from the shipped one is the same piece
const SLACK = 30; // metres left for the two sources' own differences (qa/accuracy.mjs)

const words = (s) => String(s ?? '').split(/[\s,]+/).filter(Boolean);
const routeKey = (routes) => [...new Set(words(routes))].sort().join(' ');

/** GTFS route_id -> the map route that draws it, from the built routes' own `gtfs` names. */
export function groupOfFromRoutes(routes, gtfsRoutes) {
  const groupOf = new Map();
  for (const f of routes) {
    const p = f.properties;
    const names = new Set([p.route, p.code, ...words(p.gtfs)].filter(Boolean));
    for (const r of gtfsRoutes) {
      if (!names.has(r.route_short_name) && !names.has(r.route_id)) continue;
      if (!groupOf.has(r.route_id)) groupOf.set(r.route_id, p.route);
    }
  }
  return groupOf;
}

/** The build's representative days (meta.json `dates`) rebuilt from the feed's calendar. */
export function datesFromMeta(text, metaDates) {
  const fields = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const calendar = readCsv(text['calendar.txt']);
  return Object.fromEntries(Object.entries(metaDates).map(([kind, date]) => {
    const [y, mo, d] = date.split('-').map(Number);
    const ymd = date.replaceAll('-', '');
    const weekday = fields[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()];
    const services = calendar
      .filter((c) => c.start_date <= ymd && ymd <= c.end_date && c[weekday] === '1')
      .map((c) => c.service_id)
      .sort();
    return [kind, { date, services }];
  }));
}

/**
 * What the GTFS feed implies, measured with the build's own passes over the
 * shipped geometry: per-route weekday frequency, stretch tiers, and streets
 * with buses per hour. `data` is { routes, places?, stopsCoords? }.
 */
export function impliedFromGtfs(text, dates, data) {
  const gtfsRoutes = readCsv(text['routes.txt']);
  const groupOf = groupOfFromRoutes(data.routes, gtfsRoutes);
  const grouped = (id) => groupOf.get(id) ?? id;
  const stopTimes = new Map();
  const freq = routeFrequency(text, dates, grouped, {
    stopTimes,
    keep: (t) => Boolean(t.shape_id && groupOf.has(t.route_id)),
  });
  // busStretches takes one feature per bus route at its whole-route tier: the
  // shipped stretches' pieces joined back into that route's drawn line.
  const byRoute = new Map();
  for (const f of data.routes.filter((f) => f.properties.mode === 'bus')) {
    (byRoute.get(f.properties.route) ?? byRoute.set(f.properties.route, []).get(f.properties.route)).push(f);
  }
  const merged = [...byRoute].map(([route, fs]) => ({
    type: 'Feature',
    geometry: { type: 'MultiLineString', coordinates: fs.flatMap((f) => partsOf(f.geometry)) },
    properties: { ...fs[0].properties, route, tier: fs[0].properties.route_tier ?? fs[0].properties.tier, wk: fs[0].properties.route_wk ?? fs[0].properties.wk },
  }));
  const split = busStretches(merged, text, dates, grouped, { stopTimes });
  let apart = new Set();
  try { apart = airportRoutes({ features: data.routes }); } catch { apart = new Set(); }
  const built = buildStreets(split.features, split.loads, {
    places: data.places ?? [],
    stops: data.stopsCoords ?? [],
    apart,
  });
  return { freq, groupOf, gtfsRoutes, stretches: split.features, streets: built.streets };
}

// --- geometry helpers (metres, flat plane at the data's own first point) --

function projector(routes) {
  let origin = [0, 0];
  for (const f of routes ?? []) {
    const part = partsOf(f.geometry).find((p) => p.length);
    if (part) { origin = part[0]; break; }
  }
  const kx = 111320 * Math.cos((origin[1] * Math.PI) / 180);
  const ky = 111320;
  return {
    xy: ([lon, lat]) => [(lon - origin[0]) * kx, (lat - origin[1]) * ky],
    lat0: origin[1],
  };
}

function samplesOf(geometry, xy, step = SAMPLE_STEP) {
  const out = [];
  for (const part of partsOf(geometry)) {
    if (part.length < 2) continue;
    const pts = part.map(xy);
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = cum.at(-1) || 0;
    const n = Math.max(1, Math.round(total / step));
    for (let k = 0; k < n; k++) {
      const at = (total * (k + 0.5)) / n;
      let i = 1;
      while (i < cum.length - 1 && cum[i] < at) i++;
      const t = (at - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
      out.push([part[i - 1][0] + t * (part[i][0] - part[i - 1][0]), part[i - 1][1] + t * (part[i][1] - part[i - 1][1])]);
    }
  }
  return out;
}

const lengthOf = (geometry, xy) =>
  partsOf(geometry).reduce((sum, part) => {
    const pts = part.map(xy);
    for (let i = 1; i < pts.length; i++) sum += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return sum;
  }, 0);

function projectedParts(geometry, xy) {
  return partsOf(geometry).map((part) => part.map(xy));
}

function distanceToParts(p, parts) {
  let best = Infinity;
  for (const part of parts) {
    for (let i = 1; i < part.length; i++) {
      const [a, b] = [part[i - 1], part[i]];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
    }
  }
  return best;
}

/** Features in a grid cell index, for nearest-within-radius lookups. */
class Grid {
  constructor(cell = 250) { this.cell = cell; this.map = new Map(); }
  key(x, y) { return `${Math.floor(x / this.cell)},${Math.floor(y / this.cell)}`; }
  add(item, parts) {
    const keys = new Set();
    for (const part of parts) {
      for (let i = 0; i < part.length; i++) {
        const [a, b] = [part[i], part[i + 1] ?? part[i]];
        const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (this.cell / 2)));
        for (let k = 0; k <= steps; k++) keys.add(this.key(a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps));
      }
    }
    for (const k of keys) (this.map.get(k) ?? this.map.set(k, []).get(k)).push(item);
  }
  near(p, radius) {
    const out = new Set();
    const span = Math.ceil(radius / this.cell);
    const [cx, cy] = [Math.floor(p[0] / this.cell), Math.floor(p[1] / this.cell)];
    for (let dx = -span; dx <= span; dx++) for (let dy = -span; dy <= span; dy++) {
      for (const item of this.map.get(`${cx + dx},${cy + dy}`) ?? []) out.add(item);
    }
    return out;
  }
}

const majority = (xs) => {
  const counts = new Map();
  for (const x of xs) counts.set(x, (counts.get(x) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
};

/**
 * Compare built `data` ({ routes, streets, sheets: [{ id, zoom?, features }] })
 * with GTFS-implied values from impliedFromGtfs. Returns { mismatches, counts }.
 */
export function checkData(data, implied) {
  const mismatches = [];
  const counts = { route: 0, stretch: 0, street: 0, sheet: 0, pair: 0, skipped: 0, extra: 0 };
  const { xy, lat0 } = projector(data.routes);
  const partsCache = new Map();
  const parts = (f) => partsCache.get(f) ?? partsCache.set(f, projectedParts(f.geometry, xy)).get(f);
  const at = (lonlat) => xy(lonlat);

  // Route: whole-route tier/headway, exact.
  const uniq = new Map();
  for (const f of data.routes) if (!uniq.has(f.properties.route)) uniq.set(f.properties.route, f.properties);
  const groupedTo = new Map();
  for (const [id, route] of implied.groupOf) (groupedTo.get(route) ?? groupedTo.set(route, []).get(route)).push(id);
  // Lines the build draws from another agency's feed (the City of Boulder's
  // HOP): this check reads RTD's feed only, so it cannot judge them. They are
  // named in the build's meta.json sources, each with the lines it draws.
  const extraDrawn = new Set(Object.values(data.meta?.sources ?? {}).flatMap((s) => s?.drawn ?? []));
  for (const [route, p] of uniq) {
    counts.route++;
    const found = groupedTo.get(route) ?? [];
    const day = implied.freq.get(route)?.weekday;
    if (!found.length && extraDrawn.has(route)) { counts.extra++; continue; }
    const impliedTier = found.length ? tierOf(day) : 'unknown';
    const impliedWk = day?.headway ?? null;
    const carriedTier = p.route_tier ?? p.tier;
    const carriedWk = p.route_wk ?? p.wk ?? null;
    if (carriedTier !== impliedTier || carriedWk !== impliedWk) {
      mismatches.push({
        level: 'route', route, target: `route ${route}`,
        carried: `${carriedTier} every ${carriedWk ?? '—'} min`, implied: `${impliedTier} every ${impliedWk ?? '—'} min`,
        text: `route ${route}: drawn ${carriedTier} (${carriedWk ?? 'no'} min), GTFS weekday 9am-3pm gives ${impliedTier} (${impliedWk ?? 'no'} min)`,
      });
    }
  }

  // Stretch: sampled along each shipped stretch against the re-measured ones.
  const rerunByRoute = new Map();
  for (const f of implied.stretches) (rerunByRoute.get(f.properties.route) ?? rerunByRoute.set(f.properties.route, []).get(f.properties.route)).push(f);
  const rerunTierAt = (route, point) => {
    let best = null, bestD = Infinity;
    for (const c of rerunByRoute.get(route) ?? []) {
      const d = distanceToParts(at(point), parts(c));
      if (d < bestD) { bestD = d; best = c; }
    }
    return best && bestD <= NEAR_METRES ? best.properties.tier : null;
  };
  for (const f of data.routes.filter((f) => f.properties.mode === 'bus')) {
    counts.stretch++;
    const ss = samplesOf(f.geometry, xy).map((p) => rerunTierAt(f.properties.route, p)).filter(Boolean);
    if (!ss.length || ss.length * 2 < samplesOf(f.geometry, xy).length) { counts.skipped++; continue; }
    const wrong = ss.filter((t) => t !== f.properties.tier).length;
    if (wrong * 2 > ss.length) {
      mismatches.push({
        level: 'stretch', route: f.properties.route, target: `route ${f.properties.route} stretch ${f.properties.stretch ?? 0}`,
        carried: f.properties.tier, implied: majority(ss),
        text: `route ${f.properties.route} stretch ${f.properties.stretch ?? 0}: drawn ${f.properties.tier}, GTFS along this stretch gives ${majority(ss)} (${wrong}/${ss.length} samples)`,
      });
    }
  }

  // Streets: streets.geojson against the re-measured streets, by majority of samples.
  // The GTFS-implied class/tier of each shipped street is kept for the sheet
  // level below, which finds a sheet piece's street by place. A street with
  // fewer than two samples (under about 500 m) is not judged against the
  // re-measured streets: re-cutting the shipped stretches shifts run
  // boundaries by more than that, so a short street's re-measured class is
  // whoever it now lands on. Its routes are still judged at route/stretch
  // level, and its sheet pieces against the street itself.
  const streetGrid = new Grid();
  for (const f of implied.streets) streetGrid.add(f, parts(f));
  const sameRoutes = (point, key) => {
    let best = null, bestD = Infinity;
    for (const c of streetGrid.near(at(point), NEAR_METRES)) {
      if (routeKey(c.properties.routes) !== key) continue;
      const d = distanceToParts(at(point), parts(c));
      if (d <= NEAR_METRES && d < bestD) { bestD = d; best = c; }
    }
    return best;
  };
  const impliedByStreet = new Map();
  for (const f of data.streets ?? []) {
    const p = f.properties;
    counts.street++;
    const len = Math.round(lengthOf(f.geometry, xy));
    // `bph` is written rounded to a tenth, so classOf(it) can sit one class
    // out at a boundary; two classes out is a fault. A piece shorter than
    // CLASS_MIN is not judged: the drawing smooths a class holding under
    // CLASS_MIN metres into its neighbour's (scripts/lib/streets.mjs,
    // smoothClasses), so a short piece may carry a class several steps from
    // its own bph by design. The street-level re-run below still compares it.
    if (len >= CLASS_MIN && p.bph != null && Math.abs((CLASS_RANK[p.cls] ?? 0) - (CLASS_RANK[classOf(p.bph)] ?? 0)) >= 2) {
      mismatches.push({
        level: 'street', target: `street ${p.routes}`, len,
        carried: p.cls, implied: classOf(p.bph),
        text: `street "${p.routes}": drawn class ${p.cls} but its ${p.bph} buses/hour class ${classOf(p.bph)}`,
      });
    }
    const samples = samplesOf(f.geometry, xy);
    const matched = samples.map((s) => sameRoutes(s, routeKey(p.routes))).filter(Boolean);
    if (!matched.length || matched.length * 2 < samples.length) { counts.skipped++; continue; }
    const cls = majority(matched.map((c) => c.properties.cls));
    const n = majority(matched.map((c) => c.properties.n));
    const tier = majority(matched.map((c) => c.properties.tier ?? null));
    const splitMatched = matched.filter((c) => c.properties.split);
    const split = splitMatched.length && splitMatched.length * 2 >= matched.length
      ? { a: majority(splitMatched.map((c) => c.properties.split.a)), x: majority(splitMatched.map((c) => c.properties.split.x)) }
      : null;
    if (samples.length >= 2) impliedByStreet.set(f, { cls, n, tier, split });
    if (samples.length < 2) { counts.skipped++; continue; }
    if (Math.abs((CLASS_RANK[p.cls] ?? 0) - (CLASS_RANK[cls] ?? 0)) >= 2) {
      mismatches.push({
        level: 'street', target: `street ${p.routes}`, len,
        carried: p.cls, implied: cls,
        text: `street "${p.routes}": drawn class ${p.cls}, GTFS buses along it give ${cls}`,
      });
    }
    if (p.n !== n) {
      mismatches.push({
        level: 'street', target: `street ${p.routes}`, len,
        carried: `n=${p.n}`, implied: `n=${n}`,
        text: `street "${p.routes}": drawn with ${p.n} all-day routes, GTFS gives ${n} at this stretch of street`,
      });
    }
    if ((p.tier ?? null) !== tier) {
      mismatches.push({
        level: 'street', target: `street ${p.routes}`, len,
        carried: p.tier ?? 'all-day', implied: tier ?? 'all-day',
        text: `street "${p.routes}": drawn ${p.tier ?? 'all-day'}, GTFS gives ${tier ?? 'all-day'} here`,
      });
    }
  }

  // Sheets: bus lines against the GTFS-implied streets at the same place.
  // Each piece is judged against every shipped street near it whose routes
  // overlap it (superset, subset, or at least half its routes): its class
  // stands only when no such street is within one class of it, its tier
  // only when those streets do not all agree on another tier. That is the
  // drawing's own licence at work (folding onto a kept street, cutting
  // where routes join/leave, gathering pieces end to end, re-weighting a
  // short piece to the stretches it joins) made explicit: a piece the
  // drawing could have taken from any street here is not judged, and every
  // such skip is counted. Only pieces with at least two samples are judged
  // at all. The streets themselves are tied to GTFS at street level above;
  // where a street was too short to measure there, its own drawn values
  // stand in here, still covered at route/stretch level.
  const shippedGrid = new Grid();
  for (const f of data.streets ?? []) shippedGrid.add(f, parts(f));
  // A sheet piece may come from a street carrying more routes than it lists
  // (cut where routes join/leave), fewer (routes folded onto a kept street),
  // or several streets gathered end to end, so a piece is judged against
  // every shipped street near it whose routes overlap its own that way: a
  // mismatch stands only when no such street explains the drawn class/tier.
  const overlaps = (streetRoutes, pieceRoutes) => {
    const mine = new Set(streetRoutes);
    const hit = pieceRoutes.filter((r) => mine.has(r)).length;
    return hit > 0 && (hit === mine.size || hit === pieceRoutes.length || hit * 2 >= pieceRoutes.length);
  };
  for (const sheet of data.sheets ?? []) {
    const zoom = sheet.zoom ?? DRAWINGS.find((d) => d.id === Number(sheet.id))?.zoom;
    const fold = zoom != null ? mergeMetresAt(zoom, lat0) : 0;
    const cap = fold + SLACK + 3 * (zoom != null ? metresPerPixel(lat0, zoom) : 0);
    const blip = zoom != null ? Math.max(SIZES.busBlipMetres ?? 120, SIZES.busBlip * metresPerPixel(lat0, zoom)) : 120;
    for (const f of sheet.features.filter((f) => f.properties.kind === 'bus' || f.properties.kind === 'bus-pair')) {
      const p = f.properties;
      const routes = words(p.routes);
      const samples = samplesOf(f.geometry, xy);
      const short = lengthOf(f.geometry, xy) <= blip;
      const judgeCls = (carried, impliedClasses, what) => {
        if (carried == null || short || !impliedClasses.length) return;
        if (impliedClasses.every((c) => c != null && Math.abs((CLASS_RANK[carried] ?? 0) - (CLASS_RANK[c] ?? 0)) >= 2)) {
          mismatches.push({
            level: p.kind === 'bus-pair' ? 'pair' : 'sheet', sheet: String(sheet.id), target: `sheet ${sheet.id} "${p.routes}"`,
            carried, implied: majority(impliedClasses),
            text: `sheet ${sheet.id} "${p.routes}": ${what} drawn ${carried}, GTFS along this street gives ${majority(impliedClasses)}`,
          });
        }
      };
      const radius = cap;
      const candidatesNear = (where) => {
        const found = new Set();
        let covered = 0;
        for (const s of samples) {
          let any = false;
          for (const c of shippedGrid.near(at(s), radius)) {
            if (!where(c)) continue;
            if (distanceToParts(at(s), parts(c)) > radius) continue;
            found.add(c);
            any = true;
          }
          if (any) covered++;
        }
        return { found: [...found], covered };
      };
      const splitOf = (c) => impliedByStreet.get(c)?.split ?? c.properties.split;
      if (p.kind === 'bus-pair') {
        counts.pair++;
        const { found, covered } = candidatesNear((c) => c.properties.split && routes.every((r) => words(c.properties.routes).includes(r)));
        if (samples.length < 2 || covered * 2 < samples.length) { counts.skipped++; continue; }
        judgeCls(p.acls, [...new Set(found)].map((c) => splitOf(c)?.a), 'airport line class');
        judgeCls(p.xcls, [...new Set(found)].map((c) => splitOf(c)?.x), 'the other line class');
        continue;
      }
      counts.sheet++;
      const { found, covered } = candidatesNear((c) => overlaps(words(c.properties.routes), routes));
      if (samples.length < 2 || covered * 2 < samples.length) { counts.skipped++; continue; }
      judgeCls(p.cls, found.map((c) => impliedByStreet.get(c)?.cls ?? c.properties.cls), 'street class');
      if (p.acls != null || p.xcls != null) {
        counts.pair++;
        const splits = found.filter((c) => splitOf(c));
        // The drawing caps each side line at the street's own class (pairOf
        // in scripts/lib/sheets.mjs), so the implied side classes are capped
        // at this piece's class the same way.
        const capped = (v) => (v != null && p.cls != null && (CLASS_RANK[v] ?? 0) > (CLASS_RANK[p.cls] ?? 0) ? p.cls : v);
        judgeCls(p.acls, splits.map((c) => capped(splitOf(c).a)), 'airport line class');
        judgeCls(p.xcls, splits.map((c) => capped(splitOf(c).x)), 'the other line class');
      }
      const tiers = found.map((c) => impliedByStreet.get(c)?.tier ?? c.properties.tier ?? null);
      if (tiers.length && tiers.every((t) => t === tiers[0]) && (p.tier ?? null) !== tiers[0]) {
        mismatches.push({
          level: 'sheet', sheet: String(sheet.id), target: `sheet ${sheet.id} "${p.routes}"`,
          carried: p.tier ?? 'all-day', implied: tiers[0] ?? 'all-day',
          text: `sheet ${sheet.id} "${p.routes}": drawn ${p.tier ?? 'all-day'}, GTFS along this street gives ${tiers[0] ?? 'all-day'}`,
        });
      }
    }
  }
  return { mismatches, counts };
}

/** The whole check: measure the feed, then compare the built data with it. */
export function frequencyCheck({ text, dates, data }) {
  return checkData(data, impliedFromGtfs(text, dates, data));
}

// --- planted faults (--plant) ----------------------------------------------

export function plantFaults(data, xyInfo) {
  const { xy } = xyInfo ?? projector(data.routes);
  const longest = (features, where) => features.filter(where).sort((a, b) => lengthOf(b.geometry, xy) - lengthOf(a.geometry, xy))[0];
  const clone = () => structuredClone(data);
  const plants = [];

  {
    const d = clone();
    const f = longest(d.routes.filter((f) => f.properties.mode === 'bus'), (f) => f.properties.tier === 'frequent');
    if (f) {
      f.properties.tier = 'hourly';
      plants.push({ name: `frequent route ${f.properties.route} stretch drawn hourly`, data: d, caught: (m) => m.level === 'stretch' && m.route === f.properties.route });
    }
  }
  // Sheet plants are picked on the finest sheet that has a qualifying piece:
  // there the fold distance is smallest, so the piece's street is unambiguous.
  {
    const d = clone();
    let found = null;
    for (const sheet of [...d.sheets].sort((a, b) => Number(b.id) - Number(a.id))) {
      const f = longest(sheet.features, (f) => f.properties.kind === 'bus' && f.properties.cls === 'c60' && !f.properties.tier && words(f.properties.routes).length === 1 && lengthOf(f.geometry, xy) >= 2 * SAMPLE_STEP);
      if (f) { found = { sheet, f }; break; }
    }
    if (found) {
      found.f.properties.cls = 'c15';
      plants.push({ name: `hourly street "${found.f.properties.routes}" drawn frequent (sheet ${found.sheet.id} class c15)`, data: d, caught: (m) => m.level === 'sheet' && String(m.sheet) === String(found.sheet.id) && m.target.includes(found.f.properties.routes) });
    }
  }
  {
    const d = clone();
    let found = null;
    for (const sheet of [...d.sheets].sort((a, b) => Number(b.id) - Number(a.id))) {
      const f = longest(sheet.features, (f) => f.properties.kind === 'bus' && Boolean(f.properties.tier) && lengthOf(f.geometry, xy) >= 2 * SAMPLE_STEP);
      if (f) { found = { sheet, f }; break; }
    }
    if (found) {
      const p = found.f.properties;
      delete p.tier;
      p.cls = 'c15';
      p.n = words(p.routes).length;
      p.hw = 15;
      plants.push({ name: `part-time street "${p.routes}" drawn all-day (sheet ${found.sheet.id})`, data: d, caught: (m) => m.level === 'sheet' && String(m.sheet) === String(found.sheet.id) && m.target.includes(p.routes) });
    }
  }
  return plants;
}

// --- command line ------------------------------------------------------------

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const readFeatures = (file) => readJson(file).features ?? [];

async function loadBuilt(dir) {
  const meta = fs.existsSync(path.join(dir, 'meta.json')) ? readJson(path.join(dir, 'meta.json')) : null;
  const routes = readFeatures(path.join(dir, 'routes.geojson'));
  const streets = readFeatures(path.join(dir, 'streets.geojson'));
  const sheets = fs.readdirSync(dir)
    .filter((name) => /^sheet-[\d.]+\.geojson$/.test(name))
    .sort()
    .map((name) => ({ id: Number(name.match(/^sheet-([\d.]+)\.geojson$/)[1]), features: readFeatures(path.join(dir, name)) }));
  const coords = (name) => fs.existsSync(path.join(dir, name))
    ? readFeatures(path.join(dir, name)).map((f) => f.geometry.coordinates).filter((c) => Array.isArray(c[0]) && typeof c[0][0] === 'number')
    : [];
  return {
    meta, routes, streets, sheets,
    places: [...coords('stations.geojson'), ...coords('facilities.geojson')],
    stopsCoords: coords('stops.geojson'),
  };
}

const denverToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver' }).format(new Date());

async function main(args) {
  const arg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
  const dir = path.resolve(arg('--data') ?? path.join(ROOT, 'public/data'));
  const data = await loadBuilt(dir);
  const url = data.meta?.sources?.gtfs?.url ?? GTFS_URL;
  const cache = arg('--gtfs') ? path.resolve(arg('--gtfs')) : (process.env.RTD_GTFS_ZIP ?? path.join(ROOT, 'qa/.scratch/gtfs.zip'));
  const gtfs = await loadGtfs(url, cache);
  const builtSha = data.meta?.sources?.gtfs?.sha256;
  if (builtSha && gtfs.sha256 !== builtSha) {
    console.error(`frequency: the feed at ${url} is not the feed this build used (meta.json sha256 ${builtSha}, feed sha256 ${gtfs.sha256}). Rebuild the data (npm run build:data) before checking tiers against it.`);
    process.exitCode = 2;
    return;
  }
  const dates = data.meta?.dates ? datesFromMeta(gtfs.text, data.meta.dates) : representativeDates(gtfs.text, new Date(`${denverToday()}T00:00:00Z`));
  const implied = impliedFromGtfs(gtfs.text, dates, data);
  const ran = (d, what) => {
    const r = checkData(d, implied);
    console.log(`${what}: ${r.counts.route} routes (${r.counts.extra} from extra feeds, not judged here), ${r.counts.stretch} stretches, ${r.counts.street} streets, ${r.counts.sheet} sheet bus lines + ${r.counts.pair} pairs checked, ${r.counts.skipped} skipped (too short to judge there, or no street at hand); ${r.mismatches.length} mismatches`);
    for (const m of r.mismatches.slice(0, 50)) console.log(`  ${m.text}`);
    if (r.mismatches.length > 50) console.log(`  …and ${r.mismatches.length - 50} more`);
    return r;
  };
  if (args.includes('--plant')) {
    let ok = true;
    const clean = ran(data, 'clean control');
    console.log(clean.mismatches.length ? 'clean control: FAIL' : 'clean control: PASS');
    ok &&= clean.mismatches.length === 0;
    const plants = plantFaults(data);
    console.log(`plants picked: ${plants.length} (need 3)`);
    for (const plant of plants) {
      const r = checkData(plant.data, implied);
      const hit = r.mismatches.find(plant.caught);
      console.log(`plant "${plant.name}": ${hit ? 'CAUGHT' : 'MISSED'}${hit ? ` — ${hit.text}` : ''}`);
      ok &&= Boolean(hit);
    }
    console.log(ok ? 'frequency --plant: ok (clean passes, 3/3 caught)' : 'frequency --plant: FAILED');
    process.exitCode = ok ? 0 : 1;
    return;
  }
  const r = ran(data, 'frequency');
  process.exitCode = r.mismatches.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.stack ?? e); process.exitCode = 2; });
}
