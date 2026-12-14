# Issue #588: return-visit compute profile, current main

Measured 2026-12-14 on `main` at `a32460729a9ec0e7a1151ee33bfb7616baf8a0f5` in worktree
`jobs/845`. This is measurement and proposals only: no production code changed.

The issue's "Done when" text could not be read here (`gh` has no `GH_TOKEN`), so the
target below is the one recorded by the earlier #588 work in
`qa/588-load/PROFILE.md`: `rtd:map-made` to `rtd:load` <= 450 ms, TBT in that window
<= 150 ms, on a return visit with the service worker and caches warm.

## Method

- Chromium via Playwright, 390x844, device scale 2, mobile and touch, light and dark.
- CDP CPU throttling 4x; software WebGL (`ANGLE ... SwiftShader`). No network throttle.
- Fresh browser context per run. The first visit installs the service worker, fetches
  the opening tiles and is left for 3.5 s. The second visit in the same context is the
  measured return visit.
- 5 return visits per theme; all numbers below are medians unless marked otherwise.
- CDP CPU profile at 500 us, plus `performance.mark`s, Long Tasks and LoAF,
  WebGL compile/link counts, and wrappers on `Style._load`, `Style._createLayers`,
  `Map._render` and `Style._updatePlacement`.
- Source attribution uses `@jridgewell/trace-mapping` against
  `node_modules/maplibre-gl/dist/maplibre-gl.mjs.map`; `style.js` and `main.js` are
  read directly.
- One extra light-theme Chrome trace was taken to attribute module/compile work and
  worker time. It is a diagnostic run, not a median. Raw trace is not committed;
  `qa/588-profile/trace-summary.json` has the phase bounds and top events/functions.
- The local ignored build data was recut and restamped so it matched the current
  `sheets.json` fingerprint. Tracked generated files under `public/` were restored
  before this commit. Measurements are of the current code at `a324607`, with data
  from 2026-12-12 (`drawing` `23b58f9...`).

## Phase split

| Phase | Light median | Dark median | What it contains |
|---|---:|---:|---|
| Module eval | 530 ms | 597 ms | document parse, head script, module fetch/eval, map module compile |
| Data / camera / map | 124 ms | 132 ms | sheets data, camera, `mapStyle()`, style object build |
| Style build (`Style._load` -> `_createLayers` done) | 120 ms | 120 ms | MapLibre layer creation and expression compilation |
| First sheet draw (`_createLayers` done -> `rtd:load`) | 774 ms | 772 ms | tile delivery, worker parse/buckets, renders and label placement |
| Idle / settle (`rtd:load` -> `rtd:idle`) | 17 ms | 15 ms | first idle after the opening sheet |
| `rtd:load` | 1576 ms | 1649 ms | full return visit |
| **`rtd:map-made` -> `rtd:load` (issue window)** | **922 ms** | **923 ms** | the issue's measured window |
| `_createLayers` | 77 ms | 86 ms | inside style build |
| Render total, 8 renders | 222 ms | 211 ms | inside first sheet draw |
| `_updatePlacement`, 11 calls | 84 ms | 83 ms | inside first sheet draw |
| TBT, window | 0 ms | 0 ms | Long Tasks starting in the window; see limit below |
| TBT, total to load | 478 ms | 485 ms | includes tasks that start before the window |

The window figure is the same ~0.9 s the issue reports. The target is not met.

The TBT-window 0 needs a caveat: Long Tasks that begin before `rtd:map-made` and run
into the window are excluded by the window filter and show in total TBT (478/485 ms).
The earlier #588 LoAF work found 160-350 ms of TBT in this window, so a 0 start-time
count is not evidence the TBT target is met.

## The three largest source-attributed compute costs

`(program)` is deliberately excluded from this ranking. It is native/software-GL,
V8 compile/eval, or otherwise has no JavaScript source frame; it cannot be named
`file:function`. It is reported separately below.

