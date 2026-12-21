// The static-GTFS index the Live relay's route inference needs (live/src/inference.mjs):
// a bus RTD's feeds carry no trip for is matched to a scheduled trip by where it
// has been and when. Built from the GTFS this repo already downloads, only what
// inference reads, all integers where it can be, so it stays small.
//
//   shapes    shapeId -> flat [lat*1e5, lon*1e5, metres-along, ...], simplified
//             with a 3 m Douglas-Peucker tolerance (distances are RTD's own
//             shape_dist_traveled, which stop_times also uses)
//   profiles  de-duplicated timing patterns: [stopDistM, secondsFromStart, ...]
//   trips     tripId -> [shapeId, profileIdx, startSec, serviceId, routeId,
//                        headsign, directionId, blockId]
//   routes    every route_id and route short name RTD publishes (a vehicle whose
//             route is in neither is on a route no feed describes, e.g. Loop Extra)
//   calendar / calendarDates  the columns service resolution reads
//
// The route id written for a trip is the one the vehicle feeds use: RTD's rail
// routes are route_id "101C" with short name "C" and the realtime feeds say "C",
// so a short name that ends its route_id replaces it. Other short names
// (BOND/"Bound", FMR/"MetroRide") are left alone. Derived, not listed.

import { csvRows } from './gtfs.mjs';

export const INFERENCE_INDEX_VERSION = 1;
export const SHAPE_SIMPLIFY_TOLERANCE_M = 3;

function* records(text) {
  const rows = csvRows(text ?? '');
  const header = (rows.next().value ?? []).map((h) => h.trim());
  const at = Object.fromEntries(header.map((h, i) => [h, i]));
  for (const row of rows) yield { at, row };
}

const timeToSeconds = (value) => {
  if (!value) return null;
  const [h, m, s] = value.split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 3600 + m * 60 + (s || 0) : null;
};

// Douglas-Peucker on a local equirectangular plane. Returns kept indices.
function simplify(points, toleranceM) {
  const n = points.length;
  if (n <= 2) return points.map((_, i) => i);
  const kx = 111_320 * Math.cos((points[0].lat * Math.PI) / 180);
  const ky = 110_540;
  const xs = points.map((p) => p.lon * kx);
  const ys = points.map((p) => p.lat * ky);
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let worst = -1;
    let worstD = toleranceM;
    const dx = xs[b] - xs[a];
    const dy = ys[b] - ys[a];
    const len2 = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i += 1) {
      let t = len2 ? ((xs[i] - xs[a]) * dx + (ys[i] - ys[a]) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(xs[i] - (xs[a] + t * dx), ys[i] - (ys[a] + t * dy));
      if (d > worstD) { worstD = d; worst = i; }
    }
    if (worst >= 0) { keep[worst] = 1; stack.push([a, worst], [worst, b]); }
  }
  const out = [];
  for (let i = 0; i < n; i += 1) if (keep[i]) out.push(i);
  return out;
}

/** The route id the vehicle feeds use for GTFS route `id` with short name `short`. */
export const feedRouteId = (id, short) => (short && short !== id && id.endsWith(short) ? short : id);

