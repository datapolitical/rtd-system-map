# 1076 - keeping names off the controls without a filter per layer

Branch `ao/name-filter-perf/root`, built from main after #1065. The measurement harness
and the 13 judged overlaps are #1065's, kept in `docs/evidence/1065-names-off-chrome`.

## The cost #1065 measured

`namesOffChrome` (main.js) keeps station names, their letters, chips and arrows off the
page's controls and the screen edge. After #972 it put the held `nid`s into each layer's
filter with `map.setFilter`. On the Mac's real GPU (M2 Pro, Metal) at 390x844, light and
dark, 20 pans + 10 zooms:

| | main (#1065) |
|---|---|
| names work per gesture, median | 44.2 ms (light) / 43.5 ms (dark) |
| `setFilter` calls per gesture, median | 9 |
| ms in `setFilter`, median | 37.5 / 36.1 |
| placement passes, on / off | 36 / 22 |
| extra placement passes | +14 |
| extra placement ms, median | +75.1 / +93.4 |
| gestures with a frame over 50 ms | 2 of 30 (each theme) |

`map.setFilter` is not just a filter write: `Style._updateLayer` marks the layer's whole
source `reload`, and `Map.setFilter` calls `_update()` at once, so each call re-parses the
drawing's tiles and forces a placement pass. Nine calls a gesture is nine of those.

## The fix

- `nid` is promoted to each sheet feature's id (`promoteId: 'nid'`, style.js), so one
  station's name, letters, chips and arrow share it.
- The name, letter, chip, square and pointer layers read feature-state in their **paint**
  (`offName`, `offLetter`, `offChip`, `offPointer`), hiding ink and halo by colour. Colour,
  not opacity, so the drawing handoff's crossfade (which owns opacity) is untouched.
- `namesOffChromeFor` gathers the held set once (`nameChromeHeld`, keepout.js) and sends
  only what changed, all drawings' changes in one frame (`flushNameChrome`). A state write
  is not a tile reload and does not re-place symbols.
- The edge test now judges only names that reach the screen (keepout.js, `edgeLabels`): a
  name wholly outside is neither cut nor under a control, and dropping it was rewriting
  the filter for names no rider could see.

## After (same Mac GPU, same 20 pans + 10 zooms, both themes)

| | after |
|---|---|
| names work per gesture, median | 6.6 ms (light) / 7.0 ms (dark) |
| of that: source query | 4.8 / 5.3 |
| of that: held-set pass | 1.4 / 1.5 |
| of that: state write | 0.1 |
| state steps per gesture, median | 1 (32 writes over 30 gestures) |
| placement passes, on / off | 23 / 21.5 (light), 23 / 22 (dark) |
| extra placement passes | +1.5 / +1 |
| gestures with a frame over 50 ms | 0 of 30 (each theme) |

The filter-and-placement cost this issue is about is gone: 9 filter calls -> 1 state step,
0.1 ms, and +14 placement passes -> +1. What is left of the 6-7 ms is the source-feature
query (`namesOf`, 5 ms), which is not a filter change and was there before.

## Behaviour kept

Pin screen check on the Mac (`--set pins --only p05,p06`, 7 views, 0 errors) on
`8879ae6ac` (before the whole-district chip restore below): **11** `label-under-control`
labels, every one a note (letter chips and basemap names) as in #1065's 13, **no
station-name fault**, and **0** `name-missing`. The run's records are
`screen-findings.json`. The final code restores the whole-district chip (#925), which can
bring back at most the two chip overlaps it removed, still within the 13.

A MapLibre bug can log `this.expression.evaluate is not a function` while layers are
re-added during a source reparse (maplibre #9258/#9259); it did not stop the run above,
but it is the reason the hiding uses colour and only stable layers.
