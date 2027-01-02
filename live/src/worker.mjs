// The Live relay: one Durable Object that fetches RTD's GTFS-realtime feeds
// every 10 seconds while anyone has Live on and, with nobody connected, every
// POLL_IDLE_SECONDS (live/wrangler.toml; 0 stops polling when the last page
// leaves), and pushes each change to every open page over a WebSocket. RTD sees one request per feed per poll, however many people are
// watching, and nobody's browser has to talk to RTD (which allows no
// cross-site requests). See DESIGN.md, "Live data".
//
// Pages reaches this object through its binding (wrangler.toml at the
// repository root); the WebSocket route itself is functions/live/stream.js.
// Deploy from the repository root:
//   npx wrangler deploy --config live/wrangler.toml

import { DurableObject } from 'cloudflare:workers';
import { ALERTS_EVERY_MS, POLL_MS, VEHICLE_POLL_MS, alertsFrom, deltaMessage, emptyState, message, predictionsByStop, refresh, vehiclesFrom, withVehicles, stopsMessage, tick, watchList, wantsAlerts } from '../../public/js/realtime.js';
import { decodeFeed } from './gtfsrt.mjs';
import { TILES, chooseVehicles, fetchGraphqlVehicles, fetchProbeTile, makeBackoff, tileOf } from './graphql.mjs';
import { MIN_MATCHED, changedShare, chooseProbeTile, makeBatchTracker, waitForBatch } from './batch.mjs';
import { makeNerdSource } from './nerd.mjs';
import { emptyNames, fillNames, isNames, learnNames } from './names.mjs';
import { FALLBACK_REUSE_MS, makeStopFeeds } from './stop-feeds.mjs';
import { makeTripService, parseTripRequest, tripAllowed } from './trip.mjs';
import { PLAN_DAY_KEY, makePlanService } from './plan.mjs';
import { delivery, revisionReport, SYNC_GAP_MS } from './revisions.mjs';
import { attemptSend, initialAlertState, needsWrite, pushoverSender, recordCycle } from './alerts.mjs';
import { MAX_BYTES, initialFaultState, recordReport, validateReport } from './faults.mjs';
import { annotateRows, makeInferenceService } from './infer-run.mjs';
import { delaysByTrip, makeFreeRideTracker } from './derived.mjs';
import { TRIP_FEED_KEY, TRIP_FEED_PATH, TRIP_FEED_STORE_MAX_BYTES, heldTripUpdate, isHeld, newerHeld, tripFeedResponse } from './trip-feed.mjs';

// Where RTD publishes the feeds, unless the Worker's FEEDS var says otherwise.
const RTD_FEEDS = 'https://open-data.rtd-denver.com/files/gtfs-rt/rtd/';
const STATE_KEY = 'state';
const FAULT_KEY = 'faults';
const ALERT_STATE_KEY = 'alert-state';
// The GraphQL back-off (graphql.mjs makeBackoff), kept when it is set or cleared: the object is dropped from memory
// between idle polls, and a back-off kept only in memory would be forgotten each time.
const BACKOFF_KEY = 'graphql-backoff';
// What GraphQL calls the public feed's routes and directions (names.mjs), learned while GraphQL works and kept for the
// cycles the public feed has to serve; written only when something new is learned.
const NAMES_KEY = 'graphql-names';
// Vehicles with no trip (deadheading, between runs): kept apart from STATE_KEY so the stored state
// stays under the per-value size limit and every page that did not ask is sent exactly what it was.
const NOTRIP_KEY = 'notrip';
// What route inference has learned from watching (infer-run.mjs, memory): each bus's last trip and recent positions.
// The object is dropped from memory soon after the last page leaves, and at every deploy; this is not.
const INFERENCE_MEMORY_KEY = 'inference-memory';
const INFERENCE_MEMORY_EVERY_MS = 60_000;
const FETCH_TIMEOUT_MS = 10_000;
// Route inference (infer-run.mjs) runs after a cycle has been sent; none of it may hold the next one up.
const INFERENCE_TIMEOUT_MS = 4_000;
// Secret (never in the repo): RTD_GRAPHQL_API_KEY. Without it the relay uses the public feed only.

// Wire compression (#544): Durable Object WebSockets cannot negotiate
// permessage-deflate, so a page that advertises `?gz=1` (it has
// DecompressionStream) is sent large messages as one gzipped binary frame
// instead of text. Measured on real feeds: gzip6 is 3.9x smaller on the old
// full message; ticks stay text (gzip would grow them).
const gzipped = async (text) =>
  new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
