// Vehicle positions from RTD's GraphQL `vehiclesInBounds`, the relay's first
// choice for vehicles, with the public VehiclePosition.pb as the fallback for a
// whole cycle. Pure functions and injected `fetch`, so tests need no key and no
// network. The key is passed in and only ever sent as a header: it must never
// reach a log line, an error message or a stored state. See DESIGN.md, "Live data".

import { trainRowId } from '../../public/js/realtime.js';

export const GRAPHQL_URL = 'https://app-data.rtd-denver.com/graphql';
export const FETCH_TIMEOUT_MS = 10_000;

// The query grid is derived from RTD's own service geometry at build time
// (scripts/live-tiles.mjs writes tiles.json from the built routes), never
// handwritten here: if RTD's network grows, the next build's grid grows with
// it. Each tile stays well under one square degree and small enough that a
// busy tile stays under GraphQL's silent 500-vehicle stop.
import tilesData from './tiles.json' with { type: 'json' };
export const TILES = tilesData;

/**
 * Tiles covering `bounds` ([west, south, east, north], degrees), padded by
 * `pad` degrees, each at most `stepLat` x `stepLng`. Pure, so the build and
 * the tests share one definition of coverage.
 */
export function tilesForBounds([west, south, east, north], { stepLat = 0.3, stepLng = 0.3, pad = 0.1 } = {}) {
  const w = west - pad, s = south - pad, e = east + pad, n = north + pad;
  const tiles = [];
  for (let lat = s; lat < n; lat += stepLat) for (let lng = w; lng < e; lng += stepLng) {
    tiles.push({ name: `t${tiles.length}`, minLat: +lat.toFixed(5), minLng: +lng.toFixed(5), maxLat: +Math.min(lat + stepLat, n).toFixed(5), maxLng: +Math.min(lng + stepLng, e).toFixed(5) });
  }
  return tiles;
}

export const QUERY = `query GetVehiclesInBounds($bounds: VehicleBoundsInput!) {
  vehiclesInBounds(bounds: $bounds) {
    pollIntervalMs
    truncated
    vehicles {
      id label lat lng bearing timestamp tripId routeId
      directionName occupancyStatus headsign
      currentStop { id name }
    }
  }
}`;

// GTFS-RT's occupancy enum, in its numeric order; GraphQL gives RTD's own name for each
// value (rtd-departures src/lib.mjs OCCUPANCY_STATUS_BY_CODE, checked against RTD's schema
// by introspection: Quiet is EMPTY, MildlyFull is MANY_SEATS_AVAILABLE, and so on). The
// GTFS-RT spec names this relay used before never appear in RTD's replies, so every
// vehicle's occupancy read as null; they stay below as aliases, harmless if ever sent.
export const OCCUPANCY = ['Quiet', 'MildlyFull', 'ModeratelyFull', 'VeryFull', 'Crowded', 'Full', 'NotAcceptingPassengers', 'NoDataAvailable', 'NotBoardable'];
const OCCUPANCY_SPEC_NAMES = ['Empty', 'ManySeatsAvailable', 'FewSeatsAvailable', 'StandingRoomOnly', 'CrushedStandingRoomOnly'];
const occupancyCode = (name) => {
  const i = OCCUPANCY.indexOf(name);
  return i >= 0 ? i : OCCUPANCY_SPEC_NAMES.indexOf(name);
};

// RTD's marker for "no fix time" is a timestamp in 2070.
const NO_FIX_MS = Date.UTC(2060, 0, 1);

const round = (n, places) => Math.round(n * 10 ** places) / 10 ** places;

/** A failure that says which tile and why, and never carries the key. */
export class SourceError extends Error {
  constructor(reason, tile, status = null) {
    super(tile ? `${reason} (tile ${tile})` : reason);
    this.reason = reason;
    this.tile = tile ?? null;
    this.status = status;
  }
}

// Back-off after the key stops working: skip GraphQL for 5 minutes, doubling
// (5, 10, 20, 30) while it keeps failing, and use the public feed meanwhile.
export const BACKOFF_START_MS = 5 * 60_000;
export const BACKOFF_MAX_MS = 30 * 60_000;

/** A failure that means "the key or the API is not working", not "one tile hiccuped". */
export const isKeyProblem = (e) => e instanceof SourceError && (e.status === 401 || e.status === 403 || e.reason === 'bad reply');

/**
 * Back-off with an injected clock (`now()` in ms); `start` and `max` default to the key back-off's waits. `onChange(saved)`
 * is called with `{ until, wait, detail }` when a back-off is set or grows (`fail`) and when one is cleared (`ok`, wait 0),
 * not on a cycle that changes nothing, so the owner can keep it across a restart; `restore(saved)` puts such a value back.
 */
