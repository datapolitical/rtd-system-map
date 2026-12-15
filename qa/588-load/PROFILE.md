# Issue #588 profile: map-made -> rtd:load long tasks on return visits

Method (`run.mjs`, `abA.mjs`, `ab.mjs` here): fresh browser context per run,
first visit installs the service worker, return visit measured in the same
context. Chromium, 390x844 dsf2, CDP CPU throttle 4x, Mac GPU flags
(`qa/perf/browser-args.mjs`). Tiles recut first with `node scripts/tiles.mjs`:
this runner's copied tiles predated `drawingTileZooms` (#523), so sheet-1 had
only z9 tiles and z10 requests 404'd to empty (`npm run dev` recuts
automatically; measurements against those empty tiles were discarded).

## Baseline (committed data-early, sheet-1 at z9) — `before2.json`

5 return visits per theme, medians: light window **893 ms** (850–1128),
TBT in window 192 ms, TBT to load 224 ms; dark **812 ms**, 157 / 193 ms.
Matches the issue's ~0.9 s on job-706.

## What the long tasks are (longtask + long-animation-frame + per-render phase timers + CDP CPU profile; `profR.json`)

Window self-time is ~80% `vendor/maplibre-gl.mjs`. In order:

1. **Style load task** at map-made+10–25 ms, 90–170 ms: MapLibre defers
   `Style._load` to a RAF after the constructor. `_createLayers` (layer
   instantiation + expression compilation for ~45 layers) is 49–73 ms of it;
   `addSource` for 25 managers only 4–14 ms.
2. **First renders** paint the ground (bytes already early-fetched) while
   sheet tiles are in flight.
3. **Tile delivery**: sheet-1 z10 fetches only start at the first
   `_updateSources` (~+200 ms into the window) — the page early-fetched z9
   tiles (`data-early`) that the map never requests (settled canonical tile
   zoom is 10; `scripts/poster.mjs` records 10 today, the committed
   attribute was stale). Worker parse + bucket transfer then lands in waves.
4. **Mega-render** at first full bucket arrival (~+680 ms), 230–260 ms:
   paint 164–176 ms (GL program compile/link + buffer uploads + draw) and
   placement 69–75 ms. A later render re-places (50 ms) when the last
   buckets land. `Worker.onmessage` LoAF attribution totals 110–270 ms.
5. Per-render totals over the window: paint > placement > sources >
   style update; 5–9 renders per window.

## Fix shipped: early-fetch sheet-1 at z10 (`public/index.html`)

`data-early` sheet-1: 9 -> 10 (the value `scripts/poster.mjs` records today;
no code change there). The head script now fetches the 6 tiles the opening
manager actually requests, before the map exists, instead of 2 tiles it
never asks for.

Paired A/B (`abA2.json`, 4 pairs light, order alternating, z9 vs z10):
median paired difference **window −259 ms, TBT-window −128 ms, TBT-to-load
−186 ms**; arm medians z9 996 ms vs z10 737 ms window. Batch medians on
this runner swing ±40% with machine load (`final.json` batch ran in a slow
period), so paired differences are the evidence, not batch medians.

## Tried and rejected (paired A/B, `ab-coalR.json`)

Coalescing repaints during initial load (throttle `triggerRepaint` with a
trailing render + release on `style.loaded()`/move/load, 150 and 250 ms
variants): renders per window drop 7 -> 4 but paired median is **worse**
(+57…+72 ms window). Intermediate renders mostly overlap worker waits;
the trailing/poll release delays the final render. A temporary
ground-source dedupe (base layers on `ground-1`) showed no clear gain and
would need a handoff refactor — not shipped.

## Done-when status

**Not met on this runner.** Absolute medians with correct tiles sit at
~800–1100 ms window / 160–350 ms TBT (before2/light+dark batches), and the
shipped fix's paired gain (−259 ms median) does not bring the ≤450 ms /
TBT ≤150 ms targets within reach here. No pixel moved: opening screenshots
before vs after are **byte-identical** in both themes (0 of 1,316,640
pixels differ; `before2-*-run1.png` vs `final-*-run1.png`).

## Tests

`test/pages.test.mjs` now pins the early-fetch zoom to the zoom the opening
manager loads (`drawingTileZooms` clamp at floor(drawing.zoom)): fails at
sheet-1:9 (expected 10), passes at 10. `npm test`: 1569 pass, 0 fail,
3 skipped.
