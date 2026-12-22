# #1063: interaction smoothness on the Mac GPU, after #940, #996, #978 and #979

Date: 2026-12-21. Base: `7b559667` (`main`, `fix(952)`).
Check: `qa/perf/interaction.mjs` (#471, `npm run check:interaction`), six runs,
3 light and 3 dark, 390x844 (Playwright `iPhone 14` profile), CPU slowed 4x.
GPU: `ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)`,
recorded in every raw file (`renderer`). The page is the checkout's `public/`,
served by the check itself on its assigned local port.

Transit was asserted drawn on every page open, not just once per run: every
open (gestures, refresh minute, entering Go with location on and off) recorded
a positive count through `qa/lib/transit-guard.mjs` - **1791 rendered transit
features in light, 1674 in dark**. A page with no transit refuses to run. No
PNG captures are taken by this check; the transit count is its evidence
instead. The guard's red/green cases are `test/transit-guard.test.mjs` (a
blocked map rejects, a drawing map passes).

## Verdict

**The check still fails.** All six runs exit 1: 44 budget breaks in total
(5-10 per run). Every one of the five gestures has at least one first-party
long task over 50 ms in the six runs, and both Live and Go refresh exceed the
16 ms p90 budget in every run. Entering Go never exceeded one camera move.

Frame pacing improved a lot against job 2110 but is still far from 60 fps:
the median p95 per gesture is 83-117 ms and 20-29% of frames are over 50 ms
(2110: p95 250-283 ms for pan/pinch). The idle baseline at 4x CPU on this Mac is itself
about 50 ms (2110), so the absolute frame numbers mix the runner with the map;
the first-party long tasks are the map's own.

## Per gesture, both themes (six runs, 3 per theme)

Each sample is one gesture in one scenario (network/Live/Go at z11/14.5/16);
27 samples per theme and gesture. `median p50`/`median p95` are the medians of
the runs' own frame-gap percentiles; `frames >50 ms` sums all samples.

| theme | gesture | samples | median p50 (ms) | median p95 (ms) | worst p95 (ms) | frames >50 ms | worst frame (ms) | long tasks ours | longest flagged task (ms) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| light | pan1 | 27 | 33.4 | 83.3 | 150 | 827/3766 (22%) | 433.4 | 3 | 114 |
| light | pan2 | 27 | 33.4 | 83.4 | 116.7 | 1120/3905 (29%) | 216.7 | 12 | 107 |
| light | pan3 | 27 | 33.3 | 83.3 | 133.4 | 816/3796 (21%) | 233.4 | 1 | 94 |
| light | zoomIn | 27 | 50 | 100 | 183.3 | 404/1542 (26%) | 200.1 | 1 | 98 |
| light | zoomOut | 27 | 49.9 | 100.1 | 166.6 | 362/1580 (23%) | 216.7 | 1 | 87 |
| dark | pan1 | 27 | 33.4 | 83.3 | 149.9 | 836/3728 (22%) | 400.1 | 6 | 123 |
| dark | pan2 | 27 | 33.4 | 83.4 | 116.6 | 1050/3979 (26%) | 366.7 | 13 | 282 |
| dark | pan3 | 27 | 33.3 | 83.4 | 149.9 | 765/3846 (20%) | 233.3 | 1 | 85 |
| dark | zoomIn | 27 | 50 | 116.6 | 150 | 369/1582 (23%) | 200.1 | 3 | 94 |
| dark | zoomOut | 27 | 49.9 | 100.1 | 216.7 | 366/1556 (24%) | 333.4 | 4 | 106 |

Across both themes: pan1 9 first-party long tasks, pan2 25, pan3 2, zoomIn 4,
zoomOut 4. pan2 is the worst because it is the gesture where the check pushes a
feed update mid-pan. `longest flagged task` is the whole long task's duration,
not our script's share in it; the share is in the trace table below.

## Against job 2110

