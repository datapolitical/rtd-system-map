# #1178: a slower phone

**In short:** on a 390x844 phone in Chromium, CPU slowed 4x, the live site is
ready in **4.67 s** on slow 4G (150 ms, 1.6 Mbps) and **2.06 s** on typical 4G
(170 ms, 9 Mbps), the profile the 2 s floor is stated for: just over it. The
main build is ready at 5.43 s and 2.81 s (its local server is not a CDN). The
opening is mostly waiting: 948 KB (main) / 849 KB (live) over slow 4G, with
about 1.6 s of main-thread work under the 4x slowdown, most of it MapLibre's
own draw. After ready, the first pinch drops frames and carries 2 to 4 long
tasks whose longest is 65 to 85 ms. A station's card paints **71 ms** after
the tap. A return visit is ready in **0.87 s** from the service worker with
0 B over the network.

Measured 2026-12-22 on Chris's Mac (Apple M2 Pro, ANGLE Metal), 7 runs per
target and profile. Chromium (Playwright 1.55.1), the iPhone 14 layout
(390x844, DPR 3, touch), `browserName: 'chromium'`, CDP
`Emulation.setCPUThrottlingRate` 4 and `Network.emulateNetworkConditions` with
the slow-4G numbers the other slow-phone sweeps use. Median [min-max].

## The runs

The harness is [measure.mjs](measure.mjs); each run is one JSON file (all
numbers, the profile, the scripts).

| sweep | target | runs |
|---|---|---|
| slow 4G | main build (`http://127.0.0.1:8788`) | [1](runs/local-1.json) [2](runs/local-2.json) [3](runs/local-3.json) [4](runs/local-4.json) [5](runs/local-5.json) [6](runs/local-6.json) [7](runs/local-7.json) · [summary](runs/local-summary.json) |
| slow 4G | live site | [1](runs/live-1.json) [2](runs/live-2.json) [3](runs/live-3.json) [4](runs/live-4.json) [5](runs/live-5.json) [6](runs/live-6.json) [7](runs/live-7.json) · [summary](runs/live-summary.json) |
| typical 4G | main build | [1](typical/local-1.json) [2](typical/local-2.json) [3](typical/local-3.json) [4](typical/local-4.json) [5](typical/local-5.json) [6](typical/local-6.json) [7](typical/local-7.json) · [summary](typical/local-summary.json) |
| typical 4G | live site | [1](typical/live-1.json) [2](typical/live-2.json) [3](typical/live-3.json) [4](typical/live-4.json) [5](typical/live-5.json) [6](typical/live-6.json) [7](typical/live-7.json) · [summary](typical/live-summary.json) |

Typical 4G is a control, not what the issue asked for: the 2 s floor is
written for it, so without it "over the floor" on slow 4G would say nothing
about the floor's own link.

## 1. First visit

From the navigation to the page's own ready mark (`sheetsready`, the first
sheet drawn), fresh context, empty cache.

| | slow 4G, main | slow 4G, live | typical 4G, main | typical 4G, live |
|---|---|---|---|---|
| ready | **5426 ms** [5342-5494] | **4670 ms** [4651-4876] | **2805 ms** [2761-2913] | **2056 ms** [2034-2220] |
| first contentful paint | 276 ms | 304 ms | 288 ms | 300 ms |
| first byte | 4 ms | 83 ms | 4 ms | 89 ms |
| bytes to ready | 948.2 KB | 849.3 KB | 948.5 KB | 899.3 KB |
| requests to ready | 33 | 24 | 34 | 25 |
| long tasks (> 50 ms) | 3 | 4 | 3 | 4 |
| long tasks, total | 304 ms [221-411] | 321 ms [222-429] | 277 ms [248-295] | 308 ms [252-428] |
| longest long task | 168 ms | 156 ms | 153 ms | 130 ms |
| animation frames over 50 ms, total | 761 ms | 790 ms | 601 ms | 670 ms |
| of that, our scripts (not vendor) | 72 ms | 112 ms | 87 ms | 104 ms |
| main thread busy / idle (profile) | 1770 / 4060 ms | 1607 / 3480 ms | 1731 / 1482 ms | 1474 / 1010 ms |

