# Live site load speed: first visit and return visit on a throttled phone (#960)

Measurement only — no site code changed. Five cold first visits and five return
visits (a pair of visits in one fresh browser context, per run) in each theme
(light and dark), against the **live site** in Chromium on a throttled phone
profile.

- **Site:** the live deployment, resolved at run time from the repository's
  documented address (which answers with a 301 to the rider-facing domain; the
  address is deliberately not written here). Its `/deploy-manifest.json`
  reported commit `a35ef1e8e56e2e8c6db899d3c11bd4a4e506218b`, branch `main`,
  built 2026-12-19T16:38:51Z, deployed 2026-12-19T17:02:41Z — this worktree's
  base.
- **Machine:** GitHub Actions `ubuntu-24.04` runner, headless Chromium
  (Playwright), **software GL (SwiftShader)** — the runner has no phone or
  desktop GPU. GL renderer reported by the page:
  `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) ...))`.
  This is the important limit of the run: main-thread JS and tile work are
  counted on a 4× slower CPU, and every raster is done on the CPU, so absolute
  times here are much longer than the real-GPU Mac measurement of 2026-12-18
  (see "Since the last measurement"). The byte, request, cache and waterfall
  facts do not depend on the GPU.
- **Profile:** 390×844, `deviceScaleFactor` 2, mobile + touch, Chromium,
  **CPU 4×**, network **Fast 4G** (DevTools preset: 1.6 Mbps down, 750 Kbps up,
  150 ms RTT), applied with CDP before navigation. Light and dark via
  `colorScheme`.
- **First visit:** a fresh browser context (empty HTTP cache, no service
  worker yet), cold navigation. Service workers are allowed: the visit
  registers it after the first sheet draws, as a real first visit does.
- **Return visit:** a new page in the **same context** after the first visit
  settled (idle + saved copies confirmed in the worker's cache + 2.5 s). The
  service worker controls the navigation and serves saved copies first.
- **Marks:** the page's own Performance entries: `rtd:main` (main module
  running), `rtd:map-made` (MapLibre map created), **`rtd:load` = the opening
  sheet drawn** (poster revealed; the "full drawing" below), `rtd:idle` (the
  map settled). FCP is the poster's first paint (the poster is the document's
  own SVG). TTFB is `responseStart`.
