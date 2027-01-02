#!/usr/bin/env node
// Is the relay's TripUpdate feed the same as RTD's own? Reads Google's official gtfs-realtime.proto through protobufjs (a
// dev-only dependency), so what is counted is read by a decoder that shares no code with the relay.
//   node scripts/check-trip-feed.mjs                  runs the relay's own code here (no deploy, nothing sent anywhere): the
//                                                     Live room downloads RTD's file as it does in a cycle and serves it, and
//                                                     that answer is compared with RTD's file downloaded at the same moment
//   node scripts/check-trip-feed.mjs <https://.../live/gtfs-rt/TripUpdate.pb>
//                                                     the same comparison for a deployed address, plus the 304 and header checks
// Prints the numbers; exits 1 when the two files differ in a trip, a stop time or the header time. Reads only. Nothing it
// downloads is written to disk.

import { readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import protobuf from 'protobufjs';

const RTD = 'https://open-data.rtd-denver.com/files/gtfs-rt/rtd/TripUpdate.pb';
const PROTO = new URL('../test/fixtures/gtfs-realtime.proto', import.meta.url);

async function feedType() {
  const { root } = protobuf.parse(await readFile(PROTO, 'utf8'), { keepCase: true });
  return root.lookupType('transit_realtime.FeedMessage');
}
export const decodeWith = (Feed, bytes) => Feed.toObject(Feed.decode(bytes), { longs: Number, enums: String, defaults: false });

const quantile = (sorted, q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : null);

/** What differs between two decoded feeds, by trip_id and stop_sequence: counts, trips missing or extra, spread of time differences. */
export function compareFeeds(a, b) {
  const index = (feed) => {
    const trips = new Map();
    let stopTimes = 0;
    for (const e of feed.entity ?? []) {
      const u = e.trip_update;
      if (!u) continue;
      const stops = new Map((u.stop_time_update ?? []).map((s) => [s.stop_sequence ?? `id:${s.stop_id}`, s]));
      stopTimes += stops.size;
      trips.set(u.trip.trip_id, { rel: u.trip.schedule_relationship ?? 'SCHEDULED', start: u.trip.start_date, stops });
    }
    return { trips, stopTimes };
  };
  const A = index(a), B = index(b);
  const missing = [...B.trips.keys()].filter((t) => !A.trips.has(t));
  const extra = [...A.trips.keys()].filter((t) => !B.trips.has(t));
  const deltas = [];
  let timesCompared = 0, relationshipDiffs = 0, startDateDiffs = 0, stopsMissing = 0, stopsExtra = 0;
  for (const [id, ta] of A.trips) {
    const tb = B.trips.get(id);
    if (!tb) continue;
    if (ta.rel !== tb.rel) relationshipDiffs++;
    if (ta.start !== tb.start) startDateDiffs++;
    for (const [seq, sb] of tb.stops) {
      const sa = ta.stops.get(seq);
      if (!sa) { stopsMissing++; continue; }
      if ((sa.schedule_relationship ?? 'SCHEDULED') !== (sb.schedule_relationship ?? 'SCHEDULED')) relationshipDiffs++;
      for (const k of ['arrival', 'departure']) {
        const ea = sa[k], eb = sb[k];
        if (ea?.time == null && eb?.time == null) continue;
        timesCompared++;
        deltas.push(ea?.time == null || eb?.time == null ? Infinity : ea.time - eb.time);
      }
    }
    for (const seq of ta.stops.keys()) if (!tb.stops.has(seq)) stopsExtra++;
  }
  const abs = deltas.map(Math.abs).sort((x, y) => x - y);
  return {
    tripsRelay: A.trips.size, tripsRtd: B.trips.size, stopTimesRelay: A.stopTimes, stopTimesRtd: B.stopTimes,
    tripsMissing: missing.length, tripsExtra: extra.length, stopsMissing, stopsExtra, relationshipDiffs, startDateDiffs,
    timesCompared, timesDifferent: abs.filter((d) => d !== 0).length,
    absDiffSeconds: { median: quantile(abs, 0.5), p95: quantile(abs, 0.95), max: abs.length ? abs[abs.length - 1] : null },
    sampleMissing: missing.slice(0, 5), sampleExtra: extra.slice(0, 5),
  };
}

async function download(url, init) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000), ...init });
  return { res, bytes: res.status === 200 ? new Uint8Array(await res.arrayBuffer()) : null };
}

