// The relay's side of route inference (live/src/inference.mjs): which rows are
// candidates, the position history the matcher needs, RTD's TripUpdate labels,
// and the wire columns. Everything outside the matcher is injected, so the tests
// drive it with synthetic data. See DESIGN.md, "Live data".
//
// Candidates are the vehicles the feeds give no usable trip: rows with no trip,
// and "Loop Extra" rows. Those (MLX, CCLX...) carry a route and a trip id that
// no feed describes (not in the static GTFS routes or trips, an empty headsign,
// direction "Unknown"), so the row says nothing about where the bus is going.
// That test reads the GTFS the index was built from; no division list is kept.
//
// Wire: an annotated row gets three columns after the page's fourteen
// (INFERRED_COLUMNS), and only on `?all=1` sockets:
//   14 inferredRouteId  the route id the page colours by (RTD's feed id, "C" not "101C")
//   15 inferredHeadsign
//   16 evidence         { source, confidence, ... } how the guess was made
// Columns 1 and 2 (route, trip) are never changed.

import { DERIVED_COLUMNS, delayFor, makeGarageFlagger, routeTable } from './derived.mjs';
import {
  INFER_BLOCK_MEMORY_MS, INFER_WINDOW_MS, annotateInferredTrips, prepareInferenceIndex, serviceDateString, serviceDayMidnightMs, tripWindow as indexTripWindow,
} from './inference.mjs';

export const INFERRED_COLUMNS = ['inferredRouteId', 'inferredHeadsign', 'evidence'];
const ROW_WIDTH = 14; // id .. directionName, see graphql.mjs
const TRIP_UPDATE_MAX_AGE_MS = 5 * 60_000; // older than this, nobody knows which trips already have a bus
const TRIP_UPDATE_REFRESH_MS = 30_000;
const CANDIDATE_CAP = 150;
const MEMORY_VERSION = 1;

/** `row` decorated with the inference columns (padded to the page's width first). */
export function withInferredColumns(row, inferred) {
  const out = row.length >= ROW_WIDTH ? row.slice(0, ROW_WIDTH) : [...row, ...new Array(ROW_WIDTH - row.length).fill(null)];
  return [...out, inferred[0], inferred[1], inferred[2]];
}

/** `state` with the inference columns on every vehicle row that has one (`inferred`: id -> [route, headsign, evidence, trip the row had]). */
export function withInference(state, inferred) {
  if (!inferred?.size || !state.vehicles?.list?.length) return state;
  // Only a row still showing the trip it was guessed for: a bus that has since got a real trip is left as RTD says.
  const current = (row) => inferred.has(row[0]) && (row[2] ?? null) === (inferred.get(row[0])[3] ?? null);
  if (!state.vehicles.list.some(current)) return state;
  const list = state.vehicles.list.map((row) => (current(row) ? withInferredColumns(row, inferred.get(row[0])) : row));
  return { ...state, vehicles: { ...state.vehicles, list } };
}

const KNOWN_SOURCES = { 'gtfs-rt-vehicleposition': 'vehicle-position', 'gtfs-rt-tripupdate': 'trip-update' };
const confidenceOf = (source, info) => (source in KNOWN_SOURCES ? 'high' : source === 'movement' && info.alternativeRoutes > 0 ? 'low' : 'medium');

// Short, page-readable evidence: what Next Ride's card line is made from.
function evidenceOf(info) {
  const e = { source: info.source, confidence: confidenceOf(info.source, info), tripId: info.tripId };
  if (info.source === 'movement') {
    e.followedKm = info.followedKm; e.deviationMin = info.deviationMin; e.tripHasNoVehicle = info.tripHasNoVehicle;
    if (info.corroboratedByTripUpdate) e.corroborated = true;
  } else if (info.source in KNOWN_SOURCES) {
    e.fleet = info.fleet; e.startsInMin = Math.round(info.startsInMin);
  } else {
    e.startsInMin = Math.round(info.startsInMin); e.previousRouteId = info.previousRouteId;
  }
  if (info.retained) e.retained = true;
  return e;
}

// A pass's answer: the Map of inferred rows (id -> [route, headsign, evidence, trip the row had]) with `known`
// (id -> the trip RTD's feeds name) on it.
const emptyResult = () => Object.assign(new Map(), { known: new Map() });

