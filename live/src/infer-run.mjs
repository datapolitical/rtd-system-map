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

import {
  INFER_BLOCK_MEMORY_MS, INFER_WINDOW_MS, annotateInferredTrips, prepareInferenceIndex, serviceDateString,
} from './inference.mjs';

export const INFERRED_COLUMNS = ['inferredRouteId', 'inferredHeadsign', 'evidence'];
const ROW_WIDTH = 14; // id .. directionName, see graphql.mjs
const TRIP_UPDATE_MAX_AGE_MS = 5 * 60_000; // older than this, nobody knows which trips already have a bus
const TRIP_UPDATE_REFRESH_MS = 30_000;
const CANDIDATE_CAP = 150;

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

const confidenceOf = (source, info) => (source === 'gtfs-rt-tripupdate' ? 'high' : source === 'movement' && info.alternativeRoutes > 0 ? 'low' : 'medium');

// Short, page-readable evidence: what Next Ride's card line is made from.
function evidenceOf(info) {
  const e = { source: info.source, confidence: confidenceOf(info.source, info), tripId: info.tripId };
  if (info.source === 'movement') {
    e.followedKm = info.followedKm; e.deviationMin = info.deviationMin; e.tripHasNoVehicle = info.tripHasNoVehicle;
    if (info.corroboratedByTripUpdate) e.corroborated = true;
  } else if (info.source === 'gtfs-rt-tripupdate') {
    e.fleet = info.fleet; e.startsInMin = Math.round(info.startsInMin);
  } else {
    e.startsInMin = Math.round(info.startsInMin); e.previousRouteId = info.previousRouteId;
  }
  if (info.retained) e.retained = true;
  return e;
}

export function makeInferenceService({ loadIndex, fetchTripUpdates, now = Date.now, budgetMs = 2500, log = () => {} }) {
  const history = new Map(); // fleet number -> [{ t, lat, lng }]
  const lastTrip = new Map(); // fleet number -> { tripId, at }
  const state = new Map(); // matcher hysteresis
  let index; // undefined: not loaded yet; null: unavailable
  let updates = { at: 0, labels: new Map() };
  let stats = null;

  async function ensureIndex() {
    if (index !== undefined) return index;
    try {
      const raw = await loadIndex();
      index = prepareInferenceIndex(raw);
      if (!index) throw new Error('unrecognised index format');
      if (index.feedEnd && serviceDateString(new Date(now())) > index.feedEnd) throw new Error(`index feed ended ${index.feedEnd}`);
      index.published = new Set(raw.routes ?? []);
      // The bundled module keeps `raw` alive for the life of the object; the matcher holds its own copies (typed arrays, a trip map), so drop the rest (a Durable Object has 128 MB).
      raw.shapes = raw.profiles = raw.trips = raw.calendar = raw.calendarDates = null;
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
    if (!index) { stats = { skipped: 'no-index' }; return new Map(); }
    const noFix = new Set(uncertain);
    const vehicles = [];
    let candidates = 0;
    for (const row of rows) {
      const id = String(row[0]);
      const base = { id, label: id, lat: row[5], lng: row[4], timestamp: row[7] * 1000, positionUncertain: noFix.has(id) };
      if (isCandidate(row)) {
        if (candidates >= CANDIDATE_CAP) continue;
        candidates += 1;
        const h = history.get(id) ?? history.set(id, []).get(id);
        if (!h.length || h.at(-1).t !== base.timestamp) h.push({ t: base.timestamp, lat: base.lat, lng: base.lng });
        vehicles.push({ ...base, tripId: null, routeId: '' });
      } else {
        if (idx.trips.has(String(row[2]))) lastTrip.set(id, { tripId: String(row[2]), at: startedAt });
        vehicles.push({ ...base, tripId: String(row[2]), routeId: row[1] });
      }
    }
    for (const [id, h] of history) {
      while (h.length && h[0].t < startedAt - INFER_WINDOW_MS - 60_000) h.shift();
      if (!h.length) history.delete(id);
    }
    for (const [id, last] of lastTrip) if (startedAt - last.at > INFER_BLOCK_MEMORY_MS) lastTrip.delete(id);
    if (!candidates) { stats = { candidates: 0, at: startedAt }; return new Map(); }

    // Without a recent TripUpdate nobody knows which trips already have a bus, and guessing
    // would paint a second bus onto a covered trip.
    const tu = await ensureTripUpdates();
    if (startedAt - tu.at > TRIP_UPDATE_MAX_AGE_MS) { stats = { skipped: 'stale-trip-update', candidates, at: startedAt }; return new Map(); }
    const covered = new Set(tu.labels.keys());
    for (const v of vehicles) if (v.tripId) covered.add(v.tripId);

    const result = annotateInferredTrips(vehicles, {
      index: idx,
      nowMs: startedAt,
      coveredTripIds: covered,
      tripUpdateLabelsByTrip: tu.labels,
      state,
      deadlineMs: Date.now() + budgetMs, // wall clock, whatever `now` says
      getSamples: (v) => history.get(v.id) ?? [],
      getLastTrip: (v) => {
        const last = lastTrip.get(v.id);
        return last && startedAt - last.at <= INFER_BLOCK_MEMORY_MS ? last.tripId : null;
      },
    });
    const out = new Map();
    const tripOf = new Map(rows.map((r) => [String(r[0]), r[2] ?? null]));
    for (const v of result.vehicles) if (v.inferredRouteId) out.set(v.id, [v.inferredRouteId, v.inferredHeadsign ?? null, evidenceOf(v.inference), tripOf.get(v.id)]);
    stats = { ...result.stats, ms: now() - startedAt, at: startedAt };
    return out;
  }

  return { run, stats: () => stats };
}
