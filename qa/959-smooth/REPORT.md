# Measure Smooth: pan, pinch-zoom, fling and theme switch on the live map (#959)

Date: 2026-12-19. Issue: #959 (Smooth gate unmeasured after the 2026-12-19
design-review scorecard). This report measures the **live site** against
DESIGN.md "Smooth in use" (the interaction-check baseline) with the phone
profile and CPU slowed 4x.

## Result in brief

**All five measured gestures fail at least one measurable "Smooth in use"
budget on the live build measured here.** Theme switch blocks the main thread
with first-party code for 0.8–1.3 s at 4x; the pan, pinches and fling each run
first-party camera/settling work that takes 0.8–1.7 s of map-API CPU time
after motion stops (single calls 49–86 ms) and, for pan/fling, >50 ms of
first-party-initiated work per moving render. None of these numbers depends on
the missing GPU: they are JS/map-API execution timed in the page.

Absolute frame pacing (dropped frames, 60 fps) is **not judged** on this
runner because it has no GPU: Chromium uses SwiftShader software WebGL, and
even idle it only produces a frame every 433–766 ms. See "Limitations".

The three worst browser long tasks are all theme-switch clicks, named by
function below. Draft issue text for each failing gesture is in
[ISSUES-DRAFT.md](ISSUES-DRAFT.md) (not filed on GitHub: posting was out of
scope for this agent run).

## Site, build and environment

| | |
|---|---|
| Site | live site via `RTD_SITE_URL` (unset for this run; the script used the repository's documented default `https://rtd-system-map.pages.dev`) |
| Live deploy manifest | commit `a732fdbe32916ccce1ae8e591a9cca5c78eded9f`, branch `main`, `dirty: true`, built `2026-12-19T03:58:17.965Z`, deployed `2026-12-19T04:18:12.314Z` |
| Runner | headless Chromium via Playwright, no GPU: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)` |
| Phone profile | Playwright `iPhone 14` descriptor overridden to `390 x 844`, DPR 3, `isMobile`/`hasTouch`; Chromium process (not WebKit) |
| CPU | CDP `Emulation.setCPUThrottlingRate` 4x, applied before the idle baseline and gesture |
| Network | fresh browser context per run (empty cache, no service worker); Cloudflare RUM requests fulfilled locally with 204; no other interception |
| Runs | 5 gestures x 2 themes (light, dark) x 3 runs = 30 runs; 0 page errors; fault watcher loaded in every run |
| Script | `qa/959-smooth/measure.mjs`; raw numbers in `qa/959-smooth/raw.json` |
| Command | `node qa/959-smooth/measure.mjs --runs 3 --themes light,dark --resume --out qa/959-smooth/raw.json --shots qa/.scratch/959-shots` |

Places are derived at run time, not typed into the script:

- Downtown pan/fling/theme view: `39.7470, -104.9930`, z14 (the view
  `qa/perf/interaction.mjs` pans over).
- Pinch Union Station: `39.75339, -105.00056`, z10 -> z16.31
  (`scaleFactor: 64`), station coordinates read from
  `public/data/route-stops.geojson`.
- Pinch Alameda/Broadway: `39.711154, -104.98845`, z10 -> z16.31, coordinates
  read from the same file.

## What was measured

Per run, instrumentation starts before the page's own modules:

1. **Frame gaps** from a continuous `requestAnimationFrame` loop: median,
   p95, longest gap, and count of gaps over 50 ms in the gesture window
   (`t0` to motion/style idle).
2. **Long Tasks** (`PerformanceObserver` `longtask`) and **Long Animation
   Frames** (`long-animation-frame`), recording each script's file, function,
   invoker and duration. First-party "ours" follows the repository rule in
   `qa/perf/interaction.mjs`: first-party origin and not `/vendor/`, counted
   as an "ours" long task when its script time is at least 25 ms.
3. **First-party view-work attribution**: on every run, the script wraps the
   map API methods our page calls (`queryRenderedFeatures`, `getStyle`,
   `querySourceFeatures`, `project`, `setFilter`, `getFilter`,
   `setStyle`, `setPaintProperty`) and times every call, split by
   `map.isMoving()` at call entry and by before/after `moveend`. This exists
   because our callbacks are invoked inside MapLibre's frame/timer callbacks,
   so LoAF attributes their work to `/vendor/maplibre-gl.mjs
   FrameRequestCallback` (or omits it) rather than to our file.
4. **CPU profile** (CDP `Profiler`, 1 ms sampling, run 1 of each
   gesture/theme) to name the functions on the stack, both self time and
   inclusive "on stack" time by file/function.
5. **Verification**: centre/zoom/theme before and after, pointer/touch event
   counts, and page errors. Each run also takes an endpoint screenshot.

Gesture definitions: `pan-downtown` = 10 pointer moves over 340 px; `fling` =
7 pointer moves over 290 px then release; `pinch-union` / `pinch-alameda` =
CDP `Input.synthesizePinchGesture` from z10 with scale factor 64; `theme-switch`
= CDP mouse press/release on `#theme-toggle`, waiting for the `data-theme`
change, the map `idle` after the change, and `isStyleLoaded()`.

