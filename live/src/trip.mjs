// Trip stops for the Live relay: a page sends {"type":"trip","tripId":"<id>"} and is
// answered, on that socket only, with the trip's stops from RTD's GraphQL `tripTimes`.
// Pure functions and an injected `fetch`, so tests need no key and no network. The key
// is only ever sent as a header: it never reaches a log line, an error or a reply.
// See DESIGN.md, "Live data" (trip stops).

import { FETCH_TIMEOUT_MS, GRAPHQL_URL, SourceError, isKeyProblem, makeBackoff } from './graphql.mjs';

export const TRIP_TTL_MS = 15_000;
export const TRIP_CACHE_MAX = 200;
export const TRIP_ID_MAX = 128;
export const TRIP_MESSAGE_MAX = 512;
export const TRIP_SOCKET_GAP_MS = 2_000;
export const TRIP_SOCKET_TRIPS_MAX = 50;

// Departure fields are asked for first; if RTD's schema refuses them the same query is
// retried with the fields Next Ride already uses, and the departures come back null.
const FIELDS_BASE = 'stopId stopName stopSequence tripStopStatus predictedArrivalTime scheduledArrivalTime lat lng';
const FIELDS_FULL = `${FIELDS_BASE} predictedDepartureTime scheduledDepartureTime`;
const queryWith = (fields) => `query GetTripTimes($id: String!, $serviceDate: String) {
  tripTimes(id: $id, serviceDate: $serviceDate) { times { ${fields} } }
}`;
export const TRIP_QUERY = queryWith(FIELDS_FULL);
export const TRIP_QUERY_BASE = queryWith(FIELDS_BASE);

/** The page's message as a trip id, or null when it is not a well-formed trip request. */
export function parseTripRequest(text) {
  if (typeof text !== 'string' || text.length > TRIP_MESSAGE_MAX) return null;
  let m;
  try { m = JSON.parse(text); } catch { return null; }
  if (!m || typeof m !== 'object' || Array.isArray(m) || m.type !== 'trip') return null;
  const id = m.tripId;
  if (typeof id !== 'string' || !id.length || id.length > TRIP_ID_MAX || /[\u0000-\u001f]/.test(id)) return null;
  return id;
}

/** RTD's service day starts at 3 a.m. Denver time: "YYYY-MM-DD" for `date` on that clock. */
export function serviceDate(date = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(date).map((x) => [x.type, x.value]));
  const d = new Date(Date.UTC(+p.year, +p.month - 1, +p.day));
  if (+p.hour < 3) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

const num = (n) => (typeof n === 'number' && Number.isFinite(n) ? n : null);

/** RTD's `times` rows in the reply's shape. */
export function stopsFrom(times) {
  return times.map((t) => ({
    stopId: t.stopId == null ? null : String(t.stopId),
    stopName: t.stopName ?? null,
    stopSequence: num(t.stopSequence),
    status: t.tripStopStatus ?? null,
    predictedArrival: num(t.predictedArrivalTime),
    predictedDeparture: num(t.predictedDepartureTime),
    scheduledArrival: num(t.scheduledArrivalTime),
    scheduledDeparture: num(t.scheduledDepartureTime),
    lat: num(t.lat),
    lng: num(t.lng),
  }));
}

