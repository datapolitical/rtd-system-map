# Issue #901: rare "our long task" failures in the interaction check

## What the issue asked

`qa/perf/interaction.mjs` sometimes flags a long task as ours. Each flagged task
was attributed to `vendor/maplibre-gl.mjs FrameRequestCallback` and landed on a
different gesture almost every run (the issue's table: 11 flags over 9 runs, no
cell flagged twice in the same theme). Two things were not known:

- our share of each flagged task (25 ms of 118 ms, or 100 ms of 118 ms), and
- whether the flags are a real trigger in our code or a tail event.

The issue asked for an opt-in `--dump-long` that records the script breakdown of
each flagged task, leaving the budget and the counting alone, and for the
repeated cell (live z14.5 pan2) to be run many times. It also noted that
`window_` pairs a long task with the first overlapping long-animation-frame
(LoAF) entry, which can name a neighbouring frame's scripts.

## What changed

- `qa/perf/interaction.mjs`: `--dump-long`. For each long task flagged ours it
  now records, in the gesture's JSON:

  - `at`: ms from the start of the gesture,
  - `frames`: **every** overlapping LoAF entry (`at`, `ms`, `oursMs`, and each
    non-empty script as `u` (origin-relative URL), `f` (function or invoker) and
    `ms`),
  - `firstOursMs` (what the check's `ours` rule reads today),
    `maxOursMs` and `maxByName` (the largest overlapping frame's first-party
    scripts).

  The `ours` rule (`first-party scripts >= 25 ms` in the first overlapping
  frame), the budgets and the pass/fail lines are unchanged. The console prints
  one dump line per flagged task.
- `qa/perf/README.md`: documents the option.

Without `--dump-long` the JSON is exactly as before (there is no `longDump`
field); with it, dumps appear only on flagged tasks.

## Runs

Six check runs on this Mac (CPU 4x, recorded feed):

| run | theme | scope | result |
|---|---|---|---|
| 1 | light | full (network/live/go, z11/14.5/16) | **1 flag**: network z11 zoomIn, 53 ms, largest script `vendor/maplibre-gl.mjs FrameRequestCallback` |
| 2 | light | full | pass |
| 3 | light | live z14.5 | pass |
| 4 | light | live z14.5 | pass |
| 5 | dark | live z14.5 | pass |
| 6 | light | full | pass |

Run 1 reproduces the issue's symptom exactly (one 53 ms task, MapLibre rAF named
as the largest script, `ours` because first-party scripts summed to >= 25 ms).
It predates `--dump-long`, so it has no breakdown. Runs 2-6 had no flags.

Repeating the cell (live z14.5 pan2, a pan with a feed push in it), one page
each, first-party milliseconds in the overlapping LoAF frames:

- Light, 30 pans: median 0, p90 8, max 20 ms; 0 flags.
- Dark, 30 pans: median 0, p90 7, max 25 ms; **1 flag**: task 89 ms at
  +5593 ms, overlapping LoAF frame 167 ms with 25 ms ours,
  `/js/live-feed.js EventTargetImpl.onmessage` (the feed message handler).
- Dark, 25 more pans with the handler timed: 26 pushes, median 6.1 ms, p90 8 ms,
  max 11.7 ms; none >= 25 ms.
- Light, 10 zoom-in and 10 zoom-out gestures at z11: no first-party entry of
  15 ms or more (max printed 8 ms).

So across about 85 pushes and 20 zoom gestures the 25 ms rule was crossed once,
by 0 ms (exactly 25.0), and never in the same cell twice.

## What the dump shows about our share

To exercise the dump (no real run flagged a task while it existed), a scratch
copy with the `ours` threshold lowered to 5 ms - the durations are unaffected by
the threshold - was run once on network z11. The first-party scripts seen in
dumped frames were:

| script | frames | max | total |
|---|---|---|---|
| `/js/sheets/pmtiles.js Response.arrayBuffer.then` | 2 | 26 ms | 49 ms |
| `/js/sheets/first.js s` | 6 | 7 ms | 34 ms |

At the real threshold, the 26 ms tile-decode frame would flag. MapLibre's
`FrameRequestCallback` was 127 ms at its largest in the same frames, so a
flagged task is still mostly MapLibre with a first-party slice on top.

## Decision

**Tail event, not a trigger at a specific gesture or zoom.** The first-party
work that can cross the 25 ms rule is ordinary main-thread work that happens to
land in a long frame: applying a feed update (`live-feed.js` message handler,
25 ms at 4x CPU) and decoding a PMTiles tile (`pmtiles.js`, 26 ms). Both sit just
at the threshold; their p90 is an order of magnitude lower. Which gesture gets
flagged is decided by when a push or a tile decode lands inside a long MapLibre
frame, not by the gesture or zoom, which is why the same cell never flags twice
in a row.

No budget was raised and no counting changed. If anything is to be fixed next,
it is the cost of those two first-party slices (tile decode on the main thread,
feed apply), not the check; that is a separate Live/tiles issue. `--dump-long`
now makes the next flag readable in one line.

## Caveats

- One real flag captured with a breakdown, plus one before the dump existed.
  The Mac may be shared with other jobs, which adds noise.
- A longer 60-pan dark attempt was stopped: after ~31 pans the page stopped
  producing long tasks (0 per pan), so it was discarded rather than counted.
- The `window_` pairing (first overlapping LoAF entry) is left as it is:
  changing it would change the counting the issue says must not change. The
  dump keeps all overlapping frames, so a future flag does not depend on it.

## Reproducing

```
node qa/perf/interaction.mjs --dump-long --theme light --out qa/.scratch/interaction/full.json
node qa/perf/interaction.mjs --modes live --zooms 14.5 --dump-long --theme dark --out qa/.scratch/interaction/cell.json
```

The probe that repeated pan2 (`qa/.scratch`, not committed) is the source of the
`probe-*.log` files beside this report.
