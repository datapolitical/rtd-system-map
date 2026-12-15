# 2026-12-15: next three standing fault groups adjudicated on live evidence (next3e)

Groups dfdfc5221fe3 (shape-direction near 39.78821,-104.90612),
1d862bd22280 (shape-direction near 39.87305,-104.97971) and
d46b41b6897f (shape-direction near 39.78821,-104.83253) were the next
open groups in standing order in `~/rtd-screen/last/standing.md`,
skipping every quieted group in `~/rtd-screen/findings.json`
(including batches 629/637/641/646/654/659/666 and
next3/next3b/next3c/next3d), and the pending needs-Chris asks for
station #251 (3b557209d969) and stations #86/#87
(43020daf8dc4 / 5ab2a1f26277). (dfdfc5221fe3 and 1d862bd22280 had
been listed as gone in an earlier `changes.json` and skipped then;
they are open again and first in standing order now.)
Live evidence: mac-job 1390 (command job, base
`ao/nightly-faults-7/next3e` 09d4db52, GitHub run 49603056305)
captured the live site centred on each flagged place in dark and
light at each finding's worst-place zoom (z9.9, z9.9, z10.9) at
402x874 dsf2 with transit features rendered (transitFeats
1683/1821, 1598/1736, 531/534 — all > 0). Captures and `info.json`
are under `qa/faults-next3e-capture/`; the capture script is
`qa/capture-faults-next3e.mjs`. All six PNGs were read directly.
All three groups are quieted in the findings store on this
evidence. No threshold was loosened and no detector was changed,
so no recall run was needed.

Principle 1 applies to all three: "Nothing a rider acts on is
wrong" (docs/principles.md). Decision 2026-11-15 ("no route is
drawn on a street it does not take") and decision 2026-12-06 ("bus
strokes are not moved off a route's own RTD guide") were quoted in
each finding and are satisfied on the live captures below. The
shape-direction detector scores a share of drawn bus length against
the directions of the real streets of its routes in a window; a
diagonal arterial/rail corridor in a window dominated by grid
streets scores against the grid even when it sits on its own
street — the same pattern already quieted for 19605576cf8c,
29e9ba2f6216, 8aa5097ec7ee and the next3–next3d groups.

## dfdfc5221fe3 — shape-direction near 39.78821,-104.90612

Live dark and light captures at z9.9 show the N line to Eastlake /
124th Ave curving through Thornton, the diagonal FF bus and the
south-east cumulative corridor (E/R/T) on their own pale
streets/tracks through the Denver grid. No line is drawn off the
street its route takes. Quieted with this evidence; no code change.

## 1d862bd22280 — shape-direction near 39.87305,-104.97971

Live dark and light captures at z9.9 show the same N line and the
diagonal FF bus running south-east on its own street from
Broomfield/Thornton toward Union Stn, with the other lines on
their own streets. No line is drawn off the street its route
takes. Quieted with this evidence; no code change.

## d46b41b6897f — shape-direction near 39.78821,-104.83253

Live dark and light captures at z10.9 (the finding's drawing-1
worst zoom) show the A line running east-west and the R line
curving from Peoria through Colfax on their own tracks, the
diagonal following its own street/track through the grid east of
Denver. No line is drawn off the street its route takes.
Quieted with this evidence; no code change.
