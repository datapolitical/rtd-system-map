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

---

# Confirm z12 blank (job 609 claim): artifact of stale local tiles, not the live map, not the renderer

Verdict in one line — **Fixes the silent-stale-tiles path that blanked z11.8–12.9 locally: `npm run dev` now recuts tiles that no longer match `drawingTileZooms` before serving (see below). The live site at HEAD draws transit at every tested zoom on the real GPU; the blank reproduced locally in both real GPU and headless SwiftShader, and vanished after recutting tiles.**

Evidence PNGs (390×844 viewport, deviceScaleFactor 2): `qa/z12-confirm/`
(`live-light-union-z12.5.png`, `before-/after-local-light-union-z12.5.png`,
`before-/after-local-dark-ninemile-z12.5.png`). I read these five PNGs myself:
live and after-local show the rail lines in colour (`Union Station` A/B/G/N/C/E/W
fan, R line at Nine Mile); before-local shows only ground, roads and `DENVER`.

## What was run

- Real renderer: Playwright Chromium, **headed**, `browserName: chromium`,
  WebGL probe `ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro)` — the Mac's GPU.
  Viewport 390×844, light + dark, Union Station (−105.001775, 39.754278),
  Nine Mile (−104.845327, 39.65785) and Downtown Boulder (−105.2765, 40.0170),
  zooms 11.8, 12.0, 12.5, 12.9, 13.1. Judged by pixels: share of saturated
  (max−min channel > 70) pixels in the map crop (y 14–82% of frame).
- Same matrix again headless with `--use-angle=swiftshader`
  (SwiftShader Vulkan software GL), and again locally after the tile recut.
- Direct-load network captures (fresh context per view, no zoom-jump churn):
  every `/tiles/sheet-*` response's status, content-type and first body bytes.