- **First tap answers:** once `rtd:load` fires, a real touch tap at the map
  centre every 700 ms until the bottom sheet (`#card`, "Auraria West Campus /
  Rail station") appears; the page records the first visible frame in a rAF
  loop. "First tap answers" is that time from navigation start; "tap →
  answer" is the delay from the first handled tap.
- **Bytes and requests:** Performance Resource Timing of the page (nav-relative
  start/response/end, `transferSize`, `encodedBodySize`, `deliveryType`,
  `workerStart`), plus the document from Navigation Timing. Cutoffs: to
  `rtd:load`, to `rtd:idle`, and the whole visit. Bytes are network transfer
  bytes (`transferSize`); a cached or worker-served response counts as 0 bytes
  and 1 request.
- **Harness:** `qa/960-load/measure.mjs` (measure) and
  `qa/960-load/analyze.mjs` (tables), raw in `qa/960-load/raw.json`, summary in
  `qa/960-load/summary.json`, screenshots in `qa/.scratch/960-load/shots/` with
  the cited four copied to `qa/960-load/shots/`.

## Results (median, with min–max over the 5 runs)

### Times, ms

| Case | TTFB | FCP (poster) | `rtd:main` | `rtd:map-made` | **`rtd:load` (drawing)** | `rtd:idle` | **First tap answers** | Tap → answer |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| First visit, light | 103 (92–127) | 284 (276–296) | 2,123 (2,120–2,150) | 3,017 (2,993–3,042) | **7,845 (7,684–7,968)** | 8,352 (8,187–8,490) | **13,735 (12,971–14,431)** | 1,871 (1,198–2,307) |
| First visit, dark | 104 (81–175) | 284 (276–344) | 2,128 (2,115–2,191) | 3,036 (3,027–3,102) | **7,900 (7,467–7,937)** | 8,402 (7,992–8,461) | **12,884 (12,530–13,698)** | 1,509 (787–1,854) |
| Return visit, light | 5 (3–8) | 624 (208–700) | 681 (352–771) | 980 (582–1,015) | **4,983 (4,455–5,074)** | 5,483 (4,961–5,551) | **10,615 (9,842–11,033)** | 1,900 (782–2,393) |
| Return visit, dark | 4 (2–14) | 240 (208–272) | 425 (358–731) | 673 (598–983) | **4,778 (4,487–5,138)** | 5,290 (4,986–5,647) | **10,046 (9,441–11,145)** | 1,853 (785–1,958) |

Stage split (medians, ms):

| Case | FCP → `rtd:main` | `rtd:main` → map-made | map-made → `rtd:load` | `rtd:load` → idle | idle → first tap answers |
|---|---:|---:|---:|---:|---:|
| First visit, light | 1,844 | 896 | 4,831 | 508 | 5,383 |
| First visit, dark | 1,844 | 909 | 4,818 | 506 | 4,538 |
| Return visit, light | 71 | 244 | 4,012 | 500 | 5,401 |
| Return visit, dark | 185 | 248 | 4,059 | 501 | 5,060 |

Reading the split:

- **First visit:** the module graph gates `rtd:main` (FCP 284 → main 2,123 ms,
  1.84 s; 292.4 KB of modules had finished — `maplibre-gl.mjs` 240.1 KB,
  `first.js` 49.9 KB, `startup.js` 2.4 KB — 1.46 s at 200 KB/s plus TTFB and
  the module chain; the 153.4 KB worker script starts at 2,187 ms, just after
  `rtd:main`); then tiles, glyphs, the font, data and style (about 406 KB,
  ~2.0 s of transfer) plus CPU/GL rendering fill the 4.8 s from map-made to
  `rtd:load`.
- **Return visit:** the worker serves the page and every resource in a few
  milliseconds per request, so `rtd:main` lands at 681/425 ms; but
  map-made → `rtd:load` is still ~4.0 s with **0 network bytes**. That is the
  CPU work of decoding cached tiles, building the style and rasterising on
  SwiftShader at 4× CPU, not the network.
- **After the drawing is ready:** the page is not yet answering taps. The
  first tap answers 5.1–5.9 s after `rtd:load` (medians: first light 5,891 /
  dark 5,063 ms; return light 5,908 / dark 5,559 ms), with 10–13 long tasks
  (over 50 ms) summing 4.4–5.3 s in that window (see "Interactivity").
- FCP on the return visit is later than on the first in the light runs
  (spread 208–700 ms) even though the document's TTFB is 3–8 ms: the
  service-worker boot/cache read before the HTML arrives is not in
  `responseStart`; dark runs were 208–272 ms. There is no consistent theme
  effect in any other metric (light/dark differences are within the spreads).

### Bytes and requests

| Case | To `rtd:load` | To `rtd:idle` | Whole visit |
|---|---|---|---|
| First visit (light or dark) | **910.0 KB** (931,850 B) · **35 requests** (35–36) | 920.7 KB (942,789 B) · 37 requests (37–38) | 942.2–1,059.0 KB · 65–67 requests |
| Return visit (light or dark) | **0 B** network · **35 requests** (all served from the worker cache) | 0 B · 37 requests | **433–866 B** network (one or two 433 B `/deploy-manifest.json` checks; two in 8 of 10 runs) · 65–67 requests |

The first visit's whole-visit range is the tap card: after it opens the page
fetches `data/departures/index.json` and the route's departures (some runs had
finished those fetches by the time the visit was read, some not). To
`rdt:load` the total is stable at 910.0 KB across all 10 cold runs.

Group costs to `rtd:load`, cold visits (median per run, both themes):

| Group | Requests | Bytes | Window (ms) | Transfer at 200 KB/s |
|---|---:|---:|---:|---:|
| modules (MapLibre 240.1 KB + worker 153.4 KB + `first.js` 49.9 KB + 9 small = 477.2 KB) | 12 | 477.2 KB | 251–3,207 | 2.44 s |
| tiles (two PMTiles overview archives, 7 ranges each) | 14 | 289.2 KB | 3,030–5,906 | 1.48 s |
| glyphs (Overpass ExtraBold, SemiBold, Medium 0–255) | 3 | 44.9 KB | 2,038–2,743 | 0.23 s |
| font (`overpass-latin.woff2`) | 1 | 38.8 KB | 2,046–3,011 | 0.20 s |
| data (`sheets.json` 20.1 KB + `meta.json` 3.5 KB) | 2 | 23.5 KB | 2,126–2,906 | 0.12 s |
| style (`maplibre-gl.css`) | 1 | 9.7 KB | 2,040–2,561 | 0.05 s |
| document (`/`, 27,309 B transfer) | 1 | 26.7 KB | — | 0.14 s |
| RUM beacon (cross-origin, opaque sizes) | 1 | 0 KB shown | 707–903 | — |
| **Total to `rtd:load`** | **35** | **910.0 KB** | | |