async function request({ key, fetchImpl, url, query, id, date }) {
  let res;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key },
      body: JSON.stringify({ query, variables: { id, serviceDate: date } }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (e) {
    throw new SourceError(e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timeout' : 'network error');
  }
  if (!res.ok) throw new SourceError(`HTTP ${res.status}`, null, res.status);
  let body;
  try { body = await res.json(); } catch { throw new SourceError('bad reply'); }
  return body;
}

/**
 * One trip's stops from RTD. Resolves to the `stops` array; rejects with a SourceError
 * (reason short, key never in it). An empty array means RTD knows no stops for the trip.
 */
export async function fetchTripStops({ key, tripId, fetchImpl = fetch, now = Date.now(), url = GRAPHQL_URL, state = { base: false } }) {
  const date = serviceDate(new Date(now));
  const ask = (query) => request({ key, fetchImpl, url, query, id: tripId, date });
  let body = await ask(state.base ? TRIP_QUERY_BASE : TRIP_QUERY);
  if (body?.errors?.length && !state.base) {
    // A schema that refuses the departure fields: remember it and retry with the known set.
    body = await ask(TRIP_QUERY_BASE);
    if (!body?.errors?.length) state.base = true;
  }
  if (body?.errors?.length || !body?.data || typeof body.data !== 'object') throw new SourceError('bad reply');
  const times = body.data.tripTimes?.times;
  if (times == null) return [];
  if (!Array.isArray(times)) throw new SourceError('bad reply');
  return stopsFrom(times);
}

/**
 * The relay's trip-stops service: a shared cache per trip (15 s, size-capped), one
 * in-flight call per trip however many sockets ask, and the same key back-off as the
 * vehicles. `trip(tripId)` resolves to the reply message (stops or error), never rejects.
 */
export function makeTripService({ getKey, fetchImpl = fetch, now = Date.now, url = GRAPHQL_URL, ttl = TRIP_TTL_MS, max = TRIP_CACHE_MAX, backoff = makeBackoff(now), log = () => {} }) {
  const cache = new Map(); // tripId -> { at, stops }, oldest first
  const inflight = new Map(); // tripId -> Promise<stops>
  const state = { base: false };
  const fail = (tripId, error) => ({ type: 'trip', tripId, error });
  return {
    cacheSize: () => cache.size,
    async trip(tripId) {
      const t = now();
      const hit = cache.get(tripId);
      if (hit && t - hit.at < ttl) return { type: 'trip', tripId, stops: hit.stops, at: hit.at };
      const key = getKey();
      if (!key) return fail(tripId, 'unavailable');
      if (backoff.blocked()) return fail(tripId, 'unavailable');
      let call = inflight.get(tripId);
      if (!call) {
        call = fetchTripStops({ key, tripId, fetchImpl, now: t, url, state }).finally(() => inflight.delete(tripId));
        inflight.set(tripId, call);
      }
      try {
        const stops = await call;
        backoff.ok();
        if (!hit || t - hit.at >= ttl) {
          cache.delete(tripId);
          cache.set(tripId, { at: now(), stops });
          while (cache.size > max) cache.delete(cache.keys().next().value);
        }
        const got = cache.get(tripId);
        return { type: 'trip', tripId, stops: got?.stops ?? stops, at: got?.at ?? now() };
      } catch (e) {
        const reason = e instanceof SourceError ? e.message : 'unexpected error';
        if (isKeyProblem(e)) backoff.fail(reason);
        log(`live trip: failed detail=${reason}`);
        return fail(tripId, e instanceof SourceError && e.reason === 'timeout' ? 'timeout' : 'unavailable');
      }
    },
  };
}

export const TRIP_SOCKET_WINDOW_MS = 60_000;

/**
 * Per-socket limits: one request per trip per `gap`, and at most TRIP_SOCKET_TRIPS_MAX
 * distinct trips per window, so unique ids cannot burn the key's quota. `seen` maps
 * tripId -> last request time; entries older than the window are dropped first.
 */
export function tripAllowed(seen, tripId, nowMs, gap = TRIP_SOCKET_GAP_MS, window = TRIP_SOCKET_WINDOW_MS) {
  for (const id of Object.keys(seen)) if (nowMs - seen[id] >= window) delete seen[id];
  const last = seen[tripId];
  if (last != null) {
    if (nowMs - last < gap) return false;
  } else if (Object.keys(seen).length >= TRIP_SOCKET_TRIPS_MAX) return false;
  seen[tripId] = nowMs;
  return true;
}
