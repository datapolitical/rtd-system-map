# 2026-12-15: next three standing fault groups adjudicated on live evidence (next3g)

Groups d9dc6540129e (shape-direction near 39.97203,-105.23728),
c8918451bbde (shape-direction near 39.98617,-105.23728) and
fed96141aec9 (shape-direction near 39.81663,-104.91293) were the next
open groups in standing order after skipping every quieted group in
`~/rtd-screen/findings.json` (including batches 629/637/641/646/654,
next3/next3b/next3c/next3d/next3e/next3f), gone groups, and the
pending needs-Chris asks for station #251 (3b557209d969) and stations
#86/#87 (43020daf8dc4 / 5ab2a1f26277). Live evidence: mac-job 1402
(command job, base `ao/nightly-faults-9/root` 2a66c5eb, GitHub run
49608626652) captured the live site at each finding's worst-place zoom
centred on the flagged place in dark and light at 402x874 dsf2 with
transit features rendered (transitFeats 234/234, 284/285, 776/802 —
all > 0). Captures and `info.json` are under
`qa/faults-next3g-capture/`; the capture script is
`qa/capture-faults-next3g.mjs`. All six PNGs were read directly.
All three groups are quieted in the findings store on this
evidence. No threshold was loosened and no detector was changed, so
no recall run was needed.

Principle 1 applies to all three: "Nothing a rider acts on is wrong"
(docs/principles.md). Decision 2026-11-15 ("no route is drawn on a
street it does not take") and decision 2026-12-06 ("bus strokes are
not moved off a route's own RTD guide") were quoted in each finding
and are satisfied on the live captures below. The shape-direction
detector scores a share of drawn bus length against the directions of
the real streets of its routes in a window; a diagonal street in a
window dominated by grid streets scores against the grid even when it
sits on its own street — the same pattern already quieted for
19605576cf8c, 29e9ba2f6216, 8aa5097ec7ee and the next3–next3f groups.

## d9dc6540129e — shape-direction near 39.97203,-105.23728

Live dark and light captures at z10.9 show FF following its own
diagonal street south-east out of Boulder/Gunbarrel through the
window, with the other bus lines on their own streets. No line is
drawn off the street its route takes. Quieted with this evidence;
no code change.

## c8918451bbde — shape-direction near 39.98617,-105.23728

Live dark and light captures at z9.9 show the same FF diagonal
running south-east on the pale street beneath it out of Boulder,
with the grid bus lines on their own streets. No line is drawn off
the street its route takes. Quieted with this evidence; no code
change.

## fed96141aec9 — shape-direction near 39.81663,-104.91293

Live dark and light captures at z10.9 show the N line curving south
through Thornton/I-270, the A line east-west through Peoria, and the
dashed FF/I-70 line on their own streets/tracks; the diagonals
follow their own pale streets/tracks through the Denver grid. No
line is drawn off the street its route takes. Quieted with this
evidence; no code change.
