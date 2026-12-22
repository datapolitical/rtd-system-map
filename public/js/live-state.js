// Live 1's drawing and status rules. All route facts come from the build.
import { pillText } from './age.js';
import { POLL_MS, STALE_S, routeOf, vehicle } from './realtime.js';
import { offTrack } from './track.js';
import { bearingDeg, distanceM, nextStopBearing } from './go.js';

export const TRAINS_FROM = 9.75;
export const NUMBERS_FROM = 12;
export const OFF_TRACK_M = 200;
export const OFF_TRACK_OPACITY = 0.45;
export const QUIET_MS = POLL_MS * 4;
export const WAIT_MS = 10_000;
export const REST_MS = 600;
export const NOTE_MS = 7000;

/** Age uses the feed's own timestamp; receipt of an old cached snapshot cannot freshen it. */
export const positionAge = (latest, now) => latest?.vehicles?.at > 0 ? Math.max(0, now / 1000 - latest.vehicles.at) : null;

/**
 * How a readout that names buses (Go) may read the positions at `now` (ms): `current` while
 * the feed's own timestamp is no older than STALE_S, the same boundary as Live's pulse;
 * `stale` after that, a last snapshot that is no longer live; with no snapshot at all,
 * `waiting` inside the first WAIT_MS and `down` after it. `offline` (the browser says
 * there is no network) comes first, as in Live's status (#1020), and keeps the age when
 * there was a snapshot. `trouble` (the feed itself says it is not loading: its connection
 * dropped, its message cannot be read, or RTD's vehicle feed is failing) is never current
 * either, however recent the snapshot is: `trouble` with its age, or `down` with none
 * (#1142). `age` is in seconds, or null.
 */
export function positionsState(feedAt, now, waited, offline = false, trouble = false) {
  const age = feedAt > 0 ? Math.max(0, now / 1000 - feedAt) : null;
  if (offline) return { state: 'offline', age };
  if (trouble) return { state: age == null ? 'down' : 'trouble', age };
  if (age != null) return { state: age > STALE_S ? 'stale' : 'current', age };
  return { state: waited < WAIT_MS ? 'waiting' : 'down', age: null };
}

export function liveStatus({ latest, now, waited, failed = false, incompatible = false, unavailable = false, preparing = false, offline = false, nextLine = null }) {
  const age = positionAge(latest, now);
  const stale = age != null && age > STALE_S;
  const problem = failed || latest?.problem?.feeds?.includes('vehicles');
  const alertsProblem = latest?.problem?.feeds?.includes('alerts');
  let line = null;
  // #1020: offline is the reason nothing loads, and no tap can retry it, so it
  // is said first and "Try Live again" is never offered.
  if (offline) line = age == null ? 'You’re offline.' : 'You’re offline. Showing the last positions.';
  else if (incompatible) line = 'Live needs a newer version of this page. Reload to get it.';
  else if (unavailable) line = 'Live positions can’t be drawn right now. Try Live again.';
  else if (problem) line = age == null ? 'Live positions aren’t loading right now.' : 'Live positions aren’t loading. Showing the last positions.';
  else if (stale) line = `Live positions last updated ${pillText(age).slice(6)}. Waiting for an update.`;
  else if (preparing) line = waited < WAIT_MS ? 'Loading live positions…' : 'Live positions can’t be drawn right now. Try Live again.';
  else if (age == null) line = waited < WAIT_MS ? 'Loading live positions…' : 'Live positions aren’t loading right now.';
  // Last, and only with alerts on the map to go stale: a feed hiccup that leaves nothing to
  // draw is not worth a line, and positions being late or missing matter more.
  else if (alertsProblem && latest.alerts?.list?.length) line = 'Live alerts aren’t loading right now. Positions are unaffected.';
  // An empty feed at night is not a load failure: say no vehicle runs and when a line next
  // starts (#1177). A feed problem above still says that instead, never this.
  else if (!latest.vehicles.list.length) line = nextLine ? `No vehicles running right now. Next line starts ${nextLine}.` : 'No live positions reported right now.';
  return { age, stale, line, pulse: age != null && !stale && !problem && !incompatible && !unavailable && !preparing && !offline, text: pillText(age) };
}

/** Only vehicles on a known route with a recent individual report belong in a snapshot. */
const unmatched = new Set();

// #524: stop-name matching must not hinge on exact wording. GraphQL's currentStop names and
// the built stops file's names are written by different RTD systems (Street/Ave vs St/Avenue,
// case, punctuation), so both sides are folded to one key before lookup.
const NAME_WORDS = { street: 'st', avenue: 'ave', boulevard: 'blvd', drive: 'dr', road: 'rd', lane: 'ln', place: 'pl', court: 'ct', highway: 'hwy', parkway: 'pkwy', and: '&' };
export const normalizeStopName = (name) => String(name ?? '').toLowerCase()
  .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ')
  .trim().split(/\s+/).map((w) => NAME_WORDS[w] ?? w).join(' ');
