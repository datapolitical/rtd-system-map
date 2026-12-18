# Interaction budget check against main, 2026-12-18

Run as a Mac job on Chris's Mac (Apple Silicon), from a fresh worktree on
`mac/interaction-main-1218`, no code changes.

- Commit: `1fb29a534e630cd008fba8b5523f0e8905c101ec` (`fix(screen): drop the
  retired muse-ember route (#883)`)
- Check: `PORT=8788 node qa/perf/interaction.mjs`
  (`npm run check:interaction`, #471), iPhone 14 profile, CPU slowed 4x, real GPU
- Renderer, from a Chromium launched with the same `chromiumArgs()` as the check
  (`qa/perf/browser-args.mjs`: `--use-angle=metal --ignore-gpu-blocklist
  --enable-gpu-rasterization`):
  `ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)`,
  vendor `Google Inc. (Apple)`. No SwiftShader.
- Transit features drawn: 583 recorded vehicles in the feed and 583 features in
  the Live/Go source; the off-screen ring at downtown held 24-272 vehicles with
  0 missing. The check waits for a non-empty source before each mode's gestures.
- Raw JSON: `qa/.scratch/interaction-main-1218/result.json` (git-ignored).
  Result: **FAILED, 7 budget breaks**.

The script has no theme option, so only the site's default theme was run; there
is no second theme to report.

## Budgets (DESIGN.md, "Smooth in use")

| Budget | Measured | Result |
| --- | --- | --- |
| During a pan or zoom, no task of ours over 50 ms | 0 long tasks from our scripts in all 45 gestures (longest browser long task 214 ms, all attributed to browser/vendor work) | PASS |
| A Live/Go refresh costs under one frame (16 ms) of main-thread time, CPU 4x (p90) | Live p90 **83.9 ms** (median 9.3, max 88.2); Go p90 16.0 ms (median 11.8, max 25.5) | Live **FAIL**, Go PASS (at the limit) |
| Entering a mode settles in one camera move | Go, location on: 1; location off: 1 | PASS |
| Each feed update lands at once, mid-gesture too: a vehicle jumps to its new position | **0 of 583** vehicles changed during the pan or afterwards, in all 6 Live/Go scenarios | **FAIL** (see note) |
| Vehicles just off screen are already drawn before a pan | 0 of 266 (z11), 0 of 47 (z14.5), 0 of 24 (z16) missing, Live and Go | PASS |

The 7 reported breaks are the 6 "no vehicle moved during the pan" rows and
Live's refresh p90.

## Frame gaps and long tasks per scenario

Five gestures (pan x3, zoom in, zoom out) per row. `p95` is the worst gesture's
95th-percentile frame gap; `worst` the worst single gap.

| Mode | Zoom | Frames | p95 (ms) | Worst (ms) | Gaps > 50 ms | Long tasks | Ours | Longest (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| network | 11 | 699 | 33.4 | 66.7 | 1 | 1 | 0 | 78 |
| network | 14.5 | 680 | 50.0 | 166.7 | 5 | 4 | 0 | 182 |
| network | 16 | 664 | 33.4 | 200.0 | 8 | 8 | 0 | 204 |
| live | 11 | 702 | 50.0 | 83.3 | 4 | 3 | 0 | 79 |
| live | 14.5 | 687 | 50.1 | 133.2 | 11 | 6 | 0 | 128 |
| live | 16 | 670 | 50.0 | 216.7 | 12 | 11 | 0 | 214 |
| go | 11 | 703 | 50.0 | 83.3 | 4 | 8 | 0 | 84 |
| go | 14.5 | 705 | 33.4 | 183.3 | 4 | 3 | 0 | 190 |
| go | 16 | 688 | 33.4 | 200.1 | 6 | 6 | 0 | 208 |

## Refreshes (one minute of pushes, 12 per mode, z14.5)

| Mode | Median (ms) | p90 (ms) | Max (ms) | Redraws per update |
| --- | --- | --- | --- | --- |
| live | 9.3 | 83.9 | 88.2 | 3.5 |
| go | 11.8 | 16.0 | 25.5 | 3.6 |

DESIGN also says one timer drives both and the map redraws once per update;
3.5-3.6 redraws per update were measured. The script reports this but has no
budget for it.

## Note on the "no vehicle moved" breaks

This looks like the harness's message format, not evidence that buses do not
move. `qa/perf/interaction.mjs`'s `feedMessage()` sends `kind: 'update'`
messages carrying a full `vehicles.list` and no `changed` array, while
`public/js/realtime.js:280` (`applyMessage`, the #544 delta protocol) applies an
update only through `m.changed` / `m.gone` / `m.seen`. The page therefore
accepts the update's `seq` but keeps every old row, which is exactly the
0-of-583 result, in every Live/Go scenario at every zoom. The off-screen and
refresh measurements above do not depend on that message path. This was not
changed here (the job was read-only); it needs a harness fix that sends
`deltaMessage()`-shaped updates.