// The bundled index module outlives a Durable Object, so every service the isolate starts is handed the same
// `raw`. It is prepared once per `raw` (the matcher's typed arrays and trip map, and the route table) and the
// raw arrays are dropped then, because a Durable Object has 128 MB: a later service must reuse the prepared copy,
// never prepare again from the emptied raw and never hold a second one. Only the index and route table are shared.
// The matcher writes nothing to the index but its per-minute memo of the trips in service (`activeCache`, keyed by
// the minute, so the same answer for whoever asks); history, last trips and hysteresis stay in each service.
const prepared = new WeakMap(); // raw -> { index, routes }

/** The prepared index and route table for `raw`, built on first sight; null when `raw` is not a usable index. */
function preparedFor(raw) {
  const hit = prepared.get(raw);
  if (hit) return hit;
  const index = prepareInferenceIndex(raw);
  if (!index) return null;
  index.published = new Set(raw.routes ?? []);
  const shared = { index, routes: routeTable(raw.gtfsRoutes) };
  prepared.set(raw, shared);
  // The matcher holds its own copies; drop the rest.
  raw.shapes = raw.profiles = raw.trips = raw.calendar = raw.calendarDates = null;
  return shared;
}

/**
 * `loadMemory` (optional) resolves to what an earlier service's `memory()` returned, or nothing. It is read once,
 * before the first pass, so a service that starts after a quiet spell or a deploy goes on from there.
 */