### The 10 largest transfers to `rtd:load`, cold (median per request and per run)

| # | Transfer | Group | Median bytes | Median start–end (ms) | Per run |
|---:|---|---|---:|---:|---:|
| 1 | `/vendor/maplibre-gl.mjs` | modules | 240.1 KB | 251–2,014 | 1 |
| 2 | `/vendor/maplibre-gl-worker.mjs?v=6.19.0` | modules | 153.4 KB | 2,187 | 1 |
| 3 | `/js/sheets/first.js` | modules | 49.9 KB | 252–1,043 | 1 |
| 4 | `/vendor/overpass-latin.woff2` | font | 38.8 KB | 2,046–3,011 | 1 |
| 5 | `/tiles/sheet-1-overview-e7f24decb542.pmtiles` | tiles | 22.8 KB | 3,627–4,212 | 7 ranges, 202.5 KB |
| 6 | `/data/sheets.json` | data | 20.1 KB | 2,127–2,906 | 1 |
| 7 | `/vendor/glyphs/Overpass ExtraBold/0-255.pbf` | glyphs | 15.5 KB | 2,039–2,735 | 1 |
| 8 | `/vendor/glyphs/Overpass SemiBold/0-255.pbf` | glyphs | 14.8 KB | 2,039–2,727 | 1 |
| 9 | `/vendor/glyphs/Overpass Medium/0-255.pbf` | glyphs | 14.6 KB | 2,038–2,719 | 1 |
| 10 | `/tiles/ground-overview-8675ae169b66.pmtiles` | tiles | 12.7 KB | 3,632–4,017 | 7 ranges, 86.7 KB |

Next: `/js/lang.js` 10.7 KB, `/vendor/maplibre-gl.css` 9.7 KB,
`/js/loadlog.js` 7.2 KB, `/vendor/pmtiles.mjs` 5.8 KB.

Largest resources on the **return visit** (median body bytes; every one served
from the service worker cache, 0 network bytes): `maplibre-gl.mjs` 1,080 KB
body, `first.js` 143 KB, `style.js` 104 KB, `departures/index.json` 84 KB,
`maplibre-gl.css` 70 KB, `sheets.json` 56 KB, `departures/111.json` 47 KB,
`departures/86.json` 45 KB, glyph ExtraBold 40 KB, `overpass-latin.woff2`
39 KB. The body sizes are the uncompressed cached copies, not transfer.

### What blocks first paint

**Nothing.** The poster is the document's own SVG: TTFB 103 ms, FCP 284 ms
cold (and the return visit paints it from the worker-served HTML). No
stylesheet or script is render-blocking (the MapLibre stylesheet is loaded
disabled and enabled after the map is made). In flight at FCP on all 10 cold
runs: `/vendor/maplibre-gl.mjs` (240.1 KB) and `/js/sheets/first.js`
(49.9 KB), both started before FCP; `maplibre-gl.css` was also in flight in
1 of 10 runs. They do not hold the poster back; they are what the map waits
on.

### Interactivity: why the first tap answers 5.1–5.9 s after the drawing

`rtd:load` reveals the opening sheet at 7.8 s (first) / 5.0 s (return), but the
first tap does not answer until 13.7 s / 10.6 s (light; dark 12.9 s / 10.0 s).
Between `rtd:load` and the answer there are 10–13 long tasks over 50 ms
summing 4.4–5.3 s (first light 5,252 ms, spread 4,988–5,842; first dark
4,435 ms, 4,223–5,137; return light 5,286 ms, 4,250–5,326; return dark
5,016 ms, 4,139–5,377), the largest single one 1,486–1,529 ms across the four
cases.