const WIRE_GZIP_MIN = 512;
// /snapshot answers 404 for a state older than this (nobody has been watching; the socket path refreshes it).
const SNAPSHOT_MAX_AGE_MS = 60_000;
// How long GET /snapshot waits for the poll it started when nobody was watching, before answering 404.
const SNAPSHOT_WAIT_MS = 2_500;
// A socket that connects when the stored state is older than this waits (up to SNAPSHOT_WAIT_MS) for a poll before its first frame.
const FIRST_FRAME_FRESH_MS = POLL_MS;
// POLL_IDLE_SECONDS (live/wrangler.toml [vars]) is how often vehicles are polled with nobody connected: all day and
// night, so a page's first positions are current. 0, missing or not a number: not at all, and polling stops when the
// last page leaves (the behaviour before 2026-12-29). Never faster than VEHICLE_POLL_MS, the pace with a page open.
// A stored state this much older than the idle interval is one slow or missed cycle behind: a socket is still sent
// it at once (and a poll follows); older than that it waits for a poll first (FIRST_FRAME_FRESH_MS's rule).
const IDLE_MARGIN_MS = 15_000;
// With nobody connected a cycle may take its time over route inference: nobody is waiting for it.
const IDLE_INFERENCE_CAP_MS = 15_000;
// What the first frame needs from route inference and the delays, kept in storage while idle polling is on, because
// the object is dropped from memory between idle polls. One value, far under the storage limit; not written if it
// ever grows past DERIVED_MAX_BYTES (the first frame then works the derived data out, as before).
const DERIVED_KEY = 'derived';
const DERIVED_MAX_BYTES = 1_500_000;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export class LiveRoom extends DurableObject {
  // Memory only: reset when the object restarts, which is also when route names are logged again.
  backoff = makeBackoff(Date.now, undefined, undefined, (saved) => this.saveBackoff(saved));
  // Batch timing (BATCH_PROBE, live/src/batch.mjs): when RTD's next batch is due. Memory only: a new object starts on the fixed cadence.
  batch = makeBatchTracker();
  // rtdnerd.com's copy of the vehicles (RTDNERD_BACKUP, live/src/nerd.mjs), asked only when GraphQL is failing, at most every 10 s.
  nerd = makeNerdSource({ routeName: () => this.routeNameOf() });
  names = emptyNames(); // learned while GraphQL works, for the cycles it does not (live/src/names.mjs)
  // The next stops' two files, VehiclePosition.pb and TripUpdate.pb (live/src/stop-feeds.mjs): downloaded alongside the cycle, so GraphQL's positions never wait for them.
  stopFeeds = makeStopFeeds({
    fetchPositions: async () => ({ data: vehiclesFrom(decodeFeed(await this.fetchFeed('VehiclePosition.pb'))) }),
    fetchTripUpdates: async () => { const { read, feed } = await this.tripUpdateRead(); return { data: feed, at: read }; },
  });
  seenRoutes = new Set();
  // Trip stops (live/src/trip.mjs): shared cache + in-flight sharing; per-socket limits in memory.
  tripSeen = new WeakMap();
  // Route inference (live/src/inference.mjs) for the no-trip and Loop Extra vehicles of `?all=1` pages.
  // The index (scripts/trip-inference-index.mjs) is bundled but only loaded here, once, on first use.
  inferenceService = makeInferenceService({
    loadIndex: async () => (await import('./trip-inference.json')).default,
    fetchTripUpdates: async () => {
      return this.tripUpdateFeed();
    },
    fetchVehiclePositions: async () => decodeFeed(await this.fetchFeed('VehiclePosition.pb')),
    loadMemory: () => this.ctx.storage.get(INFERENCE_MEMORY_KEY),
    log: (m) => console.log(m),
  });
  // What the relay works out for `?all=1` pages (live/src/derived.mjs, infer-run.mjs annotateRows). Kept in the
  // object, refreshed every vehicle cycle while any page is connected, and in a new page's first snapshot.
  _inferred = Object.assign(new Map(), { known: new Map() }); // id -> [route, headsign, evidence, trip had]; .known: id -> known trip
  _delays = new Map(); // trip -> { sec, label } from TripUpdate
  _freeRide = new Map(); // id -> "union" | "civic"
  freeRideTracker = makeFreeRideTracker();
  _sentBundle = {}; // what the last delta was diffed against

  bundle(uncertain) {
    return { inferred: this._inferred, known: this._inferred.known, delays: this._delays, freeRide: this._freeRide, uncertain: [...(uncertain ?? []), ...(this._noTripUncertain ?? [])] };
  }

  // What the FreeRide tracker needs to answer for a bus guessed to be a FreeRide (derived.mjs): the guesses, and the schedule's window for a trip.
  freeRideGuesses() {
    return { guesses: this._inferred, window: (tripId) => this.inferenceService.tripWindow(tripId) };
  }

  // TripUpdate, decoded, read at most every 15 s and shared by the delays, route inference and the stop sequences (stop-feeds.mjs).
  // `{ read, feed }`: the feed and when its bytes were read.
  async tripUpdateRead() {
    if (this._tuFeed && Date.now() - this._tuFeed.read < 15_000) return this._tuFeed;
    // The in-flight read is shared too: two callers on a cold cache make one download and one decode.
    this._tuPending ??= this.fetchFeed('TripUpdate.pb').then((bytes) => {
      this._tuFeed = { read: Date.now(), feed: decodeFeed(bytes) };
      this.holdTripUpdate(bytes, this._tuFeed.feed, this._tuFeed.read);
      return this._tuFeed;
    }).finally(() => { this._tuPending = null; });
    return this._tuPending;
  }

  // Keep the newest TripUpdate.pb exactly as RTD published it, to be served at /gtfs-rt/TripUpdate.pb (live/src/trip-feed.mjs).
  // Only a file the relay has downloaded and decoded for its own cycles, so serving it costs RTD no request; only a newer
  // file replaces it; stored for the next wake-up without holding up anything a cycle sends (allowUnconfirmed: no output gate).
  // Never throws and never fails a cycle.
  holdTripUpdate(bytes, feed, read) {
    try {
      const rec = heldTripUpdate(bytes, feed, read);
      if (!rec || (this._tuHeld && this._tuHeld.ts >= rec.ts)) return;
      this._tuHeld = rec;
      if (rec.bytes.length > TRIP_FEED_STORE_MAX_BYTES) {
        if (!this._tuTooBig) console.log(`trip updates too large to keep (${rec.bytes.length} bytes); served from memory only`);
        this._tuTooBig = true;
        return;
      }
      Promise.resolve(this.ctx.storage.put(TRIP_FEED_KEY, rec, { allowUnconfirmed: true })).catch((e) => console.log(`trip updates not saved (${e?.name ?? 'error'}): ${e?.message}`));
    } catch { /* best-effort: the feed endpoint then serves the copy it has */ }
  }

  // GET or HEAD /gtfs-rt/TripUpdate.pb: the newest held copy, or one stored by an earlier wake-up. Never downloads anything.
  async tripFeed(request) {
    let held = this._tuHeld ?? null;
    if (!held) {
      try {
        const stored = await this.ctx.storage.get(TRIP_FEED_KEY);
        held = newerHeld(this._tuHeld, isHeld(stored) ? stored : null); // a download may have landed while storage answered
        if (held) this._tuHeld = held;
      } catch { held = this._tuHeld ?? null; }
    }
    return tripFeedResponse(held, request, Date.now());
  }

  async tripUpdateFeed() {
    return (await this.tripUpdateRead()).feed;
  }

  // After a cycle is out: this cycle's delays and route inference. One pass at a time, time-boxed, so none of it
  // can hold the vehicle cycle up; a pass that outlives the cap keeps running and its answer is kept when it lands.
  async refreshDerived(rows, uncertain, cap = INFERENCE_TIMEOUT_MS) {
    if (!this._inferring) {
      this._inferring = (async () => {
        this._inferred = await this.inferenceService.run(rows, { uncertain });
        this._memoryUnsaved = true;
        // After the inference: it loads the schedule index the delays are measured against.
        try { this._delays = delaysByTrip(await this.tripUpdateFeed(), Date.now(), (t, q, d) => this.inferenceService.scheduledAt(t, q, d)); } catch { this._delays = new Map(); }
        this._derivedReady = true;
      })()
        .catch((e) => console.log(`route inference failed (${e?.name ?? 'error'}): ${e?.message}`))
        .finally(() => { this._inferring = null; });
    }
    let timer;
    await Promise.race([this._inferring, new Promise((resolve) => { timer = setTimeout(resolve, cap); })]);
    clearTimeout(timer);
  }

  // Keep what route inference has learned: once a minute while pages are open, and once more when the last one leaves.
  // Never fails a cycle; without it the next start only knows less.
  async saveInferenceMemory(every = INFERENCE_MEMORY_EVERY_MS) {
    const now = Date.now();
    if (!this._memoryUnsaved || now - (this._memorySavedAt ?? 0) < every) return;
    this._memoryUnsaved = false;
    this._memorySavedAt = now;
    try {
      await this.ctx.storage.put(INFERENCE_MEMORY_KEY, this.inferenceService.memory());
    } catch (e) {
      console.log(`route inference memory not saved (${e?.name ?? 'error'}): ${e?.message}`);
    }
  }

  // Keep what the next first frame needs from route inference and the delays (idle polling on: the object does not stay
  // in memory between polls). Never fails a cycle; without it a first frame after a drop works them out, a little later.
  async saveDerived() {
    if (!this._derivedReady) return; // the pass failed: what is stored is better than nothing
    try {
      const record = {
        v: 1,
        at: Date.now(),
        inferred: [...this._inferred],
        known: [...(this._inferred.known ?? [])],
        delays: [...this._delays],
        freeRide: [...this._freeRide],
        noTripUncertain: this._noTripUncertain ?? [],
        routes: this.inferenceService.routes() ?? this._storedRoutes ?? null,
      };
      if (JSON.stringify(record).length > DERIVED_MAX_BYTES) {
        if (!this._derivedTooBig) console.log('route inference results too large to keep; first frames work them out');
        this._derivedTooBig = true;
        return;
      }
      await this.ctx.storage.put(DERIVED_KEY, record);
    } catch (e) {
      console.log(`route inference results not saved (${e?.name ?? 'error'}): ${e?.message}`);
    }
  }

  // Put them back, if they are no older than `maxAgeMs`. True when the object now has them.
  async loadDerived(maxAgeMs) {
    try {
      const record = await this.ctx.storage.get(DERIVED_KEY);
      if (record?.v !== 1 || Date.now() - record.at > maxAgeMs) return false;
      this._inferred = Object.assign(new Map(record.inferred), { known: new Map(record.known) });
      this._delays = new Map(record.delays);
      this._freeRide = new Map(record.freeRide);
      this._noTripUncertain = record.noTripUncertain ?? [];
      this._storedRoutes = record.routes ?? null;
      this._derivedReady = true;
      return true;
    } catch (e) {
      console.log(`route inference results not read (${e?.name ?? 'error'}): ${e?.message}`);
      return false;
    }
  }

  routesField() {
    const table = this.inferenceService.routes() ?? this._storedRoutes;
    return table ? { routes: table } : {};
  }
  tripService = makeTripService({ getKey: () => this.env.RTD_GRAPHQL_API_KEY, log: (m) => console.log(m) });
  // Trip planning for the iPhone app (live/src/plan.mjs): its own back-off, counters and failures, apart from the vehicle
  // polling's. It reads one thing from the vehicles: whether RTD refused the key itself (a 401 or 403 set their back-off).
  // The day's request count is the one stored value; it is written without waiting for confirmation, so a request never
  // holds back the output of a poll or a broadcast (the output gate), and a restart still finds the count.
  planService = makePlanService({
    getKey: () => this.env.RTD_GRAPHQL_API_KEY,
    vehicleKeyRefused: () => this.backoff.blocked() && /^HTTP 40[13]\b/.test(this.backoff.detail() ?? ''),
    load: () => this.ctx.storage.get(PLAN_DAY_KEY),
    save: (day) => this.ctx.storage.put(PLAN_DAY_KEY, day, { allowUnconfirmed: true }),
    log: (m) => console.log(m),
  });

  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === '/plan') return this.planService.handle(request);
    if (pathname === '/stream' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') { const q = new URL(request.url).searchParams; return this.connect(q.get('for') === 'card', q.get('gz') === '1', q.get('all') === '1'); }
    if (pathname === '/snapshot' && request.method === 'GET') return this.snapshot(new URL(request.url));
    if (pathname === '/state') return json(message(await this.state(), 'snapshot'));
    if (pathname === TRIP_FEED_PATH) return this.tripFeed(request);
    if (pathname === '/faults' && request.method === 'POST') return this.fault(request);
    if (pathname === '/faults' && request.method === 'GET') return json({ reports: (await this.faultState()).reports });
    return json({ error: 'Not found' }, 404);
  }

  async state() {
    return (await this.ctx.storage.get(STATE_KEY)) ?? emptyState();
  }

  // The no-trip vehicles of the latest cycle (see NOTRIP_KEY); in memory once read.
  async noTrip() {
    if (!this._noTrip) this._noTrip = (await this.ctx.storage.get(NOTRIP_KEY)) ?? [];
    return this._noTrip;
  }

  async faultState() {
    return (await this.ctx.storage.get(FAULT_KEY)) ?? initialFaultState();
  }

  // One self-reported fault from a rider's phone (#305): size-capped,
  // allowlist-validated, rate-limited and deduped in faults.mjs. A new kind
  // or a burst pushes the same Pushover the Live watcher uses. The reporter
  // bucket is a hash of the address Cloudflare hands us, never the address.
  async fault(request) {
    const declared = Number(request.headers.get('content-length') ?? 0);
    if (declared > MAX_BYTES) return json({ error: 'Too large' }, 413);
    const text = await request.text();
    if (new TextEncoder().encode(text).length > MAX_BYTES) return json({ error: 'Too large' }, 413);
    let body;
    try { body = JSON.parse(text); } catch { return json({ error: 'Malformed' }, 400); }
    const report = validateReport(body);
    if (!report) return json({ error: 'Malformed' }, 400);
    const bucket = request.headers.get('CF-Connecting-IP');
    const key = bucket ? [...new TextEncoder().encode(bucket)].reduce((a, b) => (a * 31 + b) >>> 0, 0).toString(36) : 'anon';
    const state = await this.faultState();
    const { status, alert } = recordReport(state, report, Date.now(), key);
    await this.ctx.storage.put(FAULT_KEY, state);
    if (alert) {
      const sender = pushoverSender({ token: this.env.PUSHOVER_APP_TOKEN, user: this.env.PUSHOVER_USER_KEY });
      if (sender) { try { await sender(alert); } catch { /* stored either way */ } }
    }
    return json({ ok: true }, status);
  }

  // How often the relay polls with nobody connected, in ms (POLL_IDLE_SECONDS); 0: it does not.
  idleMs() {
    const seconds = Number(this.env?.POLL_IDLE_SECONDS);
    return seconds > 0 ? Math.max(seconds * 1000, VEHICLE_POLL_MS) : 0;
  }

  // With idle polling on, the next alarm can be an idle interval away; a page that has just connected needs it by `at`.
  async alarmNoLaterThan(at) {
    const alarm = await this.ctx.storage.getAlarm();
    if (alarm === null || alarm > at) await this.ctx.storage.setAlarm(at);
  }

  // A new viewer: accept the socket (hibernatable, so an idle object costs
  // nothing between polls), send what we have, and make sure polling is on.
  // A page with only a card open (`card`) is not sent the vehicles: it says which stops it is
  // showing (webSocketMessage) and gets those stops' predictions.
  async connect(card = false, gz = false, all = false) {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [card ? 'card' : 'viewer']);
    const idleMs = this.idleMs();
    let state = await this.state();
    if (!card) {
      // No frame yet: the alarm sends this socket nothing until it has its first one (see sendFirstFrame).
      server.serializeAttachment({ gz, all, pending: true });
      // With idle polling off, polling stops when the last viewer leaves, so after a quiet spell the stored state can be
      // hours old: wait (briefly) for one poll rather than open the page on it. With it on the state is seconds old, and
      // one up to an idle interval (and a margin) old is sent at once: the poll that follows (below) updates it.
      if (Date.now() - state.at > (idleMs ? idleMs + IDLE_MARGIN_MS : FIRST_FRAME_FRESH_MS)) await this.firstPoll();
      state = await this.sendFirstFrame(server, gz, all);
    }
    if (idleMs) {
      // Polling goes on with nobody here, so it only needs to speed up: a page is polled VEHICLE_POLL_MS after the
      // stored state's poll (a card, POLL_MS), at once if that has passed. It also restarts here if it ever stopped.
      await this.alarmNoLaterThan(Math.max(Date.now(), state.at + (card ? POLL_MS : VEHICLE_POLL_MS)));
    } else {
      // Polling stops when the last viewer leaves (see alarm). It restarts here,
      // now, so the first viewer isn't shown minutes-old positions for long.
      const alarm = await this.ctx.storage.getAlarm();
      if (alarm === null || Date.now() - state.at > POLL_MS) await this.ctx.storage.setAlarm(Date.now());
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  // Start a poll now and wait for it, but not past SNAPSHOT_WAIT_MS: a slow or failing RTD must still end in a first frame.
  async firstPoll() {
    let timer;
    try {
      await Promise.race([this.wake(), new Promise((done) => { timer = setTimeout(done, SNAPSHOT_WAIT_MS); })]);
    } catch { /* the poll could not be started: the stored state is what there is */ } finally { clearTimeout(timer); }
  }

  // The socket's first message: the newest stored state. It is built from one read of the state and sent only if that
  // state is still the newest once it is built; otherwise it is built again (a poll stored one while it was being
  // made). The socket's seq is set here, in the same turn as the send, so the alarm's delta for the next seq can
  // neither come before this frame nor be skipped by it. A socket that has gone away costs nothing. Returns the state sent.
  async sendFirstFrame(server, gz, all) {
    let state, frame;
    for (let tries = 0; tries < 3; tries++) {
      state = await this.state();
      frame = await this.snapshotFrame(state, gz, all);
      if ((await this.state()).seq === state.seq) break;
    }
    try {
      server.send(frame);
      server.serializeAttachment({ gz, all, seq: state.seq }); // last seq this socket was given (#555 race guard)
    } catch { /* the page left while it waited */ }
    return state;
  }

  // The full snapshot as a socket's first message is sent: JSON text, or one gzip frame when the page
  // can gunzip (`gz`) and it is large; with `all`, the no-trip vehicles, route guesses and route table.
  async snapshotFrame(state, gz, all, storedOnly = false) {
    let text;
    if (all) {
      const noTrip = await this.noTrip();
      // The first page since the object started: the inference is worked out now, so its first snapshot already has it.
      if (!this._derivedReady) {
        const idleMs = this.idleMs();
        // Idle polling on: the object was dropped from memory between polls. What the last cycle worked out is in storage,
        // so the frame has it at once, and the next delta is measured from what this frame carries.
        if (idleMs && await this.loadDerived(idleMs + IDLE_MARGIN_MS)) this._sentBundle = this.bundle(state.vehicles?.uncertain);
        else if (!storedOnly) {
          const rows = [...(state.vehicles?.list ?? []), ...noTrip];
          this._freeRide = this.freeRideTracker.update(rows);
          await this.refreshDerived(rows, this.bundle(state.vehicles?.uncertain).uncertain, 3_000);
          this._freeRide = this.freeRideTracker.update(rows, Date.now(), this.freeRideGuesses()); // now the guessed FreeRides can be answered
        }
      }
      text = JSON.stringify({ ...message(annotateRows(withVehicles(state, noTrip), this.bundle(state.vehicles?.uncertain)), 'snapshot'), ...this.routesField() });
    } else text = JSON.stringify(message(state, 'snapshot'));
    return gz && text.length > WIRE_GZIP_MIN ? await gzipped(text) : text;
  }

  // A repair reads the shared fleet, never starts a new RTD request. Concurrent
  // repairs of the same shape share the work, including compression.
  repairs = new Map();
  repairFrame(state, { gz, all }) {
    const key = [state.seq, state.at, gz, all].join('/');
    if (!this.repairs.has(key)) {
      this.repairs.set(key, this.snapshotFrame(state, gz, all, true).finally(() => this.repairs.delete(key)));
    }
    return this.repairs.get(key);
  }

  async syncViewer(socket, att, applied = null) {
    try {
      // Mark pending before the first await. Polls and overlapping reports must
      // leave this socket alone until the new baseline has actually been sent.
      socket.serializeAttachment({ ...att, pending: true });
      att.behind = false;
      for (let attempt = 0; attempt < 3; attempt++) {
        const state = await this.state();
        if (applied === state.seq && applied === att.seq) {
          socket.send(JSON.stringify(tick(state)));
          socket.serializeAttachment({ ...att, acked: applied, repaired: false });
          return;
        }
        const frame = await this.repairFrame(state, att);
        if ((await this.state()).seq !== state.seq) continue;
        socket.send(typeof frame === 'string' ? frame : frame.slice());
        socket.serializeAttachment({ ...att, seq: state.seq, acked: null, sentAt: Date.now(), repaired: true });
        return;
      }
    } catch { /* a failed send or build must not leave a viewer pending forever */ }
    this.webSocketError(socket);
  }

  // GET /snapshot: the same bytes a new socket's first message carries, for a page that wants vehicles
  // on screen before its WebSocket has finished connecting (it fetches this and the socket together and
  // drops whichever is older; the frame's own seq and at say which). When nobody has been watching, it
  // starts one poll (wake), so the socket following it finds fresh positions. A state too old to be worth
  // drawing waits for that poll; if it does not come in time the answer is a 404 and the page waits for the socket.
  async snapshot(url) {
    const q = url.searchParams;
    const gz = q.get('gz') === '1';
    // `at` moves on every poll, failed ones too: after a failed vehicle poll the positions may be any age.
    // With idle polling on, a state one idle interval (and a margin) old is current enough: sent at once, the poll below follows.
    const idleMs = this.idleMs();
    const maxAge = Math.max(SNAPSHOT_MAX_AGE_MS, idleMs ? idleMs + IDLE_MARGIN_MS : 0);
    const tooOld = (s) => !s.seq || Date.now() - s.at > maxAge || !!s.problem?.feeds?.includes('vehicles');
    let state = await this.state();
    if (Date.now() - state.at > POLL_MS) {
      const polled = this.wake();
      if (tooOld(state)) {
        let timer;
        await Promise.race([polled, new Promise((done) => { timer = setTimeout(done, SNAPSHOT_WAIT_MS); })]);
        clearTimeout(timer);
        state = await this.state();
      }
    }
    if (tooOld(state)) return json({ error: 'No current snapshot' }, 404);
    const frame = await this.snapshotFrame(state, gz, q.get('all') === '1');
    return new Response(frame, { headers: { 'content-type': typeof frame === 'string' ? 'application/json; charset=utf-8' : 'application/octet-stream', 'cache-control': 'no-store', 'x-snapshot-seq': String(state.seq), 'x-snapshot-at': String(state.at) } });
  }

  // One poll with nobody connected, for a page whose socket is still on its way. Resolves when that poll's
  // state is stored. At most one per POLL_MS, so requests can't make the relay ask RTD more often than a
  // viewer would, even while RTD is failing. In memory only: if the object restarts first, the alarm finds
  // nobody and stops, as before.
  wake() {
    if (this._wake && Date.now() - this._wake.at < POLL_MS) return this._wake.polled;
    let done;
    const polled = new Promise((resolve) => { done = resolve; });
    this._wake = { at: Date.now(), polled, done, pending: true };
    return this.ctx.storage.setAlarm(Date.now()).then(() => polled);
  }

  // The stops each card's page is watching, kept on its socket so it survives hibernation.
  // A route card watches no stops but asks for alerts (`alerts`, #13): it counts too, so the
  // alarm keeps running for it and polling does not stop under an open panel.
  watching() {
    return this.ctx.getWebSockets('card').map((socket) => {
      const att = socket.deserializeAttachment() ?? {};
      return { socket, stops: att.stops ?? [], alerts: att.alerts === true };
    }).filter((w) => w.stops.length || w.alerts);
  }

  // RTD's trip updates, read at most once a poll and only while a card is watching. Null when
  // the feed can't be read: the pages are told, and show the timetable.
  async predictions() {
    if (this.trips && Date.now() - this.trips.read < POLL_MS - 1000) return this.trips.index;
    let index = null;
    try {
      const bytes = await this.fetchFeed('TripUpdate.pb');
      const feed = decodeFeed(bytes);
      this.holdTripUpdate(bytes, feed, Date.now());
      index = predictionsByStop(feed);
    } catch {
      index = null;
    }
    this.trips = { read: Date.now(), index };
    return index;
  }

  async sendPredictions(watchers) {
    if (!watchers.length) return;
    // TripUpdate is read only while some card watches a stop: an alerts-only card (a route
    // panel, #13) must not make the relay fetch a feed nothing there uses.
    const index = watchers.some((w) => w.stops.length) ? await this.predictions() : null;
    const state = await this.state();
    const alertsState = { list: state.alerts?.list ?? null, alertsAt: state.alertsAt ?? 0 };
    const now = Date.now();
    for (const { socket, stops } of watchers) {
      try {
        socket.send(JSON.stringify(stopsMessage(index, stops, now, alertsState)));
      } catch {
        /* gone: its close handler tidies up */
      }
    }
  }

  // Card-only polling (#13): panels show alerts with Live off, so while a card watches the
  // relay keeps the stored alerts fresh on the same minute cadence as a viewer cycle would.
  // Vehicles are untouched (they are asked for only while someone has Live on), and a feed
  // that cannot be read leaves the last fetch in place, which stopsMessage then withholds
  // as stale. `seq` does not move: viewers pick an alerts-only change up at their next
  // alerts fetch, a minute-scale lag the map marks already tolerate.
  async refreshAlertsOnly() {
    const state = await this.state();
    if (Date.now() - (state.alertsAt ?? 0) < ALERTS_EVERY_MS) return;
    try {
      const alerts = alertsFrom(decodeFeed(await this.fetchFeed('Alerts.pb')), Math.floor(Date.now() / 1000));
      await this.ctx.storage.put(STATE_KEY, { ...state, alerts, alertsAt: Date.now() });
    } catch { /* yesterday's alerts stay withheld as stale; panels show none */ }
  }

  // With idle polling on (POLL_IDLE_SECONDS), polling is meant to run all day and night, so one failed cycle must not be
  // its last: an exception is logged (not rethrown: Cloudflare would retry a few times, then give up and leave no
  // alarm) and the next alarm is set if the cycle did not get as far as setting it. RTD or GraphQL being down does not
  // throw at all (refresh records the problem and the cycle goes on). connect() restarts polling too. With it off this is
  // the old alarm, untouched.
  async alarm() {
    const idleMs = this.idleMs();
    if (!idleMs) return this.runAlarm(0);
    try {
      await this.runAlarm(idleMs);
    } catch (e) {
      console.log(`live poll: cycle failed (${e?.name ?? 'error'}): ${e?.message}`);
    }
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + this.pollDelay(idleMs));
  }

  // The wait after a cycle, with idle polling on: VEHICLE_POLL_MS while a page has Live on; with only cards open, the
  // cards' POLL_MS (when that is sooner); with nobody, the idle interval.
  pollDelay(idleMs) {
    if (this.ctx.getWebSockets('viewer').length) return this.vehicleDelay();
    return this.watching().length ? Math.min(idleMs, POLL_MS) : idleMs;
  }

  async runAlarm(idleMs) {
    const viewers = this.ctx.getWebSockets('viewer');
    const watchers = this.watching();
    // A snapshot request asked for one poll (wake): it runs as if a viewer were here, and only once.
    const woken = this._wake?.pending ? this._wake : null;
    if (woken) woken.pending = false;
    // Nobody here and nobody asked. Polling then continues only with idle polling on, and as a cycle nobody sees:
    // it feeds no Pushover alert (no cycle is recorded, trackAlert is not called), so RTD's overnight maintenance
    // cannot wake Chris; the alert bookkeeping sees only the cycles it always saw, those with a page open.
    const unwatched = !viewers.length && !woken;
    // Off: nobody watching stops the polling; the next page's connect() or watch starts it again.
    const stopped = unwatched && !idleMs;
    if (stopped) await this.saveInferenceMemory(0);
    if (stopped && !watchers.length) return;
    if (stopped) await this.refreshAlertsOnly();
    await this.sendPredictions(watchers);
    if (stopped) {
      await this.ctx.storage.setAlarm(Date.now() + POLL_MS);
      return;
    }
    // Vehicles are polled faster than the cards' predictions (see VEHICLE_POLL_MS).
    const state = await this.state();
    // The next stops' files start downloading now, before any batch wait below, so they are normally in when GraphQL answers
    // (stop-feeds.mjs). Only when GraphQL is expected to serve: otherwise they start once it has answered.
    this.stopFeeds.endCycle();
    if (this.graphqlExpected()) this.stopFeeds.start();
    // A page is open and GraphQL is serving: wait for RTD's next batch before fetching (BATCH_PROBE; off: the fixed cadence).
    const batching = viewers.length > 0 && !woken && this.batchActive();
    const batchOutcome = batching ? await this.batchWait(state) : null;
    // The wait can have lasted seconds, and RTD may have published a newer VehiclePosition.pb in it: download it again beside GraphQL's fetch
    // (stop-feeds.mjs refresh: only after a real wait, only when the first download has finished, never TripUpdate).
    if (batchOutcome !== null) this.stopFeeds.refreshPositions();
    const fetchedAt = Date.now();
    const next = await refresh(state, { fetchBytes: (name) => this.fetchFeed(name), decode: decodeFeed, fetchVehicles: () => this.vehicles(!unwatched, state.vehicles?.list) });
    // The no-trip vehicles ride separately, to the pages that asked (`?all=1`); the stored state never holds them.
    const prevNoTrip = await this.noTrip();
    const nextNoTrip = next.vehicles?.notrip ?? (next.vehicles === state.vehicles ? prevNoTrip : []);
    if (next.vehicles?.notrip || next.vehicles?.notripUncertain) {
      this._noTripUncertain = next.vehicles.notripUncertain ?? []; // memory only; the stored state never holds them
      next.vehicles = { ...next.vehicles }; delete next.vehicles.notrip; delete next.vehicles.notripUncertain;
    }
    if (JSON.stringify(nextNoTrip) !== JSON.stringify(prevNoTrip)) {
      this._noTrip = nextNoTrip;
      await this.ctx.storage.put(NOTRIP_KEY, nextNoTrip);
    }
    if (viewers.length > 0 && !woken && this.batchOn()) this.batchAfter(batchOutcome, state, next, fetchedAt);
    // Stored before anyone sees it, so a viewer connecting now can't get a
    // snapshot older than the update everyone else just got.
    await this.ctx.storage.put(STATE_KEY, next);
    woken?.done();
    // Deltas only (#544): changed vehicles + changed alerts. A full snapshot
    // every 30 seqs (and on connect) bounds any drift; a seq gap resyncs too.
    const allRows = [...(next.vehicles?.list ?? []), ...nextNoTrip];
    this._freeRide = this.freeRideTracker.update(allRows, Date.now(), this.freeRideGuesses());
    const bundle = this.bundle(next.vehicles?.uncertain), sentBundle = { ...this._sentBundle, uncertain: state.vehicles?.uncertain };
    if (next.seq !== state.seq) this._sentBundle = bundle; // a tick carries no rows: the baseline stays what the sockets last got
    let annotated = null;
    const wireAll = () => annotated ??= annotateRows(withVehicles(next, nextNoTrip), bundle);
    const wire = (all) => JSON.stringify(next.seq === state.seq ? tick(next)
      : next.seq % 30 === 0 ? { ...message(all ? wireAll() : next, 'snapshot'), ...(all ? this.routesField() : {}) }
      : all ? deltaMessage(annotateRows(withVehicles(state, prevNoTrip), sentBundle), wireAll(), { extras: true }) : deltaMessage(state, next));
    const texts = { false: wire(false), true: wire(true) };
    // Re-read viewers after the put: one who connected mid-poll got the previous
    // snapshot and must apply this delta, not seq-gap into a reconnect flap. The
    // per-socket seq (set at connect, updated per send) skips anyone who already
    // has this seq (e.g. a snapshot taken after the put) (#555 review).
    const current = this.ctx.getWebSockets('viewer');
    const gzTexts = {};
    for (const all of [false, true]) {
      gzTexts[all] = current.some((s) => s.deserializeAttachment()?.gz && !!s.deserializeAttachment()?.all === all) && texts[all].length > WIRE_GZIP_MIN ? await gzipped(texts[all]) : null;
    }
    const recoveries = [];
    for (const socket of current) {
      const att = socket.deserializeAttachment() ?? {};
      const action = delivery(att, state.seq, next.seq, Date.now());
      if (action === 'skip') continue;
      if (action === 'close') { this.webSocketError(socket); continue; }
      if (action === 'repair') { recoveries.push(this.syncViewer(socket, att)); continue; }
      const all = att.all === true, text = texts[all], gzText = gzTexts[all];
      try {
        if (action === 'hold') {
          socket.serializeAttachment({ ...att, behind: true });
          continue;
        }
        socket.send(gzText && att.gz ? gzText.slice() : text); // slice: a sent buffer may detach
        if (att.acked !== undefined && next.seq !== state.seq) att.sentAt = Date.now();
        socket.serializeAttachment({ ...att, seq: next.seq });
      } catch {
        try {
          socket.close(1011, 'Delivery failed');
        } catch {
          /* already gone */
        }
      }
    }
    await Promise.all(recoveries);
    await this.ctx.storage.setAlarm(Date.now() + (idleMs ? this.pollDelay(idleMs) : viewers.length ? this.vehicleDelay() : VEHICLE_POLL_MS));
    // Delays and route inference, after the snapshot is out and the next alarm is set: the answer rides the next
    // cycle's rows. Every cycle while any page is connected (a new `?all=1` page's first snapshot has it).
    // With idle polling on they are kept and refreshed with nobody connected, so the next page's first frame has them.
    if (!current.length && !woken && !idleMs) { this._inferred = Object.assign(new Map(), { known: new Map() }); this._delays = new Map(); this._derivedReady = false; }
    else {
      await this.refreshDerived(allRows, this.bundle(next.vehicles?.uncertain).uncertain, unwatched && idleMs ? IDLE_INFERENCE_CAP_MS : undefined);
      await this.saveInferenceMemory();
      if (idleMs) await this.saveDerived();
    }
    // After publishing, so a slow or stuck push can never delay this cycle's
    // vehicles (and attemptSend is time-boxed anyway). Persisted because the
    // object hibernates and restarts. Not for a cycle nobody was watching.
    if (unwatched) return;
    try {
      await this.trackAlert();
    } catch (e) {
      // Alert bookkeeping must never fail the alarm: Cloudflare would re-run it, repeating a full GraphQL cycle.
      console.log(`live alert: tracking failed (${e?.name ?? 'error'})`);
    }
  }

  // Keep the back-off (or its end) in storage. The write is awaited by the cycle that made it (vehicles); a failed one is logged.
  saveBackoff(saved) {
    try {
      const { storage } = this.ctx;
      this._backoffWrite = Promise.resolve(saved.wait ? storage.put(BACKOFF_KEY, saved) : storage.delete(BACKOFF_KEY))
        .catch((e) => console.log(`graphql back-off not saved (${e?.name ?? 'error'}): ${e?.message}`));
    } catch (e) {
      console.log(`graphql back-off not saved (${e?.name ?? 'error'}): ${e?.message}`);
    }
  }

  // Read the stored back-off, once, before the first vehicle cycle of an object that has just started. A value that does
  // not read as a back-off, or ends more than 30 minutes ahead, is ignored and GraphQL is tried as if there were none.
  loadBackoff() {
    this._backoffLoaded ??= (async () => {
      try {
        const saved = await this.ctx.storage.get(BACKOFF_KEY);
        if (saved === undefined) return;
        if (this.backoff.restore(saved)) console.log(`live vehicles: graphql back-off restored wait=${Math.ceil(this.backoff.remainingMs() / 1000)}s`);
        else {
          console.log('live vehicles: stored graphql back-off ignored');
          await this.ctx.storage.delete(BACKOFF_KEY); // a value that can never be taken back is not kept
        }
      } catch (e) {
        console.log(`graphql back-off not read (${e?.name ?? 'error'}): ${e?.message}`);
      }
    })();
    return this._backoffLoaded;
  }

  // Read the stored names once, before the first vehicle cycle of an object that has just started, and only add to them.
  loadNames() {
    this._namesLoaded ??= (async () => {
      try {
        const saved = await this.ctx.storage.get(NAMES_KEY);
        if (isNames(saved)) this.names = saved;
      } catch (e) {
        console.log(`graphql names not read (${e?.name ?? 'error'}): ${e?.message}`);
      }
    })();
    return this._namesLoaded;
  }

  // A cycle GraphQL served, beside the public feed read for its stops: keep what one calls the other's routes and
  // directions. The write is awaited by the cycle that made it (vehicles); a failed one is logged.
  learnNames(gql, pub) {
    if (!learnNames(this.names, gql, pub)) return;
    this._namesWrite = (async () => this.ctx.storage.put(NAMES_KEY, this.names))()
      .catch((e) => console.log(`graphql names not saved (${e?.name ?? 'error'}): ${e?.message}`));
  }

  // The public feeds' route id -> the name GraphQL calls it (117N -> N, BOND -> BOUND): what was learned from the trips both
  // name, else the route table's short name (its rail rows already have the letters, so it knows no 117N); unknown ids are kept.
  routeNameOf() {
    const rows = this.routesField().routes?.rows ?? [];
    const table = new Map(rows.filter((r) => !r[5]).map((r) => [String(r[0]), String(r[1] ?? r[0]).toUpperCase()]));
    return (id) => this.names.routes.get(id) ?? table.get(id) ?? id;
  }

  // Batch timing is on (BATCH_PROBE=1) and could probe: a key to probe with. Whether a cycle does also depends on batchActive().
  batchOn() { return String(this.env?.BATCH_PROBE) === '1' && !!this.env?.RTD_GRAPHQL_API_KEY; }

  // Only while GraphQL is what serves the vehicles: on the backup sources the cadence is the fixed one.
  batchActive() { return this.batchOn() && this._lastSource === 'graphql' && !this.backoff.blocked(); }

  // GraphQL served the last cycle and is not backed off: this cycle will most likely ask it, so the stop files can start before it answers.
  graphqlExpected() { return !!this.env?.RTD_GRAPHQL_API_KEY && this._lastSource === 'graphql' && !this.backoff.blocked(); }

  // Whether the public feed's route (a GTFS id, 117N) is the route GraphQL names (N): the route table's short names, else the same text.
  sameRoute() {
    const name = this.routeNameOf();
    return (held, now) => held === now || name(String(held)).toUpperCase() === String(now).toUpperCase();
  }

  // The wait before the next vehicle cycle with a page open: until the next batch is due, or the old fixed 10 s.
  vehicleDelay() {
    return (this.batchActive() ? this.batch.delay() : null) ?? VEHICLE_POLL_MS;
  }

  probeOnce(tile) {
    if (this._probing) return Promise.reject(new Error('probe in flight')); // never more than one at a time
    this._probing = true;
    return fetchProbeTile({ key: this.env.RTD_GRAPHQL_API_KEY, tile }).finally(() => { this._probing = false; });
  }

  // Before a vehicle cycle with a page open: wait for RTD's batch (see batch.mjs). Returns the outcome, or null when the
  // cycle goes on the fixed cadence. Whatever happens the cycle then fetches everything, so nothing here can drop a poll.
  async batchWait(state) {
    const plan = this.batch.plan();
    if (!plan) return null;
    const rows = [...(state.vehicles?.list ?? []), ...(await this.noTrip())];
    const pick = chooseProbeTile(rows, TILES, (r) => tileOf(r[5], r[4]));
    if (!pick || pick.count < MIN_MATCHED) { this.batch.sparse(); return 'sparse'; }
    const reference = new Map(rows.map((r) => [String(r[0]), r[7]]));
    const result = await waitForBatch({ plan, reference, probe: () => this.probeOnce(pick.tile), sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) });
    if (result.outcome === 'changed' || result.outcome === 'late') this.batch.seen({ at: result.at, first: result.outcome === 'late', probes: result.probes });
    else if (result.outcome === 'cap' || result.outcome === 'failed') this.batch.oddCycle();
    else if (result.outcome === 'sparse') this.batch.sparse();
    if (result.outcome !== 'changed') console.log(`live batch: ${result.outcome} probes=${result.probes}`);
    return result.outcome;
  }

  // After the full fetch: tell the tracker how it went (what share of the fleet the fetch found new).
  batchAfter(outcome, prev, next, at) {
    if (this._lastSource !== 'graphql') return;
    const share = changedShare(prev.vehicles?.list, next.vehicles?.list);
    if (outcome === 'changed' || outcome === 'late') this.batch.afterProbedFetch(share);
    else this.batch.fullFetch({ share, at });
  }

  async alertState() {
    if (!this._alertState) {
      const stored = await this.ctx.storage.get(ALERT_STATE_KEY);
      this._alertState = stored ?? initialAlertState();
      this._alertSaved = stored ? needsWrite(stored, null) : null;
    }
    return this._alertState;
  }

  async trackAlert() {
    const state = await this.alertState();
    const sender = pushoverSender({ token: this.env.PUSHOVER_APP_TOKEN, user: this.env.PUSHOVER_USER_KEY });
    if (!sender && !this._alertOffLogged) {
      this._alertOffLogged = true;
      console.log('live alert: alerting off (PUSHOVER_APP_TOKEN/PUSHOVER_USER_KEY missing)');
    }
    await attemptSend(state, { sender, now: Date.now() });
    // The one write of a cycle, and only when something worth keeping changed.
    const write = needsWrite(state, this._alertSaved);
    if (write) {
      await this.ctx.storage.put(ALERT_STATE_KEY, state);
      this._alertSaved = write;
    }
  }

  // This cycle's vehicles, from one source: RTD's GraphQL when the key is set
  // and every tile comes back whole, else the public feed. Logs which. `record` is false for a cycle nobody
  // was watching: its source is not entered in the alert bookkeeping (alerts.mjs), which sees only watched cycles.
  // `before` is the last cycle's rows: a cycle GraphQL does not serve takes its trips' names from them (names.mjs).
  async vehicles(record = true, before = []) {
    let state = null;
    try {
      if (record) state = await this.alertState();
    } catch {
      /* alert bookkeeping is skipped this cycle; the vehicles are not */
    }
    await Promise.all([this.loadBackoff(), this.loadNames()]);
    const cycle = chooseVehicles({
      key: this.env.RTD_GRAPHQL_API_KEY,
      backoff: this.backoff,
      seenRoutes: this.seenRoutes,
      fetchGraphql: async (key) => {
        const gql = await fetchGraphqlVehicles({ key });
        // The next stops and sequences. Whatever happens to the two files, these positions go out: enrich never throws, and
        // it waits for a file only when there is no copy at all to use (this object's first cycle). The names are learned from
        // the whole file it used (this cycle's download or the held copy), before any row is cut; learning that fails changes nothing else.
        try { await this.stopFeeds.enrich(gql, { sameRoute: this.sameRoute(), onPositions: (pub) => this.learnNames(gql, pub) }); } catch { /* public feed hiccup must not drop fresh GraphQL positions */ }
        return gql;
      },
      // The public fallback takes this cycle's download when it began just now (stop-feeds.mjs), so a failing GraphQL does not add one.
      // Either way GraphQL's names are filled in (names.mjs); the held rows are copied first and never changed.
      fetchPublic: async () => {
        const same = this.stopFeeds.reusePositions(FALLBACK_REUSE_MS);
        let pub;
        if (same) { const held = await same; pub = { ...held, list: held.list.map((r) => [...r]) }; }
        else pub = vehiclesFrom(decodeFeed(await this.fetchFeed('VehiclePosition.pb')));
        return fillNames(this.names, pub, before);
      },
      onOutcome: (o) => { this._lastSource = o.source; if (state) recordCycle(state, o, Date.now()); },
      // rtdnerd.com's copy, between GraphQL and the public feed, only when its var is on (chooseVehicles asks it only for a failing GraphQL).
      fetchBackup: String(this.env.RTDNERD_BACKUP) === '1' ? async () => {
        this.stopFeeds.tripUpdates.start(); // alongside rtdnerd's request
        const gql = await this.nerd.fetch();
        // The same best-effort stop sequence the GraphQL path adds, from a recent copy without waiting when there is one; rtdnerd already carries stop_id.
        try { await this.stopFeeds.enrichSequence(gql); } catch { /* sequence is best-effort */ }
        return fillNames(this.names, gql, before);
      } : null,
    });
    try {
      return await cycle;
    } finally {
      this.stopFeeds.endCycle();
      await this._backoffWrite; // a back-off set or cleared in this cycle is stored before it ends (never rejects)
      await this._namesWrite; // so are names learned in it (never rejects)
    }
  }

  async fetchFeed(name) {
    const base = this.env.FEEDS || RTD_FEEDS;
    const res = await fetch(base + name, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), cf: { cacheTtl: 0 } });
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  }

  // Either socket can request a trip. Only viewers report fleet revisions and
  // only cards watch individual stops and alerts.
  async webSocketMessage(socket, text) {
    const tripId = parseTripRequest(text);
    if (tripId) return this.sendTrip(socket, tripId);
    if (typeof text !== 'string' || text.length > 2048) return;
    const tags = this.ctx.getTags(socket);
    if (tags.includes('viewer')) {
      const report = revisionReport(text);
      if (!report) return;
      const att = socket.deserializeAttachment();
      if (!att || att.pending || !Number.isSafeInteger(att.seq)) return;
      if (report.type === 'ack') {
        // Never trust a future revision or move backwards for a delayed ack.
        if (report.seq === att.seq && att.acked !== report.seq) {
          // A poll was held back. Catch up now instead of waiting for another one.
          if (att.behind) return this.syncViewer(socket, att);
          socket.serializeAttachment({ ...att, acked: report.seq, repaired: false });
        }
        return;
      }
      const now = Date.now();
      if (att.syncAt != null && now - att.syncAt < SYNC_GAP_MS) return;
      return this.syncViewer(socket, { ...att, syncAt: now }, report.seq);
    }
    if (!tags.includes('card')) return;
    const stops = watchList(text);
    if (!stops) return;
    const alerts = wantsAlerts(text);
    socket.serializeAttachment({ stops, ...(alerts ? { alerts: true } : {}) });
    if (!stops.length && !alerts) return;
    await this.sendPredictions([{ socket, stops, alerts }]);
    if (this.idleMs()) await this.alarmNoLaterThan(Date.now() + POLL_MS); // the cards' pace, not the idle interval's
    else if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + POLL_MS);
  }

  // A page tapped a vehicle: its stops go to that socket only. Always answered, quickly.
  async sendTrip(socket, tripId) {
    const seen = this.tripSeen.get(socket) ?? this.tripSeen.set(socket, {}).get(socket);
    const reply = tripAllowed(seen, tripId, Date.now()) ? await this.tripService.trip(tripId) : { type: 'trip', tripId, error: 'too many requests' };
    try { socket.send(JSON.stringify(reply)); } catch { /* gone: its close handler tidies up */ }
  }

  webSocketClose(socket, code, reason) {
    try {
      // A close frame with no status code (what a browser's socket.close() sends) arrives as 1005, and 1006 is
      // never sent either; closing with either throws, so the page's close was never answered and its "close"
      // event waited out the browser's own timeout. Answer with a normal close.
      socket.close(code === 1005 || code === 1006 ? 1000 : code, reason);
    } catch {
      /* already closed */
    }
  }

  webSocketError(socket) {
    try {
      socket.close(1011, 'WebSocket error');
    } catch {
      /* already gone */
    }
  }
}

// The Worker only owns the object. Viewers come in through the Pages site,
// where the same-origin check lives; there is no second public hostname.
export default {
  fetch() {
    return json({ error: 'Use the site' }, 404);
  },
};
