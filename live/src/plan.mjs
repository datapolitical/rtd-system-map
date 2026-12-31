// Trip planning for the iPhone app: POST /plan (reached through the site's /live/plan) asks RTD's own trip planner,
// in RTD's GraphQL, for the transit trips between two places and answers in a small fixed shape. The key stays here.
// Pure functions and injected `fetch`, `now` and storage, so tests need no key and no network. See DESIGN.md, "Trip planning".
//
// Rules that hold everywhere in this file:
// - The query text is fixed. Nothing from a request is ever put into it; the places and the time go in as variables.
// - Nothing about a request is logged or stored: no coordinates, no place names, no body, no answer. A log line carries
//   a code and a count. The only stored value is the day's request count.
// - This path shares nothing with the vehicle polling (graphql.mjs makeBackoff, trip.mjs): its own back-off, its own
//   counters, its own failures. The one thing it reads from the vehicles is whether RTD refused the key itself.
// - One upstream try, bounded by PLAN_TIMEOUT_MS. No retries.

import { GRAPHQL_URL, TILES, makeBackoff } from './graphql.mjs';

export const PLAN_VERSION = 1;
export const PLAN_BODY_MAX = 1024;
export const PLAN_N_DEFAULT = 3;
export const PLAN_N_MAX = 3;
// A request may ask for a time from this far in the past (a rider already walking) to this far ahead.
export const PLAN_PAST_S = 60 * 60;
export const PLAN_FUTURE_S = 8 * 24 * 60 * 60;
export const PLAN_TIMEOUT_MS = 8_000;

// Limits, because the planner's key is the one the map's bus positions use. Per person: the hashed address the site
// passes (held in memory for one minute, never stored or logged). Overall and per day: whatever the header says.
export const PLAN_PER_PERSON_PER_MINUTE = 10;
export const PLAN_ALL_PER_MINUTE = 30;
export const PLAN_PER_DAY = 3_000;
export const PLAN_WINDOW_MS = 60_000;
export const PLAN_DAY_KEY = 'plan-day';
export const PLAN_PERSON_HEADER = 'x-plan-person';
const PERSON_SHAPE = /^[0-9a-f]{16}$/;
const UNKNOWN_PERSON = 'unknown';

// RTD's service area, as one bounding box: the box around the relay's own query tiles (tiles.json), which
// scripts/live-tiles.mjs builds from RTD's route geometry plus 0.1 degree of padding, so it grows with the network. At the
// time of writing it runs 39.36 to 40.31 north and -105.68 to -104.57 east: the airport, Boulder, Longmont, Castle Rock's
// edge, Evergreen and Nederland are inside; Fort Collins, Colorado Springs and Cheyenne are not.
export const PLAN_AREA = TILES.reduce(
  (a, t) => ({ south: Math.min(a.south, t.minLat), north: Math.max(a.north, t.maxLat), west: Math.min(a.west, t.minLng), east: Math.max(a.east, t.maxLng) }),
  { south: Infinity, north: -Infinity, west: Infinity, east: -Infinity },
);
export const inPlanArea = ({ lat, lon }) => lat >= PLAN_AREA.south && lat <= PLAN_AREA.north && lon >= PLAN_AREA.west && lon <= PLAN_AREA.east;

// RTD's planner (OpenTripPlanner's GTFS GraphQL). `date` and `time` are Denver local time. Times in the answer are milliseconds.
export const PLAN_QUERY = `query P($from: Otp2GtfsInputCoordinates!,$to: Otp2GtfsInputCoordinates!,$date:String!,$time:String!,$arriveBy:Boolean!,$n:Int!){otp2_gtfs_plan(from:$from,to:$to,date:$date,time:$time,arriveBy:$arriveBy,numItineraries:$n){itineraries{duration walkDistance legs{mode startTime endTime realTime serviceDate distance route{shortName} trip{gtfsId} from{name lat lon stop{gtfsId}} to{name lat lon stop{gtfsId}}}}}}`;

