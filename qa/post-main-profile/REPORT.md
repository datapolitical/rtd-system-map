# Post-main load profile, and the opening-tile fix, 2026-12-18

The span `rtd:main` -> `rtd:load` (main module running -> opening sheet drawn) is
where most of a slow first visit goes. This profiles it with a real CDP trace on
the live site and on a local build, names the costs, fixes the one that the
evidence put on the critical path, and measures the fix.

Harness: `qa/post-main-profile/trace.mjs` (this folder). It is model-free: every
run here was a `mac-job --engine command` job on GitHub's runners.

## Method

- 390x844, `deviceScaleFactor` 2, mobile + touch, Chromium, CPU throttled 4x,
  CDP network emulation **strict 4G** (1.6 Mbps down, 750 Kbps up, 150 ms RTT,
  the profile of `qa/live-load-1218` and `qa/589-measure`), light or dark via
  `colorScheme`.
- Cold first visit: a fresh browser context per run (empty HTTP cache), service
  worker blocked.
- Per run the harness records a **CDP trace** (Chrome tracing: `devtools.timeline`,
  `v8`, `blink`, `loading`, `gpu`, `viz`, ...) from navigation to `rtd:load`, a
  **CDP CPU profile** (500 us), the **CDP network waterfall**, **LoAF**, and
  wrappers on MapLibre's `Style._load`, `_createLayers`, `_updatePlacement`,
  `Map._render` and on WebGL compile/link. The window is cut by the page's own
  `rtd:main` / `rtd:load` marks.
- The summary attributes, inside the window: main-thread script self time by
  function (source-mapped through `maplibre-gl.mjs.map`), named main-thread
  events (style, layout, paint, commit, GL waits), worker and GPU/compositor
  threads, network requests (start/response/finish, bytes), the LoAF
  script/render/style-layout split, and MapLibre's own style/layer/placement/render
  spans. It also counts the opening style's layers and the rendered transit
  features (a capture with no transit is refused as evidence by reading the PNG).

## The profile (macOS runner, real GPU, live site, 5 runs, light)

Marks (median ms): `rtd:main` 2,262, `rtd:map-made` 3,192, `rtd:load` 5,693.
So `rtd:main` -> `rtd:load` is **3,454 ms**, of which 2,581 ms is after the map
object exists.

| Inside the window | Median |
|---|---:|
| Main thread busy | 2,157 ms |
| Main thread idle (waiting on network) | 1,274 ms |
| `Style._load` (style build) | 312 ms |
| `Style._createLayers` (layer install) | 226 ms |
| `_updatePlacement` (symbol placement), 18 calls | 298 ms |
| `Map._render`, 18 renders | 855 ms |
| GL program link | 178 ms |
| LoAF script / render / style+layout | 1,618 / 1,130 / 29 ms |
| Map worker thread busy | 630 ms |
| GPU process thread busy | 672 ms |
| V8 background parse/compile threads | 1,236 ms |
| Network overlap by group (requests overlap each other) | tiles 5,378, modules 2,771, glyphs 1,488, data 1,279, font 936 |

The style has **413 layers**; **27** draw at the opening view (3,288 rendered
transit features).

**The biggest single cost is MapLibre's first-frame rendering inside the
requestAnimationFrame callbacks** - 1,399 ms of the 3,454 ms window
(`FireAnimationFrame`; `paintStartTimestamp` is 673 ms of self time because the
frame blocks in native calls). Inside it sit the style build (538 ms combined),
symbol placement (298 ms) and 18 renders (855 ms, including 178 ms of GL program
linking). The other half of the window is the main thread idle while the sheet's
tile bytes arrive: the worker parse, the bucket transfer to the page
(`GetBucketContents` 263 ms) and the GPU link (`GetProgramiv` 227 ms) are what
those frames wait on.

## The finding that led to the fix

The opening view's tiles are already stamped with exact byte ranges in
`#poster` (`data-ranges`), and the head script fetches them early. But a
diagnostic run (`mac-job 1876`, live, Linux runner, same harness) logged every
tile `fetch()` and paired it with the network start times:

- the stamped ranges were **called at ~2,233 ms** (right after `maplibreLoaded`),
  but their requests were only **sent at ~4,194 ms** - they queued behind the
  map loader's own header reads, which start later but at a higher priority;
- the loader then fetched **the same ranges again** at ~4,242 ms, because the
  memo key was the full URL: the warm-up asks with a site path
  (`/tiles/<file>.pmtiles`), the loader with the absolute address.

