# Load speed of the live site, 2026-12-14

Measurement only — no code changed. Raw numbers: `raw.json` (full waterfalls,
marks, long tasks for all 30 runs). Harness: `measure.mjs` in this folder.
Captures inspected by eye (`qa/.scratch/loadspeed-1214/screenshots/`, 30 PNGs;
`light-first-rep1`, `light-return-rep1`, `dark-second-rep1` read directly):
each shows the fully drawn opening map — rail corridors, stations, labels,
basemap, normal controls, nothing dominating the screen. The marks below
therefore correspond to a real drawn sheet, not an empty canvas.

## What was measured

- Site: https://map.chrisfnicholson.com/ — build recorded from the page's own
  `/deploy-manifest.json` at the same origin: commit
  `527bbfac32f06d32901c3938dd51015afa93346c` (dirty, built
  2026-12-14T04:25:16Z, deployed 2026-12-14T04:39:21Z). Re-fetched after the
  runs at 06:31Z: unchanged.
- Profile: 390×844, Chromium, `isMobile`, deviceScaleFactor 2, CPU throttled
  4×, "Fast 4G" network throttling (DevTools/Lighthouse preset: 1.6 Mbps down,
  750 Kbps up, 150 ms RTT). Headless on a Mac runner with the real GPU
  (`--use-angle=metal`; renderer reported as ANGLE/Metal), matching
  `qa/perf/browser-args.mjs`. Light and dark via `colorScheme`.
- Cases, 5 runs each, per theme:
  - **First visit** — fresh browser context, empty cache (the context is the
    cache), service workers allowed. The page registers the worker mid-load
    exactly as a real first visit does.
  - **Return visit** — second page in the same context, after waiting for map
    idle and polling until the worker's page cache held `/` (30–34 saved
    files), so it is answered through the service worker.
  - **Second return** — third page in the same context.
