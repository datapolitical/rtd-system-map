# 2026-12-15: next three standing fault groups adjudicated on live evidence

Groups 59325ab275c9 (name-missing, station#64), 29e9ba2f6216
(shape-direction near 39.74580,-104.99811) and 8aa5097ec7ee
(shape-direction near 39.93314,-105.12690) were the next open groups
with evidence after skipping every quieted group in
`~/rtd-screen/findings.json` (including the UI01, colour-close,
label-covered and Westminster groups) and the pending needs-Chris
asks for station#251 (3b557209d969) and stations #86/#87
(43020daf8dc4 / 5ab2a1f26277). Live evidence: mac-job 1366 (command
job, base `ao/nightly-faults-4/next3` 0bcc1fef) captured the live
site at each worst-place view at 402x874 dsf2 in dark and light with
transit features rendered (transitFeats > 0 on every capture;
1747/1885, 1445/1592, 122/122). Captures and `info.json` are under
`qa/faults-next3-capture/`. All three groups are quieted in the
findings store on this evidence. No threshold was loosened and no
detector was changed.

## 59325ab275c9 — name-missing, Littleton / Mineral Station (station#64, drawing 0, z9.7)

The nightly crop (`crops/59325ab275c9.png`) is a tight crop around
the station mark with no name in frame. The live dark and light
captures at the finding's own camera (#9.70/39.65000/-104.92000)
both show "Littleton / Mineral" named in full beside the orange C
terminus mark. Principle 4 ("Every label clearly belongs to one
thing") and Principle 2 ("everything can be read") are satisfied
live; the name-missing detector's attribution missed a name the
page draws. Quieted with this evidence; no code change.

## 29e9ba2f6216 — shape-direction near 39.74580,-104.99811 (drawing 1, z10.9)

Live dark and light captures at z10.9 centred on the flagged
window show every bus line on its own street through the Union
Station grid: FF runs north-south on the street west of Union
Station, and the diagonal streets carry their lines. The detector
scores a share of drawn bus length against the directions of the
real streets of its routes in a quarter-screen window; in this
window diagonal arterials run against the grid directions that
dominate the window, the same pattern already quieted for
19605576cf8c. Decision 2026-11-15 ("no route is drawn on a street
it does not take") and 2026-12-06 ("bus strokes are not moved off
a route's own RTD guide") are satisfied, and Principle 1
("Nothing a rider acts on is wrong") holds. Quieted with this
evidence; no threshold or code change.

## 8aa5097ec7ee — shape-direction near 39.93314,-105.12690 (drawing 2, z12.9)

Live dark and light captures at z12.9 show FF on its diagonal
street through the junction and AB and 228 on their own streets;
each drawn line sits on the pale street beneath it. As above, the
2026-11-15 and 2026-12-06 decisions are satisfied and Principle 1
holds: no line is drawn off the street its route takes. Quieted
with this evidence; no threshold or code change.