/** A planner failure: `code` is a short fixed word, never RTD's text, never the key. */
export class PlanError extends Error {
  constructor(code, status = null) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const round = (n, places) => Math.round(n * 10 ** places) / 10 ** places;
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

// ---- Denver time -------------------------------------------------------------------------------------------------

const DENVER = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

/** The wall clock in Denver at `unixSec`: `{ date: "YYYY-MM-DD", time: "HH:MM", secondsOfDay }`. Daylight saving is the zone's. */
export function denverClock(unixSec) {
  const p = Object.fromEntries(DENVER.formatToParts(new Date(unixSec * 1000)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, secondsOfDay: +p.hour * 3600 + +p.minute * 60 + +p.second };
}

/**
 * The planner's `date` and `time` for a request. The planner reads them as Denver local time, so a rider's instant is
 * moved to the minute that cannot make the answer wrong: arriving by 12:34:30 is asked as 12:34 (never later), leaving at
 * 12:34:30 as 12:35 (never earlier). The rounding is done on the instant, so it carries across midnight and the clock changes.
 */
export function plannerTime(unixSec, arriveBy) {
  const minute = arriveBy ? Math.floor(unixSec / 60) : Math.ceil(unixSec / 60);
  const { date, time } = denverClock(minute * 60);
  return { date, time };
}

// ---- The request ---------------------------------------------------------------------------------------------------

const place = (p) => {
  if (!p || typeof p !== 'object' || Array.isArray(p) || !isNum(p.lat) || !isNum(p.lon)) return null;
  if (p.lat < -90 || p.lat > 90 || p.lon < -180 || p.lon > 180) return null;
  return { lat: round(p.lat, 4), lon: round(p.lon, 4) };
};

/**
 * The request body as `{ plan }` (coordinates rounded to 4 decimals, `n` and `arriveBy` defaulted) or `{ error }`:
 * 'bad-request' for anything malformed or out of range, 'outside-area' when a place is outside RTD's service area.
 * Unknown keys are ignored and never used.
 */
export function parsePlanRequest(text, nowSec) {
  let b;
  try { b = JSON.parse(text); } catch { return { error: 'bad-request' }; }
  if (!b || typeof b !== 'object' || Array.isArray(b) || b.v !== PLAN_VERSION) return { error: 'bad-request' };
  const from = place(b.from), to = place(b.to);
  if (!from || !to) return { error: 'bad-request' };
  if (b.arriveBy !== undefined && typeof b.arriveBy !== 'boolean') return { error: 'bad-request' };
  if (!isNum(b.time)) return { error: 'bad-request' };
  const time = Math.floor(b.time);
  if (time < nowSec - PLAN_PAST_S || time > nowSec + PLAN_FUTURE_S) return { error: 'bad-request' };
  const n = b.n === undefined ? PLAN_N_DEFAULT : b.n;
  if (!Number.isInteger(n) || n < 1 || n > PLAN_N_MAX) return { error: 'bad-request' };
  if (!inPlanArea(from) || !inPlanArea(to)) return { error: 'outside-area' };
  return { plan: { from, to, arriveBy: b.arriveBy === true, time, n } };
}

/** The body as text, or null when it is more than `max` bytes (declared or actually read) or not UTF-8. Stops reading at the cap. */
export async function readCapped(request, max = PLAN_BODY_MAX) {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > max) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await reader.cancel().catch(() => {}); return null; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { bytes.set(c, at); at += c.byteLength; }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return null; }
}

// ---- RTD's answer, in the app's shape ----------------------------------------------------------------------------------

// RTD's ids carry its feed number ("1:116039984"); the app's do not.
const bare = (id) => (id == null ? null : String(id).replace(/^1:/, ''));
const seconds = (ms) => Math.round(ms / 1000);
const MODE_SHAPE = /^[A-Z_]{2,20}$/;
const cleanName = (s) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120) : '');

function end(p) {
  if (!p || !isNum(p.lat) || !isNum(p.lon)) throw new PlanError('bad-reply');
  return { name: cleanName(p.name), lat: round(p.lat, 6), lon: round(p.lon, 6), stop: bare(p.stop?.gtfsId) };
}

function legFrom(l) {
  if (!l || !isNum(l.startTime) || !isNum(l.endTime) || !isNum(l.distance) || typeof l.mode !== 'string') throw new PlanError('bad-reply');
  return {
    mode: MODE_SHAPE.test(l.mode) ? l.mode : 'OTHER',
    start: seconds(l.startTime),
    end: seconds(l.endTime),
    live: l.realTime === true,
    meters: Math.round(l.distance),
    route: typeof l.route?.shortName === 'string' && l.route.shortName ? l.route.shortName : null,
    trip: bare(l.trip?.gtfsId),
    serviceDate: typeof l.serviceDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(l.serviceDate) ? l.serviceDate : null,
    from: end(l.from),
    to: end(l.to),
  };
}