- Servers: local `npm run dev` on PORT=8788 and `npm run dev:live` on
  LIVE_PORT=8789 (exact PIDs recorded in the job log, stopped at the end);
  live site `https://map.chrisfnicholson.com/` (deploy manifest commit
  `673f0fe5…`, i.e. this branch's base HEAD).
- Job 609's branch `mac/gh-160-band12-14b`: `git fetch origin` reports
  "couldn't find remote ref" — its evidence was not present to fetch.

## Pixels (saturated share of map crop, %)

Live, real GPU — transit present at **every** zoom/place/theme:

| place | theme | 11.8 | 12.0 | 12.5 | 12.9 | 13.1 |
|---|---|---|---|---|---|---|
| Union | light | 7.48 | 7.94 | 8.79 | 8.95 | 9.72 |
| Union | dark | 6.57 | 7.22 | 8.11 | 8.28 | 9.02 |
| Nine Mile | light | 3.36 | 2.00 | 2.29 | 2.33 | 2.03 |
| Nine Mile | dark | 1.25 | 1.30 | 1.57 | 1.71 | 1.44 |
| Boulder | light | 1.97 | 1.49 | 1.58 | 1.45 | 1.28 |
| Boulder | dark | 1.36 | 1.23 | 1.20 | 1.30 | 1.14 |

Local server (HEAD code over the worktree's on-disk tiles), real GPU —
**0.00 at 11.8, 12.0, 12.5 and 12.9 in all six place/theme rows; present again
at 13.1** (e.g. Union light 9.85, matching live shape). After `node scripts/tiles.mjs`
local matches live (Union light z12.5: 0.00 → 9.03; Nine Mile dark z12.5: 0.00 → 1.60).

Headless SwiftShader is pixel-identical to the real GPU on this matrix
(no cell differs by ≥0.3 percentage points): live draws, stale-local blanks.
**The renderer is not the cause; the blank is whatever the tiles on disk are.**

## Network: no 404s — missing tiles come back as index HTML with status 200

Direct loads at z12.5, Union (light) — the page requests exactly:

```
200 /tiles/sheet-2/12/853/1553.pbf
200 /tiles/sheet-2/12/853/1554.pbf
```

- Live: body is protobuf (`…_geojsonTileLayer`). Transit draws.
- Local (stale tiles): same URLs return **200 with body `<!doctype html>`** —
  the SPA fallback serving `index.html` (wrangler locally; Cloudflare Pages
  does the same live for a genuinely absent tile, verified at
  `/tiles/sheet-2/12/0/0.pbf`). MapLibre cannot parse it, so the band is empty.
  No drawing tile returned an HTTP 404 in any direct load.

Same pattern at z11.8 (`/tiles/sheet-1.5/11/426/776.pbf`, `…/777.pbf` → HTML
locally, protobuf live) and z12.5 Nine Mile dark
(`/tiles/sheet-2/12/854/1555.pbf`, `855/1555`, `854/1556`, `855/1556` → HTML locally).

## Cause

HEAD's `drawingTileZooms` (`public/js/sheets/style.js:25`, #530/#532) advertises
a finer cut for wide drawings: sheet-0 to z9, sheet-1 to z10, sheet-1.5 to z11,
sheet-2 to z12. `scripts/tiles.mjs` cuts exactly that, and the live deploy
(rebuilt at deploy time from HEAD `673f0fe5`) serves those tiles — live is fine.

This worktree's `public/tiles/` is the copied Dec-12 mini build, cut **before**
#530 (maxzoom = floor(drawing zoom) − 1 everywhere): sheet-2 only z11, sheet-1.5
only z10, sheet-1 only z9, sheet-0 only z0–7. Serving HEAD code over it blanks
11.8–12.9 (and, by the same token, the other wide bands below 11.8). Job 609 ran
headless against such a local build, so its "12.0–12.9 NO transit" report is
exactly reproducible — on any renderer — from stale tiles, not from the map code
being deployed. `node scripts/publish-check.mjs` already named every missing zoom
(`sheet-2 needs tile zooms [11, 12], found [11]`, etc.) and now passes the tile
check after the recut in ~5 s (`Cut 7791 sheet tiles and unpacked 7733 ground`).
Recut counts: sheet-2 now z11 (42) + z12 (104); `public/` holds 16,155 files
actual, 16,121 estimated by `scripts/file-count.mjs` — under the 18,000 limit.
No network fact is hardcoded; zooms still derive from `DRAWINGS`/`drawingTileZooms`.

The gap that let this present as a P0: publish-check guards **deploys**, but
`npm run dev` (and every QA/server-of-your-own run) served the stale tiles
silently, with the SPA fallback hiding even the 404.

## Fix (this commit)

- `scripts/lib/tile-zooms.mjs`: `staleTiles(tileRoot, dataRoot)` — true only when
  `tileZoomProblems` is non-empty **and** every drawing GeoJSON is present in
  `public/data/` to cut from (a fresh checkout with no built data is not stale).
- `scripts/dev.mjs`: for the site server only, before spawning wrangler, recut
  via `scripts/tiles.mjs` when `staleTiles` is true, logging each problem;
  abort serving if the recut fails. Live-relay dev is unchanged.
- `test/tile-zooms-check.test.mjs`: three new tests — stale sheet-2-at-z11-only
  with data on hand is flagged; matching tiles are not; missing data is not
  flagged; and `dev.mjs` checks before wrangler starts. Without the fix the file
  fails at import (`does not provide an export named 'staleTiles'`).

Verification: `node --test test/tile-zooms-check.test.mjs test/ports.test.mjs`
(12 pass); full `npm test` (**1535 tests, 1532 pass, 0 fail, 3 skipped**);
end-to-end: deleted `sheet-2/12` + `sheet-1.5/11`, restarted `npm run dev`,
log shows both problems, `Cut 7791 sheet tiles…`, folders restored, then served.

Checks correction for job 609's finding: treat a blank band on a **local** server
as a tiles-vs-style mismatch until publish-check's tile-zoom list is clean —
check the response *body* (SPA fallback returns 200 HTML), not just status, and
not the renderer. Headless vs GPU made no difference here (SwiftShader ≡ M2 Pro).

---

# Issue #569 — "Selected A Line can sit off-screen at 13.0/13.5": does NOT reproduce with real taps

Verdict in one line — **with real touchscreen taps on the Mac's real GPU, the
selected A Line is visible above its card in every tested starting view, light
and dark; no code change is made.** Job 609's report came from a hash selection
that never registered as a tap; the hash path itself also shows the line (below).

## Method (truth first, by pixels)

- Playwright Chromium, **headed**, `browserName: chromium`, WebGL probe
  `ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro)` — the real GPU (the first
  headless run reported SwiftShader and was discarded).
- `/` page, 390x844, touch enabled, light + dark. Selection was **only** by
  `page.touchscreen.tap(x, y)` at the projected screen point of a point on the
  A Line centreline (`public/data/routes.geojson`, slot 0). The URL hash carried
  centre/zoom only — never a pick.
- Starting views: just out of Union Station at z13, Denver Airport at z13,
  mid-corridor at z13.5, and a zoom trip (real `#out`/`#in` taps: z13 -> 11.5 ->
  13.5) then tap. Two extra edge taps: the line placed low (y=700, under where
  the card lands) and high (y=120, under the mode pill).
- Script: `qa/issue569/repro.mjs`.

## Pixels (read by me; `qa/issue569/`)

All 12 taps registered `sheetsPick = {mode:"rail", route:"A"}` and the card
"A Line / Union Station – Denver Airport · Every 15 min". In every after-tap
PNG the bright selected A Line (other lines faded) is on screen above the card:

- `after-union-z13-{light,dark}.png` — line crosses the frame through 38th/Blake.
- `after-den-z13-{light,dark}.png` — line runs into Denver Airport station.
- `after-mid-z13.5-{light,dark}.png` — line bends through 40th/Airport area.
- `after-zoomtrip-{light,dark}.png` — same line, after the z11.5 trip.
- `after-lowtap-z13-light.png` (before: `before-lowtap-z13-light.png`) — tap at
  y=700 moved to y~626, just above the card top (645): `keepVisible`
  (`public/js/sheets/main.js:562`, `clearPoint` in `public/js/sheets/view.js`)
  pans the tapped place clear of the card, as designed.
- High tap (y=120): line visible across the top; nearest clear point is a 12px
  sideways shift — the badge sits partly under the mode pill, but the line
  itself is on screen. Not "off-screen with only its card visible".

Diagnostics agree with the pixels: after each tap the tapped point projects
above the card top (max y 626 vs card top 645) at unchanged zoom.

## The hash path (609's method), for completeness

`qa/issue569/hashprobe.mjs` opened `#13.5/39.7536/-105.0007/rail/A`,
`#13/39.7536/-105.0007/rail/A`, `#13/39.74/-104.99/rail/A` and
`#13.5/39.7565/-104.7945/rail/A`, light + dark (8 shots; one committed:
`hash-unionpoint-z13.5-light.png`). Every one registered the pick, showed the
"A Line" card, and drew the selected blue line on screen above the card. So
609's "off-screen at 13.0/13.5" reproduces on neither the tap path nor these
hash views on this build (`e5df443c`); its "hash selection never registered"
note is consistent with a selection that never happened on their run.

## Servers

Site: `npm run dev` on PORT=8794 (wrapper PID recorded in the job scratch).
Live: `LIVE_PORT=8795` was already held by the pre-existing status page on this
Mac (never touched), so `npm run dev:live` ran on 8796 — irrelevant here, as
every capture is Network mode. Both wrappers, and only their exact descendant
PIDs, were stopped at the end of the job; nothing was killed by name or pattern.
