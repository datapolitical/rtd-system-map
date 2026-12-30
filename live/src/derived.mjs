// What the Live relay works out for the pages so they only draw (DESIGN.md, "Live data", the
// `?all=1` row columns): garage flags, the downtown FreeRide target, each bus's delay, and the
// route table. Pure functions plus one small tracker; every input is injected so tests drive them.
// Ported from rtd-departures (src/lib.mjs flagVehiclesAtGarages, public/shared/facility.mjs,
// cloudflare/viewer/public/freeride.mjs); the rules are the same.

import { plainNumber } from '../../public/js/realtime.js';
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

// A bus RTD sends with no route can be guessed to be a FreeRide (infer-run.mjs, columns 14-16), and the guessed
// trip's headsign alone is not trusted: a bus that has finished that trip and sits at a terminal can only leave
// toward the other end. So for those rows the tracker answers in this order, and answers nothing when none holds:
//   1. recent real movement: the same rule as above (25 m closer to one end, 10 m more than to the other, at
//      most the last six positions), measured against the guessed trip's own two terminals, over the positions
//      since the bus last paused for a minute, and only while the position is still changing;
//   2. at a terminal: the other end, once the guessed trip should be over, or the bus has sat there; while the
//      trip is under way and the bus is still arriving, the end it is arriving at;
//   3. mid-street with no movement yet: the guessed trip's headsign, only if the schedule says that trip is under way.
// Terminals are the first and last points of the guessed trip's shape (every FreeRide trip shares them, so nothing
// about the route is written into the code). RTD's FreeRide stops lie up to 52 m from those points and the
// nearest ordinary stop on the street is 125 m from the Civic end, so a bus within 90 m is at the terminal.
export const GUESS_TERMINAL_RADIUS_M = 90;
const GUESS_RECENT_MS = 60_000; // movement counts only while the position changed this recently; a longer pause ends the run
const GUESS_SIT_MS = 60_000; // resting this long (within GUESS_REST_M) is "has sat there"
const GUESS_REST_M = 15; // GPS jitter smaller than this is not movement

const otherEnd = (end) => (end === 'union' ? 'civic' : 'union');

function movementTarget(samples, ends) {
  if (samples.length < 2) return null;
  const first = samples[0], last = samples.at(-1);
  const union = metres(first, ends.union) - metres(last, ends.union);
  const civic = metres(first, ends.civic) - metres(last, ends.civic);
  return Math.max(union, civic) >= 25 && Math.abs(union - civic) >= 10 ? (union > civic ? 'union' : 'civic') : null;
}

/** The end a guessed FreeRide heads for ("union" | "civic"), or null. See the order above. `state` is the bus's history. */
function guessedTarget(state, guess, window, now) {
  const headsignEnd = targetFromHeadsign(guess[1]);
  const trip = window?.(guess[2]?.tripId);
  if (!headsignEnd || !trip) return null;
  const ends = { [headsignEnd]: trip.end, [otherEnd(headsignEnd)]: trip.start };
  const here = state.samples.at(-1);
  if (now - here.at < GUESS_RECENT_MS) {
    const moved = movementTarget(state.samples, ends);
    if (moved) return moved;
  }
  const started = now >= trip.startMs, over = now > trip.endMs;
  const at = ['union', 'civic'].find((end) => metres(here, ends[end]) <= GUESS_TERMINAL_RADIUS_M);
  if (at) {
    const sat = now - state.rest.at >= GUESS_SIT_MS;
    return at === headsignEnd && started && !over && !sat ? at : otherEnd(at);
  }
  return started && !over ? headsignEnd : null;
}

/**
 * Keeps each FREE vehicle's recent positions in the object. `update(rows, now, { guesses, window })` -> Map id -> "union"|"civic".
 * `guesses` is the inference's answer (id -> [route, headsign, evidence, trip the row had]) and `window(tripId)`
 * the schedule's { startMs, endMs, start, end } for a trip: with them a row that has no route and is guessed to be
 * a FREE gets an answer too (see guessedTarget). Rows with RTD's own FREE route are worked out as they always were.
 */
export function makeFreeRideTracker() {
  const history = new Map(), guessed = new Map();
  return {
    update(rows, now = Date.now(), { guesses = null, window = null } = {}) {
      const targets = new Map(), seen = new Set(), seenGuess = new Set(), guessing = guesses?.size > 0;
      for (const row of rows) {
        if (row[1] !== 'FREE') {
          const guess = guessing && !row[1] && guesses.get(String(row[0]));
          if (!guess || guess[0] !== 'FREE' || (row[2] ?? null) !== (guess[3] ?? null) || !Number.isFinite(row[5]) || !Number.isFinite(row[4])) continue;
          const id = String(row[0]);
          seenGuess.add(id);
          const here = { lat: row[5], lng: row[4] };
          const state = guessed.get(id) ?? { samples: [], rest: { at: now, ...here }, seenAt: now };
          state.seenAt = now;
          const last = state.samples.at(-1);
          if (!last || last.lat !== here.lat || last.lng !== here.lng) {
            // A pause of a minute or more ends the run: the positions since it are the movement, from where it rested.
            if (last && now - last.at >= GUESS_RECENT_MS) state.samples = [last];
            state.samples.push({ at: now, ...here });
            if (state.samples.length > HISTORY_LIMIT) state.samples.shift();
          }
          if (metres(state.rest, here) >= GUESS_REST_M) state.rest = { at: now, ...here };
          guessed.set(id, state);
          const target = guessedTarget(state, guess, window, now);
          if (target) targets.set(id, target);
          continue;
        }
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
      for (const [id, state] of guessed) if (!seenGuess.has(id) && now - state.seenAt > HISTORY_TTL_MS) guessed.delete(id);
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
  if (!d || (d.label && d.label !== plainNumber(id))) return null; // TripUpdate names the fleet number, not a train's row id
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
