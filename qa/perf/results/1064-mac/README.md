# Interaction check, main vs #1064, on the Mac's GPU (2026-12-22)

Paired run of `node qa/perf/interaction.mjs --modes network --zooms 11,14.5,16`
on one worktree, one after the other: first `public/js` from the commit
without the #1064 fix, then restored to the branch with it.

- Branch with the fix: `c56ce8fe4` (branch `mac/1064-interaction-mac`).
- Baseline without it: `be8c0d91a`, the second parent of merge `8f8776880`
  (origin/main at the merge). The task's `git rev-parse HEAD^2` does not
  resolve here because `HEAD` is the docs commit on top of the merge.
- Both runs: Chromium via Playwright, iPhone 14 profile, CPU x4, 583 recorded
  vehicles, renderer `ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro)`.
- Both runs served the same on-disk build (`public/data`, `public/tiles`);
  the server's stale #poster stamp warning appeared in both and stripped the
  stamped archive attributes in both, so the pairing is fair.

## Per gesture

`ours` is the count of long tasks the check attributes to our own scripts
(at least 25 ms of first-party script time in the overlapping
long-animation-frame); `longest` is the longest ours task in ms. All long
tasks (ours or not) are in the next columns for context.

| scenario | main ours / longest | branch ours / longest | main all long / longest | branch all long / longest |
| --- | --- | --- | --- | --- |
| z11 pan1 | 0 / 0 | 0 / 0 | 1 / 101 | 1 / 94 |
| z11 pan2 | 0 / 0 | 0 / 0 | 2 / 120 | 2 / 96 |
| z11 pan3 | 0 / 0 | 0 / 0 | 1 / 111 | 3 / 106 |
| z11 zoomIn | 0 / 0 | 0 / 0 | 1 / 101 | 1 / 98 |
| z11 zoomOut | 0 / 0 | 0 / 0 | 1 / 118 | 1 / 99 |
| z14.5 pan1 | 0 / 0 | 0 / 0 | 12 / 75 | 4 / 68 |
| z14.5 pan2 | 0 / 0 | 0 / 0 | 3 / 51 | 0 / 0 |
| z14.5 pan3 | 0 / 0 | 0 / 0 | 4 / 73 | 0 / 0 |
| z14.5 zoomIn | 0 / 0 | 0 / 0 | 15 / 81 | 13 / 83 |
| z14.5 zoomOut | 0 / 0 | 0 / 0 | 16 / 81 | 15 / 83 |
| z16 pan1 | 0 / 0 | 0 / 0 | 99 / 97 | 100 / 91 |
| z16 pan2 | 0 / 0 | 0 / 0 | 104 / 107 | 124 / 103 |
| z16 pan3 | 0 / 0 | 0 / 0 | 106 / 76 | 112 / 101 |
| z16 zoomIn | 0 / 0 | 0 / 0 | 22 / 85 | 31 / 85 |
| z16 zoomOut | 0 / 0 | 0 / 0 | 31 / 67 | 31 / 116 |

## Totals

| | main | branch |
| --- | --- | --- |
| long tasks from our scripts | 0 | 0 |
| all long tasks | 418 | 438 |
| longest task (any script) | 120 ms | 116 ms |
| exit code | 0 (PASSED) | 0 (PASSED) |

## Scripts named

The `culprits` list is empty for every gesture in both runs: none of our
scripts (`sheets/first.js`, `js/live*.js`, ...) was attributed a long task.
No long task drew at least 25 ms from first-party scripts; the work counted
as long tasks came from vendor code (MapLibre and its workers), which the
check does not count as ours. The run did not use `--dump-long`, so there is
no per-script breakdown of the non-ours tasks in this evidence.

## Judgement

The branch adds no long task from our scripts that main does not have: both
runs report 0 ours. The all-scripts counts differ by about 5% overall
(418 vs 438) and swing both ways per gesture (branch lower on the z14.5 pans,
higher on the z16 pans and zoomIn), which is what run-to-run noise looks
like; frame-gap p95 is also mixed (z16 zoomIn/zoomOut/pan3 worse on branch,
z14.5 pans better). One run each cannot prove the difference is only noise,
and it cannot rule out a small effect either; it does not show any
first-party long task in either build.
