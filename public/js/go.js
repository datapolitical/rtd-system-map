// Go mode (#400): "help me catch my bus". Pure helpers, no DOM and no map, so the tests can read
// them. Everything here works from RTD's data handed in (stops, the live vehicle snapshot, the
// relay's predictions, the alerts Live already drew); no route, stop or time is named in code.
//
// Privacy (#386, PR #403): the rider's position is an argument to these functions and nothing
// else. It is never returned inside anything that is stored, put in an address or sent.

import { translateString } from './lang.js';
import { ageText } from './age.js';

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
/**
 * Every vehicle in the feed is drawn, off screen too (Chris, 2026-12-11: "why wouldn't we show all of them that are visible?",
 * 2026-12-12: "draw all of the buses, even the ones off screen"), so there is no cap and no view test: what a pan brings on screen
 * is already there. The vehicles that matter to the rider (heading this way, near, predicted at a near stop) take the full
 * marker; the rest take a smaller one of the same style, after them. Which marker depends on the rider and the feed, never the
 * camera. A marker is never moved off its vehicle and never left out because of an overlap. From which zoom Go's markers draw is
 * a layer zoom range (live.js GO_FROM), not code.
 */
/** How many of them Go's list names: one row a route, soonest first. */
export const LIST_ROWS = 4;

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
/** Heading from a vehicle at `at` toward its next stop at `stopAt` (#524): the direction a rider
 * acts on. Null when the stop is unknown or so close the direction to it is noise (<25 m, the
 * same floor go.js uses for "heading toward you"); the caller then falls back to a reported
 * bearing, or to no direction at all. Never invents a heading (Principle 1). */
export function nextStopBearing(at, stopAt) {
  if (!at || !stopAt || distanceM(at, stopAt) < 25) return null;
  return Math.round(bearingDeg(at, stopAt));
}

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

/**
 * The stops in a grid built once (a cell is 0.01 degree, about 1 km), so the nearest ones are found by looking at the
 * cells around the rider, not at every stop in the system. `features` are stops.geojson's.
 */
