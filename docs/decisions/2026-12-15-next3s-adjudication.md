# 2026-12-15: next three standing fault groups adjudicated on live evidence (next3s)

Groups ff235fd060fc (shape-off, near 39.80526,-105.00537),
e0c99d104283 (shape-off, near 39.80598,-105.00538) and
78a485444c35 (shape-off, near 39.83369,-104.68597) were the next
open groups in standing order after skipping every quieted group in
`~/rtd-screen/findings.json` (including next3r, PR #811, and next3q
PR #810), gone groups, and the pending needs-Chris asks for station
#251 (3b557209d969) and stations #86/#87 (43020daf8dc4 /
5ab2a1f26277). Note: no cropped open groups remain except those
skipped needs-Chris stations (the other crops are quieted), and
shape kinds have no crop picture by kind ("Picture: none (no picture
for this kind)"), so these are the next open standing groups — the
same fallback as next3q/next3r. Live evidence: mac-job 1486
(command job on GitHub/Linux, base `ao/nightly-faults-20/next3s`
d97a43330; two macOS-runner attempts, 1472/1476, were cancelled/
capacity-failed before running) captured the live site at each
finding's worst-place URL in dark and light at 402x874 dsf2 with
transit features rendered (transitFeats 9/10, 13/15, 10/10 — all
> 0). Captures and `info.json` are under
`qa/faults-next3s-capture/`; the capture script is
`qa/capture-faults-next3s.mjs`. All six PNGs were read directly.
All three groups are quieted in the findings store on this
evidence. No threshold was loosened and no detector was changed
(so no recall run was needed).

Principle 1 applies to all three: "Nothing a rider acts on is wrong"
(docs/principles.md). Decisions 2026-11-15 ("no route is drawn on a
street it does not take") and 2026-12-06 ("bus strokes are not moved
off a route's own RTD guide") were quoted in each finding. In each
live view the flagged bus lines follow their own streets or their
route's own RTD guide, so both decisions are satisfied and no
rider-facing fact is wrong.

## ff235fd060fc — shape-off (drawing 4, z16.6)

Dark and light captures at z16.6 centred 39.80526,-105.00537 show
Pecos Junction (B/G) and the bus loop north-east of it; the grey
bus line follows the loop streets around the block and the short
diagonal down to the B/G lines is the station access, in both
themes. Quieted with this evidence; no code change.

## e0c99d104283 — shape-off (drawing 3.5, z15.9)

Dark and light captures at z15.9 centred 39.80598,-105.00538 show
the same Pecos Junction loop wider: route 19 runs on Pecos St, the
loop east of it follows its loop streets, and the diagonal is the
station access. The detector's measure is that loop/access
geometry against the street trace, not a line drawn on another
street. Quieted; no code change.

## 78a485444c35 — shape-off (drawing 4, z16.6)

Dark and light captures at z16.6 centred 39.83369,-104.68597 show
the AB/AL/AT lines and 104L/169L near E 75th Ave; both horizontal
segments sit on their pale street traces in light, and the diagonal
connector between them is the RTD guide's own connector geometry.
No bus stroke is drawn on a street it does not take, and none was
moved off its guide. Quieted; no code change.

## 7ae614907896 — shape-off (drawing 4, z16.6) (added by PR #818)

Dark and light captures at z16.6 centred 39.90258,-104.95985
(mac-job 1489, transitFeats 8/8) show Northglenn / 112th Ave station
(N) and route 112's grey line leaving the station along 112th Ave,
then bending south on the pale York St street trace to its 7/19/112
stops; in light each drawn line sits on the street beneath it.
Quieted in the findings store on this evidence; no code change.
ff235fd060fc and 78a485444c35 above are the same keys quieted by
PR #817 (mac-job 1486) — this PR's quieting is idempotent.
