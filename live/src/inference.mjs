// Route inference for vehicles RTD's feeds carry no usable trip for. Ported
// from Next Ride's server (src/trip-inference.mjs) with the same rules and
// thresholds; the relay runs it after each cycle has been sent and adds
// separate fields (inferredRouteId, inferredHeadsign, evidence), never
// touching a vehicle's own trip or route. See DESIGN.md, 'Live data'.
//
// Sources, tried in this order per candidate bus (fresh fix, not parked); the
// first that hits wins and is reported as inference.source:
//   'gtfs-rt-tripupdate'  RTD's TripUpdate feed names this bus's fleet number
//                         on a trip running now.
//   'gtfs-block'          the bus's own history shows a real trip within the
//                         last hour; take the next trip of that trip's
//                         block_id that is running or about to start.
//   'movement'            shape + schedule matching: >= INFER_MIN_FIXES fixes
//                         and >= INFER_MIN_MOVEMENT_M of net movement in the
//                         last INFER_WINDOW_MS; >= INFER_SHAPE_FRACTION of
//                         fixes within INFER_SHAPE_TOLERANCE_M of a static
//                         shape, moving the right way; a trip on that shape
//                         running now within the early/late tolerances; trips
//                         that already have a bus are dropped; several routes
//                         with no clear best leave the bus unassigned;
//                         hysteresis keeps an inference until the bus leaves
//                         the shape, the trip ends, or it gains a real bus.

// Time zone of RTD's service day (static GTFS times are local).
export const SERVICE_TZ = 'America/Denver';

const fleetLabel = (value) => {
  const label = value === undefined || value === null ? '' : String(value).trim();
  return !label || label === '0' ? null : label;
};

function zonedDateTimeParts(date, timeZone) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone, calendar: 'iso8601', numberingSystem: 'latn', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  })
    .formatToParts(date)
    .filter((part) => part.type !== 'literal')
    .reduce((parts, part) => { parts[part.type] = Number(part.value); return parts; }, {});
}

// A local civil time in `timeZone` as an instant, without the host timezone.
function zonedDateTimeToEpochMs(fields, timeZone) {
  const target = Date.UTC(fields.year, fields.month - 1, fields.day, fields.hour, fields.minute, fields.second);
  let epochMs = target;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const actual = zonedDateTimeParts(new Date(epochMs), timeZone);
    const delta = target - Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute, actual.second);
    if (delta === 0) return epochMs;
    epochMs += delta;
  }
  throw new Error(`Could not resolve local time in ${timeZone}`);
}

export function serviceDayMidnightMs(now = new Date(), timeZone = SERVICE_TZ) {
  const { year, month, day } = zonedDateTimeParts(now, timeZone);
  return zonedDateTimeToEpochMs({ year, month, day, hour: 0, minute: 0, second: 0 }, timeZone);
}

export const serviceDateString = (now = new Date(), timeZone = SERVICE_TZ) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(now).replace(/-/g, '');

const weekdayName = (now, timeZone = SERVICE_TZ) => new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long' }).format(now).toLowerCase();

// The service ids running on `date`: calendar rows, then calendar_dates exceptions.
export function activeServiceIds(schedule, date = new Date(), timeZone = SERVICE_TZ) {
  const ymd = serviceDateString(date, timeZone);
  const weekday = weekdayName(date, timeZone);
  const active = new Set();
  for (const row of schedule?.calendar ?? []) {
    if (row[weekday] === '1' && row.start_date <= ymd && ymd <= row.end_date) active.add(row.service_id);
  }
  for (const row of schedule?.calendarDates ?? []) {
    if (row.date !== ymd) continue;
    if (row.exception_type === '1') active.add(row.service_id);
    if (row.exception_type === '2') active.delete(row.service_id);
  }
  return active;
}