const normalizedByName = new WeakMap();
function stopsByNormalizedName(byName) {
  if (!byName?.size) return null;
  let index = normalizedByName.get(byName);
  if (!index) {
    index = new Map();
    for (const [name, coords] of byName) {
      const key = normalizeStopName(name);
      index.set(key, [...(index.get(key) ?? []), ...coords]);
    }
    normalizedByName.set(byName, index);
  }
  return index;
}

export function vehicleSnapshot(latest, routes, aliases, tracks, warn = console.warn, stops = null, prior = null) {
  // #524: a vehicle's next stop, from the built stops file handed in by the page:
  // `stops.byId` (stop id -> [lon, lat], the public feed's `stop`) and `stops.byName`
  // (name -> [[lon, lat], ...], GraphQL's currentStop name). The nearest same-name stop
  // serves GraphQL, whose names can repeat across the network. `prior` is the page's map
  // of each vehicle's last reported position ({at, t}); the heading between two reported
  // positions needs no stop data at all, so arrows survive a relay that sends no stop.
  const snapshot = latest?.vehicles;
  const features = [], vehicles = [];
  for (const row of snapshot?.list ?? []) {
    const v = vehicle(row);
    if (!Number.isFinite(v.lon) || !Number.isFinite(v.lat) || Math.abs(v.lon) > 180 || Math.abs(v.lat) > 90 || !(v.at > 0) || snapshot.at - v.at > STALE_S) continue;
    const route = routeOf(v.route, aliases, (r) => routes.has(r));
    if (!route && v.route && !unmatched.has(v.route)) {
      unmatched.add(v.route); // names only, once per page load
      warn(`live: no map route for realtime route name ${v.route}`);
    }
    const r = routes.get(route);
    if (!r || !['rail', 'bus'].includes(r.mode)) continue;
    const off = r.mode === 'rail' && offTrack(tracks, route, v.lon, v.lat, OFF_TRACK_M);
    const at = [v.lon, v.lat], feedBearing = Number.isFinite(v.bearing) ? v.bearing : null;
    // Prefer the direction to the NEXT stop over the feed's bearing (#524): on a curve the
    // bearing can point along the road behind while the next stop lies ahead. Only a known
    // trip's reported next stop counts; with none, the reported bearing stands, and with
    // neither, no direction is shown (Principle 1). Position is never moved.
    let bearing = feedBearing;
    if (v.trip && v.stop && (stops?.byId?.size || stops?.byName?.size)) {
      const byId = stops.byId?.get(String(v.stop));
      const named = byId ? null : (stops.byName?.get(String(v.stop)) ?? stopsByNormalizedName(stops.byName)?.get(normalizeStopName(v.stop)));
      const nextAt = byId ?? (named?.length ? named.reduce((best, c) => (distanceM(at, c) < distanceM(at, best) ? c : best)) : null);
      bearing = nextStopBearing(at, nextAt) ?? bearing;
    }
    if (bearing == null) {
      // No next stop and no feed bearing: the vehicle's own movement between its last two
      // reported positions points along the route toward the next stop (#524). Reported
      // positions only; under 25 m of travel the direction would be noise, as in
      // nextStopBearing. A known heading (next stop or feed) is never overwritten.
      const prev = prior?.get(v.id);
      if (prev && prev.t < v.at && distanceM(prev.at, at) >= 25) bearing = Math.round(bearingDeg(prev.at, at));
    }
    features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: at }, properties: {
      id: v.id, route, mode: r.mode, bearing: bearing ?? 0, headingKnown: bearing != null, off,
    } });
    // Go consumes the same accepted reports. Decoding the rows and rebuilding eligibility
    // maps again in its getter cost ~3 ms per update at CPU x4 (#485).
    vehicles.push({ id: v.id, route, mode: r.mode, at, bearing, trip: v.trip || null, t: v.at, stop: v.stop || null, stopSequence: v.stop_sequence ?? null });
  }
  return { features, vehicles };
}

export function vehicleFeatures(...args) { return vehicleSnapshot(...args).features; }

/** Debounced, expiring guidance; a loading/failure line always has priority.
 * Every vehicle is drawn at every zoom (2026-12-09); the only note left is
 * that route numbers begin at zoom 12, shown at most once per Live session. */
export function zoomGuidance() {
  let noted = -1, resting = 0, expires = 0, line = null;
  return {
    reset() { noted = -1; resting = 0; expires = 0; line = null; },
    moved(now) { resting = now + REST_MS; },
    read(zoom, now, { blocked = false, moving = false } = {}) {
      if (blocked) { noted = -1; line = null; return null; }
      if (now >= expires) line = null;
      if (moving || now < resting) return line;
      const next = zoom < NUMBERS_FROM ? 0 : 1;
      if (next !== noted) {
        noted = next;
        line = zoom < NUMBERS_FROM ? 'Zoom in for route numbers.' : null;
        expires = now + NOTE_MS;
      }
      return line;
    },
  };
}
