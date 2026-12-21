# #967: the MapLibre gate on a first visit

Measured 2026-12-19 on the job runner (Linux, 4 cores, headless Chromium,
**SwiftShader** software GL), phone profile 390×844, deviceScaleFactor 2, mobile
+ touch, CPU throttled 4×, network emulated at Fast 4G (1.6 Mbps down, 750
Kbps up, 150 ms RTT), cold context per run, service worker allowed. Server:
`qa/perf/serve-range.mjs` over `public/` on port 8788 (gzip, byte ranges for the
PMTiles archives), so the numbers are comparable to `qa/589-measure`,
`qa/loadspeed-1214` and `qa/live-load-1218` but not to a GPU runner.

Harness: `qa/967-load/measure.mjs`, derived from `qa/589-measure/measure.mjs`
(one reload added for the return visit, `--return`). Raw runs:
`raw-before-*.json`, `raw-after-*.json`.

The issue's `qa/960-load-speed/measure.mjs` was not in the repository (its result
branch is gone), so this is the same measurement rebuilt from the #589 harness.

## The change

Two things in the opening page, both about the MapLibre gate:

- `public/index.html`: the two `modulepreload` links (MapLibre and
  `first.js`) are now the first elements of `<head>`, before the inline
  scripts, so the preload scanner starts them at the first bytes rather than
  after those scripts run.
- `public/js/sheets/main.js`: the PMTiles loader (`pmtiles.js`, which pulls
  `vendor/pmtiles.mjs`) is a static import, so it is packed into
  `public/js/sheets/first.js` (rebuilt) instead of being a dynamic import that
  could only start after MapLibre had downloaded and `main.js` had run. It is
  needed before the map is made (the style's sources are built from it), so it
  belongs to the opening frame's bundle.

No drawing, data or interaction changed. The picture at ready is pixel
identical before and after (the four committed PNGs are byte-identical pairs).

## Results, first visit (median of 5 runs per theme)

| | before light | after light | before dark | after dark |
|---|---:|---:|---:|---:|
| `rtd:main` (module running) | 2,280 | 2,270 | 2,275 | 2,268 |
| **`rtd:map-made`** | **3,394** | **3,168** | **3,399** | **3,176** |
| **`rtd:load` (ready)** | **7,132** | **7,170** | **7,301** | **6,980** |
| bytes / requests to ready | 777.5 KB / 33 | 774.4 KB / 31 | 777.5 KB / 33 | 774.4 KB / 31 |

- **`map-made` falls 226 ms in light and 223 ms in dark (−6.6%).** The spreads
  do not overlap: before 3380–3402 / 3394–3419, after 3166–3175 / 3143–3199.
- **`ready`**: dark improves 321 ms (spreads do not overlap: before
  7234–7332, after 6808–7159); light is unchanged (7132 vs 7170, spreads
  overlap). Ready here is dominated by the software-GL first draw (~3.7–4 s of
  the total), so a ~225 ms earlier start is inside its noise in light. On this
  runner I can only claim ready is not worse; the map-made result is the clean
  one.
- `rtd:main` is unchanged (within ±15 ms), and 2 requests / 3.1 KB are gone.

## Return visit (median of 3 runs, light, same context after the worker is active)

| | before | after |
|---|---:|---:|
| `rtd:main` | 315 | 304 |
| `rtd:map-made` | 483 | 493 |
| **`rtd:load`** | **2,741** | **2,615** |

Unchanged or slightly better (−126 ms on ready), as the done-when allows. The
service worker serves the saved files cache-first, so most of a return visit is
its 1.2 s of drawing/parse, not network.

## Options from the issue, measured rather than assumed

| Option | Result |
|---|---|
| preload/modulepreload from the first HTML response | Already present since #587/#719; moving it to the top of `<head>` is worth ~35–45 ms of map-made (measured before the final change), kept. |
| start it in parallel with the poster | Already true: the poster is inline SVG with no network request, and MapLibre starts at ~176 ms, before first paint (~250 ms). Nothing to change. |
| a smaller build | Bundling the six exports the page uses (`Map`, `Marker`, `Popup`, `addProtocol`, `prewarm`, `setWorkerUrl`) with esbuild tree-shaking gives 245,117 bytes brotli against the 245,431 shipped (−314 B, −0.13%). Rejected: no measurable win, and a hand-built MapLibre is a maintenance risk (worker/main protocol must match). |
| HTTP caching headers to skip revalidation | The service worker already answers saved files cache-first on return visits (measured above); no header change was needed. Changing the `maplibre-gl.mjs` response's `Cache-Control` would touch the ETag variant handling from the #587 follow-ups for no first-visit gain. |

## Pictures

`before-fast4g-light-rep1.png`, `after-fast4g-light-rep1.png`,
`before-fast4g-dark-rep1.png`, `after-fast4g-dark-rep1.png` (390×844 at ready).
I read the light and dark after shots and the light before shot: each shows the
drawn opening map (rail lines with letters, Union Station and its line list,
Westminster, Alameda, the search bar and controls), light and dark, nothing
blank or dominating. Before and after are byte-identical, as expected: the
change moves when the map is ready, not what it draws.

## What is not established

- One runner, emulated CPU and network, no GPU. `ready` on a phone with a real
  GPU would need a device run; `docs/evaluation.md` says emulation does not
  establish physical-phone performance.
- The local `public/index.html` carries a poster stamp from another build than
  the tiles on disk, so the server strips it and the page falls back to
  `archives.json` (one extra request on both sides). Production serves a
  matching stamp, so its absolute `map-made` is a little earlier than these.
- The done-when's `ready` half is only cleanly met in dark; light is unchanged
  within noise on this software-GL runner.