A one-pair probe recording Long Animation Frames attributes the largest task
on both visits to **`first.js` function `au`** — `addOtherSheets()` in
`public/js/sheets/main.js`, called two animation frames after `rtd:load` —
which started 0.86 s (cold) / 0.80 s (return) after `rtd:load` and ran for
1,264 ms cold (1,207 ms in `au` itself) and 1,433 ms return (1,374 ms in
`au`); the next large MapLibre frame was 332 ms cold / 326 ms return. `au`
builds the layers of every drawing (`Ua(Ue()).layers`), attaches them to the
map (`attachLayers`), calls `_update(true)` and schedules glyphs — i.e. the
post-ready install of the other sheets, and it runs right after the first
sheet draws, before the tap's own handler (`loadPick`/`loadSay`, then the
route card) can run. The rest of the window is further MapLibre frames and
worker messages (`FrameRequestCallback` / `Worker.onmessage`) and the tap
card's small modules (`pick.js`, `say.js`, `panel/route.js`, `style.js`,
`often.js`, `frequency.js`, `route-ends.js`, ~50 KB in total).

## Top 3 costs, ranked by time saved if fixed

Ranked by the measured time that disappears if the cost is removed at Fast
4G (200 KB/s) and 4× CPU. Issue text for each is below the table (the job
cannot write to GitHub).

| Rank | Cost | Measured cost | Time saved if fixed | Issue |
|---:|---|---|---:|---|
| 1 | **Map library at startup**: `maplibre-gl.mjs` 240.1 KB + `maplibre-gl-worker.mjs` 153.4 KB (393.5 KB, 43% of the 910 KB to the drawing) | `rtd:main` at 2,123 ms; FCP→main 1,844 ms | **up to 1.97 s** (worker alone 0.77 s) | 1 |
| 2 | **Opening-view tiles**: 14 PMTiles range requests, 289.2 KB (sheet-1 archive 7 ranges = 202.5 KB, median 22.8 KB each; ground archive 7 ranges = 86.7 KB, median 12.7 KB each) | 32% of bytes to the drawing; map-made→load 4.83 s, of which ~2.0 s is the tiles+glyphs+font+data transfer | **up to 1.48 s** | 2 |
| 3 | **Post-ready layer install (`au` in `first.js`)**: builds and attaches every drawing's layers in one main-thread task right after the first sheet draws | 1.26 s cold / 1.43 s return LoAF; largest long task after load 1,486–1,529 ms; first tap answers 5.1–5.9 s after `rtd:load` | **~1.4 s** directly (more if the whole post-ready block leaves the tap path) | 3 |

Just outside the three: glyphs + font, 83.7 KB = 0.42 s at Fast 4G (44.9 KB
of three Overpass glyph ranges + 38.8 KB variable font).

### Issue 1 — Load speed: cut the 394 KB MapLibre startup payload

- **Problem:** the opening sheet cannot be made until MapLibre loads: 240.1 KB
  `maplibre-gl.mjs` + a separate 153.4 KB `maplibre-gl-worker.mjs?v=6.19.0` =
  393.5 KB, 43% of the 910 KB a cold first visit transfers to the drawing
  (`rtd:load`). `rtd:main` lands at 2,123 ms on Fast 4G (4× CPU), and the
  library's own transfer alone accounts for ~1.97 s at 200 KB/s (#960).
  On the 2026-12-18 real-GPU Mac run the same module graph was the gate too
  (`rtd:main` 2,041 ms).
- **Ask:** build MapLibre with only what the map uses (and check whether the
  153 KB worker script needs to be a separate top-level fetch or can be
  inlined/cached/preloaded by the module that starts it). A trimmed build
  saves a fraction of 393.5 KB; removing the separate worker fetch alone
  saves 0.77 s.