export const INFER_WINDOW_MS = 15 * 60_000;
export const INFER_FRESH_FIX_MAX_AGE_MS = 5 * 60_000;
export const INFER_MIN_FIXES = 4;
export const INFER_MIN_MOVEMENT_M = 500;
export const INFER_SHAPE_TOLERANCE_M = 50;
export const INFER_SHAPE_FRACTION = 0.9;
export const INFER_MAX_BACKTRACK_M = 60;
export const INFER_EARLY_TOLERANCE_MS = 5 * 60_000;
export const INFER_LATE_TOLERANCE_MS = 20 * 60_000;
export const INFER_MAX_DEVIATION_SPREAD_MS = 10 * 60_000;
export const INFER_ROUTE_SEPARATION_MS = 5 * 60_000;
export const INFER_OFF_SHAPE_FIXES = 2;
// A bus not seen for longer than this may have gone anywhere: what it did before counts only once it has been seen on
// the shape again. (The relay keeps positions across the quiet spells when no page is open, infer-run.mjs.)
export const INFER_UNSEEN_MS = 2 * 60_000;
export const INFER_STATE_TTL_MS = 30 * 60_000;
// Block source: how far ahead of its scheduled start a bus on layover is
// taken to be 'on' its next trip, how long after a trip's scheduled end the
// same trip is still credited (a bus that just lost its tripId at the end of
// a trip is more likely heading to the garage than still on it), how long a
// remembered real trip stays usable, and how near the trip's shape the bus
// must be sitting.
export const INFER_BLOCK_LOOKAHEAD_MS = 15 * 60_000;
export const INFER_BLOCK_SAME_TRIP_GRACE_MS = 5 * 60_000;
export const INFER_BLOCK_MEMORY_MS = 60 * 60_000;
export const INFER_BLOCK_SHAPE_TOLERANCE_M = 150;

const LAT0 = 39.8;
const LON0 = -105.0;
const KY = 110_540;
const KX = 111_320 * Math.cos((LAT0 * Math.PI) / 180);

function toXY(lat, lng) {
  return [(lng - LON0) * KX, (lat - LAT0) * KY];
}

function fromXY(x, y) {
  return { lat: y / KY + LAT0, lng: x / KX + LON0 };
}

/** Decode the JSON written by scripts/trip-inference-index.mjs. */
export function prepareInferenceIndex(raw) {
  if (!raw || raw.version !== 1 || !raw.shapes || !raw.trips || !raw.profiles) return null;
  const shapes = new Map();
  for (const [id, flat] of Object.entries(raw.shapes)) {
    const n = Math.floor(flat.length / 3);
    if (n < 2) continue;
    const xs = new Float64Array(n);
    const ys = new Float64Array(n);
    const dist = new Float64Array(n);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < n; i += 1) {
      const [x, y] = toXY(flat[i * 3] / 1e5, flat[i * 3 + 1] / 1e5);
      xs[i] = x;
      ys[i] = y;
      dist[i] = flat[i * 3 + 2];
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    shapes.set(id, { id, n, xs, ys, dist, minX, maxX, minY, maxY });
  }
  const profiles = raw.profiles.map((flat) => {
    const n = flat.length / 2;
    const dists = new Float64Array(n);
    const offsets = new Float64Array(n);
    for (let i = 0; i < n; i += 1) {
      dists[i] = flat[i * 2];
      offsets[i] = flat[i * 2 + 1];
    }
    return { dists, offsets, endOffset: offsets[n - 1] };
  });
  const trips = new Map();
  for (const [tripId, t] of Object.entries(raw.trips)) {
    const [shapeId, profileIdx, startSec, serviceId, gtfsRouteId, headsign, directionId, blockId = ''] = t;
    if (!shapes.has(shapeId) || !profiles[profileIdx]) continue;
    trips.set(tripId, { tripId, shapeId, profile: profiles[profileIdx], startSec, serviceId, gtfsRouteId, headsign, directionId, blockId });
  }
  // block_id -> trips of that block, per service, in running order.
  const blocks = new Map();
  for (const trip of trips.values()) {
    if (!trip.blockId) continue;
    const key = `${trip.serviceId}|${trip.blockId}`;
    if (!blocks.has(key)) blocks.set(key, []);
    blocks.get(key).push(trip);
  }
  for (const list of blocks.values()) list.sort((a, b) => a.startSec - b.startSec);
  return {
    calendar: raw.calendar ?? [],
    calendarDates: raw.calendarDates ?? [],
    feedEnd: raw.feedEnd ?? null,
    shapes,
    trips,
    blocks,
    activeCache: { key: null, byShape: new Map(), byTrip: new Map() }
  };
}

