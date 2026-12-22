// Trip stops for the Live relay: a page sends {"type":"trip","tripId":"<id>"} and is
// answered, on that socket only, with the trip's stops from RTD's GraphQL `tripTimes`.
// Pure functions and an injected `fetch`, so tests need no key and no network. The key
// is only ever sent as a header: it never reaches a log line, an error or a reply.
// See DESIGN.md, "Live data" (trip stops).

import { FETCH_TIMEOUT_MS, GRAPHQL_URL, SourceError, makeBackoff } from './graphql.mjs';

export const TRIP_TTL_MS = 15_000;
export const TRIP_CACHE_MAX = 200;
export const TRIP_ID_MAX = 128;
export const TRIP_MESSAGE_MAX = 512;
export const TRIP_SOCKET_GAP_MS = 2_000;
export const TRIP_SOCKET_TRIPS_MAX = 50;
// One retry inside the request for a failure that is not the key's fault, so a single
// transient reply neither fails the tap nor starts the key back-off. A timeout is not
// retried (the first attempt already waited the fetch timeout).
export const TRIP_RETRIES = 1;
export const TRIP_RETRY_DELAY_MS = 250;
// A bad reply that survives the retry holds only that trip. Only this many different trips in a row ending in a
// bad reply, with no success between, start a short wait for every trip; the key's own 5-to-30-minute back-off is
// for 401/403.
export const TRIP_HOLD_MS = 60_000;
export const TRIP_SPREAD_TRIPS = 3;
export const TRIP_SPREAD_START_MS = 30_000;
export const TRIP_SPREAD_MAX_MS = 5 * 60_000;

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

// A bad reply says which kind it was (`kind`: a fixed word, never RTD's text) so a log can tell them apart. A
// GraphQL error's code or type is passed on only when it is a short identifier that is not the key; its message never is.
const CODE_SHAPE = /^[\w:.-]{1,60}$/;
function badReply(kind, { errors = null, key = null } = {}) {
  const e = new SourceError('bad reply');
  e.kind = kind;
  const first = errors?.[0];
  const code = first?.extensions?.code ?? first?.extensions?.type ?? first?.code ?? first?.type;
  if (typeof code === 'string' && CODE_SHAPE.test(code) && !(key && code.includes(key))) e.code = code;
  return e;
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
  try { body = await res.json(); } catch { throw badReply('not json'); }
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
  if (body?.errors?.length) throw badReply('graphql errors', { errors: body.errors, key });
  if (!body?.data || typeof body.data !== 'object') throw badReply('no data');
  const times = body.data.tripTimes?.times;
  if (times == null) return [];
  if (!Array.isArray(times)) throw badReply('times not a list');
  return stopsFrom(times);
}

/**
 * The relay's trip-stops service: a shared cache per trip (15 s, size-capped), one
 * in-flight call per trip however many sockets ask, and one bounded retry for a
 * transient failure. What a failure does to the other trips:
 *   - 401/403: the key's back-off for every trip at once (5 minutes, doubling to 30).
 *   - a bad reply that survives the retry: only that trip is held for 60 s (a repeat
 *     tap gets `unavailable` without a call to RTD; the memory is size-capped like the
 *     cache). Three different trips in a row ending so, with no success between, start
 *     a short wait for every trip: 30 s, doubling to 5 minutes; any success resets it.
 * A call's outcome is counted once, however many sockets were waiting on it.
 * `trip(tripId)` resolves to the reply message (stops or error), never rejects.
 */
