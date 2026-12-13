// qa/screen/detect/feed-doubt.mjs — the feed itself breaks a published validator rule at a place.
//
// Rules, written here from the validator's published definitions (https://gtfs-validator.mobilitydata.org/rules.html,
// read 2026-12-12; the validator itself is not run). Always a note: the feed is RTD's, not the map's. Its use is
// the list: feed-doubt.json, so another check can say "the feed is doubtful here" on a finding at the same place
// (`feedDoubtNear`).
//
//   stop-far-from-shape   stop_too_far_from_shape: a stop more than 100 m from its trip's shape
//   stops-too-close       stops_too_close: two stops less than 2 m apart
//   fast-travel           fast_travel_between_consecutive_stops: straight-line distance between two consecutive
//                         timed stops over the time between them, over the limit for the route type
//   short-name-too-long   route_short_name_too_long: a route short name over 12 characters
//
// Things the validator does that this does not: it skips some stop pairs (stops of one station, boarding
// areas) that are not skipped here except where noted, and it has a second fast-travel check for stops over
// 10 km apart (fast_travel_between_far_stops), which is not done here.
import { csvRows, readCsv } from '../../../scripts/lib/gtfs.mjs';
import { steadyFinding } from '../lib/steady-finding.mjs';
import { STEADY_CONFIG } from '../lib/steady-config.mjs';

