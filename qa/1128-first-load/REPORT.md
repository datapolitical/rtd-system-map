# #1128: what a first visit downloads and runs before ready

Inventory only: **no site code changed**. This job was given issue #1128's
title ("Load: what a first visit downloads and runs before ready (bytes by
type, unused JS, requests the first view does not need)") but `gh` is blocked
inside this job, so the issue body and its comments could not be read. The
work below answers the three things the title names, on the build in this
worktree; anything the body asks beyond them is unverified.

## The build measured

- This worktree at commit `53b3e11b7` (`main` at the time), served by
  `npm run dev` (wrangler pages dev, HTTP/1.1) on port 8790.
- `public/data`, `public/tiles`, `public/vendor` and `public/poster` are
  borrowed from the Mac's copy of mini's live build. The tracked
  `public/index.html` still carries the **last deploy's** `#poster` stamp,
  which names archives that are not on disk, so the dev server serves a copy
  with the stamp stripped and the page falls back to `archives.json`.
  `qa/1128-first-load/stamp-served.mjs` recomputes `data-ranges` and
  `data-archives` from this build's `archives.json` and writes them into the
  gitignored `.wrangler/serve/index.html`, so the reported runs take the same
  stamped path a live first visit takes. `raw-unstamped-typical.json` keeps
  one run of the fallback for comparison.
- Machine: MacBook Pro (Apple M2 Pro, 16 GB), headless Chromium 1.55.1 with
  the Metal GPU (`qa/perf/browser-args.mjs`). Up to four jobs share the Mac.

## Method

`qa/1128-first-load/measure.mjs`: 390x844, device scale 2, mobile + touch,
Chromium, CPU 4x, CDP network throttling; light and dark via `colorScheme`;
service workers blocked (a real first visit registers one only after ready,
`main.js`, so the before-ready set is the same).

- **typical 4G** = DESIGN.md's Speed floor: 9 Mbps down / 3 Mbps up / 170 ms.
- **fast 4G** = the strict profile of #587/#589: 1.6 Mbps / 750 Kbps / 150 ms.

"Ready" is the page's own `sheetsready`, i.e. the `rtd:load` mark: the
opening sheet is drawn. Requests are CDP `Network` events with
`encodedDataLength` cut at ready; bytes are *as transferred by this dev
server*. **Unused JS** is CDP `Profiler.startPreciseCoverage` (`callCount`,
`detailed`) taken at ready: V8 ranges are nested, so the innermost range wins
and a function never called inside a called one stays unused; the script
length is `Debugger.getScriptSource`. **What it runs** is a CPU profile from
navigation to ready plus the page's long-task entries. The shader warm-up's
`programs.json` fetch happens in a blob worker, which the page's CDP session
does not see; it is counted from the dev-server log and `window.warmed`.

## Results

### Time to ready (median of 2 for typical, 1 for fast 4G)

| case | TTFB | FCP | `rtd:main` | `rtd:map-made` | **ready** | idle | TBT |
|---|---|---|---|---|---|---|---|
| typical, light | 4 | 252 | 754 | 1,316 | **2,158** (2,158-2,247) | 2,214 | 126 |
| typical, dark | 4 | 272 | 760 | 1,324 | **2,148** (2,148-2,174) | 2,193 | 136 |
| fast 4G, light | 6 | 304 | 2,277 | 3,170 | **4,970** | 5,014 | 104 |
| fast 4G, dark | 5 | 268 | 2,267 | 3,169 | **4,971** | 5,015 | 111 |

Stage split (ms): typical light 502 / 562 / 842 / 56, dark 488 / 564 / 824 /
45 (FCP -> main -> map-made -> ready -> idle). Fast 4G light 1,973 / 893 /
1,800 / 44, dark 1,999 / 902 / 1,802 / 44. At typical 4G the last stage - drawing the opening sheet - is the
largest, and it is compute, not network.

### Bytes before ready: 776.5 KB in 21 requests