export function makeBackoff(now = Date.now, start = BACKOFF_START_MS, max = BACKOFF_MAX_MS, onChange = null) {
  let until = 0;
  let wait = 0;
  let last = null;
  const changed = () => { try { onChange?.({ until, wait, detail: last }); } catch { /* bookkeeping must not break a cycle */ } };
  return {
    detail: () => last,
    blocked: () => now() < until,
    remainingMs: () => Math.max(0, until - now()),
    fail(why = null) {
      last = why;
      wait = wait ? Math.min(wait * 2, max) : start;
      until = now() + wait;
      changed();
      return wait;
    },
    ok() {
      if (!until && !wait) return;
      until = 0;
      wait = 0;
      changed();
    },
    /** Take back a stored `{ until, wait, detail }`: false (and nothing taken) unless it reads as a back-off this one could have set, ending no more than `max` from now (one that ended no more than `max` ago still sets the next wait). */
    restore(saved) {
      const u = saved?.until, w = saved?.wait;
      if (!Number.isFinite(u) || !Number.isFinite(w) || w <= 0 || w > max || u < now() - max || u > now() + max) return false;
      until = u;
      wait = w;
      last = typeof saved.detail === 'string' ? saved.detail.slice(0, 200) : null;
      return true;
    },
  };
}

/** The route names in `list` (a snapshot's rows) not yet in `seen`; adds them to `seen`. */
export function newRouteNames(list, seen) {
  const fresh = [];
  for (const row of list) if (!seen.has(row[1])) fresh.push(row[1]), seen.add(row[1]);
  return fresh.sort();
}

/**
 * One tile's reply (`data.vehiclesInBounds`) as `{ truncated, vehicles }`. Throws
 * if the reply isn't that shape.
 */
export function readTile(body, tile) {
  const r = body?.data?.vehiclesInBounds;
  if (body?.errors?.length || !r || !Array.isArray(r.vehicles)) throw new SourceError('bad reply', tile);
  return { truncated: r.truncated === true, vehicles: r.vehicles };
}

/**
 * The vehicles worth drawing from every tile's vehicles, in the same shape as
 * `vehiclesFrom` (public/js/realtime.js): `{ at, list }`. Rows keep the same
 * columns. Differences from the public feed, deliberately:
 * - `list` holds only vehicles with a trip, as the public feed does; vehicles with
 *   none (deadheading, between runs, parked) go in `notrip`, same columns with the trip
 *   null, and are sent only to pages that ask for them (`?all=1`). The relay knows no
 *   garages, so none are excluded: the asking page filters;
 * - `id` is the fleet number (GraphQL's label); `route` is RTD's short name,
 *   which for a few routes differs from GTFS (BOUND is BOND);
 * - timestamps arrive in milliseconds; a 2070 "no fix time" keeps the vehicle,
 *   dated to the snapshot, and names it in `uncertain`, never dropped or moved;
 * - column 12 is the headsign (GraphQL only; the public feed has none);
 * - the stop column carries GraphQL's currentStop name (the page resolves it to the
 *   stop's coordinates to point at the next stop, #524), column 3 (GTFS-RT's numeric
 *   direction) stays null, column 13 is GraphQL's directionName, and occupancy is
 *   turned back into GTFS-RT's number.
 * A vehicle on two tiles' edge is kept once. `at` is the newest real report,
 * never more than a minute ahead of the relay's clock.
 */
export function vehiclesFromTiles(tiles, nowMs = Date.now()) {
  const seen = new Set();
  const real = [];
  const picked = [];
  const pickedNoTrip = [];
  for (const vehicles of tiles) {
    for (const v of vehicles) {
      const id = trainRowId(v.id, v.label) ?? String(v.label || v.id || ''); // a train's own id (realtime.js), else the fleet number as always
      if (!id || seen.has(id)) continue;
      if (!(Math.abs(v.lat) > 0.001 && Math.abs(v.lng) > 0.001)) continue;
      if (!v.tripId || !v.routeId) {
        // Not marked seen: the same vehicle on a neighbouring tile may carry its trip.
        const ms = Number(v.timestamp);
        pickedNoTrip.push({ v, id, ms: !(ms > 0) || ms >= NO_FIX_MS ? null : ms });
        continue;
      }
      seen.add(id);
      const ms = Number(v.timestamp);
      const noFix = !(ms > 0) || ms >= NO_FIX_MS;
      if (!noFix) real.push(ms);
      picked.push({ v, id, ms: noFix ? null : ms });
    }
  }
  // One vehicle with a bogus future time (below 2060) must not date the whole snapshot.
  const at = real.length ? Math.min(Math.floor(Math.max(...real) / 1000), Math.floor(nowMs / 1000) + 60) : Math.floor(nowMs / 1000);
  const row = ({ v, id, ms }) => [
    id,
    v.routeId || null,
    v.tripId || null,
    null,
    round(v.lng, 5),
    round(v.lat, 5),
    v.bearing == null ? null : Math.round(v.bearing),
    ms == null ? at : Math.floor(ms / 1000),
    occupancyCode(v.occupancyStatus) < 0 ? null : occupancyCode(v.occupancyStatus),
    String(v.currentStop?.id ?? v.currentStop?.name ?? ''),
    null,
    v.stopSequence ?? v.currentStopSequence ?? v.currentStop?.sequence ?? null,
    v.headsign || null, // column 12, beyond VEHICLE_COLUMNS: the page's decoder ignores it; Next Ride reads it
    v.directionName || null, // column 13: GraphQL's direction name (North, Inbound...), for Next Ride
  ];
  const list = [];
  const uncertain = [];
  for (const p of picked) {
    if (p.ms == null) uncertain.push(p.id);
    list.push(row(p));
  }
  const noTripIds = new Set();
  const keptNoTrip = pickedNoTrip.filter((p) => !seen.has(p.id) && !noTripIds.has(p.id) && noTripIds.add(p.id));
  const notripUncertain = keptNoTrip.filter((p) => p.ms == null).map((p) => p.id); // kept apart from `uncertain`, which the map's own socket is sent
  const notrip = keptNoTrip.map(row);
  const out = uncertain.length ? { at, list, uncertain } : { at, list };
  if (notrip.length) out.notrip = notrip;
  if (notripUncertain.length) out.notripUncertain = notripUncertain;
  return out;
}

