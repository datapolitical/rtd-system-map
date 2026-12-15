# 2026-12-15: next three standing fault groups adjudicated on live evidence (next3c)

Groups c4ff0fa7a543 (shape-direction near 39.61854,-104.75893),
543c83c3e579 (shape-direction near 39.64682,-105.05330) and
307374bf1962 (shape-direction near 39.84477,-105.09010) were the next
open groups in standing order after skipping every quieted group in
`~/rtd-screen/findings.json` (including batches 629/637/641/646/654/659),
the pending needs-Chris asks for station#251 (3b557209d969) and
stations #86/#87 (43020daf8dc4 / 5ab2a1f26277), and the groups listed
as gone in tonight's `changes.json`. Live evidence: mac-job 1375
(command job, base `ao/standing-nightly-faults/next3c` aef464d7)
captured the live site at z9.9 centred on each flagged place in dark
and light at 402x874 dsf2 with transit features rendered
(transitFeats > 0 on every capture; 536/557, 1312/1430, 1329/1447).
Captures and `info.json` are under `qa/faults-next3c-capture/`; the
capture script is `qa/capture-faults-next3c.mjs`. All six PNGs were
read directly. All three groups are quieted in the findings store on
this evidence. No threshold was loosened and no detector was changed,
so no recall run was needed.

Principle 1 applies to all three: "Nothing a rider acts on is wrong"
(docs/principles.md). Decision 2026-11-15 ("no route is drawn on a
street it does not take") and decision 2026-12-06 ("bus strokes are
not moved off a route's own RTD guide") were quoted in each finding
and are satisfied on the live captures below. The shape-direction
detector scores a share of drawn bus length against the directions
of the real streets of its routes in a window; a diagonal arterial
in a window dominated by grid streets scores against the grid even
when it sits on its own street — the same pattern already quieted
for 19605576cf8c, 29e9ba2f6216, 8aa5097ec7ee, eaec2d5273ae,
f5ec584e6f34 and e66e2dc6e16c.

## c4ff0fa7a543 — shape-direction near 39.61854,-104.75893 (south Denver / Parker)

Live dark and light captures at z9.9 centred on the flagged place
show the thin bus lines on their own streets through the grid south
of Denver toward RidgeGate Parkway and Parker, with the diagonal
bus line following the street beneath it. No line is drawn off the
street its route takes. Quieted with this evidence; no code change.

## 543c83c3e579 — shape-direction near 39.64682,-105.05330 (Lakewood / south-west Denver)

Live dark and light captures at z9.9 show the thin bus lines on
their own streets through the Lakewood/Denver grid, including the
diagonal FF bus line running south-east on its own street toward
Union Station. No line is drawn off the street its route takes.
Quieted with this evidence; no code change.

## 307374bf1962 — shape-direction near 39.84477,-105.09010 (north-west Denver / Broomfield)

Live dark and light captures at z9.9 centred on the flagged place
show the diagonal FF line running south-east on the pale street
beneath it, following that street's bends toward Union Station,
with the other bus lines on their own streets. No line is drawn
off the street its route takes. Quieted with this evidence; no
code change.