## Pass/fail per gesture against DESIGN.md "Smooth in use"

Targets quoted from `DESIGN.md` "Smooth in use":

- **A.** "Nothing we run is tied to the camera while it moves. ... Choosing
  what to draw from the view and redrawing after each pan is not allowed."
- **B.** "During a pan or zoom no task of ours runs over 50 ms (the browser's
  own 'long task'); once it stops, the settling work stays under one frame."
- **C.** "once the map is up, it never makes a rider wait (Principle 2)." The
  Smooth gate also fails on "a tap that doesn't answer at once."
- **D.** "Nothing we run ... Live and Go ... A Live or Go refresh ... under one
  frame (16 ms) ... buses keep moving while the map is panned" — not measured
  by these gestures (see Limitations).

| Gesture | Native frame timing on this runner | First-party measurable work at 4x | Verdict |
|---|---|---|---|
| **pan-downtown** (light + dark) | Unmeasured: software GL, median gap 400 ms vs idle 433–667 ms | Moving: 60.4–63.6 ms averaged per moving render for `faults.js counts` (1.57–1.74 s total over 25–28 moving renders; max single `queryRenderedFeatures` 69.3 ms). Post-move: 1.20–1.60 s total in `namesOffChrome`/`namesOffChromeFor`/`townsOnScreen` queries/filters; max single API call 79.3 ms. First-party LoAF "ours" long task entries: 0 (nested in vendor callbacks). | **FAIL** (B: >50 ms work per moving render and settling ≫ one frame) |
| **pinch-union** (z10 -> z16.31, light + dark) | Unmeasured: median gap 317 ms vs idle 700–767 ms | Moving: fault watcher runs on 5 moving renders, 286–339 ms total light / 194–286 ms dark, 48.1–67.7 ms average each, max single call 62.5 ms. Post-move: 1.25–1.67 s total; max single API call 64.9 ms. First-party LoAF long tasks: 0. | **FAIL** (B: settling and per-render calls over one frame; pinch-union 48–68 ms/render) |
| **pinch-alameda** (z10 -> z16.31, light + dark) | Unmeasured: median gap 300 ms vs idle 700–717 ms | Moving: fault watcher on 5–6 moving renders, 187–294 ms total, 37.3–58.9 ms average each (one run 58.9), max single call 51.5 ms. Post-move: 0.79–1.52 s total; max single API call 86.2 ms. First-party LoAF long tasks: 0. | **FAIL** (B: settling and max calls over one frame; single calls 51–86 ms) |
| **fling** (light + dark) | Unmeasured: median gap 400 ms vs idle 683 ms | Moving: fault watcher on 17–19 moving renders, 1.06–1.25 s total, 61.2–65.5 ms average each, max single call 60.3 ms. Post-move: 1.17–1.61 s total; max single API call 68.8 ms. First-party LoAF long tasks: 0. Inertia not exercised (glide 0; see Limitations). | **FAIL** (B: >50 ms per moving render and settling ≫ one frame) |
| **theme-switch** (light -> dark and dark -> light) | Unmeasured: median gap 483 ms vs idle 433–450 ms; click-to-style-idle 10.6–12.5 s mostly software GL | Main-thread click task: first-party event listener `/js/sheets/first.js BUTTON#theme-toggle.onclick` runs 835–904 ms (light -> dark) and 1266–1288 ms (dark -> light) of LoAF script time at 4x; direct `map.setStyle` call 820–1204 ms; `P.M.serialize` 837–952 ms on stack. The click creates 1 first-party LoAF entry per click (5 light / 6 dark long-task entries counting duplicate/overlapping entries). | **FAIL** (C: tap blocks first-party script for 0.8–1.3 s; rider waits) |

