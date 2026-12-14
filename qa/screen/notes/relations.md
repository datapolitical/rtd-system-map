# Screen checks: does each drawing keep how things relate

Branch `mini/screen-relations`. Relation checks for the no-browser screen suite, plus a repair of `shape-join` and `shape-off`. **All judging below is mine** (the worker's), made by looking at each pair picture (drawing left, truth right, the place ringed on both), not by the program. The time allowance (about 3.5 h) ran out before every sheet got a second look; where a rate rests on a quick look, it says so.

## Where it stands

| Kind | Rule in one line | Judged real | Severity now |
| --- | --- | --- | --- |
| shape-loop | a small closed shape drawn that the real streets do not have | 0 of 12 | note (retired as a fault kind) |
| relation-position | a station out of order or at the wrong bearing against its neighbours | 1 of 2 (only 2 findings) | note (capped) |
| relation-crossing | rail crossings drawn that are not real, or real ones drawn as none | not rated: 12 picks cover about 2 places | note (capped) |
| bundle-flip | two lines of a bundle drawn in swapped order after a corner | planted on the real sheets; must-find data pin d10 | fault (planted on real data) |
| bundle-join | a bundle drawn crossing itself / lines crossed | planted on the real sheets; must-find data pin d11 | fault (planted on real data) |
| transfer-false | a line through a station it does not serve, or a through line drawn broken | about 2 of 12 | note (capped) |
| spacing-off | stations bunched or spread against real spacing | nothing found on real data; planted test only | fault (untested on real data) |

Under 70% real means a note, set in `qa/screen/lib/relation-config.mjs` (`triageNote`, each with its reason). The caps are in config, not code, so a repaired rule that is rejudged at 70% or more is a one-line change.

Bundle kinds: rail is drawn as pieces on a shared centre line with `slot` offsets, so the bundle checks apply to rail only. Bus lines are one line carrying many routes.

## Repair of shape-join and shape-off

Two allowances in `qa/screen/lib/shape-allow.mjs`:

1. Corridor: one drawn line stands for several real streets within 30 m going the same way (within 25 degrees). A drawn sample near any of them is not off.
2. Smoothing: the build rounds corners. A copy of the real line smoothed over a width that grows with the drawing is also accepted.

Rerun on the same seeded 12 (sheets `rel-repair-*.jpg`):

- **shape-off**: raised only for samples off the street, the corridor and the smoothed line, with the cap at 36 px. Of its 7 findings after the repair, 6 showed something untrue (a drawn line where the real streets are not). Above 70%, so it is a **fault** again.
- **shape-join**: false-junction skips crossings shallower than 25 degrees; drawn-apart counts two routes as joined if their drawn pieces cross or come within the line widths. On a second look, at most 3 of 12 are real, so it stays a **note**.

**Does the repaired shape-join find the downtown fork/junction?** I could not confirm it. Drawing 1.5 raises one shape-join note in the windows near downtown (window centre about 39.7459, -104.9869, roughly 600 m east of the downtown centre), and I did not check that it is the fork. I will not say it finds it.

## shape-loop at the downtown window (39.7469, -104.994), drawing 1.5

It fires: six findings in the windows around there (e.g. at 39.7506, -104.9939 and 39.7509, -104.9898). I looked at the pair at 39.7506, -104.9939 (`rel-shape-loop-final-1.jpg`, #6): the drawn closed cells are small downtown cells that the dense real street grid also encloses. The drawing shows nothing untrue there. So it fires, but not on a real fault; that is why the kind is capped at a note.

## Per-drawing table (things judged / findings)

Things judged are loop windows' faces for shape-loop, stations or pairs for the rest. Findings are before the caps above. The first rows were run at the first full run; shape-loop was rerun after the sliver and aspect filters (last column).

| Drawing | Things judged (first full run) | Findings other than shape-loop (note/fault) | shape-loop after filters (note/fault) |
| --- | --- | --- | --- |
| 0 | shape-loop 127, relation-position 1299, relation-crossing 159, bundle-join 13, bundle-flip 13, transfer-false 69, spacing-off 76 | relation-position 1n/0f, transfer-false 0n/1f | 6/5 |
| 1 | shape-loop 371, relation-position 788, relation-crossing 196, bundle-join 14, bundle-flip 14, transfer-false 82, spacing-off 91 | relation-position 1n/0f, transfer-false 1n/1f | 15/3 |
| 2 | shape-loop 3064, relation-position 157, relation-crossing 252, bundle-join 13, bundle-flip 13, transfer-false 85, spacing-off 94 | relation-crossing 24n/0f, transfer-false 0n/6f | 14/21 |
| 3 | shape-loop 19350, relation-position 17, relation-crossing 242, bundle-join 16, bundle-flip 16, transfer-false 85, spacing-off 94 | relation-crossing 1n/0f, transfer-false 1n/14f | 17/66 |
| 4 | shape-loop 74225, relation-position 0, relation-crossing 283, bundle-join 17, bundle-flip 17, transfer-false 85, spacing-off 94 | transfer-false 0n/16f | 26/159 |
| 1.5 | shape-loop 1070, relation-position 327, relation-crossing 240, bundle-join 13, bundle-flip 13, transfer-false 85, spacing-off 94 | transfer-false 1n/3f | 18/12 |
| 2.5 | shape-loop 8117, relation-position 58, relation-crossing 241, bundle-join 15, bundle-flip 15, transfer-false 85, spacing-off 94 | transfer-false 2n/12f | 18/61 |
| 3.5 | shape-loop 42906, relation-position 3, relation-crossing 272, bundle-join 16, bundle-flip 16, transfer-false 85, spacing-off 94 | transfer-false 1n/15f | 13/118 |

Drawing 4 is the finest drawing and the control. After the filters shape-loop still raises 185 there (26 notes, 159 faults), so it is not trustworthy as a fault; the 0 of 12 judging agrees. transfer-false raises 16 faults at drawing 4, again too many. relation-crossing raises 24 notes at drawing 2, mostly one place (Union Station area, 39.75427, -105.0018).

## Thresholds and sources

Two numbers per kind, in `qa/screen/lib/relation-config.mjs`: under accept nothing, between a note, at refuse and over a fault. Sources are named per kind in the file: map-evaluation.md faults 8, 9, 10, 16, 19, 20, 21, 23 and gaps 1 to 4 and 12.

| Kind | accept | refuse | unit |
| --- | --- | --- | --- |
| shape-loop | 6 | 16 | px across |
| relation-position | 30 | 60 | degrees (neighbour rank 3 / 6) |
| relation-crossing | 1 | 10 | px beyond the allowed reach |
| bundle-flip | 1 | 2 | pairs flipped |
| bundle-join | 1 | 2 | lines crossed |
| transfer-false | 2 | 8 | px |
| spacing-off | 1.4 | 2 | factor |

Wherever a drawn line is compared with an RTD line, a 12 m noise floor applies (`tol`).

## Triage sheets

`rel-shape-loop-final-1/2.jpg` (0 of 12), `rel-relation-position-1.jpg`, `rel-relation-crossing-1/2.jpg`, `rel-transfer-false-1/2.jpg`, and the repair sheets `rel-repair-join-1/2.jpg`, `rel-repair-off-1/2.jpg`. All under 150 KB. Seeded spread, same seed and spread as `shape-triage.mjs`; `qa/screen/relations-triage.mjs` rebuilds them.

## Run time and memory

- Whole relation run (all kinds, all 8 drawings): 4 min 15 s wall, peak about 1.2 GB (one core, no browser). shape-loop alone with the final filters took 5 min 40 s on a busier machine, peak about 1.1 GB. A rerun of the full set should be timed again; it may reach about 6 minutes.
- The shape run: about 1:40 to 2:05, peak 1.66 GB.

## Side problems seen (not fixed)

- The loop detector flags closed shapes that the real streets also close; its real-street match is too tight at corners and divided roads. Fixing it needs a face match that tolerates smoothing.
- transfer-false `broken` repeats the same station (Alameda, Eastlake, Littleton, Wheat Ridge) across windows; it needs a dedupe by station, and an edge guard so a line that ends at the picture edge is not "broken".
- relation-crossing needs a dedupe by place.
- bundle-flip, bundle-join and spacing-off found nothing on real data; only the planted tests show they work.

## Not wired (existing files were off-limits)

`package.json` script, the README stage entry, pins, `run.mjs`. Run with `node qa/screen/relations.mjs [--drawings --only --out --no-feed]`; triage with `node qa/screen/relations-triage.mjs --dir <out> --kinds <list> --out <dir>`.

## Tests

`npm test`: 1226 pass, 0 fail. New in `test/screen-relations.test.mjs`: per kind a planted fault found and a clean twin raising nothing, plus the grade function and the finding shape. The planted tests use a config with the triage caps cleared.

## 2026-12-14 (#604): bundle, mark shape, terminal outline, shape-loop

- **bundle-flip and bundle-join** now have must-find pins on shipped data. `plantRun` in
  `qa/screen/lib/data-families.mjs` finds a real rail bundle on the finest drawing that raises
  neither kind clean, splits one line in the middle of a shared stretch and moves its second half
  across a partner (bundle-flip), or gives a leaving line the other side of a partner (bundle-join).
  Pins d10 and d11 in `qa/screen/pins-data.json` require each kind in the planted run and none in
  the clean one; `node qa/screen/data-checks.mjs --only relations` reports both found.
- **Mark shape and terminal outline** are recorded as accepted-unmeasured in `SHAPE_CONFIG`
  (`acceptedUnmeasured`): `mark-askew` and `terminal-outline-self-crossing`, each with the rider
  consequence. The sheet station features carry a bearing and a tick bearing, so a mark rule can
  follow; there are 3 terminal polygons, none read today.
- **shape-loop** was re-run after making the real-face area match 6x tolerant (the drawn strokes are
  wider than the real ones, so the drawn face is eroded on every side). Drawing 4, the finest
  control, still raised 176 findings (was 184), and the earlier seeded sample judged 0 of 12 real.
  It is retired as a fault kind: it keeps running as a note with the reason in `triageNote`, and
  neither the detector nor its unit test was deleted.