So the warm-up was spending bytes twice and delivering nothing early. This is
the same gate the #589 measurement named ("starting the sheet tiles earlier ...
attacks the actual gate").

## The fix

`public/index.html`: the range memo is keyed by pathname + byte range (so the
loader reuses the warm-up's in-flight request), and the stamped opening ranges
are fetched at `priority: 'high'` instead of `'default'`.

`public/js/sheets/main.js` (and the rebuilt `first.js`): the stamped ranges are
started at `rtd:map-made` (`window.__startEarlyTiles?.()`), not at
`maplibreLoaded`. Started at `rtd:main` with high priority they took the pipe
from modules `main.js` still needed: measured +0.9 s to `map-made` for a 1.2 s
shorter sheet chain, a net of only ~0.3 s. At `rtd:map-made` every module has
run, so they go first with nothing to compete with.

No drawing, style, filter or data changes: the same tiles are fetched, only
sooner and once.

## Verification

5 cold runs per theme, before and after, in one job on the same runner, same
harness and profile, against a **local build with `#poster` regenerated for the
served tiles** (otherwise `serve-range.mjs` strips the mismatched stamp and the
early path is off). Before = `main` at `4b0d987d0`; after = this branch. Runs
were interleaved (after-light, before-light, before-dark, after-dark).

| Median, ms | Light before | Light after | Dark before | Dark after |
|---|---:|---:|---:|---:|
| `rtd:main` | 2,315 | 2,312 | 2,320 | 2,317 |
| `rtd:map-made` | 3,730 | 3,729 | 3,752 | 3,738 |
| **`rtd:load` (ready)** | **6,715** | **6,080** | **6,750** | **6,109** |
| `rtd:main` -> `rtd:load` | 4,405 | 3,769 | 4,426 | 3,792 |
| of that, after `map-made` | 2,960 | 2,344 | 2,982 | 2,364 |
| Main busy / idle | 2,877 / 1,518 | 2,570 / 1,202 | 2,885 / 1,525 | 2,609 / 1,183 |

**Ready: light -635 ms, dark -641 ms** (5 runs each: before light
6,867/6,504/6,668/6,795/6,715, after light 6,302/6,066/6,144/6,060/6,080; before
dark 6,729/6,754/6,688/6,811/6,750, after dark 6,245/6,301/6,109/6,075/6,052).
`rtd:main` and `rtd:map-made` are unchanged (within 3 and 14 ms), so none of the
gain is from moving work in front of the map.

**Opening view:** `qa/post-main-profile/compare.mjs` on the captures at ready.
No line, station, label or control moves or changes. 3,176 of 1,316,640 pixels
(0.24%) differ in light, 2,948 in dark, max channel difference 79 - one label's
crossfade opacity. The same difference appears between two runs of the *same*
build (dark before rep1 vs rep2: 2,948 px, max 69), so it is the render's
fade nondeterminism at the ready instant, not a content change.

**Console errors:** none from the map or page. The only console entries in the
local runs are the test server's 404s for `/deploy-manifest.json` (written at
deploy) and `/faults` (a Cloudflare Function); production serves both. The live
macOS runs recorded zero.

**Tests:** `node --test test/load-speed.test.mjs test/pmtiles-warm.test.mjs`
pass; the assertions were updated for the new order (stamped ranges start at
`rtd:map-made`, high priority; the range fetch is default priority otherwise).

## Limits

- The macOS before/after could not be run: three attempts (`mac-job` 1884,
  1893, 1902) were cancelled by GitHub while queued for a macOS runner (each
  after ~15 minutes waiting). The macOS numbers above are the profile
  (`mac-job` 1870, 5 runs); the A/B is on GitHub's Linux runner (SwiftShader),
  where native GL costs differ from the Mac's Metal GPU. The JS costs and the
  tile scheduling the fix changes are the same code path on both.
- CPU and network are emulated (4x CPU, CDP throttling); per `docs/evaluation.md`
  this does not establish physical-phone performance.
- The local stamp regeneration makes the early path behave as it does live, but
  the range server is HTTP/1.1 gzip, not the CDN's HTTP/2/3 brotli.
- Up to four jobs share a runner; medians and spreads are reported for that
  reason.

## Evidence in this branch

- `trace.mjs`: the harness (also summarizes a saved trace: `--parse-trace`).
- `compare.mjs`: pixel comparison of two captures.
- `summary.json`: the medians before/after, the macOS profile medians and the
  pixel result, without the raw traces or captures.
- Raw per-run JSON, traces and captures are left in the `mac/post-main-*`
  result branches (`/srv/projects/git/rtd-mac-results.git`), not here.