Notes on the verdicts:

- **Frame time pass/fail is not observable here.** Every gesture, including
  idle, is over 50 ms per frame on SwiftShader (0/30 runs had a usable
  baseline), so the table marks frame pacing "unmeasured" rather than pass or
  fail. The FAIL verdicts rest only on first-party CPU/API budgets, which are
  independent of software WebGL.
- **Why LoAF says "0 ours" for pan/pinch/fling.** During camera gestures the
  first-party work is invoked from inside MapLibre's own frame/event
  callbacks, so the Long Animation Frame entry names
  `/vendor/maplibre-gl.mjs FrameRequestCallback` as the script; `scriptMs.ours`
  is only 13–76 ms for the whole gesture. The direct `performance.now()`
  wrapper around the map API shows the first-party callers' work. This is the
  same blind spot noted in the repository's LoAF attribution: it catches
  top-level event-listener scripts (theme switch) but not callbacks our map
  listeners make synchronously from MapLibre callbacks.
- **Settling work.** `namesOffChrome` (`main.js:975`, minified `Mi`) and
  `namesOffChromeFor` (`main.js:935`, minified `yu`) run on `moveend` and
  `idle`; `townsOnScreen` (`main.js:888`, `Ti`) runs on `moveend` and `idle`;
  `streetsOnScreen` (`main.js:992`) runs on `idle`. Their `querySourceFeatures`
  / `queryRenderedFeatures` / `project` / `setFilter` calls are the bulk of
  the post-move time. In the run-1 CPU profile, inclusive "on stack" time per
  gesture at 4x was:
  - pan light: `Mi` 1330.5 ms, `yu` 1329.7 ms, `counts` 1514.6 ms,
    `E.queryRenderedFeatures` 983.7 ms; pan dark: `Mi` 1384.4 ms, `yu`
    1382.2 ms, `counts` 1688.3 ms;
  - pinch-union light: `Mi` 965.8 ms, `yu` 964.2 ms, `counts` 239.0 ms;
    pinch-alameda light: `Mi` 936.3 ms, `yu` 935.8 ms, `counts` 201.9 ms;
  - fling light: `Mi` 1409.2 ms, `yu` 1406.1 ms, `counts` 1199.7 ms; fling
    dark: `Mi` 1756.9 ms, `yu` 1755.8 ms, `counts` 1188.2 ms.
  These inclusive numbers include MapLibre's work inside our calls; our own
  self time is small (first-party self 78–114 ms per camera gesture, vendor
  self 3.5–6.3 s, native 8.7–13.6 s), which is why the direct wrapper timing is
  the useful attribution.
- **Fault watcher on every moving render.** `public/js/sheets/faults.js:100`
  (`counts`, line 109 `q` calls `queryRenderedFeatures`) is wired to
  `map.on('render')` and samples whenever `map.isMoving()`. DESIGN.md
  "Fault reports" explicitly asks it to watch renders while the camera moves,
  so its existence is intended; its measured cost on every moving render is
  what exceeds the Smooth budget. It calls `getStyle()` once and
  `queryRenderedFeatures` three times (base/rail/bus) per moving frame.