/**
 * Fill each GraphQL vehicle's next stop + sequence from the public feed (#539).
 * Rows share VEHICLE_COLUMNS order: id 0, route 1, trip 2, stop 9, status 10, stop_sequence 11.
 * Match by fleet id first, then trip+route. Public stop_id (exact id the page
 * resolves) wins over a GraphQL name; positions/times are never touched.
 */
export function enrichStopsFromPublic(primary, pub) {
  if (!pub?.list?.length) return primary;
  const byId = new Map(), byTrip = new Map();
  for (const r of pub.list) {
    if (r[0]) byId.set(String(r[0]), r);
    if (r[2]) byTrip.set(`${r[1]}|${r[2]}`, r);
  }
  for (const row of primary.list) {
    const p = byId.get(String(row[0])) ?? byTrip.get(`${row[1]}|${row[2]}`);
    if (!p) continue;
    if (p[9]) row[9] = p[9];
    if (row[10] == null && p[10] != null) row[10] = p[10];
    if (p[11] != null) row[11] = p[11];
  }
  return primary;
}

/** Fill stop_sequence (column 11) from TripUpdates: trip -> stop -> sequence (#539).
 * The public VehiclePosition feed carries stop_id but no sequence (job 586 sample). */
export function enrichSequenceFromTripUpdates(primary, feed) {
  const byTrip = new Map();
  for (const e of feed?.entities ?? []) {
    const u = e.trip_update, trip = u?.trip?.trip;
    if (!trip) continue;
    const m = byTrip.get(trip) ?? byTrip.set(trip, new Map()).get(trip);
    for (const s of u.stops ?? []) if (s.stop && s.sequence != null) m.set(s.stop, s.sequence);
  }
  for (const row of primary.list) {
    if (row[11] != null || !row[9]) continue;
    const seq = byTrip.get(row[2])?.get(row[9]);
    if (seq != null) row[11] = seq;
  }
  return primary;
}

/**
 * Fetch every tile with `fetchImpl` (fetch's signature). Resolves to
 * `{ at, list }`; rejects with a SourceError naming the first thing wrong: a tile
 * that errors, times out, or comes back truncated. Never mixes in a partial result.
 */
export async function fetchGraphqlVehicles({ key, fetchImpl = fetch, nowMs = Date.now(), tiles = TILES, url = GRAPHQL_URL }) {
  // The first 401/403 stops the other tiles' requests; they would fail the same way.
  const stop = new AbortController();
  const results = await Promise.all(
    tiles.map(async ({ name, ...bounds }) => {
      let res;
      try {
        res = await fetchImpl(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-api-key': key },
          // Exactly the four bounds fields: any other (such as the name) fails the tile with a bare 400.
          body: JSON.stringify({ query: QUERY, variables: { bounds: { minLat: bounds.minLat, minLng: bounds.minLng, maxLat: bounds.maxLat, maxLng: bounds.maxLng } } }),
          signal: AbortSignal.any([stop.signal, AbortSignal.timeout(FETCH_TIMEOUT_MS)]),
        });
      } catch (e) {
        throw new SourceError(e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timeout' : 'network error', name);
      }
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) stop.abort();
        throw new SourceError(`HTTP ${res.status}`, name, res.status);
      }
      let body;
      try {
        body = await res.json();
      } catch {
        throw new SourceError('bad reply', name);
      }
      const tile = readTile(body, name);
      if (tile.truncated) throw new SourceError('truncated', name);
      return tile.vehicles;
    }),
  );
  return vehiclesFromTiles(results, nowMs);
}