- **Done when:** a measured cold first visit on the live site, same profile
  (#960 harness, `qa/960-load/measure.mjs`), transfers less than 330 KB of
  MapLibre at startup (or `rtd:main` under 1.6 s) with the map drawn and all
  existing checks passing.
- **Estimate:** 60 min of agent time. Milestone: Next (load speed).

### Issue 2 — Load speed: cut the 14 opening-view tile range requests (289 KB)

- **Problem:** to draw the opening sheet a cold visit makes 14 PMTiles range
  requests totalling 289.2 KB: `/tiles/sheet-1-overview-….pmtiles` 7 ranges
  (202.5 KB, median 22.8 KB each) and `/tiles/ground-overview-….pmtiles` 7
  ranges (86.7 KB, median 12.7 KB each). That is 32% of the 910 KB to
  `rtd:load`, ~1.48 s at Fast 4G, and the map-made → `rtd:load` stage is
  4.83 s (about 2.0 s of it network for tiles+glyphs+font+data) (#960). The
  opening tiles are stamped at build time (`data-early`, `data-ranges` in
  `public/index.html`).
- **Ask:** fetch fewer/smaller opening tiles: stamp fewer early tiles or a
  coarser first-look band, and/or raise the overview archive's detail so the
  opening view needs fewer ranges, without changing what the opening screen
  draws.
- **Done when:** a cold first visit on the live site transfers at most
  170 KB of opening tiles (the 2026-12-18 real-GPU run completed 8 requests /
  163.7 KB before `rtd:load`), with the opening sheet identical in a
  comparison capture in both themes.
- **Estimate:** 60 min of agent time. Milestone: Next (load speed).

### Issue 3 — Load speed: defer the post-ready layer install (`au`) that blocks the first tap

- **Problem:** after the opening sheet draws (`rtd:load`), `first.js` function
  `au` (`addOtherSheets()`) runs two animation frames later (~0.8–0.9 s here)
  and builds/attaches every drawing's layers at once: 1,264 ms cold (1,207 ms
  JS) and 1,433 ms on a warmed return visit (1,374 ms JS) in Long Animation
  Frame records, the largest long task after load (median max 1,486–1,529 ms
  across cases). A rider's first tap answers 5.1–5.9 s after `rtd:load`
  (first 13.7 s, return 10.6 s from navigation in light; 10–13 long tasks
  summing 4.4–5.3 s in that window) because the tap handler waits behind `au`
  and the other post-ready frames (#960).
- **Ask:** let the first tap through before installing the other drawings:
  defer/chunk `au` (build the layer list once and install sheets
  progressively after idle, or on first interaction), and start the tap's own
  `pick`/`say` modules ahead of it. Off the tap path, the work can still
  finish shortly after.
- **Done when:** on the same profile (cold and return), the first tap at the
  map centre answers within 1.5 s of `rtd:load` (from 5.1–5.9 s), with the map
  and all sheets drawn after.
- **Estimate:** 60 min of agent time. Milestone: Next (load speed).

## Since the last measurement

- **`docs/measurements.md` / DESIGN.md** last recorded load speed on
  **2026-11-05** (390 px phone, real-GPU Mac): line-end signs and rail on
  screen at 1.5 s and 1.7 s on typical 4G, settled at 2.4 s, rail at 5.5 s on
  slow 4G, opening view ~760 KB. `docs/measurements.md` carries the step 1
  line ("1.7 s to rail"); DESIGN.md "Speed" carries the rest. The new line is
  added under V2 step 1.
- **The last measurement artifact** is `qa/live-load-1218/REPORT.md`
  (2026-12-18, MacBook Pro M2 Pro, real Metal GPU, same 390×844 / 4× CPU /
  Fast 4G profile, first visit only, service workers blocked):
  `rtd:main` 2,041 / 2,033 ms (light/dark), `rtd:load` 4,424 / 4,419 ms,
  643 KB / 29–30 requests to ready, `rtd:load`→idle 75 ms. Today's cold visit
  moves the same marks to `rtd:main` 2,123 / 2,128 ms and `rtd:load`
  7,845 / 7,900 ms, 910 KB / 35 requests. (That report also ran typical 4G:
  `rtd:load` 2,174 / 2,181 ms.)
- **What changed:**
  - The live build moved from `ff890e2e` (2026-12-18) to `a35ef1e8`
    (2026-12-19); the load-path commits in between include #909 (start
    stamped opening tile ranges at `rtd:map-made`), #917 (warm only the
    opening drawing's sheet) and #938 (stage each drawing with its own view
    and warm only the next).
  - **Not like-for-like on time:** this run is software GL (SwiftShader), so
    the drawing stage and the post-load work are CPU-bound: map-made→`rtd:load`
    is 4.83 s cold and 4.01 s warm with 0 network bytes, against 1.52 s on the
    Mac's Metal GPU. The 3.4 s difference at `rtd:load` is mostly that.
  - **Bytes to `rtd:load` rose 643 KB → 910 KB (+267 KB).** Part is the
    measurement: the slower software render lets all 14 opening tile ranges
    finish before `rtd:load` (289 KB vs 8 requests / 164 KB cut off earlier on
    the Mac), and the 12-18 bytes were CDP `encodedDataLength` while today's
    are Resource Timing `transferSize` (both network transfer bytes, but they
    attribute across worker/HTTP requests differently). Today's 477.2 KB of
    modules in 12 requests includes a separate 153.4 KB
    `maplibre-gl-worker.mjs?v=6.19.0` that the 12-18 report's module row
    (335–344 KB ×13) did not list. Part may be the build (#909/#917/#938 warm
    or stage tiles differently). It should be re-measured on real-GPU hardware
    before calling it a regression; the stable, hardware-independent parts are
    the 240 KB library and the 14 tile ranges.
  - **New in this measurement:** the return visit (0 network bytes to the
    drawing, 0 B / 35 requests served from the service worker cache, 433–866 B
    for one or two manifest checks), and the first tap (answers 5.1–5.9 s
    after the drawing, dominated by the `au` layer install).
  - The 2026-11-05 note "the opening view downloads about 760 KB, which alone
    takes nearly 4 s at 1.6 Mbps" is consistent with today's 910 KB to the
    drawing and 4.55 s of transfer at 200 KB/s.

