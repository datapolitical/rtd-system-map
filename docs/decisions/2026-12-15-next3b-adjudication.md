# 2026-12-15: next three standing fault groups adjudicated on live evidence (659)

Groups eaec2d5273ae (shape-direction near 40.15584,-105.12690),
f5ec584e6f34 (shape-direction near 39.71113,-104.93633) and
e66e2dc6e16c (shape-direction near 39.99324,-105.08090) were the next
open groups after skipping every quieted group in
`~/rtd-screen/findings.json` (including batches 629/637/641/654),
the pending needs-Chris asks for station#251 (3b557209d969) and
stations #86/#87 (43020daf8dc4 / 5ab2a1f26277), 59325ab275c9
(quieted in 654/#779), and the groups listed as gone in tonight's
`changes.json` (dfdfc5221fe3, 1d862bd22280 and the other gone
browser/shape groups). Live evidence: mac-job 1373 (command job,
base `ao/nightly-faults-5-next3` 900817be) captured the live site at
z11.9 centred on each flagged place in dark and light at 402x874
dsf2 with transit features rendered (transitFeats > 0 on every
capture; 65/65, 502/504, 65/65). Captures and `info.json` are under
`qa/faults-next3b-capture/`; the capture script is
`qa/capture-faults-next3b.mjs`. All three PNGs were read directly.
All three groups are quieted in the findings store on this
evidence. No threshold was loosened and no detector was changed, so
no recall run was needed.

Principle 1 applies to all three: "Nothing a rider acts on is
wrong" (docs/principles.md). Decision 2026-11-15 ("no route is
drawn on a street it does not take") and decision 2026-12-06 ("bus
strokes are not moved off a route's own RTD guide") were quoted in
each finding and are satisfied on the live captures below. The
shape-direction detector scores a share of drawn bus length against
the directions of the real streets of its routes in a window; a
diagonal arterial in a window dominated by grid streets scores
against the grid even when it sits on its own street — the same
pattern already quieted for 19605576cf8c, 29e9ba2f6216 and
8aa5097ec7ee.

## eaec2d5273ae — shape-direction near 40.15584,-105.12690 (Longmont)

Live dark and light captures at z11.9 centred on the flagged place
show the Longmont bus lines following the street grid, and the
diagonal line running south-west from the town on the pale street
beneath it. No line is drawn off the street its route takes.
Quieted with this evidence; no code change.

## f5ec584e6f34 — shape-direction near 39.71113,-104.93633 (Denver)

Live dark and light captures at z11.9 show the thin bus lines on
their own streets through the grid south of downtown Denver, the
diagonal bus line running south-east on its own street (following
its bends), and the E/T rail lines on their track through
University of Denver, Colorado and Yale stations. No line is drawn
off the street its route takes. Quieted with this evidence; no
code change.

## e66e2dc6e16c — shape-direction near 39.99324,-105.08090 (Lafayette)

Live dark and light captures at z11.9 centred on the flagged place
show the Lafayette bus lines on their own streets, including the
dashed/part-time line and the diagonal NW line running on the pale
street beneath it south-east from Lafayette. No line is drawn off
the street its route takes. Quieted with this evidence; no code
change.