Bytes are `PerformanceResourceTiming.transferSize` (compressed on the wire)
for resources that finished by ready. The main build is 49 KB larger than live
because its server gzips where Cloudflare sends brotli (MapLibre's module alone
is 293.7 KB against 240 KB).

### What runs on the main thread before ready

From the CPU profile (self time, median of 7 runs), the top functions:

| slow 4G, main | | slow 4G, live | |
|---|---|---|---|
| 263 ms | `(program)` | 239 ms | `(program)` |
| 98 ms | `receive` maplibre-gl.mjs | 96 ms | `receive` maplibre-gl.mjs |
| 84 ms | `(garbage collector)` | 82 ms | `(garbage collector)` |
| 66 ms | `Cl` maplibre-gl.mjs | 66 ms | `Cl` maplibre-gl.mjs |
| 47 ms | `(anon)` maplibre-gl.mjs | 48 ms | `(anon)` maplibre-gl.mjs |
| 46 ms | `CM` maplibre-gl.mjs | 48 ms | `CM` maplibre-gl.mjs |
| 40 ms | `updateBucketOpacities` maplibre-gl.mjs | 36 ms | `Sl` maplibre-gl.mjs |
| 40 ms | `A` maplibre-gl.mjs | 34 ms | `A` maplibre-gl.mjs |
| 40 ms | `placeLayerBucketPart` maplibre-gl.mjs | 33 ms | `updateBucketOpacities` maplibre-gl.mjs |
| 38 ms | `(anon)` sheets/first.js | 32 ms | `e` maplibre-gl.mjs |

The same from the long-animation-frame entries, which name the script of each
long frame (median ms per script):

| script | slow 4G, main | slow 4G, live |
|---|---|---|
| `/vendor/maplibre-gl.mjs` `FrameRequestCallback` | 377 ms | 345 ms |
| `/vendor/maplibre-gl.mjs` `Worker.onmessage` | 139 ms | 166 ms |
| `/js/sheets/first.js` `Response.json.then` | 72 ms | 70 ms |
| `/js/sheets/first.js` (the script itself) | 24 ms | 23 ms |
| `/?qa=1` `PerformanceObserverCallback` | 5 ms | 21 ms |

MapLibre's own drawing and worker handling are about 90% of the long-frame time;
ours is the JSON parse in `first.js` and the bundle's own compile, about 100 ms
together at 4x.

### The biggest files before ready

| slow 4G, main | | slow 4G, live | |
|---|---|---|---|
| 293.7 KB | `/vendor/maplibre-gl.mjs` | 240.0 KB | `/vendor/maplibre-gl.mjs` |
| 154.9 KB | `/vendor/maplibre-gl-worker.mjs` | 153.1 KB | `/vendor/maplibre-gl-worker.mjs` |
| 61.7 KB | `/js/sheets/first.js` | 141.0 KB | opening sheet tiles |
| 44.9 KB | opening sheet tiles | 60.3 KB | `/js/sheets/first.js` |
| 38.8 KB | `/vendor/overpass-latin.woff2` | 47.9 KB | ground tiles |

MapLibre's module and worker are 449 KB of the main build's 948 KB (47%) and
393 KB of live's 849 KB (46%).

## 2. Return visit

The same page reloaded after the worker had saved it (`navigator.serviceWorker.ready`,
the saved root page confirmed), same throttling.

| | slow 4G, main | slow 4G, live | typical 4G, main | typical 4G, live |
|---|---|---|---|---|
| ready | **872 ms** [787-1057] | **909 ms** [871-1005] | **833 ms** [769-975] | **896 ms** [859-1178] |
| bytes over the network | 0 KB | 0 KB | 0 KB | 0 KB |
| requests from the service worker | 79 | 82 | 89 | 84 |
| long tasks, total | 245 ms | 169 ms | 170 ms | 204 ms |