/**
 * RTD's itineraries as the app's `trips`, at most `n`. An itinerary with no transit leg (the planner offers a long walk
 * when there is no service) is not a transit trip and is left out. A reply that is not the shape asked for throws
 * PlanError('bad-reply'): a changed schema must fail loudly, not read as "no trip".
 */
export function tripsFrom(itineraries, n = PLAN_N_MAX) {
  if (!Array.isArray(itineraries)) throw new PlanError('bad-reply');
  const trips = [];
  for (const it of itineraries) {
    if (!it || !Array.isArray(it.legs) || !it.legs.length || !isNum(it.walkDistance)) throw new PlanError('bad-reply');
    const legs = it.legs.map(legFrom);
    if (!legs.some((l) => l.mode !== 'WALK')) continue;
    const start = legs[0].start, finish = legs[legs.length - 1].end;
    trips.push({ start, end: finish, duration: isNum(it.duration) ? Math.round(it.duration) : finish - start, walkMeters: Math.round(it.walkDistance), legs });
  }
  return trips.slice(0, n);
}

/**
 * One try at RTD's planner. Resolves to RTD's `itineraries`; rejects with a PlanError (`code` one of 'key-refused',
 * 'timeout', 'network', 'http', 'bad-reply'). The key is only ever sent as a header.
 */
export async function fetchPlan({ key, plan, fetchImpl = fetch, url = GRAPHQL_URL, timeoutMs = PLAN_TIMEOUT_MS }) {
  const { date, time } = plannerTime(plan.time, plan.arriveBy);
  // The planner may fill one of its slots with a walk-only itinerary, which is dropped: ask for one more, within what it was tried with.
  const variables = { from: plan.from, to: plan.to, date, time, arriveBy: plan.arriveBy, n: Math.min(plan.n + 1, PLAN_N_MAX + 1) };
  let res;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key },
      body: JSON.stringify({ query: PLAN_QUERY, variables }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new PlanError(e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timeout' : 'network');
  }
  if (res.status === 401 || res.status === 403) throw new PlanError('key-refused', res.status);
  if (!res.ok) throw new PlanError('http', res.status);
  let body;
  try { body = await res.json(); } catch { throw new PlanError('bad-reply'); }
  if (body?.errors?.length || !body?.data) throw new PlanError('bad-reply');
  const found = body.data.otp2_gtfs_plan?.itineraries;
  if (!Array.isArray(found)) throw new PlanError('bad-reply');
  return found;
}

// ---- Limits ---------------------------------------------------------------------------------------------------------

/**
 * The three limits: per person per minute, overall per minute, overall per Denver day. Per-minute counts are timestamps
 * in memory only (a person's is held for one minute and dropped, never stored or logged). The day's count is the one
 * stored value (`load()`/`save({ day, n })`), read once, written when it changes, so it survives the object restarting.
 * `admit(person)` resolves to `{ ok: true }` or `{ ok: false, retryAfter }` (whole seconds, at least 1); a request that
 * is let in is counted, one that is refused is not.
 */
