// Go mode (#400): "help me catch my bus". Pure helpers, no DOM and no map, so the tests can read
// them. Everything here works from RTD's data handed in (stops, the live vehicle snapshot, the
// relay's predictions, the alerts Live already drew); no route, stop or time is named in code.
//
// Privacy (#386, PR #403): the rider's position is an argument to these functions and nothing
// else. It is never returned inside anything that is stored, put in an address or sent.

/** Straight-line walking/vehicle distances are rough; these say how far Go looks, in metres. */
export const VEHICLE_RADIUS_M = 1800;   // a vehicle further than this is not "around you" unless RTD predicts it at a near stop
export const PREDICTED_RADIUS_M = 8000; // RTD says it reaches a near stop: it counts however far it is now
export const STOP_RADIUS_M = 1200;
export const ALERT_RADIUS_M = 1000;
/** How wide a bearing may differ from the line to the rider and still count as "heading toward you". */
export const TOWARD_DEG = 60;
/**
 * A guess for vehicles RTD has no prediction for: straight-line distance at a walking-pace
 * bus speed. Only ever shown with "est."; never mixed with RTD's own predictions.
 */
export const EST_MPS = 5;
export const MOST_BUBBLES = 6;

const RAD = Math.PI / 180;
/** Metres between two [lon, lat] points. */
export function distanceM(a, b) {
  const dp = (b[1] - a[1]) * RAD, dl = (b[0] - a[0]) * RAD;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dl / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** Compass bearing in degrees (0 north, clockwise) from one [lon, lat] to another. */
export function bearingDeg(a, b) {
  const p1 = a[1] * RAD, p2 = b[1] * RAD, dl = (b[0] - a[0]) * RAD;
  const y = Math.sin(dl) * Math.cos(p2), x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}
export const angleBetween = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

/** "120 m", "0.6 mi": a rider's units. Under 0.1 mi (~160 m) it is given in feet's worth of metres. */
export function distanceText(m) {
  if (!Number.isFinite(m)) return '';
  if (m < 160) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  return `${(m / 1609.344).toFixed(m < 16093 ? 1 : 0)} mi`;
}

/** The nearest stops to `origin`: `features` are stops.geojson's. One per name and heading, nearest first. */
export function nearestStops(features, origin, { count = 5, within = STOP_RADIUS_M } = {}) {
  const seen = new Set();
  return features
    .map((f) => ({ id: String(f.properties.id), name: f.properties.name ?? '', heading: f.properties.heading ?? '', routes: f.properties.routes ?? '', at: f.geometry.coordinates, dist: distanceM(origin, f.geometry.coordinates) }))
    .filter((s) => s.dist <= within)
    .sort((a, b) => a.dist - b.dist)
    .filter((s) => { const k = `${s.name}|${s.heading}`; return seen.has(k) ? false : seen.add(k); })
    .slice(0, count);
}

/** The `count` stops nearest `origin`, however far: which stops the relay is asked about (see watchedStops). */
export function stopsNear(features, origin, count) {
  return features.map((f) => ({ id: String(f.properties.id), d: distanceM(origin, f.geometry.coordinates) })).sort((a, b) => a.d - b.d).slice(0, count).map((s) => s.id);
}

/**
 * Which stops to ask the relay for predictions at. The rider's own position must not reach any
 * request, so this is the stops nearest the MAP's centre rounded to about a kilometre, the same
 * area the map's own tile requests already show, and a stop card's request names too.
 */
export function watchedStops(features, mapCentre, count = 40) {
  const round = (n) => Math.round(n * 100) / 100;
  return stopsNear(features, [round(mapCentre[0]), round(mapCentre[1])], count);
}

/**
 * The vehicles worth a bubble: `vehicles` are `{ id, route, mode, at: [lon, lat], bearing | null, trip }`;
 * `predictions` is the relay's `stops` object (stop id -> { times: [[trip, seconds, route]] }) or null
 * when RTD's predictions are not fresh; `nearIds` the stops the rider is near.
 * A vehicle RTD predicts at a near stop is shown with that prediction ("3 min"). A vehicle without
 * one is shown only when it is close and its heading points at the rider, in minutes marked `est`.
 * Sorted soonest first; a route's own soonest vehicle always ranks above its later ones.
 */
export function bubbles({ vehicles, origin, nearIds = [], predictions = null, nowS, most = MOST_BUBBLES }) {
  const soonest = new Map(); // trip -> [stop id, seconds]
  if (predictions) for (const id of nearIds) for (const [trip, time] of predictions[id]?.times ?? []) {
    const t = String(trip);
    if (time >= nowS - 30 && (!soonest.has(t) || time < soonest.get(t)[1])) soonest.set(t, [id, time]);
  }
  const out = [];
  for (const v of vehicles) {
    const dist = distanceM(origin, v.at);
    const hit = v.trip != null ? soonest.get(String(v.trip)) : null;
    if (hit && dist <= PREDICTED_RADIUS_M) {
      out.push({ ...v, dist, minutes: Math.max(0, Math.round((hit[1] - nowS) / 60)), est: false, stop: hit[0] });
    } else if (!predictions || !hit) {
      if (dist > VEHICLE_RADIUS_M || dist < 25 || v.bearing == null) continue;
      if (angleBetween(v.bearing, bearingDeg(v.at, origin)) > TOWARD_DEG) continue;
      out.push({ ...v, dist, minutes: Math.max(1, Math.round(dist / EST_MPS / 60)), est: true, stop: null });
    }
  }
  out.sort((a, b) => a.minutes - b.minutes || a.dist - b.dist);
  const perRoute = new Map();
  return out.filter((b) => { const n = perRoute.get(b.route) ?? 0; perRoute.set(b.route, n + 1); return n < 2; }).slice(0, most);
}

/** A bubble's words: "10 · 3 min · 0.6 mi", and "est." wherever RTD gave no prediction. */
export function bubbleText(b) {
  const when = b.minutes < 1 ? 'Now' : `${b.minutes} min`;
  return `${b.route} · ${when}${b.est ? ' est.' : ''} · ${distanceText(b.dist)}`;
}

/**
 * Which pills to draw, and where, so the view stays calm (Chris, 2026-12-11: "easy to read at a glance ... not too
 * crowded"). Soonest first, each pill takes its own place; one that would sit on an earlier pill (more than a
 * slight overlap) or on the rider's dot is tried a pill's height above and below, and if there is still no room it is
 * not drawn (the chips under the switch still list it). `project(at)` is the map's screen point; `shift(at, dx, dy)`
 * the position that many screen px away (map.unproject); `avoid` an optional screen point (the rider) kept clear; `band` the [top, bottom] screen rows that are clear of the chips and the strip: a pill outside it is left to the chips.
 */
export function declutter(list, project, { step = 26, avoid = null, band = null, most = 4, oneEach = true, small = 1 } = {}, shift = null) {
  // Each pill is two boxes: the pill, and the pointer on the side it is heading. A new pill may not touch any box of
  // one already drawn, so a heading pointer is never hidden by a neighbour; the map shows one pill per route, at most
  // `most` of them, and the chips list every vehicle.
  // `small` (below 1) is the size of every pill but the first, the soonest: the one the rider is most likely catching.
  const boxes = (x, y, b, k) => {
    const hw = (4.9 * String(b.route).length + 12) * k, out = [[x - hw + 2, y - 12 * k, x + hw - 2, y + 12 * k]];
    if (b.bearing != null) {
      const e = pillEdge(b.route, b.bearing, k) + 5 * k, t = b.bearing * RAD;
      out.push([x + Math.sin(t) * e - 8 * k, y - Math.cos(t) * e - 8 * k, x + Math.sin(t) * e + 8 * k, y - Math.cos(t) * e + 8 * k]);
    }
    return out;
  };
  const hit = (p, q) => p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3];
  const kept = [], out = [], routes = new Set();
  for (const b of list) {
    if (out.length >= most || (oneEach && routes.has(b.route))) continue;
    const p = project(b.at), k = out.length ? small : 1;
    for (const d of [0, step, -step, 2 * step, -2 * step]) {
      if (d && !shift) break;
      const x = p[0], y = p[1] + d, mine = boxes(x, y, b, k);
      const clash = (band && (y < band[0] || y > band[1])) || kept.some((k) => mine.some((m) => hit(m, k)))
        || (avoid && mine.some((m) => hit(m, [avoid[0] - 10, avoid[1] - 10, avoid[0] + 10, avoid[1] + 10])));
      if (clash) continue;
      kept.push(...mine); routes.add(b.route);
      out.push(d ? { ...b, k, drawAt: shift(b.at, 0, d) } : { ...b, k });
      break;
    }
  }
  return out;
}