// One small tile, two fields per vehicle (and the label the rows are keyed by): what the batch timing (batch.mjs) reads
// about once a second to see RTD republish the fleet. Never used as positions.
export const PROBE_QUERY = `query ProbeVehicles($bounds: VehicleBoundsInput!) {
  vehiclesInBounds(bounds: $bounds) {
    truncated
    vehicles { id label timestamp }
  }
}`;
export const PROBE_TIMEOUT_MS = 3_000;

/** The tile's vehicles as `[{ id, label, timestamp }]`. Rejects with a SourceError (never carrying the key) on any trouble. */
export async function fetchProbeTile({ key, tile, fetchImpl = fetch, url = GRAPHQL_URL, timeoutMs = PROBE_TIMEOUT_MS }) {
  let res;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key },
      body: JSON.stringify({ query: PROBE_QUERY, variables: { bounds: { minLat: tile.minLat, minLng: tile.minLng, maxLat: tile.maxLat, maxLng: tile.maxLng } } }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new SourceError(e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timeout' : 'network error', tile.name);
  }
  if (!res.ok) throw new SourceError(`HTTP ${res.status}`, tile.name, res.status);
  let body;
  try { body = await res.json(); } catch { throw new SourceError('bad reply', tile.name); }
  const reply = readTile(body, tile.name);
  if (reply.truncated) throw new SourceError('truncated', tile.name);
  return reply.vehicles;
}

/** The first tile of `tiles` whose bounds hold the point, else null. The same order the cycle's dedupe sees the tiles in. */
export function tileOf(lat, lng, tiles = TILES) {
  return tiles.find((t) => lat >= t.minLat && lat <= t.maxLat && lng >= t.minLng && lng <= t.maxLng) ?? null;
}

/**
 * The vehicles for one cycle, from one source only. With a key, GraphQL; on
 * any trouble (or no key), the public feed for the whole cycle. One log line
 * says which it was, and why when it was the public feed:
 *   live vehicles: source=graphql count=N
 *   live vehicles: source=public reason=no-key
 *   live vehicles: source=public reason=graphql-failed detail=truncated (tile aurora)
 * After a 401/403 or a bad reply the key is likely rotated: GraphQL is then skipped
 * (reason=backoff) for 5 minutes, doubling to 30 while it keeps failing.
 * `fetchPublic()` resolves to `{ at, list }` (and may reject, which is the caller's).
 */
export async function chooseVehicles({ key, fetchGraphql, fetchPublic, fetchBackup = null, log = console.log, backoff = makeBackoff(), seenRoutes = new Set(), onOutcome = null }) {
  const outcome = (o) => { try { onOutcome?.(o); } catch { /* bookkeeping must not break a cycle */ } };
  // Only called when GraphQL is failing or backed off, never with no key and never while it works. The cycle still counts as a
  // fallback cycle for the alert (the outcome above), whichever of the two serves it. `fetchBackup` rejects (stale, refused,
  // too soon) and the public feed serves.
  const backup = async () => {
    if (fetchBackup) {
      try {
        const vehicles = await fetchBackup();
        log(`live vehicles: source=rtdnerd count=${vehicles.list.length}`);
        return vehicles;
      } catch (e) {
        log(`live vehicles: rtdnerd not used (${e?.reason ?? e?.name ?? 'error'})`);
      }
    }
    return fetchPublic();
  };
  if (!key) {
    log('live vehicles: source=public reason=no-key');
    outcome({ source: 'public', reason: 'no-key', detail: 'no-key' });
    return fetchPublic();
  }
  if (backoff.blocked()) {
    log(`live vehicles: source=public reason=backoff wait=${Math.ceil(backoff.remainingMs() / 1000)}s`);
    outcome({ source: 'public', reason: 'graphql-failed', detail: backoff.detail() }); // still a fallback cycle, for the alert
    return backup();
  }
  try {
    const vehicles = await fetchGraphql(key);
    backoff.ok();
    log(`live vehicles: source=graphql count=${vehicles.list.length}`);
    const fresh = newRouteNames(vehicles.list, seenRoutes);
    if (fresh.length) log(`live vehicles: graphql route names new=${fresh.join(',')}`);
    outcome({ source: 'graphql', reason: null, detail: null });
    return vehicles;
  } catch (e) {
    const detail = e instanceof SourceError ? e.message : 'unexpected error';
    const wait = isKeyProblem(e) ? backoff.fail(detail) : 0;
    log(`live vehicles: source=public reason=graphql-failed detail=${detail}${wait ? ` backoff=${wait / 60_000}min` : ''}`);
    outcome({ source: 'public', reason: 'graphql-failed', detail });
    return backup();
  }
}
