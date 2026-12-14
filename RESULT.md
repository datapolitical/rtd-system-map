# Issue #321 — Nine Mile list at zoom 12: fixed

The list `133, 135, 139, 483, AT` is now set at zoom 12 on S Parker Rd at
Nine Mile (and a like list on Colfax Ave at the Colfax station), truthfully,
with no other zoom-12 label lost or moved. Principle 4 (every label belongs
to one thing) is what the fix is built on; Principle 1 is kept by requiring
the glyph itself to carry every route named.

## What the issue and job 470 established (re-read first, not repeated)

- Chain (zoom 12, Parker Rd through-street): `35 83D` label mid at 32.1px,
  target run 111.8–142.7px (mid 127.2px, 31px ≈ 455m), subset run to 217.9px.
  Grown one-row placement mid is 164.9px, 133px from the west label —
  inside the 170px spacing, and the truthful window (glyph must include the
  AT piece, which ends at 142.7px) closes short of 202.1px.
- Job 470 rejected: spacing exemptions (mini branch +76 at z12), priority
  changes (grown-first +210/−209; homeless-first +145/−150 and a
  truth-failing ten-route label), stepwise subset growth (AT on none of
  its glyph; 7 glyph-truth mismatches). Its homeless+glyph+coverage
  candidate placed the list in data (+17/−0, plan/tests clean) but the page
  dropped it in the Nine Mile / Colfax station-name zones.

## What was tried here

1. **Homeless + coverage in the builder** (`labelRuns`, scripts/lib/sheets.mjs):
   after every spaced label is placed, a run no label sits on whose place is
   within `every` of a placed label may still be set grown — only where
   (a) its glyph stretch overlaps a piece carrying every route it names,
   (b) its glyph clears every placed label's glyph on that street by 4px,
   and (c) in `drawSheet`, its figures' band (beside's quarter-reach out)
   clears every station name's box. Such labels are tagged `homeless`.
2. **Page-side station-name zone rule** (public/js/sheets/style.js): tagged
   lists get their own layers (`bus-number-homeless-*`, `bus-stack-homeless-*`,
   literal `text-allow-overlap: true`), placed after the station names;
   the plain layers exclude tagged lists and are otherwise unchanged.
   (An expression-valued `text-allow-overlap` breaks MapLibre's placement
   worker in this build — verified, hence the layer split.)
   `public/js/evaluate.js` gains the `has` operator the tagged filters use.
3. **Shorter stacked rendering — tried, rejected on measurement**: forcing
   the homeless pass to two rows places 13 other stacks downtown but not
   the target (its glyph bends >2px off its chord, which stacked rows
   forbid), so stacked was not shipped.

## Measured label diffs (real RTD data on disk; no `build:data` needed)

Zoom 12, before → after (`drawSheet` at sheet 2, unpatched vs patched):
**662 → 677 labels (+15 / −0)**. The 15 gained, all tagged `homeless`:

`133, 135, 139, 483, AT` (Nine Mile) · `10, 15, 15L, 20, FF` (Colfax Ave) ·
`11, 21, 130` · `133, 169, 169L` · `19, 104L` · `204, 205, AB, BOLT` ·
`28, 43, 65` · `287, AL, LD1` · `287, LD1` · `30, 31, 36` · `323, 327` ·
`37, 42, 45, 121, AT` · `3L, 52, 83D, 83L` · `51, 53, 92, 100, FF, LD1` · `6, 40`

By pixels at zoom 12 (light, each gained label centred, read by me):
14 of the 15 draw. The exception is `37, 42, 45, 121, AT` at
40th/Airport (qa/.scratch/issue321/spot-37-AT.png): it is placed in the
data but the page does not set it — its glyph turns 87° (18.6px off its
chord; every drawn one is ≤64° / ≤11px). It draws nothing and harms
nothing; it is the one counted gain that is not visible.

All drawings (tagged `homeless` features in the rebuilt sheets):
zoom 8.75: 8, 10: 19, 11: 17, 12: 15, 13: 14, 14: 6, 15: 8, 16: 14.
Lettering plan (unpatched → patched): route lists 8573 → 8606 (+33 unique),
street names 3266 → 3263 (−3, at zoom 16 handover), total labels
12688 → 12718, placements 24920 → 24983, still 3 street names lost,
0 overlapping pairs. `node scripts/check-plan.mjs` exits 0.
Only zoom 12 was pixel-checked spot by spot (below); other zooms rest on
the plan check, not on screenshots — stated plainly.

## Captures (390×844, zoom 12, read by me; Nine Mile and Colfax)

Before (unpatched build): `qa/.scratch/issue321/before-ninemile-{light,dark}.png`,
`before-colfax-{light,dark}.png` — no target list; `35, 83D` west only.
After: `qa/.scratch/issue321/after-ninemile-{light,dark}.png` — the list
reads along Parker Rd above the Nine Mile name in both themes; figures
clear the name's ink (its west end touches the rail band's edge where
Parker meets the station, readable through the halo).
`after-colfax-{light,dark}.png` — `10, 15, 15L, 20, FF` along Colfax Ave
above the Colfax name, both themes. Spot checks for the other zoom-12
gains: `qa/.scratch/issue321/spot-*.png` and `spots-montage.png`.

## Tests

- New unit tests (test/sheets.test.mjs: homeless coverage placement and
  its glyph-missing-a-route rejection; tagged page layers) fail without
  the fix — verified by stashing scripts/lib/sheets.mjs +
  public/js/sheets/style.js: both homeless tests fail, pass with it.
  One existing layer count updated for the two new layer kinds;
  test/style-evaluate.test.mjs's missing-operator example moved from
  `has` (now implemented) to `frobnicate`.
- `node --test test/sheets.test.mjs`: 123 pass.
- `npm test`: **1515 pass, 7 fail**. The 7 (5 Live in live-map*.test.mjs,
  pages sketch + tile-zoom in pages.test.mjs) fail identically with the
  fix stashed on this checkout's rebuilt data — pre-existing here, not
  from this change (the pages pair compare the committed index/tiles
  against data rebuilt by current main in this job).

## Files changed

`scripts/lib/sheets.mjs` (homeless coverage pass, station-name clear,
tag), `public/js/sheets/style.js` (tagged layers), `public/js/evaluate.js`
(`has`), `test/sheets.test.mjs`, `test/style-evaluate.test.mjs`,
`DESIGN.md` + `docs/decision-log.md` (the rule, Principles 1/4 over 5).
Built data/tiles are not committed (CLAUDE.md Rule 2); rebuild with
`npm run build:sheets` before deploying, as usual.

---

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
