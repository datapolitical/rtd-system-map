# #978: switching theme blocks the page for 0.8-1.3 s

Branch: `mac/978-auto-smooth-switching-theme-b-12200530`, from `a35ef1e8e`.

## What the handler was doing

`changeTheme` (public/js/sheets/main.js) called `map.setStyle(mapStyle(next))` in
the click handler. MapLibre's `Style.setState` serializes the whole 421-layer
style, deep-clones the next one and diffs every layer, then applies ~816 paint
property sets and 44 layout sets (8 light-only rail-casing layers removed going
to dark). At 4x CPU that is one task, measured here at 397 ms with the click's
first-party script at 434 ms; the 959 report measured 835-1288 ms of first-party
click script on the live build, its worst whole task 1945 ms with the frame.

Two further costs were found by profiling:

- After the style swap, `setPick(picked)` re-ran the pick's queries and DOM
  work inside the same task, though a theme change changes no pick.
- Every `querySourceFeatures(..., { filter })` makes MapLibre validate the
  filter, and `Style._validate` calls `style.serialize()` first: 28 calls and
  ~390 ms at 4x CPU after one paint change. Our filters are built by our own
  code and need no schema validation.

## What changed

- `public/js/sheets/main.js`
  - `changeTheme` builds the two theme styles and diffs them itself
    (`themePlan`): paint, layout, filter, and layer add/remove only. Anything
    else (a source or a structural change) still falls back to `setStyle`.
  - The drawings on screen (`handoff.needed()`) recolour in the tap's task;
    the other drawings follow one per animation frame, so no task carries all
    of them. The DOM theme and button state change first, so the tap answers.
  - The style last made for a theme is kept (`themeStyle`) and reused when the
    map's layer list still matches it; it is warmed in idle time after load.
  - No `setPick`/live/locate re-install after a theme change: the style is not
    replaced, so nothing was lost.
  - `validate: false` on the four `querySourceFeatures` calls that pass our own
    filters.
- `public/js/sheets/theme-switch.js`: the plan (pure) and its application,
  so both are testable away from the map.
- `public/js/sheets/drawing-handoff.js`: `needed()` exposes the drawings the
  handoff already computes as on screen.
- `public/js/sheets/first.js`: rebuilt bundle (`node scripts/bundle-first.mjs`).
- `test/theme-switch.test.mjs`: the plan groups by drawing, refuses structural
  and source changes, applies without revalidating, anchors added layers and
  skips layers that have gone since the plan was made.
- `docs/decisions/2026-12-20-978-theme-switch.md`: the decision record.

## Measurements

`qa/959-smooth/measure.mjs --only theme-switch`, 390x844, CPU 4x, on this
runner (headless Chromium, SwiftShader software GL; the runner has no GPU):

| Direction | Longest task, before | First-party script in the tap, before | Longest task, after | First-party in one frame, after |
|---|---:|---:|---:|---:|
| light -> dark | 439 ms | 434 ms | 289 ms | 146 ms |
| dark -> light | 624 ms | 621 ms | 289 ms (all runs) | 146 ms |

After: 4 runs, `longestLongMs` 289, `maxOursInOneFrameMs` 146,
`duringVendorMs` 531-732. One earlier after run peaked at 501 ms; software-GL
frame timing is noisy run to run (the before runs are one run each).

The first-party click handler after the change is 138-171 ms across runs. The
remaining longest task is MapLibre's own frame work (~150-170 ms of vendor
script) updating the changed buckets, not style rebuilding.

A supplementary hardware-GPU probe (Apple M2 Pro, Metal, CPU 4x) measured the
tap's first task at 287-387 ms before the idle warming and active-drawing trim,
with the following frame-split chunks at 73-164 ms each.

Raw numbers: `before-light.json`, `before-dark.json`, `after.json`. The
endpoint captures the job took (`before-light.png`, `before-dark.png`,
`after-light.png`, `after-dark.png`) drew no transit at all (the Mac job had no
built data), so they were removed rather than kept as misleading evidence; the
timings above are from the same runs and carry the same caveat.
`capture.mjs` retakes them with the transit guard and a per-frame flash diff
(`node qa/978-theme-switch/capture.mjs`).

## No flash of mixed themes

The two frames compared (first painted frame 30 ms after the tap at z13.6, a
crossfade edge, handoff `needed` = [2.5, 0, 3]; and the same view settled):
31 of 2,962,440 pixels differ, maximum channel delta 1 (antialiasing). At z14
the two were pixel-identical. Those frames drew no transit either, so they are
not kept; `capture.mjs` repeats the comparison with transit drawn.

## Verification

- `qa/theme.mjs`: every theme-switch assertion passes (palette agreement,
  camera/pick/card/global state preserved at every zoom band and both themes,
  keyboard toggle and focus, saved preference before paint, placeholder in the
  saved theme, axe on the toggle, no page errors). It then fails at the
  responsive-placement assertion (`#theme-toggle` against `#steps`/`#credit`),
  which also fails on the unmodified build (checked with the change stashed) -
  a pre-existing layout issue, not this change.
- `npm test`: 2107 tests, 2102 pass, 2 fail, 3 skipped. The two failures are
  `#948` basemap-label and hall-label contrast in `test/place-label-contrast.test.mjs`,
  untouched by this change (no palette or label code changed).
- `node scripts/bundle-first.mjs --check`: fresh.

## Not met

The issue's done-when is "the longest task ... under DESIGN.md's tap budget at
4x CPU". DESIGN.md has no numeric tap budget; its closest Smooth budgets are
"no task of ours over 50 ms" during a pan or zoom and "settling work under one
frame". The longest task is now 289 ms, and its floor is MapLibre's own
~150-170 ms frame update for any changed paint property on this 421-layer
style; getting under 50 ms would need a change inside MapLibre's per-frame
recalculation, outside this issue. The first-party handler is under the 200 ms
INP "good" threshold at 4x CPU. Which number Chris means by "tap budget" is
the open question this evidence is for.

## Re-measured on the Mac's real GPU (#1038)

The numbers above came from software GL, with no transit drawn, and one run per
direction, so the median frame (66.7/100 ms before, 133.3 ms after) was not a
fair comparison. `qa/1038-theme-gpu/REPORT.md` repeats the measurement on the
Mac's real GPU (ANGLE Metal, Apple M2 Pro), 390x844 at 4x CPU, with transit
features asserted drawn, before (#978's parent) and after (main), two runs per
direction: the median frame is 116.7 ms after against 166.6/166.7 ms before
(main 116.7 ms), the worst frame 300-350 ms against 1000-1300 ms, and the most
first-party script in one frame 23-159 ms against 580-875 ms. The median did
not regress. The captures there also show no flash, no mixed theme, and a
switched-to dark state pixel-identical to a freshly loaded dark page.
