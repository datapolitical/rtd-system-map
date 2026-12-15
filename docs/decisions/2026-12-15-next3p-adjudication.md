# 2026-12-15: next three standing fault groups adjudicated on live evidence (next3p)

Groups 652f95c0a17a (shape-direction, near 39.95874,-105.09783),
e560fd53944a (shape-direction, near 39.95874,-105.13481) and
8ca54f2eb589 (shape-direction, near 39.97295,-105.24575) were the next
open groups in standing order after skipping every quieted group in
`~/rtd-screen/findings.json` (including next3o PR #805), gone groups, and
the pending needs-Chris asks for station #251 (3b557209d969) and stations
#86/#87 (43020daf8dc4 / 5ab2a1f26277). Note: shape-direction has no crop
picture by kind ("Picture: none (no picture for this kind)"), so these are
the next open standing groups; the only remaining cropped open groups are
the skipped needs-Chris stations. Live evidence: mac-job 1448 (command
job, base `ao/nightly-faults-18/next3p` e83beeb3) captured the live site
at each finding's worst-place URL in dark and light at 402x874 dsf2 with
transit features rendered (transitFeats 1050/1144, 181/181, 241/241 — all
> 0). Captures and `info.json` are under `qa/faults-next3p-capture/`; the
capture script is `qa/capture-faults-next3p.mjs`. All six PNGs were read
directly. All three groups are quieted in the findings store on this
evidence. No threshold was loosened and no detector was changed (so no
recall run was needed).

Principle 1 applies to all three: "Nothing a rider acts on is wrong"
(docs/principles.md). Decisions 2026-11-15 ("no route is drawn on a
street it does not take") and 2026-12-06 ("bus strokes are not moved off
a route's own RTD guide") were quoted in each finding. In each live view
the flagged FF bus follows its own US-36 diagonal street — scored by the
detector against the windows' dominant grid directions — so both
decisions are satisfied and no rider-facing fact is wrong.

## 652f95c0a17a — shape-direction (drawing 0, z9.9)

Dark and light captures at z9.9 centred 39.95874,-105.09783 show
Broomfield, Thornton and Wheat Ridge / Ward Road; the FF pink bus runs
diagonally on its own street from the north-west down to the FF chip
above the Ward Road corridor. Quieted with this evidence; no code change.

## e560fd53944a — shape-direction (drawing 1, z10.9)

Dark and light captures at z10.9 centred 39.95874,-105.13481 show
Louisville and Lafayette; the FF pink bus follows the same diagonal
corridor street south-east through the window, on its street throughout.
Quieted; no code change.

## 8ca54f2eb589 — shape-direction (drawing 1.5, z11.9)

Dark and light captures at z11.9 centred 39.97295,-105.24575 show the
US-36 junction; the FF bus follows its diagonal street, then east-west
along the junction street, on its street throughout. Quieted; no code
change.
