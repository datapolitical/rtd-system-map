// What the Live relay works out for the pages so they only draw (DESIGN.md, "Live data", the
// `?all=1` row columns): garage flags, the downtown FreeRide target, each bus's delay, and the
// route table. Pure functions plus one small tracker; every input is injected so tests drive them.
// Ported from rtd-departures (src/lib.mjs flagVehiclesAtGarages, public/shared/facility.mjs,
// cloudflare/viewer/public/freeride.mjs); the rules are the same.

import facilitiesData from './facilities.json' with { type: 'json' };
import loopExtraData from './loop-extra.json' with { type: 'json' };

// ---- Row columns beyond the page's fourteen (see infer-run.mjs for 14-16) ----
export const DERIVED_COLUMNS = ['tripSource', 'atGarage', 'garageName', 'freeRideTarget', 'delaySec', 'positionUncertain'];
export const FIRST_DERIVED = 17;

// ---- Garages ----
// RTD's facility footprints (OpenStreetMap, verified against real vehicle positions by
// rtd-departures). Not derivable from RTD's data, so they are data in facilities.json, not code.
export const GARAGE_EDGE_BUFFER_M = 20;

export function pointInRing(lat, lon, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [latI, lonI] = ring[i], [latJ, lonJ] = ring[j];
    if (latI > lat !== latJ > lat && lon < ((lonJ - lonI) * (lat - latI)) / (latJ - latI) + lonI) inside = !inside;
  }
  return inside;
}

function distanceToRing(lat, lon, ring) {
  const R = 6371000, lat0 = (lat * Math.PI) / 180;
  const toXY = ([rLat, rLon]) => [((rLon - lon) * Math.PI * R * Math.cos(lat0)) / 180, ((rLat - lat) * Math.PI * R) / 180];
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = toXY(ring[j]), [x2, y2] = toXY(ring[i]);
    const dx = x2 - x1, dy = y2 - y1, lenSq = dx * dx + dy * dy;
    const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / lenSq));
    best = Math.min(best, Math.hypot(x1 + t * dx, y1 + t * dy));
  }
  return best;
}

// Each facility's bounding box, widened by its buffer (+1 m), so most vehicles skip the ring maths.
const M_PER_DEG = 111_000;
const prepared = (facilities) => facilities.map((facility) => {
  const buffer = facility.garageBufferM ?? GARAGE_EDGE_BUFFER_M;
  const pts = facility.rings.flat();
  const lats = pts.map((p) => p[0]), lons = pts.map((p) => p[1]);
  const dLat = (buffer + 1) / M_PER_DEG, dLon = dLat / Math.cos((Math.min(...lats) * Math.PI) / 180);
  return { facility, buffer, box: [Math.min(...lats) - dLat, Math.max(...lats) + dLat, Math.min(...lons) - dLon, Math.max(...lons) + dLon] };
});

export function isAtFacility(lat, lon, facility) {
  const buffer = facility.garageBufferM ?? GARAGE_EDGE_BUFFER_M;
  return facility.rings.some((ring) => pointInRing(lat, lon, ring) || distanceToRing(lat, lon, ring) <= buffer);
}

// Platte is one fleet yard the map folds into a count: RTD leaves route ids on buses staged there.
const isPlatte = (facility) => facility.name === 'RTD Platte Operations Division' || facility.name === 'RTD Maintenance';

/**
 * A garage flagger over `facilities` (default: RTD's). `flag(row)` returns [atGarage, garageName] for a
 * relay row (lat column 5, lon column 4, route 1, direction name 13). Platte takes every bus inside it;
 * any other facility takes only a vehicle that looks out of service (no route, or direction "Unknown"),
 * so a deadheading bus away from a yard, and an in-service bus passing one, stay on the map.
 */
export function makeGarageFlagger(facilities = facilitiesData) {
  const list = prepared(facilities);
  return (row) => {
    const lat = row[5], lon = row[4];
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [false, null];
    const candidate = !row[1] || row[13] === 'Unknown';
    for (const { facility, box } of list) {
      if (lat < box[0] || lat > box[1] || lon < box[2] || lon > box[3]) continue;
      const platte = isPlatte(facility);
      if (!platte && !candidate) continue;
      if (isAtFacility(lat, lon, facility)) return [true, platte ? 'Platte' : null];
    }
    return [false, null];
  };
}