// The relay's own code, here: the Live room with in-memory storage, downloading as it does in a cycle (its own fetchFeed).
async function localRelay() {
  registerHooks({
    resolve: (spec, ctx, next) => (spec === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject { constructor(c, e) { this.ctx = c; this.env = e; } }', shortCircuit: true } : next(spec, ctx)),
  });
  const { LiveRoom } = await import('../live/src/worker.mjs');
  const store = new Map();
  const storage = { get: async (k) => store.get(k), put: async (k, v) => { store.set(k, v); }, setAlarm: async () => {}, getAlarm: async () => null };
  const room = new LiveRoom({ storage, getWebSockets: () => [] }, {});
  const request = (init = {}) => room.fetch(new Request('https://live-room.internal/gtfs-rt/TripUpdate.pb', init));
  return { room, request };
}

export async function run(address, out = console.log) {
  const Feed = await feedType();
  let relay, rtd, headers;
  for (let attempt = 1; attempt <= 4; attempt++) {
    if (address) {
      const [mine, theirs] = await Promise.all([download(address), download(RTD)]);
      if (!mine.bytes) throw new Error(`${address}: HTTP ${mine.res.status}`);
      relay = mine.bytes; rtd = theirs.bytes; headers = mine.res.headers;
    } else {
      const { room, request } = await localRelay();
      const [, theirs] = await Promise.all([room.tripUpdateRead(), download(RTD)]);
      const res = await request();
      relay = new Uint8Array(await res.arrayBuffer()); rtd = theirs.bytes; headers = res.headers;
      if (res.status !== 200) throw new Error(`the relay answered ${res.status}`);
      const again = await request({ headers: { 'if-none-match': headers.get('etag') } });
      out(`conditional request with the tag: ${again.status} (want 304)`);
      if (again.status !== 304) process.exitCode = 1;
    }
    // RTD publishes about every 30 s: if it published between the two downloads, the files are two different moments. Try again.
    if (decodeWith(Feed, relay).header.timestamp === decodeWith(Feed, rtd).header.timestamp) break;
    out(`attempt ${attempt}: the two downloads are from different moments, trying again`);
  }
  const a = decodeWith(Feed, relay), b = decodeWith(Feed, rtd);
  const diff = compareFeeds(a, b);
  const identical = relay.length === rtd.length && relay.every((v, i) => v === rtd[i]);
  const stamp = a.header.timestamp;
  out(JSON.stringify({ identicalBytes: identical, bytesRelay: relay.length, bytesRtd: rtd.length, headerTimeRelay: stamp, headerTimeRtd: b.header.timestamp, ...diff }, null, 2));
  out(`Last-Modified ${headers.get('last-modified')} (want ${new Date(stamp * 1000).toUTCString()}); ETag ${headers.get('etag')}; Cache-Control ${headers.get('cache-control')}; Content-Type ${headers.get('content-type')}`);
  if (address) {
    const again = await download(address, { headers: { 'if-none-match': headers.get('etag') } });
    out(`conditional request with the tag: ${again.res.status} (want 304, or 200 when a newer file landed between the two requests)`);
  }
  const bad = !(identical || (diff.tripsMissing === 0 && diff.tripsExtra === 0 && diff.stopsMissing === 0 && diff.stopsExtra === 0 && diff.timesDifferent === 0));
  if (bad || headers.get('last-modified') !== new Date(stamp * 1000).toUTCString()) process.exitCode = 1;
  return { identical, diff };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run(process.argv[2]).catch((e) => { console.error(e.message); process.exit(1); });
}
