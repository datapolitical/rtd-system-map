// The relay's TripUpdate feed (GET /gtfs-rt/TripUpdate.pb on the Live room, live/src/trip-feed.mjs): RTD's own file, served again
// byte for byte, so a trip planner can read Denver's live times from the relay. The feeds in these tests are written and read
// by protobufjs from Google's official gtfs-realtime.proto (test/fixtures/gtfs-realtime.proto, a dev-only dependency), never by
// the relay's own reader, so what the relay serves is judged by a decoder that shares no code with it.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import protobuf from 'protobufjs';

registerHooks({
  resolve: (spec, ctx, next) => (spec === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject { constructor(c, e) { this.ctx = c; this.env = e; } }', shortCircuit: true } : next(spec, ctx)),
});

const { root } = protobuf.parse(await (await import('node:fs/promises')).readFile(new URL('./fixtures/gtfs-realtime.proto', import.meta.url), 'utf8'), { keepCase: true });
const FeedMessage = root.lookupType('transit_realtime.FeedMessage');
const encode = (obj) => Uint8Array.from(FeedMessage.encode(FeedMessage.fromObject(obj)).finish()); // a plain Uint8Array, as fetchFeed gives
const decode = (bytes) => FeedMessage.toObject(FeedMessage.decode(bytes), { longs: Number, enums: String, defaults: false });

const { decodeFeed } = await import('../live/src/gtfsrt.mjs');
const { TRIP_FEED_KEY, TRIP_FEED_MAX_AGE_S, TRIP_FEED_PATH, TRIP_FEED_STORE_MAX_BYTES, heldTripUpdate, tripFeedResponse, validators } = await import('../live/src/trip-feed.mjs');

const URL_ = `https://live-room.internal${TRIP_FEED_PATH}`;
const T0 = Math.floor(Date.now() / 1000) - 10; // a file RTD published ten seconds ago (the relay judges age against the clock)
const ev = (time) => ({ time });

// One of each case a real day has: delays, a canceled trip, a skipped stop, an added trip, a trip with no live data, a trip
// that crosses Denver's midnight, a trip numbered past 24 hours, and fields the relay's reader does not use.
function sample(ts = T0) {
  return {
    header: { gtfs_realtime_version: '2.0', incrementality: 'FULL_DATASET', timestamp: ts },
    entity: [
      { id: 'late', trip_update: { trip: { trip_id: 'T100', start_date: '20261231', route_id: '15', direction_id: 1, start_time: '12:40:00' }, vehicle: { id: '5501', label: '5501' }, timestamp: ts - 5,
          stop_time_update: [{ stop_sequence: 8, stop_id: '12522', arrival: { time: ts + 120, delay: 180, uncertainty: 30 }, departure: { time: ts + 150, delay: 180 } }, { stop_sequence: 9, stop_id: '12510', arrival: ev(ts + 400) }], delay: 180 } },
      { id: 'early', trip_update: { trip: { trip_id: 'T101', start_date: '20261231', route_id: 'A', schedule_relationship: 'SCHEDULED' }, timestamp: ts - 5,
          stop_time_update: [{ stop_sequence: 2, stop_id: '34001', arrival: { time: ts + 60, delay: -90 } }] } },
      { id: 'canceled', trip_update: { trip: { trip_id: 'T102', start_date: '20261231', route_id: '20', schedule_relationship: 'CANCELED' }, timestamp: ts - 5 } },
      { id: 'skipped', trip_update: { trip: { trip_id: 'T103', start_date: '20261231', route_id: '20' }, timestamp: ts - 5,
          stop_time_update: [{ stop_sequence: 4, stop_id: '9001', schedule_relationship: 'SKIPPED' }, { stop_sequence: 5, stop_id: '9002', arrival: ev(ts + 300), departure: ev(ts + 330) }] } },
      { id: 'added', trip_update: { trip: { trip_id: 'ADD-77', start_date: '20261231', route_id: '15', schedule_relationship: 'ADDED' }, timestamp: ts - 5,
          stop_time_update: [{ stop_sequence: 1, stop_id: '12522', departure: ev(ts + 900) }] } },
      { id: 'nodata', trip_update: { trip: { trip_id: 'T104', start_date: '20261231', route_id: '16' }, timestamp: ts - 5,
          stop_time_update: [{ stop_sequence: 1, stop_id: '7001', schedule_relationship: 'NO_DATA' }] } },
      { id: 'bare', trip_update: { trip: { trip_id: 'T105', start_date: '20261231', route_id: '16' }, timestamp: ts - 5 } },
      // Still running at 11:55 pm Denver on the 31st, the service day is the 31st, and the next stop is on January 1st UTC.
      { id: 'midnight', trip_update: { trip: { trip_id: 'T-LATE', start_date: '20261230', route_id: 'N', start_time: '23:50:00' }, timestamp: ts - 5,
          stop_time_update: [{ stop_sequence: 30, stop_id: '40001', arrival: ev(Date.parse('2027-01-01T07:05:00Z') / 1000) }] } },
      { id: 'past24', trip_update: { trip: { trip_id: 'T-25', start_date: '20261231', route_id: 'N', start_time: '25:10:00' }, timestamp: ts - 5,
          stop_time_update: [{ stop_sequence: 1, stop_id: '40001', departure: ev(Date.parse('2027-01-01T08:10:00Z') / 1000) }] } },
    ],
  };
}
// A field the relay's reader has never heard of (field 99, a varint), after everything: it must come out as it went in.
const withUnknownField = (bytes) => Uint8Array.from([...bytes, 0x98, 0x06, 0x07]);

// A room whose storage really stores. `fetchFeed` counts what the relay asks RTD for.
async function room({ files = [], put = null, serveTo = null } = {}) {
  const { LiveRoom } = await import('../live/src/worker.mjs');
  const store = new Map();
  const puts = [];
  const log = { downloads: 0, alarms: 0 };
  const storage = {
    get: async (k) => store.get(k),
    put: async (k, v, opts) => { puts.push({ k, opts }); if (put) await put(k, v); store.set(k, v); },
    setAlarm: async () => { log.alarms++; },
    getAlarm: async () => null,
  };
  const make = () => {
    const r = new LiveRoom({ storage, getWebSockets: () => [] }, {});
    let i = 0;
    r.fetchFeed = async (name) => { log.downloads++; assert.equal(name, 'TripUpdate.pb'); const f = files[Math.min(i++, files.length - 1)]; if (f instanceof Error) throw f; return f; };
    return r;
  };
  return { r: make(), fresh: make, store, puts, log };
}
const get = (r, init = {}, method = 'GET') => r.fetch(new Request(URL_, { method, ...init }));
const body = async (res) => new Uint8Array(await res.arrayBuffer());

test('what the relay serves is the file it downloaded, byte for byte, and an independent decoder reads every case in it', async () => {
  const bytes = withUnknownField(encode(sample()));
  const { r, log } = await room({ files: [bytes] });
  await r.tripUpdateRead();
  const res = await get(r);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/x-protobuf');
  assert.deepEqual(await body(res), bytes, 'identical bytes, the field the relay does not read included');
  assert.equal(log.downloads, 1, 'serving the file asks RTD for nothing');

  // Judged by protobufjs and the official proto, case by case.
  const served = decode(await body(await get(r)));
  const want = decode(encode(sample()));
  assert.deepEqual(served, want);
  const byId = Object.fromEntries(served.entity.map((e) => [e.id, e.trip_update]));
  assert.equal(served.entity.length, 9);
  assert.equal(byId.late.stop_time_update[0].arrival.delay, 180, 'delays pass as RTD gave them');
  assert.equal(byId.late.stop_time_update[0].arrival.time, T0 + 120);
  assert.equal(byId.canceled.trip.schedule_relationship, 'CANCELED');
  assert.equal(byId.canceled.stop_time_update, undefined, 'a canceled trip gets no invented stops');
  assert.equal(byId.skipped.stop_time_update[0].schedule_relationship, 'SKIPPED');
  assert.equal(byId.skipped.stop_time_update[0].arrival, undefined, 'a skipped stop gets no invented time');
  assert.equal(byId.added.trip.schedule_relationship, 'ADDED');
  assert.equal(byId.added.trip.trip_id, 'ADD-77');
  assert.equal(byId.nodata.stop_time_update[0].schedule_relationship, 'NO_DATA');
  assert.equal(byId.bare.trip.schedule_relationship, undefined, 'a trip with no live data is not marked on time or canceled');
  assert.equal(byId.bare.stop_time_update, undefined);
  assert.equal(byId.early.stop_time_update[0].arrival.delay, -90);

  // The relay's own reader sees the same trips, so the map's delays and this feed cannot disagree about what RTD said.
  const mine = decodeFeed(await body(await get(r)));
  assert.equal(mine.entities.length, 9);
  assert.equal(mine.header.timestamp, T0);
});

test('a trip that crosses midnight in Denver keeps its service date (start_date) and its start time as RTD wrote them', async () => {
  const now = Date.parse('2027-01-01T06:58:00Z'); // 11:58 pm on the 31st in Denver (UTC-7), already January 1st in UTC
  const ts = Math.floor(now / 1000) - 10;
  const bytes = encode(sample(ts));
  const { r } = await room({ files: [bytes] });
  await r.tripUpdateRead();
  const realNow = Date.now;
  Date.now = () => now;
  try {
    const res = await get(r);
    assert.equal(res.status, 200);
    const trips = Object.fromEntries(decode(await body(res)).entity.map((e) => [e.trip_update.trip.trip_id, e.trip_update.trip]));
    assert.equal(trips['T-LATE'].start_date, '20261230', 'a trip started on the 30th stays on the 30th after midnight');
    assert.equal(trips['T-LATE'].start_time, '23:50:00');
    assert.equal(trips['T-25'].start_date, '20261231');
    assert.equal(trips['T-25'].start_time, '25:10:00', 'a start time past 24:00 is not wrapped');
    assert.equal(res.headers.get('last-modified'), new Date(ts * 1000).toUTCString());
  } finally { Date.now = realNow; }
});

test('the time of the data is the file\'s own header time: Last-Modified, the tag, and a 304 for the same file', async () => {
  const bytes = encode(sample());
  const { r } = await room({ files: [bytes] });
  await r.tripUpdateRead();
  const { etag, lastModified } = validators(heldTripUpdate(bytes, decodeFeed(bytes), 0));
  const first = await get(r);
  assert.equal(first.headers.get('etag'), etag);
  assert.equal(first.headers.get('last-modified'), lastModified);
  assert.equal(lastModified, new Date(T0 * 1000).toUTCString());
  assert.match(first.headers.get('cache-control'), /^public, max-age=15$/);
  assert.equal(first.headers.get('content-length'), String(bytes.length));

  const noms = [
    { 'if-none-match': etag }, { 'if-none-match': `W/${etag}` }, { 'if-none-match': `"other", ${etag}` }, { 'if-none-match': '*' },
    { 'if-modified-since': lastModified }, { 'if-modified-since': new Date((T0 + 3600) * 1000).toUTCString() },
  ];
  for (const headers of noms) {
    const res = await get(r, { headers });
    assert.equal(res.status, 304, JSON.stringify(headers));
    assert.equal((await body(res)).length, 0);
    assert.equal(res.headers.get('etag'), etag);
    assert.equal(res.headers.get('last-modified'), lastModified);
  }
  const fulls = [
    { 'if-none-match': '"1-1"' },
    { 'if-modified-since': new Date((T0 - 30) * 1000).toUTCString() },
    { 'if-modified-since': 'not a date' },
    { 'if-none-match': '"1-1"', 'if-modified-since': lastModified }, // the tag decides alone
  ];
  for (const headers of fulls) assert.equal((await get(r, { headers })).status, 200, JSON.stringify(headers));
});

test('HEAD answers the headers without the body; other methods are 405', async () => {
  const bytes = encode(sample());
  const { r } = await room({ files: [bytes] });
  await r.tripUpdateRead();
  const head = await get(r, {}, 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-length'), String(bytes.length));
  assert.equal((await body(head)).length, 0);
  const post = await get(r, { body: 'x' }, 'POST');
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET, HEAD');
});

test('no copy yet is a 503; so is a copy older than five minutes by its own timestamp, even when the relay read it a moment ago', async () => {
  const empty = await room({ files: [encode(sample())] });
  const none = await get(empty.r);
  assert.equal(none.status, 503);
  assert.equal(none.headers.get('retry-after'), '15');
  assert.equal(none.headers.get('cache-control'), 'no-store');
  assert.equal(empty.log.downloads, 0, 'an empty relay does not go to RTD for it');

  const nowS = Math.floor(Date.now() / 1000);
  const edge = await room({ files: [encode(sample(nowS - TRIP_FEED_MAX_AGE_S + 2))] });
  await edge.r.tripUpdateRead();
  assert.equal((await get(edge.r)).status, 200, 'just inside the limit');

  const old = encode(sample(nowS - TRIP_FEED_MAX_AGE_S - 60));
  const stale = await room({ files: [old] });
  await stale.r.tripUpdateRead(); // downloaded just now, but RTD's file says it is six minutes old
  const res = await get(stale.r);
  assert.equal(res.status, 503);
  assert.match(await res.text(), /old/);
  assert.equal(res.headers.get('last-modified'), null, 'old data is never given a newer time');
  const { etag } = validators(heldTripUpdate(old, decodeFeed(old), 0));
  assert.equal((await get(stale.r, { headers: { 'if-none-match': etag } })).status, 503, 'never a 304 for data it would not serve');
});

test('only a whole, newer file is held: a truncated or header-less download is ignored, an older file never replaces a newer one', async () => {
  const good = encode(sample(T0));
  const older = encode(sample(T0 - 120));
  const truncated = good.slice(0, Math.floor(good.length / 2) + 3); // cut inside an entity, as a dropped connection would
  const noHeader = encode({ header: { gtfs_realtime_version: '2.0' }, entity: sample().entity }); // a header with no time
  const { r } = await room({ files: [good] });
  await r.tripUpdateRead();
  const hold = (bytes) => { let feed; try { feed = decodeFeed(bytes); } catch { return; } r.holdTripUpdate(bytes, feed, Date.now()); };
  hold(truncated); hold(noHeader); hold(older); hold(new Uint8Array());
  assert.deepEqual(await body(await get(r)), good);
  const newer = encode(sample(T0 + 30));
  hold(newer);
  assert.deepEqual(await body(await get(r)), newer, 'a newer file replaces it');
  assert.throws(() => decodeFeed(truncated), 'the guard is the decoder: it throws on a truncated file');
});

test('the copy survives the object being dropped from memory, and is written once per file without holding anything up', async () => {
  const bytes = encode(sample());
  const { r, fresh, store, puts, log } = await room({ files: [bytes, bytes, bytes] });
  await r.tripUpdateRead();
  assert.equal(puts.length, 1);
  assert.equal(puts[0].k, TRIP_FEED_KEY);
  assert.equal(puts[0].opts.allowUnconfirmed, true, 'no output gate: a cycle\'s pushes do not wait for this write');
  r._tuFeed = null; await r.tripUpdateRead(); // the same file again (RTD publishes about every 30 s, the relay reads more often)
  assert.equal(puts.length, 1, 'the same file is not written twice');

  const next = fresh(); // a new object after the old one was dropped: no memory, same storage
  assert.deepEqual(await body(await get(next)), bytes);
  assert.equal(store.size, 1);
  assert.equal(log.downloads, 2, 'two downloads, both the relay\'s own reads; the three feed requests made none');
  assert.equal(log.alarms, 0, 'a feed request starts no poll');
});

test('storage failing or too small for the file never fails a read or the feed', async () => {
  const bytes = encode(sample());
  const failing = await room({ files: [bytes], put: async () => { throw new Error('SQLITE_FULL'); } });
  await failing.r.tripUpdateRead();
  assert.deepEqual(await body(await get(failing.r)), bytes, 'served from memory');

  const big = encode({ header: { gtfs_realtime_version: '2.0', timestamp: T0 }, entity: [{ id: 'x', trip_update: { trip: { trip_id: 'T' + 'x'.repeat(TRIP_FEED_STORE_MAX_BYTES) } } }] });
  const tooBig = await room({ files: [big] });
  await tooBig.r.tripUpdateRead();
  assert.equal(tooBig.puts.length, 0, 'not stored above the cap');
  assert.equal((await get(tooBig.r)).status, 200, 'but served from memory');
});

test('a damaged stored copy is not served', async () => {
  const { r, store } = await room();
  store.set(TRIP_FEED_KEY, { ts: 'later', bytes: 'text', read: 0 });
  assert.equal((await get(r)).status, 503);
  const res = tripFeedResponse(null, new Request(URL_), Date.now());
  assert.equal(res.status, 503);
});

test('the relay\'s other routes are as they were', async () => {
  const { r } = await room();
  assert.equal((await r.fetch(new Request('https://live-room.internal/nothing'))).status, 404);
});

test('the real-data check counts what it should: trips, stop times, missing and extra trips, the spread of time differences', async () => {
  const { compareFeeds } = await import('../scripts/check-trip-feed.mjs');
  const a = decode(encode(sample()));
  assert.deepEqual(Object.assign({}, compareFeeds(a, a), { sampleMissing: [], sampleExtra: [] }), {
    tripsRelay: 9, tripsRtd: 9, stopTimesRelay: 9, stopTimesRtd: 9, tripsMissing: 0, tripsExtra: 0, stopsMissing: 0, stopsExtra: 0,
    relationshipDiffs: 0, startDateDiffs: 0, timesCompared: 9, timesDifferent: 0, absDiffSeconds: { median: 0, p95: 0, max: 0 }, sampleMissing: [], sampleExtra: [],
  });
  const b = decode(encode(sample()));
  b.entity.pop(); // the relay's copy lacks a trip RTD has
  b.entity[0].trip_update.stop_time_update[0].arrival.time += 45; // and one time is 45 s off
  b.entity[2].trip_update.trip.schedule_relationship = 'SCHEDULED';
  const d = compareFeeds(b, a);
  assert.equal(d.tripsMissing, 1);
  assert.deepEqual(d.sampleMissing, ['T-25']);
  assert.equal(d.timesDifferent, 1);
  assert.equal(d.absDiffSeconds.max, 45);
  assert.equal(d.relationshipDiffs, 1);
});