// ---- FreeRide (downtown shuttle) target ----
export const FREERIDE_ENDPOINTS = { union: { lat: 39.7528, lng: -105.0001 }, civic: { lat: 39.7393, lng: -104.9902 } };
const HISTORY_LIMIT = 6, HISTORY_TTL_MS = 5 * 60 * 1000;
const metres = (a, b) => {
  const R = 6371000, rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
export function targetFromHeadsign(headsign) {
  const text = typeof headsign === 'string' ? headsign.toLowerCase() : '';
  return text.includes('union') ? 'union' : text.includes('civic') ? 'civic' : null;
}

/** Keeps each FREE vehicle's recent positions in the object. `update(rows, now)` -> Map id -> "union"|"civic". */
export function makeFreeRideTracker() {
  const history = new Map();
  return {
    update(rows, now = Date.now()) {
      const targets = new Map(), seen = new Set();
      for (const row of rows) {
        if (row[1] !== 'FREE') continue;
        const id = String(row[0]);
        seen.add(id);
        const state = history.get(id) ?? { samples: [], target: null };
        const direct = targetFromHeadsign(row[12]);
        if (direct) state.target = direct;
        const here = { lat: row[5], lng: row[4] };
        const last = state.samples.at(-1);
        if (!last || last.lat !== here.lat || last.lng !== here.lng) {
          state.samples.push({ at: now, ...here });
          if (state.samples.length > HISTORY_LIMIT) state.samples.shift();
        }
        if (!direct && state.samples.length >= 2) {
          const first = state.samples[0], end = state.samples.at(-1);
          const union = metres(first, FREERIDE_ENDPOINTS.union) - metres(end, FREERIDE_ENDPOINTS.union);
          const civic = metres(first, FREERIDE_ENDPOINTS.civic) - metres(end, FREERIDE_ENDPOINTS.civic);
          if (Math.max(union, civic) >= 25 && Math.abs(union - civic) >= 10) state.target = union > civic ? 'union' : 'civic';
        }
        history.set(id, state);
        if (state.target) targets.set(id, state.target);
      }
      for (const [id, state] of history) if (!seen.has(id) && now - (state.samples.at(-1)?.at ?? 0) > HISTORY_TTL_MS) history.delete(id);
      return targets;
    },
  };
}

// ---- Delay ----
const DELAY_MAX_AGE_S = 5 * 60;
const DELAY_MAX_PLAUSIBLE_S = 6 * 3600;
/**
 * Seconds late per trip, from a decoded TripUpdate feed: trip id -> { sec, label }, worked out at the first call
 * not yet passed. RTD's feed gives predicted times and no delay figures (measured 2026-12-21: 0 of 421 trips
 * carry one), so the delay is the prediction minus the schedule: `scheduled(tripId, stopSequence, startDate)`
 * returns that call's scheduled time in ms from the GTFS index (null when unknown). A delay RTD does give on the
 * call (or on the trip) is used as it is. No entry when neither source exists, when the feed is older than five
 * minutes, for a cancelled trip, or when prediction and schedule are hours apart (a mismatched service day):
 * the page shows nothing rather than guess. `label` is the fleet number RTD names on the trip ("0": none).
 */
export function delaysByTrip(feed, nowMs, scheduled = null) {
  const out = new Map(), nowS = nowMs / 1000;
  const stamp = feed?.header?.timestamp;
  if (!stamp || nowS - stamp > DELAY_MAX_AGE_S) return out;
  for (const e of feed.entities ?? []) {
    const u = e.trip_update, trip = u?.trip?.trip;
    if (!trip || u.trip.relationship === 3) continue;
    let sec = null;
    for (const call of u.stops ?? []) {
      if (call.relationship === 1) continue;
      const time = call.arrival?.time ?? call.departure?.time;
      if (time && time < nowS - 60) continue; // already passed
      const given = call.arrival?.delay ?? call.departure?.delay;
      if (Number.isFinite(given)) sec = given;
      else if (time && scheduled) {
        const plan = scheduled(String(trip), call.sequence, u.trip.start_date);
        if (Number.isFinite(plan) && Math.abs(time - plan / 1000) < DELAY_MAX_PLAUSIBLE_S) sec = Math.round(time - plan / 1000);
      }
      break; // the first call still ahead is the one that says; never borrow a later one
    }
    if (sec === null && Number.isFinite(u.delay)) sec = u.delay;
    if (sec === null) continue;
    const label = String(u.vehicle?.label ?? '').trim();
    out.set(String(trip), { sec, label: label === '0' ? '' : label });
  }
  return out;
}

/** The delay for a row holding `tripId` as bus `id`; null unless the prediction is for that trip and not for another bus. */
export function delayFor(delays, id, tripId) {
  const d = tripId ? delays?.get(String(tripId)) : null;
  if (!d || (d.label && d.label !== String(id))) return null;
  return d.sec;
}

// ---- Route table ----
const MODE = { 0: 'rail', 1: 'rail', 2: 'rail', 3: 'bus', 4: 'ferry', 5: 'cable', 6: 'gondola', 7: 'funicular' };
export const ROUTE_COLUMNS = ['id', 'shortName', 'longName', 'routeType', 'mode', 'kind', 'of'];

/**
 * The route table the relay sends first on a `?all=1` socket, from the GTFS the index was built from
 * (`gtfsRoutes`: [feedId, shortName, longName, routeType] per route). Adds GraphQL's upper-cased short
 * names where they differ from the id (BOUND for BOND: kind "alias", `of` the real id) and the Loop Extra
 * division ids (kind "loop-extra"). No colours: colour is the page's own choice.
 */
export function routeTable(gtfsRoutes) {
  if (!Array.isArray(gtfsRoutes) || !gtfsRoutes.length) return null;
  const rows = [], ids = new Set(gtfsRoutes.map((r) => r[0]));
  for (const [id, short, long, type] of gtfsRoutes) rows.push([id, short, long, type, MODE[type] ?? 'other', '', null]);
  for (const [id, short] of gtfsRoutes) {
    const alias = String(short ?? '').toUpperCase();
    if (alias && alias !== id && !ids.has(alias)) { ids.add(alias); const r = gtfsRoutes.find((x) => x[0] === id); rows.push([alias, short, r[2], r[3], MODE[r[3]] ?? 'other', 'alias', id]); }
  }
  for (const [id, division] of Object.entries(loopExtraData)) {
    if (id.startsWith('_') || ids.has(id)) continue;
    rows.push([id, id, `${division} Loop Extra`, 3, 'bus', 'loop-extra', null]);
  }
  return { columns: ROUTE_COLUMNS, rows };
}