## Pictures (read from the pixels)

- `qa/960-load/shots/poster-light.png` — 600 ms into a cold Fast 4G visit:
  the poster's sketch (rail lines on the ground) with the "Loading…" pill,
  before the map draws. Confirms FCP is the poster.
- `qa/960-load/shots/ready-light.png` — at `rtd:load`: the opening sheet
  fully drawn and labelled (Union Station, lines A/B/C/E/G/N/T/W, towns),
  poster gone.
- `qa/960-load/shots/idle-dark.png` — settled map in dark.
- `qa/960-load/shots/first-tap-card-light.png` — the answer to the first tap:
  the bottom card "Auraria West Campus / Rail station / Loading departures…"
  over the drawn map. The card answers with the station name; its departures
  fill in after ("Loading departures…").

The other screenshots (20 idle shots and the per-theme poster/drawn/idle
evidence passes) are in `qa/.scratch/960-load/shots/`.

## Limits

- **Software GL on a CI runner, not a phone:** SwiftShader plus 4× CPU makes
  rendering and the post-load layer work several times slower than a
  real-GPU phone; the absolute times are not phone performance. Network and
  byte facts, cache behaviour and the ranking by bytes are transferable; the
  ranking's 1.97 s and 1.48 s are Fast-4G transfer times, the 1.43 s `au`
  task is a 4×-CPU JS time. Per `docs/evaluation.md`, emulation does not
  establish physical-phone speed.
- **The return-visit network bytes are the page's own:** the service worker
  also revalidates saved files in the background after a first visit (fetches
  with `cache: 'no-cache'`). Those worker fetches do not appear in the page's
  Resource Timing and are not in the 0 B / 433–866 B figures; if the return
  visit starts while revalidation is still running, the worker's CPU/network
  work can overlap it (the light return runs' FCP spread 208–700 ms is the
  visible sign).
- **Tap probing:** the first tap is sent the moment `rtd:load` fires and every
  700 ms after; a real rider may tap later or elsewhere (the centre lands on
  Auraria West Campus). The probe is a tap on the map centre every run, and
  the card's identity was the same in all 20 visits.
- **Theme:** both themes measured, 10 cold + 10 return visits total; the
  light/dark medians differ only within the spreads except the return FCP
  noted above.
- **The 10-largest table** uses median per-request bytes; the PMTiles
  archives are fetched in ranges, so their rows show the per-range size and
  the 7-range total.
- **Coming-soon redirect:** the documented address 301s to the rider domain
  (one hop, resolved once at run time); the measured visits go to the rider
  domain directly, so the 301's own RTT is not in the numbers.

## Reproduce

```sh
node qa/960-load/measure.mjs --pairs 5 --themes light,dark --evidence \
  --out qa/960-load/raw.json --shots qa/.scratch/960-load/shots
node qa/960-load/analyze.mjs qa/960-load/raw.json
```

`--url` overrides the site; otherwise `RTD_SITE_URL`, otherwise the
repository's documented live address (read at run time). No address is
written to any output.
