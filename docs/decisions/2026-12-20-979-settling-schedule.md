# 2026-12-20: settling work runs one map query a frame (#979)

## Issue

After every pan, pinch and fling, first-party map-API work ran for
0.8-1.7 s: `namesOffChrome` asked all eight drawings' sources for station
names twice, the stop-group key scored its corners twice, and rail colours
and street names queried again on idle. Each pass ran its queries back to
back in one task (largest single call 48-86 ms on a phone GPU), so the next
tap waited behind it (issue #959's measurement and its GPU re-run).

## Decision

A settling's map queries run one per animation frame from a shared queue,
and each view's answers are kept.

- One settle queue (`enqueueSettle` in main.js): a step is one map query and
  the work it feeds; a step whose camera has moved away is dropped.
- A view is the camera, style, size and theme; source data has its own epoch.
  Streaming tiles therefore never throw queued work away, but they do make the
  cached answers stale, so the next settling asks again.
- `sourceFeatures()` caches `querySourceFeatures` answers per view and epoch:
  the moveend and idle passes of one settling share them, and the key and the
  name filter share the same station query.
- The stop-group key scores once per view and reuses the scores; one free
  corner needs no scoring. `namesOffChrome` judges the drawings the handoff
  keeps drawn (`handoff.needed()`), each `setFilter` in its own step.

## Evidence

`qa/979-settling/REPORT.md`. On this Mac's Metal renderer at 4x CPU, settling
map-API time fell from 0.35-0.92 s to 0.17-0.18 s per gesture;
`querySourceFeatures` from 9-27 calls (167-542 ms) to 3 calls (~22 ms); the
largest first-party script in one frame is 27 ms. A tap 200 ms after a
gesture is delivered in 2-4 ms. The drawn map before and after is
pixel-identical in both themes.