| Rank | Cost | Light / dark median | Main functions (ms/run across 10 runs) |
|---|---|---:|---|
| 1 | MapLibre style expression parsing / compilation | 45 / 43 ms | `parsing_context.mjs:34 _parse` 9, `parsing_context.mjs:30 parse` 5, `parsing_context.mjs:14 e` 5, `compound_expression.mjs:33 parse` 3, `parse_css_color.mjs:41 parseCssColor` 2, `index.mjs:240 findZoomCurve` 2 |
| 2 | Opening-tile gzip inflate in the page head | 42 / 43 ms | `infl /:603` 42; the stamped-range read at `/:553` adds 15 / 28 ms |
| 3 | Render / GL setup and first-sheet draw | 40 / 41 ms | `ui/map.ts:4337 _setupPainter` 9, `webgl/context.ts:79 fM` 6, `ui/map.ts:4540 _render` 6, `render/painter.ts:239 render` 5, `ui/map.ts:773 PR` 4 |

These are the largest code-attributable costs. The first-sheet draw is larger as a
whole (774 ms), but its dominant share is the native `(program)` draw/commit below.

### 1. Style expression parsing: 44 ms/run

All 44 ms is in `style build`, before the first sheet tile is drawn. The cost is
spread over MapLibre's expression parser for every layer property. The top frames
are `_parse` (9), `parse` (5), `e` (5) and `compound_expression.mjs parse` (3), with
smaller color and zoom-curve work.

Concrete change: add a per-page memo around MapLibre's `createExpression` keyed by
the exact serialized expression, so identical `byColor`, `badgeRim`, `stationInk`,
width and filter expressions are compiled once and reused across layers. If a
vendor patch is not wanted, pre-resolve the constant parts of those expressions in
`public/js/sheets/style.js` before handing the style to MapLibre, leaving only
data/zoom-dependent expressions to compile.

Expected saving: 20-30 ms of the 44 ms. Risk: low if the cache key includes every
constant/feature-state input; validate with `test/pages.test.mjs` and compare the
opening screenshot in both themes. If a key is too coarse, colors or widths can be
wrong (Principle 1), so keep the cache exact and per-style.

### 2. Opening-tile inflate in the head: 42 ms/run

The inline head script reads the stamped PMTiles byte ranges and calls `infl` at
`/:603` on the main thread, before the map module is evaluated. This is the largest
single page-owned function in module eval. The range read at `/:553` is another
15-28 ms.

Concrete change: move the inflate into a dedicated Worker using
`DecompressionStream('gzip')` (or `fflate` in the worker) and transfer the
decompressed `ArrayBuffer`s back to the page, keeping the same early range fetch.
A simpler alternative is to store the opening ground/sheet-1 tiles uncompressed in
the packed archive (`tileComp = 0`) so no inflate is needed at page start; the trade
is a larger archive and a larger first range.

Expected saving: 30-40 ms of 42 ms, plus less main-thread jitter in module eval. Risk:
this is the tile-loading path, so it must land after the packed-tile work is settled
and be verified with the early-fetch byte checks and an opening screenshot. Keep a
fallback to the current inflate if the Worker or decompression is unavailable.

### 3. Render / GL setup and first-sheet draw: 40 ms attributed, 222 ms measured, 477 ms native

