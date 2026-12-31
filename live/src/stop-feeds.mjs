// The next stop and stop sequence of each GraphQL vehicle come from two public files, VehiclePosition.pb (stop_id) and
// TripUpdate.pb (sequence). GraphQL's positions used to wait for both, one after the other (median 0.46 s from mini, over
// 1.5 s in 3 of 10 tries). Positions now go out first: the two downloads start at the beginning of the cycle (before any
// batch wait), and when GraphQL answers, each file is used if it has arrived; if not, the copy from an earlier cycle is used
// if it is under 45 s old; only with neither does the cycle wait for it (an object's first cycle, so a first frame still
// has next stops). The two files are independent and a download that fails or hangs never fails or delays anything else.
// A batch wait can last seconds, and RTD can publish a newer VehiclePosition.pb during it: after the wait the positions file is
// downloaded a second time, beside GraphQL, and used if it is in when GraphQL answers (never waited for: the first copy of the
// cycle goes out otherwise).
// Pure logic with an injected clock and injected downloads, so tests need no network. See DESIGN.md, "Live data".

import { enrichSequenceFromTripUpdates, enrichStopsFromPublic } from './graphql.mjs';

// A copy from an earlier cycle is used while it is younger than this. The next stop moves every minute or so, and a
// stop_sequence never moves for a trip: 45 s is about four cycles.
export const HELD_MAX_AGE_MS = 45_000;
// The public fallback (GraphQL failed) takes this cycle's VehiclePosition download instead of asking again only when it began
// no longer ago than this; with a longer batch wait behind it, it asks again, as the fallback always did.
export const FALLBACK_REUSE_MS = 5_000;

// A second VehiclePosition download in a cycle that waited for RTD's batch (refresh below) only when the first began at least
// this long ago: with no real wait behind it, a second would fetch the same file.
export const REFRESH_MIN_AGE_MS = 300;

/**
 * One file's downloads. `fetch()` resolves to `{ data, at? }` (`data` already decoded; `at`: when the bytes were read, in ms,
 * else when it resolved) or rejects. Never more than one download in flight. Nothing here ever rejects or throws.
 * `start()` begins this cycle's download (or takes the one still running); `refresh()` begins a second one after a wait,
 * when the first has finished; `get()` is what the cycle uses once GraphQL has answered; `endCycle()` closes the cycle.
 * Only the newest decoded copy is kept, never the bytes.
 */
export function makeFeedSlot({ fetch, now = Date.now, maxAgeMs = HELD_MAX_AGE_MS }) {
  let held = null; // { at, data }: the newest copy that arrived, from this cycle or an earlier one
  let flight = null; // the download in flight
  let cycle = null; // the download this cycle uses: the one it began, or the one already running
  let second = null; // the cycle's second download, begun after a wait (refresh)

  const begin = () => {
    const rec = { startedAt: now(), ok: false, settled: false, data: null, at: 0, error: null, promise: null };
    rec.promise = new Promise((resolve) => resolve(fetch()))
      .then((r) => {
        const at = Number.isFinite(r?.at) ? r.at : now();
        if (!held || at >= held.at) held = { at, data: r.data };
        rec.data = r.data;
        rec.at = at;
        rec.ok = true;
      })
      .catch((e) => { rec.ok = false; rec.error = e; })
      .then(() => { rec.settled = true; if (flight === rec) flight = null; });
    flight = rec;
    return rec;
  };
  const start = () => { if (!cycle) cycle = flight ?? begin(); };
  const usable = () => (held && now() - held.at < maxAgeMs ? held : null);
  const used = (rec) => ({ data: rec.data, at: rec.at, held: false });
  const mine = () => [second, cycle].filter(Boolean); // this cycle's downloads, the newest first

  return {
    start,
    endCycle() { cycle = null; second = null; },
    /**
     * Download again, once, in a cycle that has waited: the file may have changed while it did. Only when this cycle has a
     * download, it has finished, it began at least `minAgeMs` ago, and there is no second one yet (so never two in flight).
     * True when one began.
     */
    refresh(minAgeMs = REFRESH_MIN_AGE_MS) {
      if (!cycle || second || flight || now() - cycle.startedAt < minAgeMs) return false;
      second = begin();
      return true;
    },
    /**
     * `{ data, at, held }` for this cycle, or null: the newest of this cycle's own downloads that has finished (the second if it
     * is in, else the first, never waiting for the second when the first is in), else the held copy while it is young, else
     * (nothing to use) it waits for the download, which has its own timeout.
     */
    async get() {
      start();
      const done = mine().find((rec) => rec.ok);
      if (done) return used(done);
      const pending = mine().filter((rec) => !rec.settled);
      if (pending.length) {
        const h = usable();
        if (h) return { data: h.data, at: h.at, held: true };
        await Promise.all(pending.map((rec) => rec.promise));
        const ok = mine().find((rec) => rec.ok);
        if (ok) return used(ok);
      }
      const h = usable(); // the downloads failed: an earlier copy, if it is young enough
      return h ? { data: h.data, at: h.at, held: true } : null;
    },
    /**
     * The decoded data of this cycle's newest download, as a promise (rejecting if it failed and no other will do), or null
     * when none began or it began more than `maxStartAgeMs` ago. When the second download failed, the first stands in if it is
     * good and began no more than `maxStartAgeMs` ago.
     */
    reuse(maxStartAgeMs) {
      const at = now();
      const young = (rec) => rec && at - rec.startedAt <= maxStartAgeMs;
      const newest = second ?? cycle;
      if (!young(newest)) return null;
      const first = cycle;
      return newest.promise.then(() => {
        if (newest.ok) return newest.data;
        if (newest !== first && first.ok && young(first)) return first.data;
        throw newest.error ?? new Error('download failed');
      });
    },
  };
}