// Trips in service around `nowMs`, bucketed by shape. Considers today's AND
// yesterday's service day: GTFS writes after-midnight trips as 24:30:00 etc.
// on the previous day. Cached per minute.
function activeTrips(index, nowMs) {
  const key = Math.floor(nowMs / 60_000);
  if (index.activeCache.key === key) return index.activeCache;
  const byShape = new Map();
  const byTrip = new Map();
  const today = new Date(nowMs);
  const todayMidnight = serviceDayMidnightMs(today, SERVICE_TZ);
  const days = [
    { date: today, midnight: todayMidnight },
    { date: new Date(todayMidnight - 3_600_000), midnight: serviceDayMidnightMs(new Date(todayMidnight - 3_600_000), SERVICE_TZ) }
  ];
  const services = days.map((day) => activeServiceIds(index, day.date, SERVICE_TZ));
  for (const trip of index.trips.values()) {
    for (let d = 0; d < days.length; d += 1) {
      if (!services[d].has(trip.serviceId)) continue;
      const startMs = days[d].midnight + trip.startSec * 1000;
      const endMs = startMs + trip.profile.endOffset * 1000;
      if (startMs - INFER_BLOCK_LOOKAHEAD_MS > nowMs) continue;
      if (endMs + INFER_LATE_TOLERANCE_MS < nowMs - INFER_WINDOW_MS) continue;
      const active = { trip, startMs, endMs };
      // Movement matching only considers trips that are about to run or running.
      if (startMs - INFER_EARLY_TOLERANCE_MS <= nowMs) {
        if (!byShape.has(trip.shapeId)) byShape.set(trip.shapeId, []);
        byShape.get(trip.shapeId).push(active);
      }
      // A tripId can run on one service day only; keep the first match.
      if (!byTrip.has(trip.tripId)) byTrip.set(trip.tripId, active);
    }
  }
  index.activeCache = { key, byShape, byTrip };
  return index.activeCache;
}

/**
 * When `tripId` runs on its service day and where it begins and ends, from the index alone: { startMs, endMs,
 * start: {lat, lng}, end: {lat, lng} } (the first and last points of the trip's shape), or null when the
 * trip is not in the index or not in service around `nowMs`.
 */
export function tripWindow(index, tripId, nowMs) {
  const active = activeTrips(index, nowMs).byTrip.get(String(tripId));
  const shape = active && index.shapes.get(active.trip.shapeId);
  if (!shape) return null;
  return { startMs: active.startMs, endMs: active.endMs, start: fromXY(shape.xs[0], shape.ys[0]), end: fromXY(shape.xs[shape.n - 1], shape.ys[shape.n - 1]) };
}