const R = 6371008.8;
const hav = (a, b) => {
  const [x1, y1, x2, y2] = [a[0] * Math.PI / 180, a[1] * Math.PI / 180, b[0] * Math.PI / 180, b[1] * Math.PI / 180];
  const h = Math.sin((y2 - y1) / 2) ** 2 + Math.cos(y1) * Math.cos(y2) * Math.sin((x2 - x1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const secs = (t) => { if (!t) return null; const [h, m, s] = t.split(':').map(Number); return Number.isFinite(h + m + s) ? h * 3600 + m * 60 + s : null; };

/** Distance in metres from point p to polyline pts, all [lon, lat]; local flat approximation around p. */
function toLine(p, pts) {
  const k = Math.cos(p[1] * Math.PI / 180);
  const mx = 111320 * k, my = 110574;
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const ax = (pts[i][0] - p[0]) * mx, ay = (pts[i][1] - p[1]) * my, bx = (pts[i + 1][0] - p[0]) * mx, by = (pts[i + 1][1] - p[1]) * my;
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < best) best = d;
  }
  return best;
}

/**
 * texts: { 'routes.txt', 'trips.txt', 'stops.txt', 'stop_times.txt', 'shapes.txt' } (shapes may be missing).
 * Returns { items, counts } where an item is { rule, route, stops: [ids], at: [lon, lat], measure, text }.
 */
export function feedDoubt(texts, cfg = STEADY_CONFIG) {
  const F = cfg.feed;
  const items = [];
  const routes = readCsv(texts['routes.txt']);
  const nameOf = new Map(routes.map((r) => [r.route_id, r.route_short_name || r.route_id]));
  const typeOf = new Map(routes.map((r) => [r.route_id, Number(r.route_type)]));
  for (const r of routes) {
    if ((r.route_short_name ?? '').length > F.shortNameChars) {
      items.push({ rule: 'short-name-too-long', route: r.route_short_name, stops: [], at: null, measure: { chars: r.route_short_name.length }, text: `route short name "${r.route_short_name}" has ${r.route_short_name.length} characters (over ${F.shortNameChars}).` });
    }
  }
  const stops = new Map();
  for (const s of readCsv(texts['stops.txt'])) {
    const lon = parseFloat(s.stop_lon), lat = parseFloat(s.stop_lat);
    if (Number.isFinite(lon) && Number.isFinite(lat)) stops.set(s.stop_id, { id: s.stop_id, name: s.stop_name, p: [lon, lat], parent: s.parent_station || null, type: s.location_type || '0' });
  }
  // stops too close: a grid of 3 m cells over stops (location_type 0)
  const cell = 3, key = (x, y) => `${x},${y}`;
  const grid = new Map();
  const cx = (p) => Math.floor((p[0] * 111320 * Math.cos(p[1] * Math.PI / 180)) / cell);
  const cy = (p) => Math.floor((p[1] * 110574) / cell);
  const real = [...stops.values()].filter((s) => s.type === '0');
  for (const s of real) { const k = key(cx(s.p), cy(s.p)); (grid.get(k) ?? grid.set(k, []).get(k)).push(s); }
  for (const s of real) {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of grid.get(key(cx(s.p) + i, cy(s.p) + j)) ?? []) {
      if (o.id <= s.id) continue;
      const d = hav(s.p, o.p);
      if (d < F.stopsCloseM) items.push({ rule: 'stops-too-close', route: null, stops: [s.id, o.id], at: s.p, measure: { metres: d }, text: `stops ${s.id} and ${o.id} (${s.name}) are ${d.toFixed(1)} m apart (under ${F.stopsCloseM} m).` });
    }
  }
  // trips -> route, shape
  const trip = new Map();
  for (const t of readCsv(texts['trips.txt'])) trip.set(t.trip_id, { route: t.route_id, shape: t.shape_id || null });
  // shapes
  const shapes = new Map();
  if (texts['shapes.txt']) {
    const rows = csvRows(texts['shapes.txt']);
    const head = rows.next().value;
    const [ci, cs, cx2, cy2] = ['shape_id', 'shape_pt_sequence', 'shape_pt_lon', 'shape_pt_lat'].map((n) => head.indexOf(n));
    for (const r of rows) (shapes.get(r[ci]) ?? shapes.set(r[ci], []).get(r[ci])).push([+r[cs], +r[cx2], +r[cy2]]);
    for (const [id, l] of shapes) shapes.set(id, l.sort((a, b) => a[0] - b[0]).map(([, x, y]) => [x, y]));
  }
  // stop_times: per trip in file order (sorted by sequence)
  const rows = csvRows(texts['stop_times.txt']);
  const head = rows.next().value;
  const col = Object.fromEntries(head.map((h, i) => [h, i]));
  const far = new Map(); // shape|stop -> done
  const fast = new Map(); // route|a|b -> worst
  // stop_times is read in runs of one trip (the feed lists a trip's rows together), so it is never held whole
  const one = (id, list) => {
    const t = trip.get(id);
    if (!t) return;
    list.sort((a, b) => a[col.stop_sequence] - b[col.stop_sequence]);
    const name = nameOf.get(t.route) ?? t.route;
    const type = typeOf.get(t.route);
    const limit = F.speedKmh[type] ?? F.speedUnknownKmh;
    const shape = t.shape ? shapes.get(t.shape) : null;
    let prev = null;
    for (const r of list) {
      const stop = stops.get(r[col.stop_id]);
      if (!stop) { prev = null; continue; }
      if (shape) {
        const k = `${t.shape}|${stop.id}`;
        if (!far.has(k)) {
          const d = toLine(stop.p, shape);
          far.set(k, d);
          if (d > F.stopFarFromShapeM) items.push({ rule: 'stop-far-from-shape', route: name, stops: [stop.id], at: stop.p, measure: { metres: d, shape: t.shape }, text: `stop ${stop.id} (${stop.name}) is ${d.toFixed(0)} m from the shape of a ${name} trip (over ${F.stopFarFromShapeM} m).` });
        }
      }
      const arr = secs(r[col.arrival_time]), dep = secs(r[col.departure_time]);
      if (prev && arr !== null && prev.dep !== null && arr > prev.dep) {
        const m = hav(prev.stop.p, stop.p);
        const kmh = (m / (arr - prev.dep)) * 3.6;
        if (kmh > limit) {
          const k = `${name}|${prev.stop.id}|${stop.id}`;
          const cur = fast.get(k);
          if (!cur || kmh > cur.measure.kmh) fast.set(k, { rule: 'fast-travel', route: name, stops: [prev.stop.id, stop.id], at: stop.p, measure: { kmh, limit, metres: m, seconds: arr - prev.dep, trips: (cur?.measure.trips ?? 0) + 1 }, text: `${name}: ${prev.stop.id} to ${stop.id} is ${m.toFixed(0)} m in ${arr - prev.dep} s, ${kmh.toFixed(0)} km/h (limit ${limit} for route type ${type}).` });
          else cur.measure.trips++;
        }
      }
      prev = { stop, dep: dep ?? arr };
    }
  };
  let cur = null, run = [];
  for (const r of rows) {
    const id = r[col.trip_id];
    if (id !== cur) { if (cur !== null) one(cur, run); cur = id; run = []; }
    run.push(r);
  }
  if (cur !== null) one(cur, run);
  items.push(...fast.values());
  const counts = {};
  for (const i of items) counts[i.rule] = (counts[i.rule] ?? 0) + 1;
  return { items, counts };
}

/** Items within `m` metres of [lon, lat], for a finding at that place. */
export function feedDoubtNear(items, p, m = STEADY_CONFIG.feed.nearM) {
  if (!p) return [];
  return items.filter((i) => i.at && hav(i.at, p) <= m);
}

/** The items as findings (all notes). */
export function feedDoubtFindings(items, cfg = STEADY_CONFIG) {
  return items.map((i) => steadyFinding({
    cfg, kind: 'feed-doubt', rule: i.rule, target: `${i.route ?? ''}:${i.stops.join('~')}`.replace(/^:/, ''), severity: 'note',
    text: i.text, measure: i.measure, threshold: null,
    ...(i.at ? { view: { lat: +i.at[1].toFixed(5), lon: +i.at[0].toFixed(5) } } : {}), evidence: { ...i, source: cfg.feed.source },
  }));
}