/** `text` is the unpacked GTFS (file name -> contents), as scripts/lib/gtfs.mjs loadGtfs returns it. */
export function buildTripInferenceIndex(text) {
  for (const f of ['routes.txt', 'trips.txt', 'shapes.txt', 'stop_times.txt', 'calendar.txt']) {
    if (!text[f]) throw new Error(`GTFS feed has no ${f}`);
  }
  const routeIds = new Map(); // route_id -> id the feeds use
  const routeNames = new Set();
  const gtfsRoutes = []; // [feed id, short name, long name, route_type]: the relay's route table (live/src/derived.mjs)
  for (const { at, row } of records(text['routes.txt'])) {
    const id = row[at.route_id];
    const short = at.route_short_name === undefined ? '' : row[at.route_short_name].trim();
    routeIds.set(id, feedRouteId(id, short));
    routeNames.add(id);
    if (short) routeNames.add(short);
    const cell = (name) => (at[name] === undefined ? '' : (row[at[name]] ?? '').trim());
    gtfsRoutes.push([routeIds.get(id), short, cell('route_long_name'), Number(cell('route_type')) || 0]);
  }

  const trips = new Map();
  for (const { at, row } of records(text['trips.txt'])) {
    const cell = (name) => (at[name] === undefined ? '' : row[at[name]]);
    const routeId = cell('route_id');
    trips.set(cell('trip_id'), {
      serviceId: cell('service_id'), routeId: routeIds.get(routeId) ?? routeId, headsign: cell('trip_headsign'),
      blockId: cell('block_id'), directionId: cell('direction_id'), shapeId: cell('shape_id'),
    });
  }
  const usedShapes = new Set([...trips.values()].map((t) => t.shapeId).filter(Boolean));

  const rawShapes = new Map();
  for (const { at, row } of records(text['shapes.txt'])) {
    const id = row[at.shape_id];
    if (!usedShapes.has(id)) continue;
    const lat = Number(row[at.shape_pt_lat]);
    const lon = Number(row[at.shape_pt_lon]);
    const seq = Number(row[at.shape_pt_sequence]);
    const dist = Number(row[at.shape_dist_traveled]);
    if (![lat, lon, seq, dist].every(Number.isFinite)) continue;
    if (!rawShapes.has(id)) rawShapes.set(id, []);
    rawShapes.get(id).push({ lat, lon, seq, dist });
  }
  const shapes = {};
  for (const [id, pts] of rawShapes) {
    pts.sort((a, b) => a.seq - b.seq);
    const flat = [];
    for (const k of simplify(pts, SHAPE_SIMPLIFY_TOLERANCE_M)) flat.push(Math.round(pts[k].lat * 1e5), Math.round(pts[k].lon * 1e5), Math.round(pts[k].dist));
    shapes[id] = flat;
  }

  const stopRows = new Map();
  for (const { at, row } of records(text['stop_times.txt'])) {
    const tripId = row[at.trip_id];
    if (!trips.has(tripId)) continue;
    const dist = Number(row[at.shape_dist_traveled]);
    const t = timeToSeconds(row[at.departure_time] || row[at.arrival_time]);
    if (!Number.isFinite(dist) || t === null) continue;
    if (!stopRows.has(tripId)) stopRows.set(tripId, []);
    stopRows.get(tripId).push([Number(row[at.stop_sequence]), dist, t]);
  }

  const profiles = [];
  const profileIndex = new Map();
  const outTrips = {};
  for (const [tripId, trip] of trips) {
    const rows = stopRows.get(tripId);
    if (!rows || rows.length < 2 || !shapes[trip.shapeId]) continue;
    rows.sort((a, b) => a[0] - b[0]);
    const startSec = rows[0][2];
    const flat = [];
    let lastDist = -1;
    let lastOffset = -1;
    for (const [, dist, t] of rows) {
      const d = Math.max(Math.round(dist), lastDist);
      const off = Math.max(t - startSec, lastOffset);
      flat.push(d, off);
      lastDist = d;
      lastOffset = off;
    }
    const key = `${trip.shapeId}|${flat.join(',')}`;
    let idx = profileIndex.get(key);
    if (idx === undefined) { idx = profiles.length; profiles.push(flat); profileIndex.set(key, idx); }
    outTrips[tripId] = [trip.shapeId, idx, startSec, trip.serviceId, trip.routeId, trip.headsign, trip.directionId, trip.blockId];
  }
  if (!Object.keys(outTrips).length || !Object.keys(shapes).length) throw new Error('GTFS feed produced an empty trip inference index');

  const feedEnd = [...records(text['calendar.txt'])].map(({ at, row }) => row[at.end_date]).sort().at(-1) ?? null;
  const pick = (name, keys) => [...records(text[name] ?? '')].map(({ at, row }) => Object.fromEntries(keys.map((k) => [k, (row[at[k]] ?? '').trim()])));
  return {
    version: INFERENCE_INDEX_VERSION,
    feedEnd,
    routes: [...routeNames],
    gtfsRoutes,
    calendar: pick('calendar.txt', ['service_id', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'start_date', 'end_date']),
    calendarDates: pick('calendar_dates.txt', ['service_id', 'date', 'exception_type']),
    shapes,
    profiles,
    trips: outTrips,
  };
}