| group | requests | KB |
|---|---|---|
| document (`/`, inline boot scripts) | 1 | 28.7 |
| MapLibre (`maplibre-gl.mjs` 293.9 + `maplibre-gl.css` twice, 10.4 + 0.2) | 3 | 304.5 |
| app modules (`first.js` 59.8, `startup.js` 2.4, `loadlog.js` 7.3, `address.js` 2.4, `lang.js` 11.7, `times.js` 1.4, `live-phrases.js` 0.8) | 7 | 85.8 |
| glyphs (Overpass Medium/SemiBold/ExtraBold, `0-255.pbf`) | 3 | 42.8 |
| UI font (`overpass-latin.woff2`) | 1 | 38.8 |
| data (`meta.json` 3.5, `sheets.json` 16.8) | 2 | 20.3 |
| tiles (ground 2 runs 74.1, sheet-1 2 runs 181.6) | 4 | 255.7 |
| **total** | **21** | **776.5** |

Plus one request the page session cannot see: `programs.json` (217 KB on disk,
~7.3 KB compressed) fetched by the shader warm-up worker. A first visit
really downloads ~784 KB before ready.

The four tile requests are the opening view's own bytes: the stamp covers 12
tiles in 4 contiguous runs (6 ground, 6 sheet), and the warm-up reads each
run once (#1113). No tile was read twice.

### Unused JS at ready: 791 KB of 1,342 KB parsed (59%)

| script | source KB | used KB | unused KB | unused % | transfer KB | est. unused transfer KB |
|---|---|---|---|---|---|---|
| `/vendor/maplibre-gl.mjs` | 1,079.8 | 404.2 | 675.7 | 63% | 293.4 | 183.6 |
| `/js/sheets/first.js` | 171.7 | 96.5 | 75.2 | 44% | 59.4 | 26.0 |
| inline boot scripts in `/` | 23.5 | 8.9 | 14.6 | 62% | (in document) | - |
| `/js/loadlog.js` | 18.0 | 5.0 | 13.0 | 72% | 6.9 | 5.0 |
| `/js/lang.js` | 35.9 | 27.3 | 8.7 | 24% | 11.3 | 2.7 |
| `/js/sheets/address.js` | 5.1 | 3.3 | 1.8 | 36% | 2.1 | 0.7 |
| `/js/sheets/startup.js` | 4.8 | 3.3 | 1.5 | 31% | 2.1 | 0.6 |
| `/js/sheets/times.js` | 2.2 | 1.5 | 0.7 | 33% | 1.1 | 0.3 |
| `/js/live-phrases.js` | 0.6 | 0.5 | 0.1 | 20% | 0.4 | 0.1 |
| **total** | **1,341.8** | **550.5** | **791.3** | **59%** | | **~219** |

"Unused" means *not run before ready*: most of MapLibre's unused share runs
later on pan, zoom and tap, so it is not dead code. The estimate of unused
transfer assumes uniform compression inside a file.

### What it runs before ready

CPU self time (typical light run, ms): `maplibre-gl.mjs` 756, browser
`(program)` 317, `first.js` 93, garbage collector 64, the inline document
scripts 60, `loadlog.js` 3; idle 979. Long tasks over 50 ms: 52, 70, 85,
**155**, 69, 57 at 249, 346, 1,323, 1,409, 2,030, 2,194 ms - the 155 ms one is
map creation and the first sheet draw. TBT (FCP to ready) is 126-136 ms
typical, 104-111 fast 4G.

The shader warm-up worker compiles 20 GL programs in parallel
(`window.warmed`: "20 programs, 120-272"); it is deliberate work off the
main thread so the first draw does not block on program compilation.

### Requests the first view does not need

| request | KB | Evidence | What it costs |
|---|---|---|---|
| `/js/sheets/startup.js` | 2.4 | Statically imported by the inline boot module, but its exports (`showStartupFailure`, `webglSupported`) are used only in the `import('/js/sheets/first.js').catch` failure path; 1.5 of 4.8 KB never ran at ready (coverage) | One request and parse before `first.js` even starts |
| `/js/loadlog.js` | 7.3 | Imported in a `.then()` nothing awaits (`index.html`), and it only reads timings after ready and writes at idle; 13 of 18 KB never ran at ready | 7.3 KB + parse |
| `/js/lang.js` | 11.7 | Fetched at 1,004-1,200 ms by `loadlog.js`'s import; `lang` is used elsewhere, so deferring loadlog moves this fetch later rather than removing it | 11.7 KB on the first view |
| `/data/programs.json` (worker) | ~7.3 | Shader warm-up: builds 20 GL programs so the first draw does not block ~600 ms; not needed to draw | ~7.3 KB + GPU work |
| `/vendor/maplibre-gl.css` (second fetch) | 0.2 | The parser already fetched it at 10.4 KB; this is the re-fetch when `disabled` is cleared | Negligible |

Needed, and not on that list: the document, MapLibre, `first.js`, the CSS,
the three glyph fonts (the map asked for them while placing the opening
labels), the UI font (the chrome is visible at ready), `meta.json`,
`sheets.json`, `address.js`/`times.js` (the camera is read from the address),
`live-phrases.js` (0.8 KB, the Live button), and the four tile runs. When the
`#poster` stamp is missing, `archives.json` and a PMTiles header -> directory
chain appear too (31 requests in `raw-unstamped-typical.json`); with a
matching stamp they are gone.

Just after ready, a first visit also fetches `faults.js` (4.1 KB),
`locate.js` (6.4 KB), `deploy-manifest.json` (27.8 KB) and more tile ranges -
outside "before ready", listed only so the boundary is clear.

### Compared with the live site

`qa/1109-live-load/REPORT.md` measured the live build `26fd268b` at the same
phone profile: ready **2,382/2,376 ms** typical 4G, **4,706/4,704 ms** fast
4G, **743 KB in 31 requests**. This local run: 2,158/2,148 ms, 4,970/4,971 ms,
776.5 KB in 21 requests. The ready times are close (the local server has no
edge latency but this Mac is shared); the local byte total is ~33 KB higher
because the dev server serves gzip (MapLibre 293.9 KB) where the live edge
serves brotli (the same file is 245 KB precompressed). The request count is
lower mostly because the live build predates the merged opening-range reads
(#1113/#1116) and asked for 12 separate tile ranges where this build asks for 4
runs.

## Captures read

- `shots/typical-light-r1.png`, `shots/typical-dark-r1.png` - the opening
  sheet at ready, 390x844@2x: full network, station names, line letters,
  controls, Key and credit, in both themes; nothing dominating.
- `shots/fast4g-light-r1.png` - the same at fast 4G, pixel-identical in
  composition to the typical light capture (same file size).

## Where the weight is, for a decision

1. **MapLibre: 293.9 KB transferred, 676 KB of source not run before ready
   (63%).** The single largest item; cutting it is an architecture choice
   (a smaller renderer is not available), not a tweak.
2. **Opening tiles: 255.7 KB in 4 runs.** Already merged and exact-ranged;
   only fewer/smaller opening tiles would cut it.
3. **`first.js`: 59.8 KB, 75 KB source unused before ready (44%).** What is
   in it that the opening never runs could be moved to the dynamic chunks.
4. **Small deferrals:** `startup.js` (2.4 KB) into the failure path,
   `loadlog.js` + its `lang.js` fetch (19 KB) to `sheetsready`/idle. Both are
   one-line moves, but they are product changes, so this job did not make
   them.

## Limits

- One runner, headless Chromium, emulated CPU (4x) and network; this does not
  establish physical-phone performance (`docs/evaluation.md`).
- Up to four jobs share the Mac; typical runs are medians of 2 and fast 4G of
  1, so single runs move by tens of ms. The 155 ms long task and TBT are from
  one run each.
- The dev server is HTTP/1.1 and serves gzip for the big modules; the live
  edge is HTTP/2 + brotli. Bytes by type and request mix transfer, absolute
  totals do not.
- Coverage instrumentation itself costs time (ready ~2,400 ms vs ~2,150 ms),
  so coverage runs are not used for timing.
- `public/index.html` in this worktree carries another build's stamp; the
  runs use a re-stamped serving copy (`stamp-served.mjs`) and the fallback is
  kept in `raw-unstamped-typical.json`.

## Files

- `measure.mjs` - the harness (requests, coverage, CPU profile, long tasks,
  captures).
- `analyze.mjs` - the tables above from the raw JSON.
- `stamp-served.mjs` - re-stamps the gitignored serving copy so the runs match
  a live first visit.
- `raw-stamped-typical.json`, `raw-stamped-fast4g.json`,
  `raw-stamped-coverage.json` - every run; `raw-unstamped-typical.json` - the
  `archives.json` fallback.
- `summary.md` - the generated tables.
- `shots/` - the three captures read above.