/** Half the pill's width and height in px for `text` (14 px bold), and how far its edge is from the centre toward `bearing`. */
export function pillEdge(text, bearing, k = 1) {
  const hw = (4.9 * String(text).length + 10) * k, hh = 14 * k, t = (bearing ?? 0) * RAD;
  const s = Math.abs(Math.sin(t)), c = Math.abs(Math.cos(t));
  return Math.min(s > 1e-6 ? hw / s : Infinity, c > 1e-6 ? hh / c : Infinity);
}

/** The words beside a vehicle's pill on the map: its route number is in the pill itself. */
export function bubbleWords(b) {
  return `${b.minutes < 1 ? 'Now' : `${b.minutes} min`}${b.est ? ' est.' : ''} · ${distanceText(b.dist)}`;
}

/** GeoJSON for the vehicles heading toward the rider: a point each, with its route number and its words (live.js adds the colour). */
export function bubbleData(list) {
  return { type: 'FeatureCollection', features: list.map((b, i) => ({
    type: 'Feature', geometry: { type: 'Point', coordinates: b.drawAt ?? b.at },
    properties: { id: b.id, route: b.route, text: String(b.route), label: bubbleWords(b), est: b.est, first: i === 0, k: b.k ?? 1,
      ...(b.bearing == null ? {} : { bearing: b.bearing, tipOff: [0, -(pillEdge(b.route, b.bearing, b.k ?? 1) + 5 * (b.k ?? 1)) / (b.k ?? 1)] }) },
  })) };
}