Job 2110 measured the five #959 Smooth gestures on this Mac with
`qa/959-smooth/measure.mjs` (not the #471 check), 3 runs per gesture per theme.
Its numbers, all six runs per gesture:

| 2110 gesture | median | p95 | longest | frames >50 ms | idle median |
|---|---:|---:|---:|---:|---:|
| pan-downtown | 83.4 | 283.3 | 400.0 | 180/212 | 50.0 |
| pinch-union | 66.7 | 283.3 | 516.7 | 129/195 | 33.4 |
| pinch-alameda | 66.7 | 250.0 | 383.3 | 124/193 | 50.0 |
| fling | 83.3 | 266.6 | 383.4 | 129/156 | 50.1 |
| theme-switch | 116.7 | 1200.0 | 1316.6 | 78/119 | 50.1 |

All five failed at least one budget then. The scripts differ, so only the
direction is comparable:

| Work | job 2110 | now | Note |
|---|---|---|---|
| pan | median 83.4, p95 283.3 | median p50 33.4, p95 83.3 | interaction's three pans, all modes and zooms, both themes |
| pinch | median 66.7, p95 250-283.3 | zoom median p50 50, p95 100-116.6 | wheel zoom now, not a pinch |
| theme switch | median 116.7, p95 1200, longest 1316.6 | median 116.7, p95 350, longest 350 | `qa/1038-theme-gpu/REPORT.md`, current main: the median is flat, p95 and longest improved 3.4-3.8x |
| fling | median 83.3, p95 266.6 | not run | interaction has no fling |

Pinch and fling are a gap in the #471 check, not a pass. The theme switch has no
gesture in it either; #1038's report covers that one on the same GPU.

## Budget breaks, and the work in their slowest frames

From the LoAF dump (`--dump-long`) in the five runs that had it. `ours` is
first-party script time in the long-animation-frame entry; a task is flagged
`ours` when that is at least 25 ms (half the 50 ms budget).

| gesture | worst first-party frame | work named by the trace |
|---|---|---|
| pan1 | 55 ms ours in a 56 ms task (dark, Live z14.5); 39 ms in a 114 ms task (light, Live z16) | `/js/sheets/first.js Xu` - the one-map-query-per-frame settling queue from #979; once `/js/live.js TimerHandler:setInterval` (40 ms) |
| pan2 | 147 ms ours in a 158 ms task (dark, Live z14.5); 97 ms (light, Live z14.5); 112 ms (dark, Go z11) | `/js/live-feed.js EventTargetImpl.onmessage` - the feed update pushed mid-pan; `/js/sheets/first.js Xu` |
| pan3 | 30 ms ours in a 94 ms task (light, Live z11); 27 ms in an 85 ms task (dark, Go z11) | `/js/sheets/first.js Xu` |
| zoomIn | 35 ms ours in a 70 ms task (dark, network z14.5); 28 ms (dark, Live z11) | `/js/sheets/first.js Xu` |
| zoomOut | 50 ms ours in a 51 ms task (dark, network z14.5); 26 ms (dark, Go z14.5) | `/js/sheets/first.js Xu` |

`Xu` is the minified runner of the queued per-view work (it takes one entry a
frame and drops entries from an old view). In every gesture but pan2 it is the
first-party cost that puts a frame over budget. pan2's is the mid-pan feed
message.

## Refresh minute (12 pushes per mode, z14.5)

| run | Live p90 (ms) | Go p90 (ms) | budget |
|---|---:|---:|---:|
| light-1 | 34.4 | 146.4 | 16 |
| light-2 | 35.8 | 27.2 | 16 |
| light-3 | 21.9 | 24.6 | 16 |
| dark-1 | 42.7 | 32.7 | 16 |
| dark-2 | 24.4 | 23.8 | 16 |
| dark-3 | 32.2 | 32.3 | 16 |

Both modes are over the one-frame budget in all six runs, Live by 1.4-2.7x and
Go by 1.5-9.2x (the 146.4 ms is one outlying run). The report's redraw count is
3.8-5.2 per update against DESIGN's one.

One extra dark run with `--profile` (kept out of the six-run table because the
profiler adds overhead) sampled the refresh minute: p90 28.1 ms Live and
39.1 ms Go. Most self time is MapLibre's own frame work (`receive`, `Lt`, `A`,
`Cl`, `updateLayerOpacities`, `commit`, `updateBucketOpacities`) plus garbage
collection. The largest first-party function is `deStack`
(`public/js/live.js:618`) at 55 ms Live and 45 ms Go. So the over-budget
refresh is mostly repeated map work per update, consistent with the 4-5
redraws per update, not one expensive handler.

## Entering Go

Location on: 0-1 camera moves. Location off: 0-1. Budget is 1, so this passes.

## What is not met, and what is

- Runs on the Mac's real GPU, 390x844, both themes, 3 runs per gesture per
  theme, transit asserted: met.
- Report with median/p95/over-50 per gesture against 2110: met here, with the
  script difference stated above.
- One issue per over-budget gesture: the five gesture drafts and a refresh
  draft are in `ISSUES-DRAFT.md`. This job cannot post to GitHub, so they are
  text for the next session, not filed issues.
- The check itself still fails, so this is measurement evidence, not a fix.

Raw results: `raw/` (the six runs), the extra profile run: `profile/`, run logs: `logs/`, aggregation:
`summarize.mjs` (output in `summary.txt`).
