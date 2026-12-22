# Issue drafts from #1063

This job cannot post to GitHub, so these are text for the next session to file.
Each is one over-budget gesture from the six-run set in `REPORT.md` (base
`7b559667`, `qa/perf/interaction.mjs`, 390x844, CPU 4x, ANGLE Metal on the M2
Pro, 3 light + 3 dark runs). "Flagged ours" means first-party script time in a
long-animation-frame entry was at least 25 ms; the named script is the largest
one in the overlapping frame, which can be vendor even when our share is over
the line.

Shared evidence: `raw/*.json` and `summary.txt` in this folder.

## 1. pan1

**Title:** Smooth: pan1 still runs first-party long tasks (up to 123 ms) on the Mac GPU

**Body:**
On `main` `7b559667`, 3 light + 3 dark runs of the #471 interaction check:
pan1 had 9 long tasks flagged ours (3 light, 6 dark). The longest flagged task
was 114 ms light and 123 ms dark.

Traced frames:
- dark Live z14.5: 56 ms task, 55 ms ours, all `/js/sheets/first.js Xu` (the
  #979 one-map-query-per-frame settling queue).
- light Live z16: 114 ms task, 39 ms ours in `Xu`, beside 73 ms vendor.
- dark Go z16: 88 ms task, 40 ms ours in `/js/live.js TimerHandler:setInterval`,
  beside 63 ms vendor.

DESIGN "Smooth in use": during a pan or zoom no task of ours runs over 50 ms.
`Xu` is the recurring first-party cost; the Live timer is the other one.

**Done when:** 3 light + 3 dark runs show zero first-party long tasks in pan1
at every mode and zoom.
Estimate: 30 min of agent time.

## 2. pan2

**Title:** Smooth: pan2 runs 147 ms of the feed handler mid-pan on the Mac GPU

**Body:**
pan2 is the gesture where the check pushes a feed update while the pan is in
flight. It had 25 long tasks flagged ours in the six runs (12 light, 13 dark);
the longest flagged task was 107 ms light and 282 ms dark.

Traced frames:
- dark Live z14.5: 158 ms task, 147 ms ours in
  `/js/live-feed.js EventTargetImpl.onmessage`, beside 51 ms vendor.
- light Live z14.5: 107 ms task, 97 ms ours in the same handler.
- dark Go z11: largest overlapping frame 112 ms ours in
  `/js/sheets/first.js Xu`, beside 134 ms vendor.

So the mid-pan feed message is the biggest first-party block, with the settling
queue second. DESIGN requires each feed update to land at once, mid-gesture
too, without a task of ours over 50 ms.

**Done when:** 3 light + 3 dark runs show zero first-party long tasks in pan2,
with the mid-pan update still applied (vehicles still move).
Estimate: 40 min of agent time.

## 3. pan3

**Title:** Smooth: pan3 runs first-party long tasks (up to 94 ms) on the Mac GPU

**Body:**
pan3 had 2 long tasks flagged ours (1 light, 1 dark); the longest flagged task
was 94 ms light and 85 ms dark.

Traced frames:
- light Live z11: 94 ms task, 30 ms ours in `/js/sheets/first.js Xu`, beside
  63 ms vendor.
- dark Go z11: 85 ms task, 27 ms ours in `Xu`, beside 56 ms vendor and several
  MapLibre worker messages.

**Done when:** 3 light + 3 dark runs show zero first-party long tasks in pan3.
Estimate: 25 min of agent time.

## 4. zoomIn

**Title:** Smooth: zoomIn runs first-party long tasks (up to 98 ms) on the Mac GPU

**Body:**
zoomIn had 4 long tasks flagged ours (1 light, 3 dark); the longest flagged
task was 98 ms light and 94 ms dark.

Traced frames:
- dark network z14.5: 70 ms task, 35 ms ours in `/js/sheets/first.js Xu`.
- dark Live z11: 79 ms task, 28 ms ours in `Xu`, beside 49 ms vendor.
- dark Live z16: 94 ms task, 26 ms ours in `Xu`, beside 66 ms vendor.

The light 98 ms break is from the run without `--dump-long`, so it has no
script list; the dump runs all name `Xu`.

**Done when:** 3 light + 3 dark runs show zero first-party long tasks in
zoomIn.
Estimate: 25 min of agent time.

## 5. zoomOut

**Title:** Smooth: zoomOut runs first-party long tasks (up to 106 ms) on the Mac GPU

**Body:**
zoomOut had 5 long tasks flagged ours (1 light, 4 dark); the longest flagged
task was 87 ms light and 106 ms dark.

Traced frames:
- dark network z14.5: 51 ms task, 50 ms ours in `/js/sheets/first.js Xu`.
- dark Go z14.5: 52 ms task, 26 ms ours in `Xu`, beside 77 ms vendor and
  several 25-27 ms MapLibre worker messages.

**Done when:** 3 light + 3 dark runs show zero first-party long tasks in
zoomOut.
Estimate: 25 min of agent time.

## 6. Refresh (Live and Go)

**Title:** Smooth: a feed refresh costs 22-43 ms p90 (Live) and 24-146 ms (Go) against a 16 ms budget

**Body:**
In all six runs, the minute of 12 pushes at z14.5 was over the one-frame
budget: Live p90 21.9-42.7 ms, Go p90 23.8-146.4 ms. The map redrew 3.8-5.2
times per update; DESIGN says one timer drives both and the map redraws once.

A seventh dark run with `--profile` (excluded from the table because the
profiler adds overhead) gave p90 28.1 ms Live and 39.1 ms Go. Most self time is
MapLibre frame work (`receive`, `Lt`, `A`, `Cl`, `updateLayerOpacities`,
`commit`, `updateBucketOpacities`) plus GC; the largest first-party function is
`deStack` (`public/js/live.js:618`), 55 ms Live and 45 ms Go.

So this looks like repeated map work per update rather than one slow handler:
fewer redraws per update is the likely fix.

**Done when:** 3 light + 3 dark runs show Live and Go refresh p90 under 16 ms,
with one redraw per update.
Estimate: 45 min of agent time.