The attributed frames only measure JavaScript around the draw. The real first-sheet
render cost is larger: 222 ms total in 8 renders, with a 477 ms `(program)` share on
the main thread. The one trace shows `browser.ts:25 paintStartTimestamp` (the RAF
wrapper around MapLibre's frame) at 199 ms and a 442 ms `Commit`. `gl` instrumentation
shows only 2 programs and 7 ms of link time, so program compilation is not the main
cost; draw calls, uploads and the software-GL commit are.

Concrete change: reduce what the opening frame draws. The initial style already
installs only the opening drawing and opening sheet, but it still includes park,
landmark grounds, water/rivers and road layers. Defer those nonessential opening
layers until after `rtd:load` and draw the line, station and label layers first. Keep
the existing rule that only one sheet's tiles load at this zoom, and do not retry
repaint coalescing (already rejected in the earlier #588 work).

Expected saving: 20-60 ms of JS and fewer native draw calls at 4x; the phone-GPU
effect is likely smaller, so verify the ranking on a real device before relying on
the absolute saving. Risk: temporary missing park/water/landmark context (Principle
1/2 visual completeness). Compare the opening frame and the post-load frame in both
themes; a missing label or line is not acceptable.

## The next costs, and what is not in the three

- **Label placement**: 23 ms source-attributed (26 ms dark), with 84/83 ms measured
  through `Style._updatePlacement`. Top frames: `symbol/placement.ts:1098
  updateBucketOpacities` 6, `:1047 updateLayerOpacities` 5, `:962
  markUsedOrientation` 4, `:485 placeSymbol` 3. If ranking by measured wall time
  rather than source frames, this is the third-largest first-sheet operation.
  A safe follow-up is to defer non-visible symbol layers until after load rather
  than rework the collision algorithm; label readability is the risk.
- **Style/worker serialization**: 18 ms/run (`web_worker_transfer.ts:142 serialize`
  9, `:218 deserialize` 5, `:109 isSerializeHandledByBuiltin` 2).
- **Sheet style construction**: 17 ms/run in `style.js` (`sheetStyle` 7,
  `layersFor` 3, `withLists` 2 in the first-sheet path).
- **Worker actor traffic**: 15 ms/run (`actor.ts:151 receive` 7, `:105` 5).
- **Style layer instantiation**: 14/16 ms/run in `style build`
  (`style_layer.ts:113` 5, `style.ts:504 _load` 2, properties setters).
- **Module eval**: 530/597 ms, but 399 ms of the light run is `(program)` with no
  file:function, plus `infl` 42 ms and range handling. The attributable head work is
  cost 2 above; the rest needs a different tool (compile/eval trace) or a smaller
  module, not a local optimization.

## Native/unattributed work

Across the full 10-run profile, `(program)` is 1167 ms/run, garbage collection
72 ms/run and idle 27 ms/run. Within the issue window, `(program)` is 477 ms/run
during first sheet draw and 399 ms/run in module eval. On this runner WebGL is
SwiftShader, so `Commit`/draw/compile are CPU work; a phone GPU will make some of
this cheaper and should be the check before spending risk on render changes.

One diagnostic trace also shows work **after** `rtd:load` that is outside the issue
window: `addOtherSheets` (`public/js/sheets/main.js:236`) takes 388 ms of main-thread
JavaScript and `map._update(true)` after idle. It builds every drawing's layers and
installs them. This is larger than any first-sheet function, but it happens after
the opening sheet is ready, so it does not change the 922 ms window. It deserves a
separate issue: build/install the neighbouring drawings in idle slices or reuse
prebuilt layer objects instead of rebuilding the whole style in one task.

## Evidence

- `light.json`, `dark.json`: full per-run results and phase/profile summaries.
- `traces/light-run{1..5}.json`, `traces/dark-run{1..5}.json`: compact per-run
  phase and top-function summaries.
- `trace-summary.json`: one light-trace phase attribution (`paintStartTimestamp`,
  `Commit`, worker parse, `addOtherSheets`).
- `profile.mjs`: the harness; `analyze.mjs`: aggregate rankings.

## Limits

- 4x CPU and SwiftShader amplify native work; these are not phone wall-clock
  numbers. Use the relative ranking and file attribution, then confirm any chosen
  change on the target phone.
- The issue body was not readable (`GH_TOKEN` absent), so the acceptance target is
  taken from the earlier #588 profile, not re-read from GitHub.
- Page errors/aborted PMTiles range requests were seen in the service-worker path,
  but every run reached `rtd:load` and the map drew; timings were stable. They are
  environmental noise for this profile, not a measured finding.
- No production code changed. The only committed files are this report and the
  measurements under `qa/588-profile/`.

## Verification

- `node --test test/no-tailnet-addresses.test.mjs`: 2 pass.
- `npm test`: 1717 pass, 1 fail. The failure is `test/pages.test.mjs:102`, the
  front-page sketch pin: the committed `public/index.html` was restored after the
  local data rebuild, so the sketch no longer matches the current data. Running
  `node scripts/sketch.mjs` and `node --test test/pages.test.mjs` gives 13 pass;
  `public/index.html` was restored again before committing. This is the same
  generated-build mismatch described under Method, not this profile harness.
