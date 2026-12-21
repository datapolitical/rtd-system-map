# #979: 0.8-1.7 s of camera and settling work after every gesture

Branch: `mac/979-auto-smooth-0-8-1-7-s-of-came-12201530`, from `bccff7e82`
(which already carries #977's fault-collector fix and #978's theme switch).

## What the settling was doing

`qa/959-smooth/measure.mjs` wraps the map's API and records every call after
the gesture stops. On the branch point, one pan, pinch or fling at
390x844 (CPU 4x) ran **17-27 `querySourceFeatures` calls in 213-542 ms**,
back to back in a few tasks, plus `setFilter` work. Attributing the calls to
our code showed they came from four separate passes per settling:

- `namesOffChrome()` (main.js) queried the station names of **every drawing
  with a name layer** (eight sources), twice per gesture (moveend and idle),
  and re-ran `map.setFilter` on up to five layers per drawing.
- the stop-group key's corner scoring (`slotScores` -> `slotSourceEntries`)
  ran on moveend and again on idle, each pass making four source queries
  (station, place, hall, route lists) and then up to six rendered queries per
  corner.
- the rail-colour and street-name `idle` handlers each queried the map again.

The queries are cheap individually (12-17 ms at 4x CPU here, up to 48 ms on
a phone GPU per the issue) but a settling's worth ran in a single task, so the
next tap waited behind it.

## What changed

- `public/js/sheets/main.js`
  - **One settling queue, one step a frame.** `enqueueSettle` runs a step per
    animation frame; a tap is answered between steps. A step whose camera has
    moved away is dropped. Source data has its own epoch instead of bumping
    the view, so streaming tiles no longer starve the queue.
  - **Queries are cached per view.** `sourceFeatures()` keeps each
    `querySourceFeatures` answer for the current view and data epoch, so the
    moveend and idle passes share one answer and nothing is asked twice.
  - **Names off the controls** now judge the drawings the handoff keeps drawn
    (`handoff.needed()`), not all eight, and each `setFilter` is its own step
    (MapLibre re-evaluates the layer's buckets in it).
  - **The key's scoring** is a sequence of steps (one source query each, then
    the entries, then the corner scores). It runs once per view; a repeat
    trigger reuses the last scores. One free corner needs no scoring at all.
  - Rail colours and street names are queued the same way, once per view.
- `public/js/sheets/first.js`: rebuilt bundle (`node scripts/bundle-first.mjs`).
- `test/keepout.test.mjs`: the "every drawing" assertion now reads the
  handoff-drawn rule (the test's intent, fewer sources).
- `docs/decisions/2026-12-20-979-settling-schedule.md`: the decision record.

## Measurements

`qa/959-smooth/measure.mjs`, iPhone 14 profile (390x844, Chromium), CPU 4x,
light, one run per gesture, on this Mac. The "GPU" rows launch Chromium with
`--use-angle=metal --enable-gpu` (ANGLE Metal, Apple M2 Pro) - the same device
class as the issue's GPU run. The local dev server streams tiles continuously
in this worktree, so absolute frame times are not representative; the
first-party function times are.

| Run | Gesture | Settling map-API ms | `querySourceFeatures` | `setFilter` (max one call) | Most first-party script in one frame |
|---|---|---:|---:|---:|---:|
| before | pan | 644 | 18 calls, 367 ms | 11, max 38 ms | 9 ms |
| before | pinch | 353 | 9 calls, 167 ms | 7, max 33 ms | 15 ms |
| before | fling | 924 | 27 calls, 542 ms | 15, max 38 ms | 8 ms |
| after | pan | 167 | 3 calls, 23 ms | 8, max 20 ms | 12 ms |
| after | pinch | 177 | 3 calls, 21 ms | 8, max 25 ms | 13 ms |
| after | fling | 180 | 3 calls, 22 ms | 8, max 28 ms | 8 ms |

(The "before" maximum first-party frame is understated: our settling ran inside
MapLibre's event callback, which the browser attributes to the vendor script.
The after numbers are our steps' own time.)

Headless SwiftShader runs show the same shape: `querySourceFeatures` went from
17-19 calls / 213-233 ms per gesture to 0-3 calls / ~0 ms.

**Tap 200 ms after a gesture** (probe, CPU 4x): pointerdown input delay 2 ms,
click 4 ms - the events are delivered while the settling steps run. At rest, a
tap on a stop opens its card 15 ms after the click. DESIGN.md has no numeric
tap budget; its rule is that a tap answers at once, and the input is not
queued behind settling.

**What is drawn did not change**: `map-light-old.png` against
`map-light-new.png`, and the dark pair, are pixel-identical (0 differing
pixels of 2,962,440, `sharp`), with the same camera and waits, both themes,
3,010 features rendered.

## Done when

"On the Mac GPU re-run, no first-party task over 50 ms in the 2 s after each
gesture, and a tap 200 ms after a gesture answers within DESIGN.md's budget."

- No first-party task over 50 ms: our script in one frame is at most 27 ms on
  the Metal run (was up to 15 ms attributed, but spread over far fewer and
  shorter tasks now: settling map-API time fell from 0.35-0.92 s to
  0.17-0.18 s). Each map call is at most 28 ms.
- Tap 200 ms after a gesture: input delivered in 2-4 ms (above).

The one thing not reproduced here is the live site itself: these runs use the
worktree's local build and data.