- Times are the page's own Performance entries, the same marks
  `js/loadlog.js` records: first byte = navigation `responseStart`, first
  paint = `first-contentful-paint` (the poster's sketch), sheet drawn /
  map ready = `rtd:load` (the `sheetsready` moment; an init-script stamp of
  the same event agreed). `rtd:main` = main module running, `rtd:map-made` =
  MapLibre map created, `rtd:idle` = map idle. Request waterfall and bytes
  are CDP `Network` events aligned to the first request, cut at map-ready.
  TBT = long tasks over 50 ms between first paint and ready.

One oddity, reported as measured: first-visit TTFB medians (68–75 ms) are
below the throttled 150 ms RTT. The live origin advertises HTTP/3
(`alt-svc: h3`) behind Cloudflare; whatever the mechanism, `responseStart`
is what the page reports and it is not a bottleneck either way.

## Results (median, with min–max spread over the 5 runs)

### Times, ms

| Case | First byte (TTFB) | First paint | `rtd:main` | `rtd:map-made` | First sheet drawn = map ready | Map idle |
|---|---|---|---|---|---|---|
| First, light | 75 (69–164) | 476 (444–688) | 4,537 (4,500–4,708) | 4,908 (4,774–4,983) | **5,854 (5,674–5,884)** | 5,987 (5,776–6,022) |
| First, dark | 68 (58–85) | 504 (448–572) | 4,543 (4,527–4,645) | 4,913 (4,843–5,048) | **5,877 (5,775–6,541)** | 5,949 (5,903–6,634) |
| Return, light | 3 (2–3) | 188 (144–252) | 245 (229–349) | 389 (378–520) | **1,286 (1,262–1,526)** | 1,396 (1,366–1,646) |
| Return, dark | 2 (1–11) | 196 (140–512) | 279 (171–628) | 458 (301–787) | **1,436 (1,084–1,964)** | 1,543 (1,160–2,140) |
| Second return, light | 2 (1–3) | 208 (128–228) | 301 (155–318) | 395 (266–504) | **1,227 (1,013–1,539)** | 1,341 (1,112–1,665) |
| Second return, dark | 2 (1–3) | 152 (140–260) | 200 (185–358) | 318 (304–512) | **1,127 (1,043–1,518)** | 1,187 (1,121–1,652) |

### Bytes and requests to map-ready (encoded, as transferred)

| Case | Total | Document | Script | Style | Tiles | Glyphs | Font | Data | Other | Requests |
|---|---|---|---|---|---|---|---|---|---|---|
| First (both themes) | 783 KB | 20 KB ×1 | 400 KB ×15 | 10 KB ×1 | 222 KB ×12 | 75 KB ×3 | 39 KB ×1 | 18–19 KB ×2 | ~0 KB ×2 | 37 |
| Return (both themes) | 0 KB | 0 ×1 | 0 ×15 | 0 ×1 | 0 ×12 | 0 ×3 | 0 ×1 | 0 ×2 | 0 ×1 | 36 |
| Second return | 0 KB | 0 ×1 | 0 ×15 | 0 ×1 | 0 ×12 | 0 ×3 | 0 ×1 | 0 ×2 | 0 ×1 | 36 |

Return and second-return requests all come from the service worker's cache
(byte counts zero, `fromServiceWorker` true); the one-request difference is
a Cloudflare beacon/RUM request present only on first visits, which finishes
after map-ready on returns and is excluded by the cutoff.

## Where the time goes (top contributors per case)

Stage split (medians): first visit is dominated by FCP→`rtd:main`
(~4.06 s of 5.85 s); return visits by `map-made`→sheet-drawn (~0.88–0.92 s of
~1.3 s). Evidence below is from the median runs' waterfalls in `raw.json`
(light-first rep3, light-return rep2 quoted; all runs in the JSON).

### First visit (ready ≈ 5.9 s)

1. **The MapLibre bundle finishes last and gates everything — 300 KB brotli.**
   Every module starts at ~0.24 s, but `/vendor/maplibre-gl.mjs` (299.6 KB
   transferred) ends at **4,489 ms**; `rtd:main` fires at 4,537 ms, ~50 ms
   later. The other 370 KB of scripts finish by 3.1 s. MapLibre alone is
   38% of all bytes to ready and 75% of script bytes (400 KB total).
2. **One slow pipe, everything queued behind everything.** 783 KB at
   1.6 Mbps is a 3.9 s transfer floor even with perfect parallelism — and it
   is not perfect: the 12 tiles (222 KB), 3 glyph files (75 KB) and the font
   (39 KB) all start at 0.36–0.38 s (the poster's "early" fetches) and stretch
   to 2.7–3.1 s, competing with the scripts. MapLibre's own transfer at a
   dedicated 1.6 Mbps would take 1.5 s; measured duration 4.25 s.
3. **Map creation to first sheet: ~0.95 s of main-thread work** (median
   `map-made`→`rtd:load` 926 ms light / 965 ms dark). Long tasks in that
   window include 231 ms, 145 ms, 87 ms, 79 ms, 72 ms; TBT median
   364 ms (light) / 409 ms (dark). Same compute pattern as the return cases.

Tiles are **not** a top contributor to opening ready time: all 12 finish by
3.1 s, well before the 5.85 s ready, thanks to the early fetch. That is a
pan/zoom-bytes story (PMTiles, #297), not a time-to-ready story.

### Return visit through the service worker (ready ≈ 1.29 s light / 1.44 s dark)

Zero network bytes; every request completes by ~50–100 ms (median run:
last tile at 103 ms). The remaining ~1.2 s is compute:

1. **`map-made` → first sheet drawn: ~0.88 s (light) / 0.91 s (dark) — about
   two-thirds of the whole load**, with all bytes already in hand. Long tasks
   fill the window (median run: 79, 87, 60, 112, 68, **186**, 65 ms);
   TBT median 322 ms (light) / 375 ms (dark).
2. **JS parse/execute before the map exists.** Bytes done by ~20 ms, but
   `rtd:main` lands at ~245–279 ms and `rtd:map-made` at ~389–458 ms — the
   1.1 MB MapLibre source parsing at 4× CPU slowdown.
3. **Long-task spread / variance.** No single dominant task; the cost is
   cumulative (7–9 long tasks per run). The worst run (dark rep3, ready
   1,964 ms) shows the same shape stretched: `rtd:main` 628 ms, a 277 ms
   task at 1,490 ms. Service-worker delivery itself is negligible
   (TTFB 1–3 ms, `workerStart` 0–3 ms).

### Second return visit (ready ≈ 1.23 s light / 1.13 s dark)

Same three contributors, same ordering; the `map-made`→sheet gap is
815–921 ms and long tasks/TBT are similar (260–333 ms median). It is
systematically ~60–310 ms faster than the first return: `rtd:main` and
`map-made` land earlier (dark medians 200/318 ms vs 279/458 ms) and the
shader-warm worker finishes sooner (`warmed` end ~0.2–0.46 s vs 0.28–0.83 s
on returns) — V8 code cache and GPU program cache warm within the context.
Not a new mechanism; do not read it as "returns keep getting faster."

### Coverage check against existing work

- **#297 (PMTiles)** covers tile delivery. Tiles do not gate time-to-ready
  in any case measured (early fetch + service-worker cache), so #297 is not
  the fix for the contributors above. Its value is elsewhere (pan/zoom
  bytes, other-times views).
- **PR #555 (Live deltas)** touches Live's feed path. Live modules load only
  after `sheetsready` (in the waterfalls, `/js/sheets/address.js` and
  `/js/live-phrases.js` finish at/after `map-made`; `live.js` is later
  still), so deltas cannot affect time-to-map-ready for the opening
  Network view. No contributor below is in Live's path, and no new issue
  duplicates #555.

## New issues drafted (not filed — measurement only)

### Issue A — first visit waits for maplibre-gl.mjs

**Title:** First visit: rtd:main waits ~4.5 s for maplibre-gl.mjs (300 KB brotli, last of 37 requests)

**Evidence:** `qa/loadspeed-1214/REPORT.md` + `raw.json` (live build
527bbfac, 390×844 Chromium, CPU 4×, Fast 4G 1.6 Mbps/150 ms). Median of 5
per theme: maplibre-gl.mjs transferred 299.6 KB (brotli) of 400 KB script /
783 KB total to ready; it started at ~239 ms and finished at 4,489 ms
(light rep3; same shape all 10 first-visit runs), and `rtd:main` fired
~50 ms after it landed (median 4,537/4,543 ms). The poster paints at
~0.5 s, so riders see the sketch for ~4 s before the module graph runs.

**Done when:** On the same profile (390×844, CPU 4×, Fast 4G), median
`rtd:main` over 5 first-visit runs per theme is ≤ 2.5 s on the live build,
with opening-view screenshots in light and dark matching the current map
(evidence committed to `qa/loadspeed-1214/`-style folder), and no feature
dropped or deferred past first use.

**Estimate:** 180 min of agent time

### Issue B — return visit spends ~0.9 s drawing the first sheet with all bytes cached

**Title:** Return visit: map-made → first sheet drawn is ~0.9 s of pure compute (0 KB network)

**Evidence:** `qa/loadspeed-1214/REPORT.md` + `raw.json`. Return visits
(median of 5/theme): all 36 requests complete by ~50–100 ms from the service
worker (0 KB transferred, TTFB 1–3 ms), yet median `map-made`→`rtd:load` is
876 ms (light) / 905 ms (dark) — ~65% of the 1,286/1,436 ms ready time.
Long tasks fill the window (e.g. light rep2: 79+87+60+112+68+186+65 ms);
TBT median 322/375 ms. Same gap appears on first visits (~0.93–0.97 s) and
second returns (0.82–0.92 s), so it is first-render work, not caching.

**Done when:** On the same profile, median `map-made`→`rtd:load` over 5
return-visit runs per theme is ≤ 450 ms, TBT to ready ≤ 150 ms, and
opening-view screenshots (light + dark) are pixel-equivalent to the current
drawing — no label, line or mark moved, dropped or hidden (DESIGN.md
Principle 1). Profiling evidence (what the gap's long tasks are) recorded
in the PR.

**Estimate:** 240 min of agent time

### Issue C — eager tile/glyph/font fetches share the pipe with the module graph on first visit

**Title:** First visit: early tiles (222 KB), glyphs (75 KB) and font (39 KB) start at 0.36 s and stretch script completion

**Evidence:** `qa/loadspeed-1214/raw.json` waterfalls (light rep3 quoted):
all 12 tiles start 362–377 ms and finish 1,416–3,143 ms; glyphs finish
2,681–2,801 ms; font 3,112 ms — while maplibre-gl.mjs (started 239 ms,
299.6 KB) does not finish until 4,489 ms (a dedicated 1.6 Mbps transfer
would take ~1.5 s). Total to ready is 783 KB ≈ 3.9 s at Fast 4G before any
RTT/parse cost. The poster's "early" tile fetch exists so tiles are ready
when MapLibre asks; the question is ordering, not the tiles themselves
(they finish before ready and PMTiles/#297 is a separate concern).

**Done when:** On the same profile, median `rtd:main` over 5 first-visit
runs per theme improves by ≥ 1 s vs the 4,537/4,543 ms baseline in
`qa/loadspeed-1214/REPORT.md`, while median map-ready does not regress and
opening screenshots (light + dark) still show the complete first sheet at
ready — i.e. nothing riders see is traded for speed (Principle 2 measured
against Principle 1).

**Estimate:** 120 min of agent time

## Notes and limits

- One runner, one network shape, headless Chromium with a real (Metal) GPU;
  CPU throttling is simulated (4×), network is CDP-emulated. Absolute numbers
  will differ on a real mid-range phone; the stage split (script-gated first
  visit, compute-bound return) is the finding.
- "Fast 4G" here is the strict preset (1.6 Mbps). DESIGN.md's Quality floor
  typical-4G is 9 Mbps/170 ms; at that rate the transfer floor above drops
  ~5.6× and the compute gap becomes the larger share.
- The shader-warm worker (`window.warmed`, 13 programs) completed in every
  run (first visits ~1.4–1.6 s wall, overlapping downloads) — it is not
  gating ready and no contributor is assigned to it.