export function makePlanLimits({ now = Date.now, load = async () => null, save = async () => {}, perPerson = PLAN_PER_PERSON_PER_MINUTE, overall = PLAN_ALL_PER_MINUTE, perDay = PLAN_PER_DAY, windowMs = PLAN_WINDOW_MS } = {}) {
  const people = new Map(); // person -> timestamps (ms) inside the window
  let minute = []; // everyone's timestamps inside the window
  let day = null; // { day, n }
  let ready = null;
  const fresh = (list, t) => { while (list.length && t - list[0] >= windowMs) list.shift(); return list; };
  const wait = (list, t) => Math.max(1, Math.ceil((list[0] + windowMs - t) / 1000));

  return {
    /** Today's count so far (after the first `admit`). */
    count: () => day?.n ?? 0,
    async admit(person) {
      ready ??= Promise.resolve(load()).then((saved) => { if (saved && typeof saved.day === 'string' && Number.isSafeInteger(saved.n) && saved.n >= 0) day = { day: saved.day, n: saved.n }; }, () => {});
      await ready;
      const t = now();
      const today = denverClock(Math.floor(t / 1000));
      if (!day || day.day !== today.date) day = { day: today.date, n: 0 };
      fresh(minute, t);
      if (people.size > 64) for (const [p, list] of people) if (!fresh(list, t).length) people.delete(p);
      const mine = fresh(people.get(person) ?? [], t);
      const retry = [];
      if (day.n >= perDay) retry.push(Math.max(1, 86_400 - today.secondsOfDay));
      if (minute.length >= overall) retry.push(wait(minute, t));
      if (mine.length >= perPerson) retry.push(wait(mine, t));
      if (retry.length) return { ok: false, retryAfter: Math.max(...retry) };
      mine.push(t);
      people.set(person, mine);
      minute.push(t);
      day.n += 1;
      try { await save({ day: day.day, n: day.n }); } catch { /* the count in memory is still right; the stored one catches up with the next request */ }
      return { ok: true };
    },
  };
}

// ---- The service ------------------------------------------------------------------------------------------------------

const reply = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
const failure = (status, error, extra = {}, headers = {}) => reply(status, { v: PLAN_VERSION, error, ...extra }, headers);

/**
 * The relay's trip-planning service. `handle(request)` takes the request the site passed on and always resolves to a
 * Response in the contract's shapes, never rejects, and never throws into the Durable Object.
 *   getKey()            the RTD key (a function, so a missing key is read each time)
 *   vehicleKeyRefused() true while the vehicle polling's back-off was set because RTD refused the key (401/403): the one
 *                       thing read from it. Any other vehicle trouble does not stop planning, and nothing here touches
 *                       the vehicle back-off.
 *   load / save         the stored day count (see makePlanLimits)
 *   log(message)        gets only a code and a count
 * A planner reply of 401/403 starts this path's own back-off (5 minutes, doubling to 30), apart from the vehicles'.
 */
export function makePlanService({ getKey, vehicleKeyRefused = () => false, fetchImpl = fetch, now = Date.now, load, save, log = () => {}, url = GRAPHQL_URL, timeoutMs = PLAN_TIMEOUT_MS, limits = makePlanLimits({ now, load, save }), keyBackoff = makeBackoff(now) } = {}) {
  const counts = new Map(); // error code -> how many since this object started
  const unavailable = (code) => {
    const n = (counts.get(code) ?? 0) + 1;
    counts.set(code, n);
    try { log(`live plan: error code=${code} count=${n}`); } catch { /* logging must not break an answer */ }
    return failure(503, 'planner-unavailable');
  };

  return {
    limits,
    async handle(request) {
      try {
        if (request.method !== 'POST') return failure(405, 'method', {}, { allow: 'POST' });
        const text = await readCapped(request);
        if (text === null) return failure(400, 'bad-request');
        const parsed = parsePlanRequest(text, Math.floor(now() / 1000));
        if (parsed.error) return failure(parsed.error === 'outside-area' ? 422 : 400, parsed.error);
        const key = getKey();
        if (!key) return unavailable('no-key');
        if (keyBackoff.blocked() || vehicleKeyRefused()) return unavailable('key-refused');
        const header = request.headers.get(PLAN_PERSON_HEADER) ?? '';
        const verdict = await limits.admit(PERSON_SHAPE.test(header) ? header : UNKNOWN_PERSON);
        if (!verdict.ok) return failure(429, 'busy', { retryAfter: verdict.retryAfter }, { 'retry-after': String(verdict.retryAfter) });
        try {
          const itineraries = await fetchPlan({ key, plan: parsed.plan, fetchImpl, url, timeoutMs });
          const trips = tripsFrom(itineraries, parsed.plan.n);
          keyBackoff.ok();
          return reply(200, { v: PLAN_VERSION, at: Math.floor(now() / 1000), trips });
        } catch (e) {
          const code = e instanceof PlanError ? e.code : 'unexpected';
          if (code === 'key-refused') keyBackoff.fail(code);
          return unavailable(code);
        }
      } catch {
        return unavailable('unexpected');
      }
    },
  };
}