export function makeTripService({ getKey, fetchImpl = fetch, now = Date.now, url = GRAPHQL_URL, ttl = TRIP_TTL_MS, max = TRIP_CACHE_MAX, backoff = makeBackoff(now), spreadBackoff = makeBackoff(now, TRIP_SPREAD_START_MS, TRIP_SPREAD_MAX_MS), holdMs = TRIP_HOLD_MS, log = () => {}, retries = TRIP_RETRIES, retryDelayMs = TRIP_RETRY_DELAY_MS }) {
  const cache = new Map(); // tripId -> { at, stops }, oldest first
  const inflight = new Map(); // tripId -> Promise<{ stops, at } | { error }>
  const held = new Map(); // tripId -> when its hold ends; every hold is as long as the others, so soonest first
  const badTrips = new Set(); // the different trips whose reply was bad since the last success
  const state = { base: false };
  const fail = (tripId, error) => ({ type: 'trip', tripId, error });
  // Worth trying once more inside the request: not the key (401/403) and not a timeout
  // already waited out.
  const transient = (e) => e instanceof SourceError && e.reason !== 'timeout' && e.status !== 401 && e.status !== 403;
  const keyRefused = (e) => e instanceof SourceError && (e.status === 401 || e.status === 403);
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const trimmed = (set, limit) => { while (set.size > limit) set.delete(set.keys().next().value); };
  const kindOf = (e) => (e?.kind ? ` kind=${e.kind}${e.code ? ` code=${e.code}` : ''}` : '');

  const withRetry = async (tripId, key, t) => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await fetchTripStops({ key, tripId, fetchImpl, now: t, url, state });
      } catch (e) {
        if (attempt >= retries || !transient(e)) throw e;
        log(`live trip: retry detail=${e.message}${kindOf(e)} trip=${tripId}`);
        await sleep(retryDelayMs);
      }
    }
  };

  // This trip's reply was bad after the retry: hold it, and count it toward the short shared wait.
  const heldForBadReply = (tripId) => {
    const t = now();
    for (const [id, until] of held) { if (until > t) break; held.delete(id); }
    held.delete(tripId);
    held.set(tripId, t + holdMs);
    trimmed(held, max);
    badTrips.add(tripId);
    trimmed(badTrips, max);
    let note = ` hold=${holdMs / 1000}s`;
    // Trips already in flight when the wait starts do not double it; the next failure after it ends does.
    if (badTrips.size >= TRIP_SPREAD_TRIPS && !spreadBackoff.blocked()) note += ` backoff=${spreadBackoff.fail('bad reply') / 1000}s`;
    return note;
  };

  // One RTD call for a trip, and what its outcome means: done once here, not once per socket waiting on it.
  const call = async (tripId, key, t) => {
    try {
      const stops = await withRetry(tripId, key, t);
      backoff.ok();
      spreadBackoff.ok();
      badTrips.clear();
      const at = now();
      cache.delete(tripId);
      cache.set(tripId, { at, stops });
      trimmed(cache, max);
      return { stops, at };
    } catch (e) {
      const reason = e instanceof SourceError ? e.message : 'unexpected error';
      let note = '';
      if (keyRefused(e)) note = ` backoff=${backoff.fail(reason) / 60_000}min`;
      else if (e instanceof SourceError && e.reason === 'bad reply') note = heldForBadReply(tripId);
      log(`live trip: failed detail=${reason}${kindOf(e)}${note} trip=${tripId}`);
      return { error: e instanceof SourceError && e.reason === 'timeout' ? 'timeout' : 'unavailable' };
    }
  };

  return {
    cacheSize: () => cache.size,
    heldSize: () => held.size,
    async trip(tripId) {
      const t = now();
      const hit = cache.get(tripId);
      if (hit && t - hit.at < ttl) return { type: 'trip', tripId, stops: hit.stops, at: hit.at };
      const key = getKey();
      if (!key) {
        log('live trip: unavailable reason=no-key');
        return fail(tripId, 'unavailable');
      }
      if (backoff.blocked() || spreadBackoff.blocked()) {
        log(`live trip: unavailable reason=backoff wait=${Math.ceil(Math.max(backoff.remainingMs(), spreadBackoff.remainingMs()) / 1000)}s`);
        return fail(tripId, 'unavailable');
      }
      const until = held.get(tripId);
      if (until !== undefined) {
        if (t < until) {
          log(`live trip: unavailable reason=held wait=${Math.ceil((until - t) / 1000)}s trip=${tripId}`);
          return fail(tripId, 'unavailable');
        }
        held.delete(tripId);
      }
      let pending = inflight.get(tripId);
      if (!pending) {
        pending = call(tripId, key, t).finally(() => inflight.delete(tripId));
        inflight.set(tripId, pending);
      }
      const out = await pending;
      return out.error ? fail(tripId, out.error) : { type: 'trip', tripId, stops: out.stops, at: out.at };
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
