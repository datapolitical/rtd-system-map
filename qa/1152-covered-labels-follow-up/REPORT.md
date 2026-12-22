# #1152: covered labels follow-up

The four leftovers of #1137 (PR #1151) on the current map. #1151's branch was not in
this checkout, so each item was measured on `main` (ce9d3e750) and fixed where it
applies there. Nothing is moved: lines, stations and vehicles stay where the data puts
them; only text is held.

## What was run

- Real RTD data on disk (the runner's copy of the live build; no download), `npm run dev`
  on port 8794, Chromium at 390 x 844 CSS px, DPR 3, light and dark.
- The 14 views of #1137's report: the `p05-*` and `p06-*` pin cameras, both themes
  (`node qa/screen/run.mjs --set pins --only p05-,p06- --theme both --viewport phone-390 --software`).
- Before: main's page and measure. After: this branch.

## The four items

### 1. Basemap freeway / highway names under the controls

The freeway layers collide normally, so the keep-out marks already hold them; the
report's rows came from the measurement. Its "map alone" picture hid the controls,
which released the keep-out marks, so MapLibre placed a freeway name (I 25 EXPR under
the search bar) that the rider never sees. A later pass drew it and the row counted it
as covered.

Fix: that pass now ghosts the controls (paint transparent, boxes kept), so the marks
stay and the label is not placed there. `before/freeway-map-alone.png` (the name drawn)
and `after/freeway-map-alone.png` (not drawn) are the same spot.

### 2. The see-through #live-controls counted as a control

`#live-controls` is a full-width strip that paints nothing; its mode pill and status
line do. Every name under its empty area was reported under a control.

Fix: a control's box is what it paints - its own box when it has a ground, border,
shadow or text of its own, and for a wrapper the union of its painting children. The
record's `#live-controls` box went from `12,66,366,50` to `12,65,201.5,51` (the pill),
and "Commerce City / 72nd Ave" at p05-cc is no longer under any control (it was
`#live-controls 100%`). The rider pictures before and after are byte-identical
(`before/commerce-city-rider.png`): this was a measurement fault, not a drawn one.

### 3. The pixel "hidden" measure missed a name under the zoom button

The measure compared the rider's picture with the control-free one (D = A vs B). A
name that the page held between the two pictures had no glyph in A, so D was false and
the measure read 0 - exactly for the case it was meant to catch.

Fix: hidden text is judged from the rider's picture: a label counts only when it is
drawn there (a pixel outside the controls that the no-text pass does not have, with A
agreeing on the label, or a pixel A has and the control changed under it).

`red-measure.txt` is the test run before the fix (the covered-name test fails), and the
same file passes after it. On today's main the named Englewood case is held before the
rider picture is taken, so it no longer reproduces as a drawn fault; the synthetic
case in the test is the red/green evidence.

### 4. A brief window before the page settles where covered labels show

The held states were applied only from the settling queue, one idle callback per
step. Fix: station names are judged against the controls in the moveend/idle task
itself, from one source query (6-7 ms at a dense phone view), and the settling pass
reuses that read when no tile data arrived since. `red-presettle.txt` is the wiring
test before the fix.

The timing evidence is mixed: `before/held-states.txt` and `after/held-states.txt`
both read the states held right after `goTo` in the latest runs, and a probe that
timestamps the state writes sees the first write 0.8-1.8 s after moveend in both, from
a later drawing's pass. The fix removes the dependency on the idle queue by
construction; I did not reproduce a rider-visible flash deterministically.

## Counts and cost

- Rows under a control with 10% or more hidden, 14 views: 18 before, 24 after. The
  freeway and express-shield rows (6) are gone. The new rows are cases the old D guard
  could never score; they include real ones (a basemap place name under the search bar,
  a route number under it) and names the C pass redraws after the page held them. The
  C pass overrides the held text colour, so a held name can still be measured; that is
  the limit left in this report.
- Per-pan long tasks, six pans, same machine (`pan-cost.txt`): before 86 and 87, after
  91 and 87; max 527/647 ms before, 522/674 ms after. The counts are within run-to-run
  noise: no new long task. The per-gesture counts are 20,15,15,18,7,11 / 18,15,15,18,9,12
  before and 20,16,15,18,10,12 / 20,15,15,16,10,11 after.

## Tests

`npm test`: 2334 tests, 2329 pass, 0 fail, 5 skipped. The suite's own new tests:
`test/keepout.test.mjs` (33 pass), `test/screen-measure.test.mjs` (9 pass); each fails
on the code before its fix (`red-*.txt`).

The recall suite scores the frozen Classic fixtures and does not import the screen
measure or page code changed here, so it was not run.

## Left

- Route numbers and loose rail letters under the controls are #1137's held-label work
  (PR #1151), not in this checkout; the bus-number "8" under the search bar is still
  100% hidden in the measurement.
- The C pass draws held names in flat colour, so the measure can still attach a
  control cover to a name the rider never sees. Fixing it means making the pass keep
  the held state, not overriding the text colour.