export function makeInferenceService({ loadIndex, fetchTripUpdates, fetchVehiclePositions = null, loadMemory = null, now = Date.now, budgetMs = 2500, log = () => {}, flagGarage: garageOf = makeGarageFlagger() }) {
  const history = new Map(); // fleet number -> [{ t, lat, lng }]
  const lastTrip = new Map(); // fleet number -> { tripId, at }
  const state = new Map(); // matcher hysteresis
  let index; // undefined: not loaded yet; null: unavailable
  let updates = { at: 0, labels: new Map() };
  let stats = null;
  let routes = null; // the route table (derived.mjs), from the GTFS the index was built from
  let positions = { at: 0, labels: new Map() };

  /**
   * What this service has seen, to hand to a later one (`loadMemory`): each bus's last real trip and recent positions.
   * Not its guesses: nobody was looking in between, so a bus has to earn its route again with a new position.
   */
  function memory() {
    return {
      v: MEMORY_VERSION,
      trips: [...lastTrip].map(([id, last]) => [id, last.tripId, last.at]),
      fixes: [...history].map(([id, fixes]) => [id, fixes.map((f) => [f.t, f.lat, f.lng])]),
    };
  }

  // run() drops what has grown too old to use by its own rules. A memory that can't be read is left out: the service
  // then starts with nothing.
  let recalled = null;
  const recall = () => (recalled ??= (async () => {
    if (!loadMemory) return;
    try {
      const saved = await loadMemory();
      if (saved?.v !== MEMORY_VERSION) return;
      for (const [id, tripId, at] of saved.trips) lastTrip.set(id, { tripId, at });
      for (const [id, fixes] of saved.fixes) history.set(id, fixes.map(([at, lat, lng]) => ({ t: at, lat, lng })));
    } catch (error) {
      log(`route inference memory not read: ${error.message}`);
    }
  })());

  async function ensureIndex() {
    if (index !== undefined) return index;
    try {
      const shared = preparedFor(await loadIndex());
      if (!shared) throw new Error('unrecognised index format');
      // Each service checks the feed's end on its own clock, so an expired feed is off for every one of them, a later one included.
      if (shared.index.feedEnd && serviceDateString(new Date(now())) > shared.index.feedEnd) throw new Error(`index feed ended ${shared.index.feedEnd}`);
      index = shared.index;
      routes = shared.routes;
      log(`route inference index: ${index.shapes.size} shapes, ${index.trips.size} trips`);
    } catch (error) {
      log(`route inference off: ${error.message}`);
      index = null;
    }
    return index;
  }

  async function ensureTripUpdates() {
    const t = now();
    if (t - updates.at < TRIP_UPDATE_REFRESH_MS) return updates;
    try {
      const labels = new Map();
      for (const e of (await fetchTripUpdates())?.entities ?? []) {
        const u = e.trip_update;
        const label = String(u?.vehicle?.label ?? '').trim();
        if (u?.trip?.trip && label && label !== '0') labels.set(String(u.trip.trip), label);
      }
      updates = { at: t, labels };
    } catch { /* keep the last read; run() treats an old one as unusable */ }
    return updates;
  }

  // VehiclePosition: the trip each fleet number reports. Only vehicle.label is an identity ("0"/empty is none;
  // vehicle.id is never used on its own).
  async function ensurePositions() {
    const t = now();
    if (!fetchVehiclePositions || t - positions.at < TRIP_UPDATE_REFRESH_MS) return positions;
    try {
      const labels = new Map();
      for (const e of (await fetchVehiclePositions())?.entities ?? []) {
        const v = e.vehicle;
        const label = String(v?.vehicle?.label ?? '').trim();
        if (v?.trip?.trip && label && label !== '0') labels.set(String(v.trip.trip), label);
      }
      positions = { at: t, labels };
    } catch { /* keep the last read, below */ }
    return positions;
  }

  const isCandidate = (row) => {
    if (!row[2] || !row[1]) return true;
    if (index.trips.has(String(row[2])) || index.published.has(row[1])) return false;
    return !row[12] && (!row[13] || row[13] === 'Unknown'); // an unpublished route, no headsign, no direction: Loop Extra
  };

  /** `rows`: every vehicle row of the cycle; `uncertain`: ids with no fix time. Resolves to a Map id -> [route, headsign, evidence]. */
  async function run(rows, { uncertain = [] } = {}) {
    const startedAt = now();
    const idx = await ensureIndex();
    if (idx && idx.feedEnd && serviceDateString(new Date(startedAt)) > idx.feedEnd) { log(`route inference off: index feed ended ${idx.feedEnd}`); index = null; }
    if (!index) { stats = { skipped: 'no-index' }; return emptyResult(); }
    await recall();
    const noFix = new Set(uncertain);
    const vehicles = [];
    let candidates = 0;
    for (const row of rows) {
      const id = String(row[0]);
      const base = { id, label: id, lat: row[5], lng: row[4], timestamp: row[7] * 1000, positionUncertain: noFix.has(id) };
      // The relay's own garage flag (derived.mjs, the rule rtd-departures uses): a parked bus is never given a route.
      // A deadheading bus away from a yard, or one with a route on it, is not flagged, so it can still be inferred.
      if (garageOf(row)[0]) base.atGarage = true;
      if (base.atGarage) {
        // Parked: no history, no candidate slot; the matcher still sees it (and drops it) so it clears its state.
        vehicles.push({ ...base, tripId: null, routeId: '' });
      } else if (isCandidate(row)) {
        if (candidates >= CANDIDATE_CAP) continue;
        candidates += 1;
        const h = history.get(id) ?? history.set(id, []).get(id);
        if (!h.length || h.at(-1).t !== base.timestamp) h.push({ t: base.timestamp, lat: base.lat, lng: base.lng });
        vehicles.push({ ...base, tripId: null, routeId: '' });
      } else {
        // Dated by the bus's own report: after a quiet spell the first pass is given the stored rows, which may be hours old.
        if (idx.trips.has(String(row[2]))) lastTrip.set(id, { tripId: String(row[2]), at: Math.min(startedAt, base.timestamp) });
        vehicles.push({ ...base, tripId: String(row[2]), routeId: row[1] });
      }
    }
    for (const [id, h] of history) {
      while (h.length && h[0].t < startedAt - INFER_WINDOW_MS - 60_000) h.shift();
      if (!h.length) history.delete(id);
    }
    for (const [id, last] of lastTrip) if (startedAt - last.at > INFER_BLOCK_MEMORY_MS) lastTrip.delete(id);
    if (!candidates) { stats = { candidates: 0, at: startedAt }; return emptyResult(); }

    // Without a recent TripUpdate nobody knows which trips already have a bus, and guessing
    // would paint a second bus onto a covered trip.
    const tu = await ensureTripUpdates();
    if (startedAt - tu.at > TRIP_UPDATE_MAX_AGE_MS) { stats = { skipped: 'stale-trip-update', candidates, at: startedAt }; return emptyResult(); }
    const vp = await ensurePositions();
    const covered = new Set(tu.labels.keys());
    for (const v of vehicles) if (v.tripId) covered.add(v.tripId);

    const result = annotateInferredTrips(vehicles, {
      index: idx,
      nowMs: startedAt,
      coveredTripIds: covered,
      tripUpdateLabelsByTrip: tu.labels,
      vehiclePositionLabelsByTrip: startedAt - vp.at <= TRIP_UPDATE_MAX_AGE_MS ? vp.labels : new Map(),
      state,
      deadlineMs: Date.now() + budgetMs, // wall clock, whatever `now` says
      getSamples: (v) => history.get(v.id) ?? [],
      getLastTrip: (v) => {
        const last = lastTrip.get(v.id);
        return last && startedAt - last.at <= INFER_BLOCK_MEMORY_MS ? last.tripId : null;
      },
    });
    const out = emptyResult();
    const tripOf = new Map(rows.map((r) => [String(r[0]), r[2] ?? null]));
    for (const v of result.vehicles) {
      if (!v.inferredRouteId) continue;
      const known = KNOWN_SOURCES[v.inference.source];
      // A trip RTD's own feed names for this bus is known: the row takes it as its own, saying which feed.
      if (known) out.known.set(v.id, { route: v.inferredRouteId, trip: v.inferredTripId, headsign: v.inferredHeadsign ?? null, source: known, evidence: evidenceOf(v.inference), tripHad: tripOf.get(v.id) });
      else out.set(v.id, [v.inferredRouteId, v.inferredHeadsign ?? null, evidenceOf(v.inference), tripOf.get(v.id)]);
    }
    stats = { ...result.stats, ms: now() - startedAt, at: startedAt };
    return out;
  }

  /** A call's scheduled time (ms) from the index: the trip's start plus the stop's offset (GTFS stop_sequence runs 1..N, RTD's does). Null when unknown. */
  function scheduledAt(tripId, sequence, startDate) {
    const trip = index?.trips?.get(String(tripId));
    const offset = trip && Number.isInteger(sequence) ? trip.profile.offsets[sequence - 1] : undefined;
    if (offset === undefined) return null;
    const d = /^\d{8}$/.test(startDate ?? '') ? new Date(Date.UTC(+startDate.slice(0, 4), +startDate.slice(4, 6) - 1, +startDate.slice(6, 8), 19)) : new Date(now());
    return serviceDayMidnightMs(d) + (trip.startSec + offset) * 1000;
  }

  /** When a trip runs today and where it begins and ends (inference.mjs, tripWindow), from the index; null while it is not loaded or the trip is not in service. */
  function tripWindow(tripId) {
    return index ? indexTripWindow(index, tripId, now()) : null;
  }

  return { run, memory, stats: () => stats, routes: () => routes, scheduledAt, tripWindow };
}

