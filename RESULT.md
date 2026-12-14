# Load speed fix: Live's data work no longer holds a return visit's first frame

Branch `mac/speed-return-live`, from `d1a869fa`. Part of load speed (Fast and smooth).

## The problem (measured on the live site, 390×844 Chromium, 9 Mbit/s / 150 ms RTT / 4× CPU)

On a return visit with Live restored from the address (`#14/…?mode=live`), Live was
turned on before the map had drawn, and its heavy data work started at once:
`routes.geojson` (1.25 MB) and all 257 departures files, answered by the service
worker and parsed on the main thread before `rtd:load`. Blocking-to-idle median
1752 ms throttled (vs 93 ms cold).

## The change

`public/js/live.js` only (Principle 1: the rider still sees exactly the same
vehicles and tiers — only the moment of parsing moves):

- Live still turns on at once on a restored `#live` load, and its feed still starts
  at once. Only `load()` (routes/stops/platforms/directory) and `loadNow()`
  (departures) are deferred, via a new `afterFirstRender()` gate in `toggle()`:
  if the map has not drawn yet (`window.sheetsReady` false), the work waits for
  `sheetsready`, then `requestIdleCallback` with a 300 ms bound (double-rAF on
  browsers without it; a 4 s fallback if the map never drew). A tap after the map
  has drawn starts at once, as before. Turning Live off before the first render
  abandons the deferred work.
- `loadNow()` now starts when `load()` resolves, not beside it: started together,
  the 257 departures parses queue ahead of the single routes parse the vehicles
  wait on (measured: vehicles visible at 9.8 s that way; sequenced, see below).
- With Live off nothing changes: the deferred code runs only inside the Live-on
  branch, and Network mode never loads the Live module.

Also: `test/live-deferred-load.test.mjs` (new) and `qa/perf/return-live.mjs` (new,
the measurement below, re-runnable).

## Tests

`test/live-deferred-load.test.mjs` drives the real button path with browser
signals (window `sheetsready`, `requestIdleCallback`) and watches `fetch`:

1. Restored Live (on before first render) fetches no `routes.geojson` or
   departures file before `sheetsready`, nor after it until idle time runs; then
   loads both. **Fails on base** (fetched at once), passes with the fix.
2. Turning Live off before the first render abandons the deferred load.
   **Fails on base**, passes with the fix.
3. Live turned on after the first render loads at once (unchanged behaviour).

Run: `node --test test/live-deferred-load.test.mjs` — 3/3 pass.

Related suites (`live-now`, `live`, `live-alerts`, `live-map-alerts`, `live-parity`,
`live-route-state`, `go`, `go-view`, `go-heading`): all pass. Two pre-existing
failures on base `d1a869f`, identical with and without this change (verified by
stashing): `test/live-map-ui.test.mjs` (4 tests, reported heading 0 ≠ 90) and
`test/live-map.test.mjs` #12 (same accepted reports). Not touched here.

## Measurement (local, this branch vs main, same protocol)

`node qa/perf/return-live.mjs <url> 5` — per pair, a fresh Chromium context
(390×844, DSF 2, GPU flags from `qa/perf/browser-args.mjs`): a seed visit with
Live on (unthrottled, waits for vehicles, lingers 2.5 s so the service worker
saves its files), then a return visit to the same `#live` address throttled
(9 Mbit/s down, 150 ms RTT, 3 Mbit/s up, 4× CPU) in the same context.

Metrics: first frame **by pixels** (CDP screencast frames; map-centre clip;
fraction of pixels changed from the poster's baseline frame crossing 15% — the
poster's sketch animation alone moves only a few percent), `rtd:load` mark, map
idle (`sheetsIdleAt`), blocking-to-idle (long-task time over 50 ms between
`rtd:load` and idle, excess counted), vehicles first ready internally
(`sheetsLive.go.vehicles()`) and first **visible** (the `live-vehicles` source
holds drawn features), and when the routes/departures fetches started.

Server: `npm run dev` equivalent on port 8794 (wrangler pages dev over
`public/`), Live relay beside it. **Deviation:** assigned `LIVE_PORT=8795` was
already held on this Mac by the pre-existing status page, so the relay ran on
8796 (the site finds it through the wrangler registry either way). Absolute
times are local-dev numbers (wrangler dev inflates idle vs the CDN); the
before/after comparison is the same protocol on both sides.

Medians of 5 return visits (ms):

| Metric | main (`d1a869fa`) | this branch | Δ |
|---|---|---|---|
| First frame by pixels | 2548 | **1007** | **−1541 (−60%)** |
| `rtd:load` | 2468 | 924 | −1544 |
| Map idle | 13168 | 1410 | −11758 |
| Blocking-to-idle | 11758 | 299 | −11459 |
| Vehicles first drawn (visible) | 2480 | 2533 | **+53** |
| Vehicles internally ready | 1030 | 2533 | +1503 (see note) |
| Routes fetch starts | 427 | 1433 | after `rtd:load` (924) now |
| Departures fetch starts | 428 | 2431 | follows the routes now |

Gates from the brief: **first frame improves** (−1541 ms median) ✓; **vehicles
do not appear meaningfully later — +53 ms median** (before range 2427–2556 ms,
after 2473–2959 ms) ✓.

Note on internally-ready: before the fix the vehicles' data was ready at ~1.0 s
but could not be drawn until the map itself loaded and installed Live's layers
(~2.5 s — the blocked first frame). Visible time is what the rider sees, and it
is unchanged. Departures (tiers) start after the routes now; their total parse
work is unchanged and happens after the first frame and the vehicles instead of
before them.

## Visual checks (real data, pixels read)

- Measured return visit (after, pair 3): map drawn, Live on ("Live, just now"),
  vehicle capsules at their reported places (15L, FR, 44, 38, 43, 48…), alert
  marks restrained, idle lines faded by tier. Vehicles confirmed **by pixels**
  in the screenshot, not by counting rendered features.
- Unthrottled probe of the same build: vehicles drawn across downtown.
- Live off (plain address): Network mode, no Live view object, no
  routes/departures/live.js requests at all, plain map — unchanged.

(Captures were read during the run from `qa/.scratch/return-live/`, uncommitted.)

## Servers

Started for this job only, recorded by PID in `qa/.scratch/return-live/`
(site wrapper and Live-relay wrapper), and stopped by those exact PIDs at the
end. Ports 8794 and 8796 verified free afterwards; 8795 (not started by this
job) was never touched.
