# 2026-12-21: settling steps run in idle time, split so none is a long task (#1084)

## Issue

#979 scheduled a settling's map queries one per animation frame, but a frame's
task also holds MapLibre's render: a 27-62 ms query beside it still made a
first-party long task of ours. The real-GPU re-measure for #1063 showed the
same function (`Xu`, the queue's pump) as the recurring first-party cost in
pan1, pan3, zoomIn and zoomOut, 25-55 ms of ours per flagged frame and tasks up
to 123 ms. At z16 the stop-group key's four corners were 64 ms in one step, and
`map.getStyle()` serialization was ~30 ms of every corner step.

## Decision

- **Idle time, one step a frame.** `public/js/sheets/settle-queue.js` (new)
  runs the queue from `requestIdleCallback` (`setTimeout` where it is absent),
  gated to at most one step per frame. A step still belongs to a view, is
  dropped when the camera leaves it, and steps stay in order; a step that
  queues more work cannot run it in the same task.
- **Street names, one layer a step.** The single rendered query over four
  layers is now one query per layer; the street-name filter is applied once
  from the same union.
- **Key scoring, split and read once.** Source-entry intersections are
  computed for all four corners in one pass; the layer lists come from the
  public layer order instead of `map.getStyle()`; each corner is its own step.
- No budget in `qa/perf/interaction.mjs` changed.

## Evidence

Mac GPU (the real-GPU lane was down; this is GitHub's macOS runner, ANGLE
Metal on an Apple Paravirtual device), 390x844, CPU 4x, `qa/perf/interaction.mjs`,
3 light + 3 dark runs interleaved so the shared machine's load hits both sides.
Flagged-ours long tasks in pan1/pan3/zoomIn/zoomOut, summed over six runs:

| gesture | before (main 3d8ad137) | after |
|---|---:|---:|
| pan1 | 39 | 7 |
| pan3 | 27 | 6 |
| zoomIn | 12 | 1 |
| zoomOut | 14 | 0 |

Worst first-party task: pan1 250 -> 114 ms, pan3 332 -> 107, zoomIn 170 -> 76,
zoomOut 153 -> 0. Median frame p95 did not get worse (133.3 -> 133.3, 116.8 ->
116.7, 133.3 -> 116.7, 133.3 -> 116.7 ms) and frames over 50 ms fell for every
gesture. The remaining first-party entries are single settling callbacks in a
frame (`i`) and Live's feed handler (`live-feed.js onmessage`, #1085), not a
settling's whole set.

A settling-step probe on the M2 Pro (network z14.5/z16) put the largest step
at 34 ms before these changes and 20 ms after, with the key's layer context at
0 ms. The check's settled-state assertions still hold for every run: off-screen
vehicles drawn 0 missing of 4074, every vehicle moved during the pan in the
before runs and in five of six after runs (one `go z16` run missed the
mid-pan feed update, a timing-sensitive check also seen on software GL).