/**
 * Every column a `?all=1` page draws from, on every vehicle row (DESIGN.md, "Live data"). `bundle`:
 *   inferred   id -> [route, headsign, evidence, trip the row had]   (run()'s Map)
 *   known      id -> { route, trip, headsign, source }               (run().known)
 *   delays     trip -> { sec, label }                                (derived.delaysByTrip)
 *   freeRide   id -> "union" | "civic"                               (the FreeRide tracker; also guessed FreeRides, derived.mjs)
 *   uncertain  ids whose position has no fix time
 * Rows come out 23 wide: the page's fourteen (columns 1, 2, 12 changed only for a known trip), the three
 * inference columns, then DERIVED_COLUMNS.
 */
const flagGarage = makeGarageFlagger();
export function annotateRows(state, { inferred, known, delays, freeRide, uncertain } = {}) {
  const list = state.vehicles?.list;
  if (!list?.length) return state;
  const noFix = new Set(uncertain ?? []);
  const out = list.map((raw) => {
    const id = String(raw[0]);
    const guess = inferred?.get(id);
    // Only a row still showing the trip it was guessed for (see withInference).
    const row = withInferredColumns(raw, guess && (raw[2] ?? null) === (guess[3] ?? null) ? guess : [null, null, null]);
    let source = null;
    const k = known?.get(id);
    if (k && !row[2]) { row[1] = k.route; row[2] = k.trip; if (!row[12] && k.headsign) row[12] = k.headsign; source = k.source; }
    const [garage, garageName] = flagGarage(row);
    const delay = delayFor(delays, id, row[2]);
    return [...row.slice(0, INFERRED_ROW_WIDTH), source, garage, garageName, freeRide?.get(id) ?? null, delay, noFix.has(id)];
  });
  return { ...state, vehicles: { ...state.vehicles, list: out } };
}
const INFERRED_ROW_WIDTH = ROW_WIDTH + INFERRED_COLUMNS.length;
export const ALL_COLUMNS = [...['id', 'route', 'trip', 'direction', 'lon', 'lat', 'bearing', 'at', 'occupancy', 'stop', 'status', 'stopSequence', 'headsign', 'directionName'], ...INFERRED_COLUMNS, ...DERIVED_COLUMNS];