All 28 return visits were worker-controlled and fully saved. The scripts still
run (long tasks of 169 to 245 ms), but the network wait is gone.

## 3. First pan and first pinch after ready

Immediately after ready, a 340 px touch pan (20 moves) and a two-finger pinch
(40 to 160 px apart, 20 moves); the window includes the 500 ms glide after the
finger lifts. Frame gaps between `requestAnimationFrame` callbacks; the phone's
frame is 16.7 ms.

| | slow 4G, main | slow 4G, live | typical 4G, main | typical 4G, live |
|---|---|---|---|---|
| pan frame gap p50 | 16.7 ms | 16.7 ms | 33.3 ms | 16.8 ms |
| pan frame gap p90 | 50.0 [33.4-66.7] | 49.9 [33.4-50.0] | 50.0 [50.0-66.6] | 50.1 [50.0-66.6] |
| pan long tasks / longest | 0 / 0 [0-73] | 1 / 60 [54-77] | 1 / 53 [0-65] | 1 / 65 [56-75] |
| pinch frame gap p50 | 33.3 ms | 33.3 ms | 33.3 ms | 33.3 ms |
| pinch frame gap p90 | 66.7 [66.7-83.4] | 83.3 [66.7-83.3] | 66.7 [66.6-83.3] | 66.7 [50.1-66.7] |
| pinch long tasks / longest | 4 / 68 [67-78] | 3 / 68 [65-85] | 2 / 72 [66-84] | 2 / 71 [65-81] |

Half the pinch frames miss a frame and the long tasks go over 50 ms in every
sweep; the overlapping animation frames name `first.js` among our scripts, but
this sweep does not compute the first-party share the interaction check uses to
call a task "ours" (`qa/perf/interaction.mjs` is the strict attribution).

## 4. Tap a station

At z12 over downtown (after the gestures), a touch on a station mark, timed
from the touch to the first animation frame that paints `#card` with its
title. The station was 10th / Osage in every run, and its card carried the
same name.

| | slow 4G, main | slow 4G, live | typical 4G, main | typical 4G, live |
|---|---|---|---|---|
| tap to card painted | **71 ms** [66-91] | **72 ms** [67-81] | **77 ms** [68-89] | **77 ms** [64-96] |

## Against the floors

**Speed (2 s, typical 4G, 4x CPU).** Live is ready at **2.056 s** [2.034-2.220]
and the main build at 2.805 s: live is 56 ms over the floor, and every run is
over it. The floor's own original measurement was of rail and line-end signs on
screen (1.5-1.7 s), which is roughly the ready mark, so the comparison holds.
At slow 4G, which DESIGN.md calls a stretch rather than the floor, ready is
4.67 s live and 5.43 s main. FCP is early (about 0.3 s) because the poster
shows first; it is not a usable map.

**Smooth in use.** "During a pan or zoom no task of ours runs over 50 ms." The
first pinch after ready has 2 to 4 long tasks and the longest is 65 to 85 ms on
every profile; the first pan's longest is 0 to 65 ms by sweep (up to 77 ms in one run). That is over a frame, but
the strict "ours" share is the interaction check's measurement, not this one.

**Not measured here:** the refresh budget (16 ms per feed update), settling
after a gesture, camera moves entering a mode, and whether vehicles move during
a pan. Those belong to `npm run check:interaction`.

## The biggest cost

At slow 4G the opening is **network-bound**: 849 KB live (948 KB main) takes
about 4.2 s of the 4.67 s at 1.6 Mbps, while the main thread is busy 1.6 s of
it. Nearly half the bytes are MapLibre: its module (240-294 KB compressed) and
its worker (153-155 KB), before any tile or glyph. The main-thread profile says
the same on the other side: MapLibre's frame callbacks and worker messages are
about 90% of the long-frame time; our `first.js` JSON parse is about 70 ms.

The options, with their sizes, for a decision:

1. **Cut what the opening ships from MapLibre** (a custom build without unused
   styles/sources, or deferring part of it). It would need before/after on this
   same harness; a smaller build risks the drawing. ~400 KB is at stake.
2. **Cut our `first.js` parse** (72 ms at 4x, the only sizable first-party
   main-thread block before ready). Smaller, but entirely ours.
3. **Accept it:** the floor is 2 s at typical 4G and live is 56 ms over, inside
   what a data deploy shifts. The 390x844 Chromium profile on an M2 Pro GPU is
   also kinder than a mid-range Android.

Because the biggest cost is MapLibre's, not ours, I did not make a fix in this
job: a paired before/after would need a real change to the renderer's opening,
which is a decision about how much of MapLibre the opening may lose.

## Proposed issues

`gh` is not available in this job, so these could not be filed. Their bodies,
ready to open:

**1. First visit is just over the 2 s speed floor at typical 4G**

> Measured on 2026-12-22 (#1178, `qa/slow-phone/REPORT.md`): 390x844
> Chromium, CPU 4x, typical 4G (170 ms, 9 Mbps): the live site's ready mark
> (`sheetsready`) is at 2.056 s [2.034-2.220] over 7 runs, 56 ms over the
> floor; the main build is 2.805 s. Before ready: 899 KB / 25 requests live,
> 1.47 s of main-thread busy time, MapLibre's module (240 KB) and worker
> (153 KB) nearly half the bytes, its draw about 90% of the long-frame time.
> Do: pick one of the options in the report (smaller MapLibre in the opening,
> or our 72 ms JSON parse), with paired before/after on the same harness.
> Estimate: 60 min of agent time.

**2. The first pinch after ready drops frames and carries long tasks of 65-85 ms**

> Measured on 2026-12-22 (#1178, `qa/slow-phone/REPORT.md`): immediately after
> the ready mark, a 20-move two-finger pinch (40 to 160 px) has 2 to 4 long
> tasks, longest 65 to 85 ms, and p90 frame gaps of 66.7 to 83.3 ms on slow 4G,
> typical 4G, main and live. The overlapping animation frames name
> `first.js` among our scripts. Do: attribute it with
> `npm run check:interaction --dump-long` at the same gesture, then fix what
> is ours or record it as MapLibre's. Estimate: 45 min of agent time.

## Reproduce

```sh
node qa/slow-phone/serve.mjs public 8788 &
node qa/slow-phone/measure.mjs --label local --url http://127.0.0.1:8788 --runs 7 --out qa/slow-phone/runs
RTD_SITE_URL=... node qa/slow-phone/measure.mjs --label live --url "$RTD_SITE_URL" --runs 7 --out qa/slow-phone/runs
node qa/slow-phone/measure.mjs --label local --network typical4g --url http://127.0.0.1:8788 --runs 7 --out qa/slow-phone/typical
```

## Caveats

- **The local server.** `npm run dev`'s wrangler pages dev (4.173.1) answers
  `/sw.js` with 502 (`Could not serve static asset: ENOTDIR .../sw.js/index.html`),
  so the return visit cannot use the service worker there; and the repo's
  static servers send `cache-control: no-store`, which fetched MapLibre's
  worker three times (1257 KB instead of 948 KB). [serve.mjs](serve.mjs) serves
  `public/` with the live site's cache headers, byte ranges on `.pmtiles` and
  `sw.js`, on the same port.
- **The live site changed between the two sweeps** (the opening sheet tile's
  hash and size differ: 141 KB in the slow-4G sweep, 179 KB in the typical-4G
  one), so compare live numbers within a sweep, not across them.
- **The runner is a Mac with a real GPU**, not a mid-range Android: the CPU
  slowdown is CDP's, the GPU is an M2 Pro. Absolute times are a best case for
  the phone's rendering side.
- Other jobs were sharing the Mac; the ranges above are tight (most metrics
  vary by a few percent), so contention did not visibly skew them.
- Light theme only: the issue names no theme and the floors are not theme-split.