const CELL = 0.01;
const cellOf = (lon, lat) => `${Math.floor(lon / CELL)},${Math.floor(lat / CELL)}`;
export function stopGrid(features) {
  const cells = new Map();
  for (const f of features) {
    const [lon, lat] = f.geometry.coordinates, key = cellOf(lon, lat);
    (cells.get(key) ?? cells.set(key, []).get(key)).push(f);
  }
  return cells;
}
/** nearestStops() over a stopGrid: the same answer, from the cells within two of the rider's (the 1.2 km radius fits in them). */
export function nearestStopsIn(grid, origin, options = {}) {
  const [cx, cy] = [Math.floor(origin[0] / CELL), Math.floor(origin[1] / CELL)], near = [];
  for (let x = cx - 2; x <= cx + 2; x++) for (let y = cy - 2; y <= cy + 2; y++) near.push(...(grid.get(`${x},${y}`) ?? []));
  return nearestStops(near, origin, options);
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
export function bubbles({ vehicles, origin, nearIds = [], predictions = null, nowS }) {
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
  return out;
}

/**
 * Every vehicle that is not worth a full marker: `vehicles` as for bubbles(), `taken` the ids that already have one. Each is drawn
 * smaller — the ones heading the rider's way still stand out by size and order — but keeps its known heading and pointer:
 * every vehicle shown in Go says which way it is going (#524). No view test and no cap: the feed's own order.
 */
export function restVehicles({ vehicles, taken }) {
  return vehicles.filter((v) => !taken.has(v.id)).map((v) => ({ ...v, rest: true }));
}

/** A bubble's words: "10 · 3 min · 0.6 mi", and "est." wherever RTD gave no prediction. */
export function bubbleText(b) {
  const when = b.minutes < 1 ? 'Now' : `${b.minutes} min`;
  return `${b.route} · ${when}${b.est ? ' est.' : ''} · ${distanceText(b.dist)}`;
}

/**
 * The text size of a marker's number, in px. One size for every vehicle (#535, Chris 2026-12-13):
 * size carries no meaning a rider can read, so first, bubbles and rest are all the same. What marks
 * the vehicles that will stop where the rider is, instead, is a gold ring (sizeMarkers' `gold`).
 */
export const MARKER_TEXT = { mine: 12, rest: 12, other: 12 };
/** The stop the rider is at, when Go can tell which one: the nearest stop, clearly nearest.
 * `near` is nearestStopsIn's list (nearest first, each with `dist` in metres). Returns its id, or
 * null when there is no stop close by, or the next stop is nearly as close (ambiguous between
 * several stops: no gold ring may claim one stop over another, Principle 1). */
export const RIDER_STOP_MAX_M = 200, RIDER_STOP_CLEAR_M = 100;
export function riderStop(near) {
  const [first, second] = near ?? [];
  if (!first || first.dist > RIDER_STOP_MAX_M) return null;
  if (second && second.dist - first.dist < RIDER_STOP_CLEAR_M) return null;
  return String(first.id);
}
/** Half a marker's width and height in px for `text` set at `size` px: the number, a few px of fill, the rounded ends. */
export function pillHalf(text, size = MARKER_TEXT.mine) {
  return [0.31 * size * String(text).length + 6, 0.6 * size + 3];
}
/** How far a marker's edge is from its centre toward `bearing`, in px. The marker has round ends, so a pointer going off a corner meets the curve. */
export function pillEdge(text, bearing, size = MARKER_TEXT.mine, half = pillHalf(text, size)) {
  const [hw, hh] = half, t = (bearing ?? 0) * RAD;
  const s = Math.abs(Math.sin(t)), c = Math.abs(Math.cos(t)), a = Math.max(0, hw - hh); // the round ends' centres are `a` either side
  if (c > 1e-6 && hh * s / c <= a) return hh / c; // the flat top or bottom
  return a * s + Math.sqrt(Math.max(0, hh * hh - a * a * c * c));
}
/** A marker's pointer sits this far beyond the marker's edge (its centre), and is this big, for a number `size` px high. */
const tipScale = (size) => size / MARKER_TEXT.mine;
const TIP_GAP = 3, TIP_HALF = 5;
/** A capsule's pointer for `text` at `size` px heading `bearing`: its scale and its offset in the pointer image's own units (Live and Go share it). */
export function tipFor(text, bearing, size, half) {
  const tip = tipScale(size);
  const y = -(pillEdge(text, bearing, size, half) / tip + TIP_GAP);
  // tipOffX/tipOffY carry the same offset as plain numbers: a GeoJSON array property arrives in MapLibre
  // stringified, so an icon-offset built from the array warns in validation and may fall back to 0,0 (#475).
  return { tip, tipOff: [0, y], tipOffX: 0, tipOffY: y };
}

/** A route's soonest vehicle only, in the list's order. */
export function soonestEach(list) {
  const seen = new Set();
  return list.filter((b) => (seen.has(b.route) ? false : !!seen.add(b.route)));
}
/**
 * The order markers and list rows are given their places in: the route the rider picked first (else the soonest),
 * then every other route's soonest vehicle, then the routes' later vehicles. So every route in the list has its
 * marker before any route has a second, and the first is the bus being caught.
 */
export function markerOrder(list, picked = null) {
  const first = soonestEach(list), mine = picked == null ? -1 : first.findIndex((b) => b.route === picked);
  if (mine > 0) first.unshift(...first.splice(mine, 1));
  return [...first, ...list.filter((b) => !first.includes(b))];
}

/**
 * Each marker's size. A marker is drawn where its vehicle is, at its true position and heading, always (Chris, 2026-12-11:
 * "the whole point is showing the buses where they are"): nothing is moved, spread or left out to avoid an overlap, and
 * markers may overlap. Every marker is the same size (#535). A marker whose vehicle RTD predicts at
 * the rider's own stop (`stopId`, from riderStop) is flagged `gold` for a gold ring; estimates and
 * rest vehicles never are.
 */
export function sizeMarkers(list, stopId = null) {
  return list.map((b) => ({ ...b, size: b.rest ? MARKER_TEXT.other : b === list[0] ? MARKER_TEXT.mine : MARKER_TEXT.rest,
    gold: stopId != null && !b.rest && !b.est && b.stop != null && String(b.stop) === String(stopId) }));
}

/** The words beside a vehicle's pill on the map: its route number is in the pill itself. */
export function bubbleWords(b) {
  if (b.minutes == null) return distanceText(b.dist); // a secondary marker has no time
  return `${b.minutes < 1 ? 'Now' : `${b.minutes} min`}${b.est ? ' est.' : ''} · ${distanceText(b.dist)}`;
}

/**
 * GeoJSON for the vehicles heading toward the rider: a point each, with its route number, the size of that number
 * and where its pointer sits (live.js adds the colour). The pointer's offset is in the pointer image's own units.
 * `stale` marks a last position that is no longer current, so the map can fade it without moving it (#1019).
 */
export function bubbleData(list, { stale = false } = {}) {
  return { type: 'FeatureCollection', features: list.map((b, i) => ({
    type: 'Feature', geometry: { type: 'Point', coordinates: b.at },
    properties: { id: b.id, route: b.route, text: String(b.route), label: translateString(bubbleWords(b)), est: b.est, gold: !!b.gold, first: i === 0 && !b.rest, rest: !!b.rest, stale: !!stale, size: b.size ?? MARKER_TEXT.mine, tip: tipScale(b.size ?? MARKER_TEXT.mine),
      ...(b.bearing == null ? {} : { bearing: b.bearing, ...tipFor(b.route, b.bearing, b.size ?? MARKER_TEXT.mine) }) },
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

/** "Eastbound": the nearest of the four compass words for a bearing, the words RTD's stops use; '' when unknown. */
export function compass(bearing) {
  if (!Number.isFinite(bearing)) return '';
  return ['Northbound', 'Eastbound', 'Southbound', 'Westbound'][Math.round((((bearing % 360) + 360) % 360) / 90) % 4];
}

/** A vehicle's row in Go's list: its route, which way it is going, `when` ("Now", "3 min"), `est` (true when RTD gave no prediction) and how far it is. */
export function arrival(b) {
  return { route: String(b.route), way: compass(b.bearing), when: b.minutes < 1 ? 'Now' : `${b.minutes} min`, est: !!b.est, far: distanceText(b.dist) };
}

/**
 * What a count may not be said from (#1019): the words for positions that are not current
 * (`positionsState` in live-state.js), or null while they are. A stale snapshot gives its age;
 * nothing yet gives loading, then unavailable. Never a number and never a zero.
 */
function notCurrent(live) {
  if (!live || live.state === 'current') return null;
  if (live.state === 'offline') return live.age == null ? 'You’re offline' : 'You’re offline. Showing the last positions';
  // #1142: the feed itself says it is not loading (a dropped connection, an unreadable
  // message, a failing vehicle feed): the same words Live uses, never a count.
  if (live.state === 'trouble') return 'Live positions aren’t loading. Showing the last positions';
  if (live.state === 'stale') return `Live positions last updated ${ageText(live.age)}`;
  if (live.state === 'waiting') return 'Loading live positions…';
  return 'Live positions aren’t loading right now';
}

/**
 * Go's list: `rows` (one a route, soonest first, the picked route on top), and the `foot` under them: how many more
 * vehicles are coming than the rows show (else the nearest stop), the alerts nearby, and why this is from the map centre when it is.
 * `live` is positionsState(): while positions are not current it names no arrivals and makes no claim about an empty street.
 */
export function goList({ order, from, alerts = 0, why = '', stop = null, rows = LIST_ROWS, live = null }) {
  const offline = notCurrent(live);
  if (offline) return { title: offline, rows: [], foot: why, from };
  const each = soonestEach(order).slice(0, rows), more = order.length - each.length;
  const title = !order.length ? 'Nothing is heading this way right now' : from === 'rider' ? 'Coming toward you' : 'Coming toward the map centre';
  const foot = [more > 0 ? `+${more} more heading this way` : stop ? `Nearest stop: ${stop.name} · ${distanceText(stop.dist)}` : '',
    alerts ? `${alerts} alert${alerts === 1 ? '' : 's'} nearby` : '', why].filter(Boolean).join(' · ');
  return { title, rows: each.map(arrival), foot, from };
}

/** The words for Go's top line. `from` is 'rider' (location on) or 'map' (From here); `live` as for goList(). */
export function goLine({ from, heading, alerts, live = null }) {
  const where = from === 'rider' ? 'Around you' : 'From here (map centre)';
  const offline = notCurrent(live);
  if (offline) return `${where} · ${offline}`;
  const buses = heading === 0 ? 'nothing heading this way' : `${heading} heading this way`;
  const warn = alerts ? ` · ${alerts} alert${alerts === 1 ? '' : 's'} nearby` : '';
  return `${where} · ${buses}${warn}`;
}
