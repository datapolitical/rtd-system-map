# 2026-12-15: next three standing fault groups adjudicated on live evidence (next3j)

Groups dafb0689b10b (shape-direction near 39.90190,-104.94991),
dcec37b29a1f (shape-direction near 39.73137,-104.94991) and
50774f2d9393 (shape-direction near 39.75979,-104.76500) were the next
open groups in standing order after skipping every quieted group in
`~/rtd-screen/findings.json` (including batches 629/637/641/646/654,
next3/next3b/next3c/next3d/next3e/next3f/next3g/next3h PR #790 and
next3i PR #793), gone groups, and the pending needs-Chris asks for
station #251 (3b557209d969) and stations #86/#87
(43020daf8dc4 / 5ab2a1f26277). Live evidence: mac-job 1412 (command
job, base `ao/nightly-faults-12/next3j` 0f6b8593, GitHub run
49614590653) captured the live site at each finding's worst-place zoom
centred on the flagged place in dark and light at 402x874 dsf2 with
transit features rendered (transitFeats 1510/1629, 1709/1847,
282/285 — all > 0). Captures and `info.json` are under
`qa/faults-next3j-capture/`; the capture script is
`qa/capture-faults-next3j.mjs`. All six PNGs were read directly. All
three groups are quieted in the findings store on this evidence. No
threshold was loosened and no detector was changed, so no recall run
was needed.

Principle 1 applies to all three: "Nothing a rider acts on is wrong"
(docs/principles.md). Decision 2026-11-15 ("no route is drawn on a
street it does not take") and decision 2026-12-06 ("bus strokes are
not moved off a route's own RTD guide") were quoted in each finding
and are satisfied on the live captures below. The shape-direction
detector scores a share of drawn bus length against the directions of
the real streets of its routes in a window; a diagonal street in a
window dominated by grid streets scores against the grid even when it
sits on its own street — the same pattern already quieted for
19605576cf8c, 29e9ba2f6216, 8aa5097ec7ee and the next3-next3i groups.

## dafb0689b10b — shape-direction near 39.90190,-104.94991

Live dark and light captures at z9.9 (centre mid-frame, Thornton /
I-25 corridor) show the N line north on its own track to Eastlake /
124th Ave, the FF bus diagonal south-west on the pale street beneath
it, and the southbound lines below Union Stn on their own tracks and
grid streets. No bus line is drawn off the street its route takes.
Quieted with this evidence; no code change.

## dcec37b29a1f — shape-direction near 39.73137,-104.94991

Live dark and light captures at z9.9 show the downtown/east bus grid
on its own grid streets around Union Stn and the R/A rail lines on
their own tracks south-east. The diagonal bus segments follow their
own pale streets through the grid. No bus line is drawn off the
street its route takes. Quieted with this evidence; no code change.

## 50774f2d9393 — shape-direction near 39.75979,-104.76500

Live dark and light captures at z10.9 (61st / Pena, east Aurora) show
the A line curving on its own track and the bus segments on the
Pena Blvd / Colfax / E470 corridor streets beneath them, including
the short dashed east-west segment on its own pale street. No bus
line is drawn off the street its route takes. Quieted with this
evidence; no code change.
