# 2026-12-15: next3i standing fault groups adjudicated on live evidence

Groups d65d62ee0c11 (shape-direction near 39.61769,-105.09783),
580d2ae7a945 (shape-direction near 39.75979,-104.98689) and
c14d5ef2c965 (shape-direction near 39.98716,-105.28273) were the
next open groups after skipping every quieted batch in
`~/rtd-screen/findings.json` (including next3h/PR790) and the
needs-Chris station#251 (3b557209d969) and stations #86/#87
(43020daf8dc4 / 5ab2a1f26277). Live evidence: mac-job 1409
(command job, base bfe02df09) captured the live site at each
worst-place view at 402x874 dsf2 in dark and light with transit
features rendered (transitFeats > 0 on every capture: 1993/2111,
1974/2108, 1004/1004). Captures and `info.json` are under
`qa/faults-next3i-capture/`, and every PNG was read. All three
groups are quieted in the findings store on this evidence. No
threshold was loosened and no detector was changed (so no recall
run was needed).

## d65d62ee0c11 — shape-direction near 39.61769,-105.09783 (drawing 0, z9.9)

Dark and light captures centred on the flagged window (Lakewood)
show every drawn line on its own street: W/G/C rail and the blue
bus streets follow the Lakewood grid and its diagonal streets.
The detector scores a share of drawn bus length against the
directions of the real streets in a half-screen window; here
diagonal streets run against the grid directions that dominate
the window. Decision 2026-11-15 ("no route is drawn on a street
it does not take") and 2026-12-06 ("bus strokes are not moved off
a route's own RTD guide") are satisfied, and Principle 1
("Nothing a rider acts on is wrong") holds. Quieted; no code
change.

## 580d2ae7a945 — shape-direction near 39.75979,-104.98689 (drawing 1.5, z11.9)

Dark and light captures at z11.9 around Union Station show FF
(dashed pink) following its own winding street past 41st/Fox,
the A/N diagonals on their diagonal rail corridor, and blue bus
lines on their grid streets. No bus line runs off the direction
of its street. The 2026-11-15 and 2026-12-06 decisions are
satisfied and Principle 1 holds. Quieted; no code change.

## c14d5ef2c965 — shape-direction near 39.98716,-105.28273 (drawing 1, z10.9)

Dark and light captures at z10.9 show FF running south-east
exactly on the pale diagonal street beneath it out of Boulder,
with the dark-blue bus lines on their own grid and loop streets.
As above, the detector compares against the dominant grid
directions in the window. The 2026-11-15 and 2026-12-06
decisions are satisfied and Principle 1 holds. Quieted; no code
change.