/**
 * The held VehiclePosition rows (`pub`, `{ at, list }`) that are still true of `rows` (the GraphQL rows): a row stays only if
 * a GraphQL row is on the same trip of the same route, and the vehicle it names (when GraphQL has it) is still on that trip.
 * A vehicle that has since started another trip gets nothing from its old one, and no row is ever matched by a vehicle or
 * train number alone (trains on different lines share numbers). `sameRoute(heldRoute, rowRoute)`: the public feed names a
 * route by its GTFS id (117N) where GraphQL uses the short name (N). Rows are not changed.
 */
export function onlyUnchangedTrips(pub, rows, sameRoute = (a, b) => a === b) {
  const byId = new Map();
  const routesOfTrip = new Map();
  for (const g of rows ?? []) {
    byId.set(String(g[0]), g);
    if (g[2]) (routesOfTrip.get(g[2]) ?? routesOfTrip.set(g[2], []).get(g[2])).push(g[1]);
  }
  const list = (pub?.list ?? []).filter((p) => {
    if (!p[1] || !p[2]) return false;
    if (!(routesOfTrip.get(p[2]) ?? []).some((route) => sameRoute(p[1], route))) return false;
    const g = byId.get(String(p[0]));
    return !g || (g[2] === p[2] && sameRoute(p[1], g[1])); // enrichStopsFromPublic matches by vehicle id first
  });
  return { ...pub, list };
}

/**
 * The rows of a VehiclePosition download made for this cycle (`pub`, `{ at, list }`), less any row for a vehicle that GraphQL
 * now has on a different trip. The download starts before the batch wait, so the file can be older than GraphQL's reply, and
 * enrichStopsFromPublic matches by vehicle id first without looking at the trip. Only trip ids are compared, never route
 * names (the public feed says 117N where GraphQL says N, and a missing route table must not drop a good row). Every other row
 * passes: a vehicle GraphQL does not have, or has on the same trip. A vehicle whose row is dropped keeps GraphQL's own stop
 * unless the file has a row for its new trip. Rows are not changed.
 */
export function dropRowsOnOtherTrips(pub, rows) {
  const tripOf = new Map();
  for (const g of rows ?? []) tripOf.set(String(g[0]), String(g[2] ?? ''));
  const list = (pub?.list ?? []).filter((p) => !tripOf.has(String(p[0])) || tripOf.get(String(p[0])) === String(p[2] ?? ''));
  return { ...pub, list };
}

/**
 * The two files together. `fetchPositions()` resolves to `{ data: { at, list } }` (vehiclesFrom's rows) and
 * `fetchTripUpdates()` to `{ data: feed, at }` (the decoded TripUpdate feed and when it was read).
 */
export function makeStopFeeds({ fetchPositions, fetchTripUpdates, now = Date.now, maxAgeMs = HELD_MAX_AGE_MS, enrichStops = enrichStopsFromPublic, enrichSequence = enrichSequenceFromTripUpdates }) {
  const positions = makeFeedSlot({ fetch: fetchPositions, now, maxAgeMs });
  const tripUpdates = makeFeedSlot({ fetch: fetchTripUpdates, now, maxAgeMs });
  return {
    positions,
    tripUpdates,
    /** Begin this cycle's downloads of both files (not a second one of a file that is still downloading). */
    start() { positions.start(); tripUpdates.start(); },
    endCycle() { positions.endCycle(); tripUpdates.endCycle(); },
    reusePositions: (maxStartAgeMs) => positions.reuse(maxStartAgeMs),
    /** After a batch wait, before GraphQL's full fetch: download VehiclePosition.pb once more (never TripUpdate). See makeFeedSlot's refresh. */
    refreshPositions: (minAgeMs) => positions.refresh(minAgeMs),
    /**
     * Put each vehicle's next stop and stop sequence into `primary` (`{ at, list }`, the GraphQL path's rows). Never throws.
     * Each file is used on its own: one that failed, or that has nothing to use, changes nothing about the other. Rows
     * from a copy of an earlier cycle are first cut down to the vehicles still on the trip they were on (onlyUnchangedTrips);
     * rows from this cycle's download lose only the rows of vehicles GraphQL has on another trip (dropRowsOnOtherTrips).
     * `onPositions(pub)` is given the whole file that was used (this cycle's or the held copy), before those cuts; if it
     * throws, the stops and sequences are still put in.
     */
    async enrich(primary, { sameRoute, onPositions } = {}) {
      const [pos, trips] = await Promise.all([positions.get().catch(() => null), tripUpdates.get().catch(() => null)]);
      if (pos) {
        // The whole file, before any row is cut: what the caller does with it (the names it learns) cannot stop the stops.
        try { onPositions?.(pos.data); } catch { /* best-effort */ }
        try { enrichStops(primary, pos.held ? onlyUnchangedTrips(pos.data, primary.list, sameRoute) : dropRowsOnOtherTrips(pos.data, primary.list)); } catch { /* best-effort */ }
      }
      // After the stops: the sequence is looked up by trip and stop. A trip's stop never changes its sequence, so an older feed answers the same.
      if (trips) {
        try { enrichSequence(primary, trips.data); } catch { /* best-effort */ }
      }
      return primary;
    },
    /** The sequence only, for rows that already carry their stop (rtdnerd's). Never throws. */
    async enrichSequence(primary) {
      const trips = await tripUpdates.get().catch(() => null);
      if (trips) {
        try { enrichSequence(primary, trips.data); } catch { /* best-effort */ }
      }
      return primary;
    },
  };
}
