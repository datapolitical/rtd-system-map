# #1185: the first pinch after ready

The issue body was read from the public issue page (`gh` has no credentials
inside this job). Its measurement: a 20-move two-finger pinch (40 to 160 px)
immediately after the ready mark, 390x844 Chromium, CPU 4x, gives 2-4 long
tasks (longest 65-85 ms) and p90 frame gaps of 66.7-83.3 ms, with `first.js`
named among our scripts in the overlapping frames.

## How it was measured

`measure.mjs` in this folder: the iPhone 14 profile at 390x844 (DPR 3),
Chromium on the Mac's Metal GPU, CPU 4x, a CDP two-finger pinch, and slow or
typical 4G by CDP network emulation. It records the browser's long tasks and
Long Animation Frame entries with every script's file and function, the rAF
frame gaps (p50/p90/p95), and CDP `TaskDuration` for the window (main-thread
task time, steadier than a count of tasks over 50 ms). It reads the drawing
handoff's own state each frame (active/target drawing, settle, program prewarm
queue). The pinch is the issue's: 20 moves, 40 to 160 px, started immediately
after `sheetsReady` unless `--wait` is given.

    PORT=8790 npm run dev
    node qa/1185-first-pinch/measure.mjs --cpu 4 --wait 0 --steps 20 \
      --from 40 --to 160 --net typical --out qa/.scratch/1185/result.json

`npm run check:interaction --dump-long` cannot run this gesture: the
interaction check has no pinch (its zoom is a wheel; `qa/959-smooth-gpu-1221/REPORT.md`
notes the gap). The LoAF dump here is the equivalent attribution.

## Before/after

The fix (below) is two changes: the other drawings install in idle time, and
`show()` skips its layer walk when nothing it reads changed. Numbers are per
run; medians in bold.

**The issue's gesture** (wait 0, 20 moves, 40-160 px, CPU 4x, Network mode,
light):

| network | build | p90 gap | longest task | long tasks | TaskDuration |
|---|---|---:|---:|---:|---:|
| typical 4G | before (3) | **50**, 50, 50 | 90, 0, 0 | 2, 0, 0 | 2042, 2124, **2117** |
| typical 4G | after (3) | **33.3**, 33.3, 33.3 | 76, 70, 0 | 1, 1, 0 | 1614, 1627, **1491** |
| slow 4G | before (2) | **33.4**, 33.4 | 50, 0 | 1, 0 | **1712**, 1712 |
| slow 4G | after (2) | **33.3**, 33.3 | 0, 0 | 0, 0 | **1478**, 1478 |

Task time in the pinch window fell 24% on typical 4G and 14% on slow 4G, and
p90 fell from 50 to 33.3 ms on typical 4G. Our own script's largest share in a
long task was **68 ms and 64 ms** (`addOtherSheets`) in two of the five before
runs and **0 ms in every after run** - our long task is gone from the gesture.

**The settled opening** (wait 3 s, 8-move pinch): the install is finished
there, so only the `show()` memo applies. Light, 3 runs each:

| build | p90 gap | longest task | long tasks | TaskDuration |
|---|---:|---:|---:|---:|
| before | 66.7 | 114 | 7 | 1892 |
| after | 66.7 | 121 | 6 | 1862 |

No end-to-end change there beyond noise; the memo's effect is a reduced layer
walk, proven by its unit test, not a shorter long task (see below).

## What the remaining long tasks are

- Every long task's largest script is `/vendor/maplibre-gl.mjs
  FrameRequestCallback`; our scripts are 8-16 ms in a long task at 4x (at most
  27 ms at CPU 6x), under the 50 ms "Smooth in use" budget.
- A CPU profile of the first pinch, source-mapped through MapLibre's own
  source map, puts the main-thread time in MapLibre's symbol placement
  (`placeSymbol`, `commit`, `_markDuplicates`, `updateBucketOpacities`,
  `updateLayerOpacities`, `markUsedOrientation`, `placeCollisionBox`,
  `_updatePlacement`), bucket deserialization from the worker
  (`web_worker_transfer.ts deserialize`, `actor.ts receive`), vector-tile
  parsing and the tile manager's elevation update. Our `first.js` frames are
  about 2% of samples; the largest is `show()`.
- Ablations on the settled opening (light, CPU 4x, 2-3 runs each, all
  one-sided): with the handoff's per-frame work off, 1 long task and p95 49.9;
  with warm staging off, 3 long tasks and TaskDuration 1452 (from 1892, -23%);
  with the crossfade off, 3; with the settle off, 4. The handoff's staging and
  crossfade amplify MapLibre's burst, but the burst itself is MapLibre's
  placement and deserialization.
- Preloading the next band before the pinch (jumping to 11.2 and back) did not
  reduce the first pinch (2-4 long tasks against 2). The cost is MapLibre's
  first-use processing, not a missing download.
- A small pre-gesture absorbs most of it: a tiny pinch first leaves the big
  one with 1 long task. Later pinches on the same page: 0 long tasks, p95 16.8.

## What changed

- `public/js/sheets/main.js`: the full style build and the install of the
  other drawings run in idle time (`requestIdleCallback`) and never while the
  camera moves; a slice that times out during a gesture waits for `moveend`.
  Before, they ran two frames after ready, so the first pinch could overlap
  the ~70 ms style build.
- `public/js/sheets/drawing-handoff.js`: `show()` is O(layers) and runs on
  every moving frame, but the gates it computes depend only on the drawing,
  the settle state and which fade windows the zoom is in. It now skips the
  walk when that state is unchanged. `test/drawing-handoff.test.mjs` counts
  layer-gate reads and fails without the memo.
- `public/js/sheets/first.js`: rebuilt bundle.

## Not done

- The MapLibre-owned long tasks remain. Removing them needs MapLibre changes,
  or moving placement/prefetch before the gesture, which spends bandwidth or
  idle CPU up front. #1067 deliberately chose not to spend a phone network's
  bytes on drawings the rider has not reached; I did not reverse that trade
  without Chris.
- Live mode and the #1178 slow-phone harness were not run: this checkout has
  no `qa/slow-phone`, and this harness has no live feed stand-in. Only Network
  mode is measured. The issue's finding was the same in main and live, and the
  attribution above is per script, so the mode does not change which scripts
  own the tasks - but that is an argument, not a run.
- The before/after counts are 2-3 runs per side; the TaskDuration split is
  consistent across all runs, the long-task counts are not.

## Pictures

`shots/` - 390x844, light and dark, after the pinch and at the opening, real
RTD data: rail, station names, letters and route chips draw in every one.