/**
 * The colour slot for each bus tier (the directory's own "frequent", "hourly", "peak"…), busiest first, so
 * a service's colour comes from RTD's data: the tiers present, ordered by how often their routes run.
 */
export function tierOrder(routes) {
  const best = new Map();
  for (const r of routes) if (r.mode === 'bus' && r.tier) best.set(r.tier, Math.min(best.get(r.tier) ?? Infinity, r.wk ?? 999));
  return [...best].sort((a, b) => a[1] - b[1] || String(a[0]).localeCompare(String(b[0]))).map(([t]) => t);
}

/** Alert features (from live-alerts.js) within reach of `origin`, nearest first. Marks on a line use their own point. */
export function alertsNear(features, origin, within = ALERT_RADIUS_M) {
  return (features ?? []).filter((f) => f.geometry?.type === 'Point')
    .map((f) => ({ f, d: distanceM(origin, f.geometry.coordinates) })).filter((x) => x.d <= within)
    .sort((a, b) => a.d - b.d).map((x) => x.f);
}

/** The words for Go's top line. `from` is 'rider' (location on) or 'map' (From here). */
export function goLine({ from, heading, alerts }) {
  const where = from === 'rider' ? 'Around you' : 'From here (map centre)';
  const buses = heading === 0 ? 'nothing heading this way' : `${heading} heading this way`;
  const warn = alerts ? ` · ${alerts} alert${alerts === 1 ? '' : 's'} nearby` : '';
  return `${where} · ${buses}${warn}`;
}

/** "Eastbound": the nearest of the four compass words for a bearing, the same words RTD's stops use; '' when unknown. */
export function compass(bearing) {
  if (!Number.isFinite(bearing)) return '';
  return ['Northbound', 'Eastbound', 'Southbound', 'Westbound'][Math.round((((bearing % 360) + 360) % 360) / 90) % 4];
}

/** A vehicle's arrival for a list: `when` ("Now", "3 min"), `est` (true when RTD gave no prediction) and `far` ("0.6 mi"). */
export function arrival(b) {
  return { route: String(b.route), when: b.minutes < 1 ? 'Now' : `${b.minutes} min`, est: !!b.est, far: distanceText(b.dist), way: compass(b.bearing) };
}