- **Theme switch.** `changeTheme` (`public/js/sheets/main.js:410`) calls
  `map.setStyle(mapStyle(next))` synchronously in the click handler. The
  click task's LoAF entry is the first-party script
  `/js/sheets/first.js BUTTON#theme-toggle.onclick`; the CPU profile names
  `fi` (changeTheme) 862.5 ms light / 1211.5 ms dark on stack and
  `P.M.serialize` 836.9 / 952.2 ms. Dark -> light is the slower direction.
  The click-to-`data-theme` time measured by an earlier standalone probe was
  ~2.2 s and `theme` -> `idle` ~4.0 s at 4x (total run window 10.6–12.5 s in
  this sweep, because SwiftShader's style rebuild has many >400 ms frames).

## Frame-time numbers (complete, with idle baseline)

Medians are medians of the three run medians; longest gap and `>50 ms` count
are across all three runs. "Idle gap" is the 1 s idle sample after CPU 4x was
applied, before each gesture.

| Gesture | Theme | Frames | Gap median ms | Gap p95 ms | Longest gap ms | Frames >50 ms | Idle gap median ms |
|---|---|---|---:|---:|---:|---:|---:|
| pan-downtown | light | 99 | 400.0 | 783.3 | 883.2 | 96/99 | 666.6 |
| pan-downtown | dark | 105 | 400.0 | 816.6 | 866.6 | 102/105 | 433.4 |
| pinch-union | light | 74 | 316.8 | 666.6 | 899.9 | 63/74 | 766.6 |
| pinch-union | dark | 74 | 316.6 | 633.4 | 883.3 | 65/74 | 699.9 |
| pinch-alameda | light | 69 | 300.0 | 600.0 | 900.0 | 64/69 | 716.6 |
| pinch-alameda | dark | 74 | 300.0 | 600.1 | 833.2 | 65/74 | 699.9 |
| fling | light | 79 | 399.9 | 800.0 | 883.3 | 76/79 | 683.3 |
| fling | dark | 75 | 400.0 | 783.3 | 883.3 | 72/75 | 683.3 |
| theme-switch | light | 57 | 483.3 | 1816.6 | 1883.2 | 54/57 | 450.0 |
| theme-switch | dark | 60 | 483.4 | 2299.9 | 2349.9 | 57/60 | 433.3 |

The idle baseline at DPR 3 on SwiftShader is already 433–766 ms per frame;
these numbers describe the software renderer, not the live map's phone
smoothness. A real-GPU run is required to judge frame pacing and the Smooth
gate's 60 fps target.

## First-party work detail

All times are at 4x CPU, in ms unless noted. "Moving" = calls entered while
`map.isMoving()` was true; "post-move" = non-moving `moveend`/`idle` work
(during-gesture non-moving calls plus the post-`moveend` settling window).
"Max single" is the largest single wrapped API call in the gesture (moving or
settling).

| Gesture | Theme | First-party LoAF script ms (3 runs) | LoAF "ours" long tasks | Max "ours" in one frame | Moving API total (3 runs) | Avg moving API per moving render | Post-move API total (3 runs) | Max single API call |
|---|---|---|---:|---:|---|---:|---|---:|
| pan-downtown | light | 69 / 61 / 73 | 0 | 11 | 1591 / 1619 / 1571 | 60.4–63.6 | 1205–1230 | 79.3 (`setFilter`) |
| pan-downtown | dark | 53 / 76 / 59 | 0 | 17 | 1739 / 1584 / 1601 | 61.6–63.3 | 1499–1596 | 57.2 (`queryRenderedFeatures` moving) |
| pinch-union | light | 32 / 32 / 20 | 0 | 19 | 241 / 280 / 339 | 48.1–67.7 | 1253–1672 | 64.9 (`querySourceFeatures`) |
| pinch-union | dark | 15 / 14 / 13 | 0 | 8 | 194 / 278 / 286 | 48.5–57.2 | 1262–1636 | 62.5 (`getStyle` moving) |
| pinch-alameda | light | 51 / 21 / 13 | 0 | 23 | 197 / 187 / 294 | 37.3–58.9 | 1075–1521 | 86.2 (`setFilter`) |
| pinch-alameda | dark | 31 / 18 / 23 | 0 | 9 | 238 / 195 / 272 | 39.0–54.3 | 785–1427 | 55.2 (`querySourceFeatures`) |
| fling | light | 52 / 48 / 41 | 0 | 12 | 1245 / 1163 / 1209 | 61.2–65.5 | 1239–1255 | 68.8 (`setFilter`) |
| fling | dark | 48 / 44 / 42 | 0 | 11 | 1237 / 1057 / 1106 | 61.4–65.1 | 1174–1614 | 62.0 (`setFilter`) |
| theme-switch | light | 0 / 904 / 835 * | 5 | 904 | 0 | n/a | 1998 / 2815 / 2269 (all post-move API) | 832.7 (`setStyle`) |
| theme-switch | dark | 1273 / 1288 / 1266 | 6 | 1288 | 0 | n/a | 2488 / 3002 / 3370 (all post-move API) | 1204.1 (`setStyle`) |

\* Theme light run 1 (the profiled run) had the click's LoAF start at the
frame boundary just before `t0`, so the in-window `scriptMs` sum is 0 while
the overlapping long-task entry records the same first-party script as 920 ms;
runs 2 and 3 are 904 and 835 ms. Dark run 1 is 1273 ms in both views.

Verification details: pan moved 0.01459 deg (all 6 runs), zoom delta 0, glide
0; fling moved 0.01245 deg, zoom delta 0, glide 0; both pinches zoom delta
+6.31 from z10 with centre stationary (moved 0) and pointer/touch events
present (`down 4 / move 18 / up 4`, ~1.6 s); theme switched light -> dark or
dark -> light with centre stationary, zoom delta 0, and no page errors.
Fault watcher was present in all 30 runs (`faultsLoaded: true`).

## Three worst long tasks (named by function)

Ranked by browser Long Tasks API duration across all 30 runs. Each is a
theme-switch click, and the named first-party script is the event listener
`/js/sheets/first.js BUTTON#theme-toggle.onclick` (the theme button's click
handler in `main.js`, calling `changeTheme` / `fi`, which calls
`map.setStyle` and `P.M.serialize`).

| Rank | Duration | Phase, gesture, theme, run | Functions / sources in the task |
|---:|---:|---|---|
| 1 | 1945 ms | during theme-switch, light #1 | `/js/sheets/first.js` `BUTTON#theme-toggle.onclick` 920 ms (event listener) + `/vendor/maplibre-gl.mjs FrameRequestCallback` 420 ms; profile stack `fi` (changeTheme) 862.5 ms, `P.M.serialize` 836.9 ms |
| 2 | 1291 ms | during theme-switch, dark #2 | `/js/sheets/first.js` `BUTTON#theme-toggle.onclick` 1288 ms + `/vendor/maplibre-gl.mjs FrameRequestCallback` 422 ms |
| 3 | 1276 ms | during theme-switch, dark #1 | `/js/sheets/first.js` `BUTTON#theme-toggle.onclick` 1273 ms + `/vendor/maplibre-gl.mjs FrameRequestCallback` 401 ms; profile stack `fi` 1211.5 ms, `P.M.serialize` 952.2 ms |

The worst long tasks **outside theme-switch** are all MapLibre's frame
callback (with our handlers nested in it, which LoAF does not name as a
separate script):

- 897 ms, pinch-union light #1: `/vendor/maplibre-gl.mjs FrameRequestCallback`
  563 ms; first-party work inside/beside it: `counts` (`faults.js:100`) on
  moving renders and `Mi`/`yu` (`namesOffChrome`/`namesOffChromeFor`) on
  moveend/idle.
- 892 ms, fling light #1: `/vendor/maplibre-gl.mjs FrameRequestCallback`
  570 ms.
- 883 ms, fling dark #1: `/vendor/maplibre-gl.mjs FrameRequestCallback`
  571 ms.

If "named by function" means the first-party culprit functions rather than
the outer browser task, the three are:

1. `changeTheme` / `fi` (`/js/sheets/first.js`, source
   `public/js/sheets/main.js:410`) via `map.setStyle`, 0.82–1.20 s per click
   at 4x, inside 0.84–1.29 s of first-party click script;
2. `namesOffChrome` (`Mi`) / `namesOffChromeFor` (`yu`) (`main.js:975` /
   `935`) on moveend/idle, 0.84–1.76 s inclusive profile stack time per
   camera gesture at 4x, with direct API totals of 0.79–1.67 s post-move;
3. `counts` (`faults.js:100`) on every moving render, 0.19–1.69 s inclusive
   profile stack time / 0.19–1.74 s direct API totals per gesture at 4x,
   i.e. 37–65 ms average per moving render (max single API call 69.3 ms).

## Captures read and cited

I read six endpoint PNGs (1170 x 2532, DPR 3). Only these endpoint states were
captured; no animation/video recording was made on the software renderer.

- `shots/pan-downtown-light-1.png` — light theme after the 340 px downtown
  pan (z14): Auraria, Ball Arena / Elitch Gardens and Auraria West Campus
  visible, rail lines/station letters and controls legible, no blank frame at
  the endpoint.
- `shots/fling-light-1.png` — light theme after the fling release (z14, moved
  0.01245 deg): same area shifted right, map fully drawn at the endpoint, no
  inertial glide (glide 0).
- `shots/pinch-union-dark-1.png` — dark theme after pinch to z16.31 at Union
  Station: Union Station label, A/B/G/N/C/E/W route letters, bus concourse,
  Wewatta St and FreeRide visible and readable.
- `shots/pinch-alameda-light-1.png` — light theme after pinch to z16.31 at
  W Alameda Ave & S Broadway: street labels (S Broadway, W Alameda, W Nevada
  Pl, W Dakota Ave), route lines and street-level detail drawn at the
  endpoint.
- `shots/theme-switch-light-1.png` — after light -> dark: dark palette fully
  applied, Union Station and downtown labels legible, theme button shows the
  switch-to-light icon.
- `shots/theme-switch-dark-1.png` — after dark -> light: light palette fully
  applied, Union Station and downtown labels legible, theme button shows the
  switch-to-dark icon.

## What this run does not establish

- **Real-GPU frame pacing.** SwiftShader software WebGL is the only renderer on
  this runner (no GPU device; the renderer string is above). Idle frames alone
  are 433–766 ms, so frame-gap pass/fail and 60 fps smoothness must be measured
  on real-GPU headless Chromium or a physical phone. The FAIL verdicts above
  are based on first-party JS/map-API time, not on SwiftShader frame gaps.
- **Fling inertia.** On SwiftShader each scripted pointer move takes roughly a
  second, far beyond MapLibre's ~160 ms inertia window, so release showed no
  glide in any run (`glideDeg: 0`, moved 0.01245 deg). Real fling momentum
  needs a real-GPU run or a faster input source.
- **Live/Go refresh budget, vehicles moving during pan, and mode entry.**
  DESIGN.md's 16 ms Live/Go refresh at 4x, vehicle movement during pan, and
  "entering a mode settles in one camera move" are not part of the five
  gestures measured here and are not measured by `qa/959-smooth/measure.mjs`.
  They need the interaction check (`qa/perf/interaction.mjs`) or a separate
  Live/Go measurement on real GPU.
- **Recorded gestures.** The Smooth gate also fails on "a reviewer cites a
  recording of lag"; this run has only endpoint captures and numbers.
- **GitHub filing.** Issue text for every failing gesture is drafted in
  [ISSUES-DRAFT.md](ISSUES-DRAFT.md), not posted to GitHub (posting was
  forbidden for this task).

## Done-when check

- [x] `REPORT.md` has a pass/fail table for every gesture against DESIGN.md
  "Smooth in use" (above; frame-based parts marked unmeasured with reason).
- [x] Three worst long tasks named by function (above, plus worst non-theme
  tasks and first-party culprits).
- [x] Script committed under `qa/` (`qa/959-smooth/measure.mjs`), numbers
  committed (`qa/959-smooth/raw.json`), cited captures copied into
  `qa/959-smooth/shots/` and read here.
- [ ] "a new issue filed for each failing gesture" — **not filed** (GitHub
  posting forbidden by the task); ready-to-file drafts for all five failing
  gestures are in `ISSUES-DRAFT.md`.
- Frame pacing/real-device verification: **unmeasured** on this no-GPU runner;
  physical-phone check remains the final word (see `docs/verification.md`).