// Distance from (x, y) to segment k of a shape, with the position along it.
function projectToSegment(shape, k, x, y) {
  const ax = shape.xs[k];
  const ay = shape.ys[k];
  const dx = shape.xs[k + 1] - ax;
  const dy = shape.ys[k + 1] - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((x - ax) * dx + (y - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const d = Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
  return { d, s: shape.dist[k] + t * (shape.dist[k + 1] - shape.dist[k]) };
}

// Every place along the shape within `tol` of the point, one best candidate
// per separate pass (a shape that doubles back, or loops, passes the same
// street more than once at very different distances-along).
function shapeCandidates(shape, x, y, tol) {
  if (x < shape.minX - tol || x > shape.maxX + tol || y < shape.minY - tol || y > shape.maxY + tol) return [];
  const hits = [];
  for (let k = 0; k < shape.n - 1; k += 1) {
    const lo = Math.min(shape.xs[k], shape.xs[k + 1]) - tol;
    const hi = Math.max(shape.xs[k], shape.xs[k + 1]) + tol;
    if (x < lo || x > hi) continue;
    const ylo = Math.min(shape.ys[k], shape.ys[k + 1]) - tol;
    const yhi = Math.max(shape.ys[k], shape.ys[k + 1]) + tol;
    if (y < ylo || y > yhi) continue;
    const p = projectToSegment(shape, k, x, y);
    if (p.d <= tol) hits.push(p);
  }
  if (hits.length < 2) return hits;
  hits.sort((a, b) => a.s - b.s);
  const passes = [];
  for (const hit of hits) {
    const last = passes.at(-1);
    if (last && hit.s - last.s < 150) {
      if (hit.d < last.d) passes[passes.length - 1] = hit;
    } else passes.push(hit);
  }
  return passes;
}

/**
 * Follow `fixes` (time-ordered {t, x, y}) along a shape. Greedy: each fix goes
 * to the nearest forward position within tolerance. Returns null when the
 * trajectory does not follow the shape in the right direction.
 */
export function followShape(shape, fixes, {
  tolerance = INFER_SHAPE_TOLERANCE_M,
  fraction = INFER_SHAPE_FRACTION,
  minProgressM = INFER_MIN_MOVEMENT_M,
  maxBacktrackM = INFER_MAX_BACKTRACK_M
} = {}) {
  const perFix = fixes.map((f) => shapeCandidates(shape, f.x, f.y, tolerance));
  const firstIdx = perFix.findIndex((c) => c.length);
  if (firstIdx < 0) return null;
  let best = null;
  for (const start of perFix[firstIdx].slice(0, 4)) {
    let prevS = start.s;
    const along = new Array(fixes.length).fill(null);
    along[firstIdx] = start.s;
    let within = 1;
    for (let i = firstIdx + 1; i < fixes.length; i += 1) {
      let pick = null;
      for (const c of perFix[i]) {
        if (c.s < prevS - maxBacktrackM) continue;
        if (!pick || c.s - prevS < pick.s - prevS) pick = c;
      }
      if (pick) {
        along[i] = pick.s;
        prevS = Math.max(prevS, pick.s);
        within += 1;
      }
    }
    const lastIdx = along.reduce((acc, s, i) => (s === null ? acc : i), firstIdx);
    const progress = along[lastIdx] - along[firstIdx];
    const candidate = { along, within, progress, firstIdx, lastIdx };
    if (!best || candidate.within > best.within || (candidate.within === best.within && candidate.progress > best.progress)) {
      best = candidate;
    }
  }
  if (!best) return null;
  if (best.within / fixes.length < fraction) return null;
  if (best.progress < minProgressM) return null;
  return best;
}

function scheduledOffsetAt(profile, s) {
  const { dists, offsets } = profile;
  const n = dists.length;
  if (s <= dists[0]) return offsets[0];
  if (s >= dists[n - 1]) return offsets[n - 1];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (dists[mid] <= s) lo = mid;
    else hi = mid;
  }
  const span = dists[hi] - dists[lo];
  if (span <= 0) return offsets[lo];
  return offsets[lo] + ((s - dists[lo]) / span) * (offsets[hi] - offsets[lo]);
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Turn raw history samples ({t, lat, lng}) into the time-ordered fix list. */
export function buildFixes(samples, { nowMs, windowMs = INFER_WINDOW_MS } = {}) {
  const byTime = new Map();
  for (const sample of samples) {
    if (!Number.isFinite(sample?.t) || !Number.isFinite(sample?.lat) || !Number.isFinite(sample?.lng)) continue;
    if (sample.t < nowMs - windowMs || sample.t > nowMs + 60_000) continue;
    byTime.set(sample.t, sample);
  }
  return [...byTime.values()]
    .sort((a, b) => a.t - b.t)
    .map((s) => {
      const [x, y] = toXY(s.lat, s.lng);
      return { t: s.t, lat: s.lat, lng: s.lng, x, y };
    });
}

function netMovementM(fixes) {
  if (fixes.length < 2) return 0;
  return Math.hypot(fixes.at(-1).x - fixes[0].x, fixes.at(-1).y - fixes[0].y);
}

/**
 * Infer the trip a single unassigned bus is running, or say why not.
 * `coveredTripIds` are trips that already have a bus in the feeds.
 * `selfTripIds` are trips the feeds attribute to THIS bus by fleet label
 * (they are not 'covered by another bus').
 */
export function inferTripForFixes(index, fixes, { nowMs, coveredTripIds = new Set(), selfTripIds = new Set(), excludeTripIds = new Set() } = {}) {
  if (fixes.length < INFER_MIN_FIXES) return { reason: 'too-few-fixes', fixes: fixes.length };
  const movement = netMovementM(fixes);
  if (movement < INFER_MIN_MOVEMENT_M) return { reason: 'not-moving', movementM: Math.round(movement) };

  const { byShape } = activeTrips(index, nowMs);
  const last = fixes.at(-1);
  const seenAgain = fixes.findLastIndex((f, i) => i > 0 && f.t - fixes[i - 1].t > INFER_UNSEEN_MS); // -1: never lost sight of
  const survivors = [];
  let shapesFollowed = 0;
  let sawCoveredOnly = false;
  for (const [shapeId, actives] of byShape) {
    const shape = index.shapes.get(shapeId);
    if (!shape) continue;
    if (last.x < shape.minX - INFER_SHAPE_TOLERANCE_M || last.x > shape.maxX + INFER_SHAPE_TOLERANCE_M ||
        last.y < shape.minY - INFER_SHAPE_TOLERANCE_M || last.y > shape.maxY + INFER_SHAPE_TOLERANCE_M) continue;
    const followed = followShape(shape, fixes);
    if (!followed || followed.lastIdx < seenAgain) continue;
    shapesFollowed += 1;
    const used = [];
    for (let i = 0; i < fixes.length; i += 1) if (followed.along[i] !== null) used.push(i);
    for (const active of actives) {
      const { trip, startMs } = active;
      const deviations = used.map((i) => fixes[i].t - (startMs + scheduledOffsetAt(trip.profile, followed.along[i]) * 1000));
      const dev = median(deviations);
      const spread = Math.max(...deviations) - Math.min(...deviations);
      if (dev < -INFER_EARLY_TOLERANCE_MS || dev > INFER_LATE_TOLERANCE_MS) continue;
      if (spread > INFER_MAX_DEVIATION_SPREAD_MS) continue;
      const self = selfTripIds.has(trip.tripId);
      if (!self && (coveredTripIds.has(trip.tripId) || excludeTripIds.has(trip.tripId))) {
        sawCoveredOnly = true;
        continue;
      }
      survivors.push({
        trip,
        active,
        shapeId,
        deviationMs: dev,
        followedM: followed.along[followed.lastIdx] - followed.along[followed.firstIdx],
        withinFixes: followed.within,
        self
      });
    }
  }
  if (shapesFollowed === 0) return { reason: 'no-shape' };
  if (!survivors.length) return { reason: sawCoveredOnly ? 'all-trips-covered' : 'no-trip-on-time' };

  // Best trip per route; compare routes by their best |deviation|.
  const bestByRoute = new Map();
  for (const s of survivors) {
    const route = s.trip.gtfsRouteId;
    const current = bestByRoute.get(route);
    if (!current || Math.abs(s.deviationMs) < Math.abs(current.deviationMs)) bestByRoute.set(route, s);
  }
  const ranked = [...bestByRoute.entries()].sort((a, b) => Math.abs(a[1].deviationMs) - Math.abs(b[1].deviationMs));
  if (ranked.length > 1) {
    const gap = Math.abs(ranked[1][1].deviationMs) - Math.abs(ranked[0][1].deviationMs);
    if (gap < INFER_ROUTE_SEPARATION_MS) {
      return { reason: 'ambiguous-routes', routes: ranked.map(([route]) => route) };
    }
  }
  const [routeId, pick] = ranked[0];
  return { pick, routeId, alternativeRoutes: ranked.length - 1, survivorTrips: survivors.length };
}

function inferenceFields(pick, routeId, extras = {}) {
  const trip = pick.trip;
  return {
    inferredTripId: trip.tripId,
    inferredRouteId: routeId,
    inferredHeadsign: trip.headsign || null,
    inference: {
      source: 'movement',
      tripId: trip.tripId,
      routeId,
      headsign: trip.headsign || null,
      directionId: trip.directionId === '' || trip.directionId === undefined ? null : Number(trip.directionId),
      followedKm: Math.round((pick.followedM / 1000) * 10) / 10,
      deviationMin: Math.round(pick.deviationMs / 6000) / 10,
      tripHasNoVehicle: !pick.self,
      ...extras
    }
  };
}

function offShapeRun(shape, fixes) {
  let run = 0;
  for (let i = fixes.length - 1; i >= 0; i -= 1) {
    const hit = shapeCandidates(shape, fixes[i].x, fixes[i].y, INFER_SHAPE_TOLERANCE_M);
    if (hit.length) break;
    run += 1;
  }
  return run;
}

// Source 1 (checked first): RTD's own TripUpdate feed names this bus's fleet
// number on a trip that is running now. `tripIds` are the trips whose
// VehicleDescriptor carries this bus's fleet label.
export function inferFromTripUpdate(index, tripIds, { nowMs, blockedTripIds = new Set() } = {}) {
  const { byTrip } = activeTrips(index, nowMs);
  const eligible = [];
  for (const id of tripIds) {
    const active = byTrip.get(String(id));
    if (!active || blockedTripIds.has(String(id))) continue;
    if (active.startMs - INFER_EARLY_TOLERANCE_MS > nowMs || active.endMs + INFER_LATE_TOLERANCE_MS < nowMs) continue;
    const gap = nowMs < active.startMs ? active.startMs - nowMs : nowMs > active.endMs ? nowMs - active.endMs : 0;
    eligible.push({ ...active, gap });
  }
  eligible.sort((a, b) => a.gap - b.gap || a.startMs - b.startMs);
  return eligible[0] ?? null;
}

// Source 2: the bus had a real trip in the last INFER_BLOCK_MEMORY_MS and has
// lost it. Static GTFS says which trip follows in the same block; take it when
// it is running or about to start and the bus is sitting on or near its shape.
export function inferFromBlock(index, lastTripId, fix, { nowMs, blockedTripIds = new Set() } = {}) {
  const last = index.trips.get(String(lastTripId));
  if (!last || !last.blockId) return { reason: 'block-unknown' };
  const list = index.blocks.get(`${last.serviceId}|${last.blockId}`);
  const from = list ? list.findIndex((t) => t.tripId === last.tripId) : -1;
  if (from < 0) return { reason: 'block-unknown' };
  const { byTrip } = activeTrips(index, nowMs);
  for (let j = from; j < list.length; j += 1) {
    const trip = list[j];
    const active = byTrip.get(trip.tripId);
    if (!active) continue;
    const grace = j === from ? INFER_BLOCK_SAME_TRIP_GRACE_MS : INFER_LATE_TOLERANCE_MS;
    if (active.endMs + grace < nowMs) continue;
    if (blockedTripIds.has(trip.tripId)) return { reason: 'block-trip-has-bus' };
    const shape = index.shapes.get(trip.shapeId);
    if (!shape || !shapeCandidates(shape, fix.x, fix.y, INFER_BLOCK_SHAPE_TOLERANCE_M).length) return { reason: 'block-bus-off-trip' };
    return { trip, active, previous: last };
  }
  return { reason: 'block-no-trip-now' };
}

function sourceFields(trip, source, extras) {
  const routeId = trip.gtfsRouteId;
  return {
    inferredTripId: trip.tripId,
    inferredRouteId: routeId,
    inferredHeadsign: trip.headsign || null,
    inference: {
      source,
      tripId: trip.tripId,
      routeId,
      headsign: trip.headsign || null,
      directionId: trip.directionId === '' || trip.directionId === undefined ? null : Number(trip.directionId),
      ...extras
    }
  };
}

const startsInMin = (active, nowMs) => Math.round((active.startMs - nowMs) / 6000) / 10;

/**
 * Annotate resolved vehicles. Pure apart from `state` (the hysteresis map).
 * Each candidate (no tripId, not at a garage, fresh fix) is tried against the
 * sources in order, first hit wins:
 *   1. 'gtfs-rt-tripupdate'  a TripUpdate names this fleet number on a trip running now
 *   2. 'gtfs-block'          the bus's last real trip (history) -> next trip in its block
 *   3. 'movement'            followed a shape on a schedule, on a trip with no bus
 *   vehicles        resolved vehicle array (never mutated)
 *   getSamples(v)   -> [{t, lat, lng}] recent history for a vehicle
 *   getLastTrip(v)  -> tripId of the bus's most recent real trip within
 *                      INFER_BLOCK_MEMORY_MS, or null
 *   coveredTripIds  trips with a bus in VehiclePosition/GraphQL/TripUpdate
 *   tripUpdateLabelsByTrip  Map tripId -> fleet label
 * Returns { vehicles, stats }.
 */
export function annotateInferredTrips(vehicles, {
  index,
  nowMs = Date.now(),
  getSamples,
  getLastTrip,
  coveredTripIds = new Set(),
  tripUpdateLabelsByTrip = new Map(),
  vehiclePositionLabelsByTrip = new Map(),
  state = new Map(),
  deadlineMs = Infinity // wall-clock cap: work not started by then is skipped (reason 'time-cap')
} = {}) {
  const stats = { candidates: 0, inferred: 0, retained: 0, sources: { 'gtfs-rt-vehicleposition': 0, 'gtfs-rt-tripupdate': 0, 'gtfs-block': 0, movement: 0 }, reasons: {} };
  if (!index || !Array.isArray(vehicles)) return { vehicles, stats };
  const bump = (reason) => { stats.reasons[reason] = (stats.reasons[reason] || 0) + 1; };

  const keyOf = (v) => String(v.label || v.id);
  const results = new Map(); // vehicle object -> fields
  const claimed = new Set();
  const seenKeys = new Set();
  let pending = [];

  const realTripOf = (v) => (v?.tripId === undefined || v?.tripId === null || v.tripId === '' ? null : String(v.tripId));
  // Trips another bus carries in VehiclePosition / GraphQL.
  const feedTrips = new Set();
  for (const v of vehicles) if (realTripOf(v)) feedTrips.add(realTripOf(v));
  const labelIndex = (byTrip) => {
    const byLabel = new Map();
    for (const [tripId, fleet] of byTrip) {
      const label = fleetLabel(fleet);
      if (!label) continue;
      if (!byLabel.has(String(label))) byLabel.set(String(label), []);
      byLabel.get(String(label)).push(String(tripId));
    }
    return byLabel;
  };

  for (const vehicle of vehicles) {
    if (!vehicle || typeof vehicle !== 'object') continue;
    const key = keyOf(vehicle);
    if (realTripOf(vehicle) || vehicle.atGarage) {
      state.delete(key);
      continue;
    }
    seenKeys.add(key);
    // Fresh fix only: an old or sentinel-timestamped position proves nothing.
    if (vehicle.positionUncertain || !Number.isFinite(vehicle.timestamp) || nowMs - vehicle.timestamp > INFER_FRESH_FIX_MAX_AGE_MS ||
        !Number.isFinite(vehicle.lat) || !Number.isFinite(vehicle.lng)) {
      bump('no-fresh-fix');
      continue;
    }
    stats.candidates += 1;
    pending.push({ vehicle, key });
  }

  const settle = (vehicle, key, trip, active, fields, source) => {
    claimed.add(trip.tripId);
    state.delete(key); // these sources are re-derived every pass; no hysteresis needed
    results.set(vehicle, { fields, retained: false, tripId: trip.tripId, source });
  };

  // Sources 1 and 2: the fleet number RTD's own feeds name on a trip, VehiclePosition first, then TripUpdate.
  // A trip running now that no other bus holds. These are known trips, not guesses (infer-run.mjs sends them so).
  let afterTripUpdate = pending;
  for (const [source, byTrip] of [['gtfs-rt-vehicleposition', vehiclePositionLabelsByTrip], ['gtfs-rt-tripupdate', tripUpdateLabelsByTrip]]) {
    const tripsByLabel = labelIndex(byTrip);
    const rest = [];
    for (const entry of afterTripUpdate) {
      const { vehicle, key } = entry;
      const ids = [fleetLabel(vehicle.label), fleetLabel(vehicle.id)].filter(Boolean).map(String);
      const tripIds = [...new Set(ids.flatMap((id) => tripsByLabel.get(id) ?? []))];
      const active = tripIds.length ? inferFromTripUpdate(index, tripIds, { nowMs, blockedTripIds: new Set([...feedTrips, ...claimed]) }) : null;
      if (!active) {
        rest.push(entry);
        continue;
      }
      const fields = sourceFields(active.trip, source, {
        fleet: ids[0],
        startsInMin: startsInMin(active, nowMs),
        tripHasNoVehicle: false
      });
      settle(vehicle, key, active.trip, active, fields, source);
    }
    afterTripUpdate = rest;
  }

  // Source 2: next trip in the block of the bus's last real trip.
  const afterBlock = [];
  for (const entry of afterTripUpdate) {
    const { vehicle, key } = entry;
    if (Date.now() > deadlineMs) { afterBlock.push(entry); continue; }
    const lastTripId = getLastTrip ? getLastTrip(vehicle) : null;
    if (!lastTripId) {
      afterBlock.push(entry);
      continue;
    }
    const [x, y] = toXY(vehicle.lat, vehicle.lng);
    const blocked = new Set([...feedTrips, ...claimed]);
    for (const [tripId, fleet] of tripUpdateLabelsByTrip) if (String(fleet) !== String(vehicle.label || vehicle.id)) blocked.add(String(tripId));
    const hit = inferFromBlock(index, lastTripId, { x, y }, { nowMs, blockedTripIds: blocked });
    if (!hit.trip) {
      entry.blockReason = hit.reason;
      afterBlock.push(entry);
      continue;
    }
    const fields = sourceFields(hit.trip, 'gtfs-block', {
      blockId: String(hit.trip.blockId).trim(),
      previousTripId: hit.previous.tripId,
      previousRouteId: hit.previous.gtfsRouteId,
      startsInMin: startsInMin(hit.active, nowMs),
      tripHasNoVehicle: true
    });
    settle(vehicle, key, hit.trip, hit.active, fields, 'gtfs-block');
  }
  pending = afterBlock;

  // Source 3: movement matching, with hysteresis.
  const toMatch = [];
  for (const entry of pending) {
    const { vehicle, key } = entry;
    const samples = getSamples ? getSamples(vehicle) : [];
    const fixes = buildFixes([...samples, { t: vehicle.timestamp, lat: vehicle.lat, lng: vehicle.lng }], { nowMs });

    const kept = state.get(key);
    if (kept) {
      const stillRunning = kept.endMs + INFER_LATE_TOLERANCE_MS >= nowMs;
      const owner = coveredTripIds.has(kept.tripId) && String(tripUpdateLabelsByTrip.get(kept.tripId) ?? '') !== String(vehicle.label || vehicle.id);
      const shape = index.shapes.get(kept.shapeId);
      const off = shape ? offShapeRun(shape, fixes) : INFER_OFF_SHAPE_FIXES;
      if (stillRunning && !owner && off < INFER_OFF_SHAPE_FIXES && !claimed.has(kept.tripId)) {
        kept.lastSeenMs = nowMs;
        results.set(vehicle, { fields: kept.fields, retained: true, tripId: kept.tripId, source: 'movement' });
        claimed.add(kept.tripId);
        continue;
      }
      state.delete(key);
    }
    toMatch.push({ vehicle, key, fixes });
  }

  // Fresh movement inferences. Compute all, then give each trip to the bus that
  // fits it best so two buses can never claim one trip.
  const proposals = [];
  for (const { vehicle, key, fixes } of toMatch) {
    if (Date.now() > deadlineMs) { bump('time-cap'); continue; }
    const label = String(vehicle.label || vehicle.id);
    const selfTripIds = new Set();
    for (const [tripId, fleet] of tripUpdateLabelsByTrip) if (String(fleet) === label) selfTripIds.add(tripId);
    const outcome = inferTripForFixes(index, fixes, { nowMs, coveredTripIds, selfTripIds, excludeTripIds: claimed });
    if (!outcome.pick) {
      bump(outcome.reason);
      continue;
    }
    proposals.push({ vehicle, key, fixes, outcome });
  }
  proposals.sort((a, b) => Math.abs(a.outcome.pick.deviationMs) - Math.abs(b.outcome.pick.deviationMs));
  for (const { vehicle, key, outcome } of proposals) {
    const tripId = outcome.pick.trip.tripId;
    if (claimed.has(tripId)) {
      bump('trip-claimed-by-better-fit');
      continue;
    }
    claimed.add(tripId);
    const fields = inferenceFields(outcome.pick, outcome.routeId, {
      alternativeRoutes: outcome.alternativeRoutes,
      since: new Date(nowMs).toISOString(),
      ...(outcome.pick.self ? { corroboratedByTripUpdate: true } : {})
    });
    state.set(key, {
      tripId,
      shapeId: outcome.pick.shapeId,
      endMs: outcome.pick.active.endMs,
      fields,
      lastSeenMs: nowMs
    });
    results.set(vehicle, { fields, retained: false, tripId, source: 'movement' });
  }

  for (const [key, entry] of state) {
    if (!seenKeys.has(key) && nowMs - entry.lastSeenMs > INFER_STATE_TTL_MS) state.delete(key);
  }

  const out = vehicles.map((vehicle) => {
    const hit = results.get(vehicle);
    if (!hit) return vehicle;
    stats.inferred += 1;
    stats.sources[hit.source] += 1;
    if (hit.retained) stats.retained += 1;
    return {
      ...vehicle,
      inferredTripId: hit.fields.inferredTripId,
      inferredRouteId: hit.fields.inferredRouteId,
      inferredHeadsign: hit.fields.inferredHeadsign,
      inference: { ...hit.fields.inference, ...(hit.retained ? { retained: true } : {}) }
    };
  });
  return { vehicles: out, stats };
}
