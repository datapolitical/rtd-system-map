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

## Merge verification (against current main, which includes #996's cold-pinch cover)

PR #983 was cut before #996; the branch was merged with origin/main (merge commit, no
rebase) and `drawing-handoff.js` keeps both: #996's wide cover held through moves,
from moveend to idle, and while the active drawing cannot paint, and #970's sliced
install. `first.js` was rebuilt with `scripts/bundle-first.mjs`, never hand-merged.
Paired runs: main (base) against the merged branch (final), one runner, via
`qa/970-tap-latency/merge-verify.sh 19cf28226`.

Tap input delay, p50/p90 ms (n in parentheses), Chromium on the Mac's real GPU
(ANGLE Metal, Apple M2 Pro), iPhone 14 profile, CPU 4x:

| run | during load | after load |
|---|---|---|
| base light | 118.1 / 220.2 (21) | 571.7 / 757.8 (9) |
| final light | 109.1 / 143.7 (21) | 211.0 / 319.6 (9) |
| base dark | 93.5 / 223.9 (21) | 574.8 / 781.3 (9) |
| final dark | 107.8 / 285.4 (21) | 88.9 / 162.3 (9) |

The ~465 ms our-code long task right after the first sheet (base: 468/464 ms,
`first.js au`) is gone (final: 13/0 ms); the remaining worst tasks are MapLibre's own
render work while tiles stream in. During-load dark p90 is noisy (285.4 against
223.9, p50 107.8 against 93.5); its after-load figures are far better.

Pixel identity, same 8 views, HEAD bundle against main's: **0 changed pixels in all
8** on the real GPU too (`runs/merge-verify/summary.txt`, `same.log`, and the four
`run-*.json` records with renderer strings).

### The pinch check on the merged branch

zooms and pinches right after `sheetsReady` run while the install is still going,
which the one-shot install never allowed. On one GitHub runner (software GL), main
failed 2 of 10 zoom-handoff tests and the merged branch 8 of 10. Two things were
wrong, and both are fixed:

- The install walked the style backwards, so the whole-district drawing - #996's
  fallback cover - was installed last, and a pinch in the middle had nothing to
  fall back on. It now installs in style order, bottom to top; the final order is
  unchanged (the unit test checks it).
- The zoom-handoff spec read the style's layer list once, at `sheetsReady`. With a
  sliced install that list is stale by design, so at z16 it queried only the
  opening drawing's layers and reported "frames without the map drawing" while the
  map drew the cover. It now re-reads the lists when the style grows; no assertion
  changed.

An earlier paired run (two reps a side, alternating, zoom-handoff, steps and key)
gave base 4 failed and final 4-5; but those pairs swapped only two files, and once
#1026 rewrote main.js that was no longer main. Rerun against main's whole `public/`
with the same qa spec on both sides: main fails 8 of 10 zoom-handoff tests and this
branch fails the same 8, in both reps (cold pinch and ease at Alameda and Boulder,
both themes, `frames without expected labels`). The check is red on main on a
software-GL runner; the branch is no worse. Both fail the same four on
every rep - "a continuous zoom sweep keeps a transit drawing visible through the
handoffs" and the Alameda cold pinch's "frames without expected labels", light and
dark - which fail the same way on main on this runner. The fifth final failure was
a transient MapLibre symbol-draw TypeError that also appears in main's logs.
