# 2026-12-15: next three standing fault groups adjudicated on live evidence (next3d)

Groups 135078a448c4 (shape-direction near 39.64682,-104.86932),
d924f0172bf2 (shape-direction near 39.56085,-104.94991) and
b6d42d829d6f (shape-direction near 39.84505,-104.94991) were the next
open groups in standing order after skipping every quieted group in
`~/rtd-screen/findings.json` (including batches 629/637/641/654 and
next3/next3b), gone groups, and the pending needs-Chris asks for
station #251 (3b557209d969) and stations #86/#87 (43020daf8dc4 /
5ab2a1f26277). Live evidence: mac-job 1386 (command job, base
`ao/nightly-faults-6-next3d` c55f816c) captured the live site at
z9.9 (each finding's worst-place zoom, drawing 0) centred on each
flagged place in dark and light at 402x874 dsf2 with transit
features rendered (transitFeats 1439/1570, 1475/1613, 1700/1838 —
all > 0). Captures and `info.json` are under
`qa/faults-next3d-capture/`; the capture script is
`qa/capture-faults-next3d.mjs`. All six PNGs were read directly.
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
pattern already quieted for 19605576cf8c, 29e9ba2f6216, 8aa5097ec7ee
and the next3/next3b groups.

## 135078a448c4 — shape-direction near 39.64682,-104.86932

Live dark and light captures at z9.9 show the Denver bus grid on
its streets and the diagonal rail/bus corridors (E/R/T and the
south-east line) running on their own pale streets/tracks through
the window. No line is drawn off the street its route takes.
Quieted with this evidence; no code change.

## d924f0172bf2 — shape-direction near 39.56085,-104.94991

Live dark and light captures at z9.9 show the same diagonal
south-east corridor and the Littleton C line on their own streets
through the southern grid. No line is drawn off the street its
route takes. Quieted with this evidence; no code change.

## b6d42d829d6f — shape-direction near 39.84505,-104.94991

Live dark and light captures at z9.9 show the N line to Eastlake /
124th Ave and the FF and other bus lines on their own streets north
and through central Denver, the diagonals following their own
pale streets. No line is drawn off the street its route takes.
Quieted with this evidence; no code change.
