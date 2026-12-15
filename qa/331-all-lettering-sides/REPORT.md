# #331 all-lettering sides: route lists and street names choose jointly

Second stage of #331 (after `qa/331-joint-sides/`). Station names already chose
one side across the eight drawings. Now route lists and street names — the other
side-bearing lettering — do too, and the lettering plan records and audits their
sides like station names.

## What changed

- `scripts/lib/sheets.mjs`: `labelSide` takes a preferred side (still only where
  clear here) and `labelFeasibleSides` reports every side a drawing could set.
  `drawSheet` accepts a `sidePlan`, prefers its side in `side()`, records
  `sideWhy` on the feature where it had to leave it, and can return a
  `labelOptions` sidecar (where each list/name sits, its side, its feasible sides).
- `scripts/lib/lettering-plan.mjs`: `chooseLabelSides` links list/name copies
  across drawings and chooses, per copy, the side fewest drawings cannot set
  (then the most-taken, then above its street). Plan stops for route lists and
  street names now record `side`; `sideFaults` audits all three side-bearing
  kinds. A handover list blocked by an already-placed list now slides along its
  own street, last of all, instead of leaving its trunk successorless — found
  when the joint choice exposed that path (see below).
- `scripts/sheets.mjs`: the first pass also collects label options; the joint
  choice is made before the second pass, which now prefers it.
- `scripts/check-plan.mjs`: wording now covers every kind's side changes.

## Measured

Same RTD data throughout (mini's 2026-12-14 build as before; `npm run
build:sheets` after). Fresh-plan side flips between neighbouring drawings,
linked copies only:

| Kind | Before | After |
| --- | --- | --- |
| route-list | 69 flips / 3,633 pairs | 24 flips / 3,651 pairs |
| street-name | 6 flips / 885 pairs | 4 flips / 889 pairs |

Remaining flips traced to crowded duplicate copies (both sides present at both
zooms; the fresh linker mislinks them) and to lists `makeWay` relocates.
Carried plan: 0 overlapping pairs, 0 unrecorded zoom changes, 0 unexplained
side changes, 2 recorded street-name losses (Canyon Blvd, Colfax Ave — the same
two as before). `npm run check:plan` passes. Joint choice: 18,326 list/name
stops over the eight drawings.

The first after-build exposed 1 unrecorded change: a handover list
("3L, 83D, 83L, 116X, CV, EV", zoom 16) blocked by an already-placed list, its
trunk left with a handover reason but no successor. The deferred alignment
slide fixes it; a synthetic test pins it and fails without the fix.

## Pictures

Chromium, 390×844, device scale factor 2, light and dark, served locally.
Before: mini's shipped build. After: this branch's `build:sheets`.

- Downtown (`#14/39.75071/-104.999372`): unchanged to the eye; Union Station's
  name and chips, the 15, 19 lists and X/Y/Z squares all read as before.
- East / DIA (`#15/39.845166/-104.675432`): the `104L` copy on the terminal
  loop's west side is dropped by page collision after (its feature is in the
  sheet, now on the side where its neighbour's ink is); `104L` still reads on
  the parallel street at z15 and on the loop at z14. One copy traded for the
  side staying put — recorded here, not hidden.

Read myself: before/after downtown z14 light, before/after east z14/z15 light,
after east z15 dark.

## Tests

- New: `chooseLabelSides` (feasibility, tie-break, linking distance), plan side
  recording + audit for route lists, blocked-handover slide (fails without the
  fix: verified), `labelSide` preference + `labelFeasibleSides`.
- `test/lettering-plan.test.mjs`: 46 pass.
- Full `npm test` (run once, at the end): 1,882 tests, 1,879 pass, 0 fail, 3 skipped.

## Still open in #331

Not a common all-lettering plan beyond sides: every label's place still comes
from its drawing (the plan carries/audits, the page places fresh). The endpoint
bands 8.15 and 16.6 are served by the same eight drawings and were not
separately evaluated. Ground names (#235), renderer consumption of the plan
(#158) and Safari/physical-device evidence remain open.
