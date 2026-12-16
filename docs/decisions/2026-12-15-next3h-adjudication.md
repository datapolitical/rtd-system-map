# 2026-12-15: next three standing fault groups adjudicated on live evidence (next3h)

Groups 3386ae85e187 (shape-direction near 39.61769,-105.17179),
eb2ed1dc5386 (shape-direction near 39.61769,-104.76500) and
d6e24ef32aad (shape-direction near 39.61769,-104.91293) were the next
open groups in standing order after skipping every quieted group in
`~/rtd-screen/findings.json` (including batches 629/637/641/646/654,
next3/next3b/next3c/next3d/next3e/next3f/next3g PR #789), gone groups,
and the pending needs-Chris asks for station #251 (3b557209d969) and
stations #86/#87 (43020daf8dc4 / 5ab2a1f26277). Live evidence: mac-job
1406 (command job, base `ao/nightly-faults-10/next3h` db1d85ce, GitHub
run 49611113590) captured the live site at each finding's worst-place
zoom centred on the flagged place in dark and light at 402x874 dsf2
with transit features rendered (transitFeats 398/405, 248/249,
736/768 — all > 0). Captures and `info.json` are under
`qa/faults-next3h-capture/`; the capture script is
`qa/capture-faults-next3h.mjs`. All six PNGs were read directly.
All three groups are quieted in the findings store on this evidence.
No threshold was loosened and no detector was changed, so no recall
run was needed.

Principle 1 applies to all three: "Nothing a rider acts on is wrong"
(docs/principles.md). Decision 2026-11-15 ("no route is drawn on a
street it does not take") and decision 2026-12-06 ("bus strokes are
not moved off a route's own RTD guide") were quoted in each finding
and are satisfied on the live captures below. The shape-direction
detector scores a share of drawn bus length against the directions of
the real streets of its routes in a window; a diagonal street in a
window dominated by grid streets scores against the grid even when it
sits on its own street — the same pattern already quieted for
19605576cf8c, 29e9ba2f6216, 8aa5097ec7ee and the next3–next3g groups.

## 3386ae85e187 — shape-direction near 39.61769,-105.17179

Live dark and light captures at z9.9 (centre mid-frame, south-west of
Lakewood) show the W line east-west to Jefferson CO Govt-Golden and
the G line north-east on their own streets/tracks, and the dashed
bus lines running diagonally south-west and south on the pale
streets beneath them through the foothills window. No bus line is
drawn off the street its route takes. Quieted with this evidence;
no code change.

## eb2ed1dc5386 — shape-direction near 39.61769,-104.76500

Live dark and light captures at z10.9 show the bus lines on their
own streets south-east of Aurora toward Parker: the north-south and
east-west grid lines on the grid streets, and the diagonal segment
in mid-frame on the pale diagonal street beneath it. No bus line is
drawn off the street its route takes. Quieted with this evidence;
no code change.

## d6e24ef32aad — shape-direction near 39.61769,-104.91293

Live dark and light captures at z10.9 show the bus grid around
Greenwood Village on its own streets and the E/T/R rail diagonal
south-east through Southmoor to Lincoln on its own track. The
diagonal bus segments follow their own pale streets through the
grid. No bus line is drawn off the street its route takes. Quieted
with this evidence; no code change.
