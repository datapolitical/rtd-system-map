# #970: taps answer late during and just after load

## What could and could not be read

`gh issue view 970` was not available in this job: it answers HTTP 401 and the job's
rules forbid working around GitHub access. The issue's own done-when was therefore
not read. This work follows the issue title ("Taps answer 1.2-3 s late during and just
after load: measure on a real GPU, then fix the long tasks"), DESIGN.md "Smooth in use"
and docs/verification.md. If the issue's acceptance criteria are narrower or wider,
this is the part I could act on.

## Method

`measure.mjs` in this folder: serves `public/` on PORT 8788 (`qa/perf/serve-range.mjs`,
range requests for PMTiles), Chromium at the iPhone 14 profile with the Mac's real GPU
(`--use-angle=metal`, verified per run as `ANGLE (Apple, ANGLE Metal Renderer: Apple M2
Pro)`), CPU slowed 4x, service workers blocked. It taps the map on a ring every
400 ms from the first moments of the load through 8 s after it and records event-timing
input delay (`processingStart - startTime`), long tasks, long animation frames with
their scripts, the map's click handlers and the page's marks, plus a CPU profile.

The build was served from the local checkout. `public/tiles` had been emptied by an
earlier `npm run dev` recut that died mid-run, so it was recut from the existing
`public/data` (`node scripts/tiles.mjs`); that output is git-ignored and not committed.

## Result (CPU 4x, real GPU, light and dark)

| run | worst task in the 1.5 s after `rtd:load` | worst of it in our code | tap input delay after load, p90 / worst | during load, p90 / worst |
|---|---|---|---|---|
| before, light | 525 ms | 511 ms | 555 / 556 ms | 180 / 215 ms |
| after, light | 158 ms | 74 ms | 268 / 290 ms | 237 / 340 ms |
| before, dark | 601 ms | 506 ms | 917 / 919 ms | 221 / 318 ms |
| after, dark | 158 ms | 68 ms | 331 / 351 ms | 178 / 277 ms |

The install window's total main-thread time fell from 1,573 to 1,390 ms (light) and
1,521 to 1,339 ms (dark); what is left there is mostly MapLibre's own rendering while
tiles stream in. Runs on this shared Mac vary by roughly 10-20%; the full records are
in `runs/`.

Attribution before the change: the 855 ms task at 4x CPU right after load was
`addOtherSheets` (main.js): 74 ms building the full style, 448 ms adding 366 layers
one by one, 3 ms attaching them. The tap queued behind it answered ~720 ms late.

## What changed

- `public/js/sheets/drawing-handoff.js`: `installDrawingLayers`'s per-layer work is
  `installOne`; new `installDrawingLayersSoon(map, specs, { budget, afterSlice })`
  runs the same loop in ~10 ms slices, yielding to the event loop (setTimeout, which
  still runs in a hidden tab) until every layer is in.
- `public/js/sheets/main.js`: `addOtherSheets` awaits the sliced install and attaches
  each slice (`handoff.attachLayers`), so a layer is gated as soon as it exists.
- `public/js/sheets/first.js`: rebuilt bundle.
- `test/drawing-handoff.test.mjs`: a clock that advances per layer shows each slice
  stays within budget, every slice is attached, and the final order is the full
  style's order (the one-shot install spends all 100 in one turn).

## No visual change

Old bundle (HEAD) against new, same cameras, both themes, 390x844 at DPR 3, real RTD
data: opening, z12, z14, z16 - **0 changed pixels in all 8 views** (`captures/`, 4 pairs
kept; the diff of every view is in the report above).

## Checks

- `node --test test/drawing-handoff.test.mjs`: 20/20 pass.
- `npm run check:interaction` (network mode, the official "Smooth in use" check):
  PASSED, 0 long tasks of ours during pans/zooms at z11, z14.5 and z16.
- `npm test`: 2,093 tests, 2,090 pass, 3 skipped, 0 fail.

## What remains

After the fix, tap delays after load are bounded by MapLibre's own render work
(100-600 ms at 4x CPU on this DPR-3 profile while tiles load), not by our scripts;
the idle handlers (names off chrome, town names, rail colours) still make 50-130 ms
tasks at 4x. Nothing here is under 50 ms at 4x CPU in every frame - that would mean
reducing what the opening view draws, which is a design decision, not this fix.
