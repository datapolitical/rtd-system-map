# 2026-12-15: next three standing fault groups adjudicated on live evidence (next3f)

Groups af751246baed (shape-direction near 39.70207,-104.98920),
66d7ce699e62 (shape-direction near 40.01558,-105.31971) and
29b51c307edd (shape-direction near 39.56085,-104.80198) were the next
open groups in standing order after skipping every quieted group in
`~/rtd-screen/findings.json` (including batches 629/637/641/654,
next3/next3b/next3c/next3d and next3e/669), gone groups, and the
pending needs-Chris asks for station #251 (3b557209d969) and stations
#86/#87 (43020daf8dc4 / 5ab2a1f26277). Live evidence: mac-job 1395
(command job, base `ao/nightly-faults-8-next3f` d26784a9, GitHub run
49604944940) captured the live site at each finding's worst-place zoom
centred on the flagged place in dark and light at 402x874 dsf2 with
transit features rendered (transitFeats 91/95, 130/130, 700/721 — all
> 0). Captures and `info.json` are under `qa/faults-next3f-capture/`;
the capture script is `qa/capture-faults-next3f.mjs`. All six PNGs
were read directly. All three groups are quieted in the findings
store on this evidence. No threshold was loosened and no detector was
changed, so no recall run was needed.

Principle 1 applies to all three: "Nothing a rider acts on is wrong"
(docs/principles.md). Decision 2026-11-15 ("no route is drawn on a
street it does not take") and decision 2026-12-06 ("bus strokes are
not moved off a route's own RTD guide") were quoted in each finding
and are satisfied on the live captures below. The shape-direction
detector scores a share of drawn bus length against the directions of
the real streets of its routes in a window; a diagonal street in a
window dominated by grid streets scores against the grid even when it
sits on its own street — the same pattern already quieted for
19605576cf8c, 29e9ba2f6216, 8aa5097ec7ee and the next3/next3b/next3c/
next3d/next3e groups.

## af751246baed — shape-direction near 39.70207,-104.98920

Live dark and light captures at z15.9 show bus 0/11 following its own
streets in the loop east of I-25/Broadway, and C/E/T on their corridor
west of it, bending south and east as one. No line is drawn off the
street its route takes. Quieted with this evidence; no code change.

## 66d7ce699e62 — shape-direction near 40.01558,-105.31971

Live dark and light captures at z9.9 show FF following its own
diagonal street south-east out of Boulder through the window. No line
is drawn off the street its route takes. Quieted with this evidence;
no code change.

## 29b51c307edd — shape-direction near 39.56085,-104.80198

Live dark and light captures at z9.9 show the E/R/T lines and the
RidgeGate bus on their own diagonal corridor through the southern
grid toward Lincoln/RidgeGate. No line is drawn off the street its
route takes. Quieted with this evidence; no code change.
