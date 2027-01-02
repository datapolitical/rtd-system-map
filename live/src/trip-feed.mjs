// The relay's TripUpdate feed, served again as a standard GTFS-realtime file (GET /gtfs-rt/TripUpdate.pb on the Live room,
// reached publicly through a Pages Function; the live map's is /live/gtfs-rt/TripUpdate.pb). Trip planners that read RTD's
// realtime feed (Transitous, which runs MOTIS) can read it from here instead of from RTD's own address.
//
// What it serves is RTD's own TripUpdate.pb, byte for byte, as the relay last downloaded it for its own cycles: the relay
// holds predicted times for no trip beyond that file (a trip's stop times from GraphQL are fetched only when someone taps a
// vehicle), so building the file from the relay's own state would lose trips and stops, and re-encoding the decoded copy
// could drop fields the relay's reader does not use. Serving the bytes loses nothing, invents nothing (no trip is marked on
// time or canceled for want of data) and keeps RTD's trip_id, stop_id and stop_sequence, which a planner must match to
// RTD's own schedule. Pure functions here, no network and no storage, so tests need neither. See DESIGN.md, "Live data".
//
// The data's age is the age of the file's own header timestamp, never the age of the request: a copy older than
// TRIP_FEED_MAX_AGE_S is answered 503 (the same bytes are never given a newer time), and Last-Modified is the header
// timestamp, so a conditional request after an unchanged file is a 304.

export const TRIP_FEED_PATH = '/gtfs-rt/TripUpdate.pb';
// Where the newest copy is kept between the object's wake-ups (the object is dropped from memory between idle polls).
export const TRIP_FEED_KEY = 'tripupdate-held';
// A copy whose own header timestamp is older than this is not served (503). The same five minutes the delays use
// (derived.mjs DELAY_MAX_AGE_S): RTD publishes about every 30 s, so five minutes is ten missed files.
export const TRIP_FEED_MAX_AGE_S = 5 * 60;
// How long a client or the edge may reuse an answer. RTD publishes about every 30 s and the relay reads at least that often.
export const TRIP_FEED_CACHE_S = 15;
// Not kept in storage above this (RTD's file is about 0.56 MB; a value may be 2 MB): such a copy stays in memory only.
export const TRIP_FEED_STORE_MAX_BYTES = 1_500_000;

const MEDIA_TYPE = 'application/x-protobuf';

/**
 * The record to hold for a download: `{ ts, read, bytes }`, or null when the bytes are not a usable feed. `feed` is the
 * bytes already decoded (decodeFeed throws on a truncated file, so a half-written download never gets this far); `ts` is its
 * header timestamp in whole seconds, the time of the data; `read` is when the relay downloaded it, in ms.
 */
export function heldTripUpdate(bytes, feed, read) {
  const ts = feed?.header?.timestamp;
  if (!(bytes instanceof Uint8Array) || !bytes.length || !Number.isSafeInteger(ts) || ts <= 0) return null;
  return { ts, read, bytes };
}

/** True when `held` is a record this module made (what storage gives back), so a damaged value is never served. */
export function isHeld(held) {
  return !!held && held.bytes instanceof Uint8Array && held.bytes.length > 0 && Number.isSafeInteger(held.ts) && held.ts > 0;
}

/** The newer of two held records (the later header timestamp; the first on a tie). Either may be null. */
export function newerHeld(a, b) {
  if (!isHeld(a)) return isHeld(b) ? b : null;
  if (!isHeld(b)) return a;
  return b.ts > a.ts ? b : a;
}

/** The validators for a held copy: both come from the data (its time and size), so they change only when the file does. */
export const validators = (held) => ({ etag: `"${held.ts}-${held.bytes.length}"`, lastModified: new Date(held.ts * 1000).toUTCString() });

const weak = (tag) => tag.trim().replace(/^W\//, '');

// RFC 9110 13.1.2 and 13.1.3: If-None-Match decides alone when present (weak comparison); otherwise If-Modified-Since.
function notModified(request, { etag }, ts) {
  const none = request.headers.get('if-none-match');
  if (none !== null) return none.trim() === '*' || none.split(',').some((tag) => weak(tag) === etag);
  const since = Date.parse(request.headers.get('if-modified-since') ?? '');
  return Number.isFinite(since) && ts * 1000 <= since;
}

const unavailable = (reason) =>
  new Response(`${reason}\n`, { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '15' } });

/**
 * The answer for GET or HEAD of the feed: 200 with RTD's bytes, 304 for a client that already has this file, 503 when there
 * is no copy yet or the newest is older than TRIP_FEED_MAX_AGE_S by its own timestamp. `held` is the newest record (or
 * null); `nowMs` is the time of the request, used only to judge age. Another method is 405.
 */
export function tripFeedResponse(held, request, nowMs) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed\n', { status: 405, headers: { allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
  }
  if (!isHeld(held)) return unavailable('No trip updates yet: the relay has not read RTD\'s feed since it started.');
  const age = Math.floor(nowMs / 1000) - held.ts;
  if (age > TRIP_FEED_MAX_AGE_S) return unavailable(`The newest trip updates are ${age} s old (the limit is ${TRIP_FEED_MAX_AGE_S} s): RTD's feed has not been updating.`);
  const { etag, lastModified } = validators(held);
  const headers = { etag, 'last-modified': lastModified, 'cache-control': `public, max-age=${TRIP_FEED_CACHE_S}` };
  if (notModified(request, { etag }, held.ts)) return new Response(null, { status: 304, headers });
  return new Response(request.method === 'HEAD' ? null : held.bytes, { status: 200, headers: { ...headers, 'content-type': MEDIA_TYPE, 'content-length': String(held.bytes.length) } });
}
