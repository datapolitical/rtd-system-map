# 2026-12-15: next three standing fault groups adjudicated on live evidence (next3o)

Groups 941e366c084b (shape-direction, near 39.75979,-105.00538),
365ffab32a5c (shape-direction, near 39.78821,-104.80198) and
3acad4fd2e13 (shape-direction, near 39.78821,-104.83897) were the next
open groups in standing order after skipping every quieted group in
`~/rtd-screen/findings.json` (including next3n PR #803), gone groups, and
the pending needs-Chris asks for station #251 (3b557209d969) and stations
#86/#87 (43020daf8dc4 / 5ab2a1f26277). Note: shape-direction has no crop
picture by kind ("Picture: none (no picture for this kind)"), so these are
the next open standing groups; the only open cropped groups remaining are
the skipped needs-Chris stations. Live evidence: mac-job 1446 (command
job, base `ao/nightly-faults-17/next3o` 15f969d8) captured the live site
at each finding's worst-place URL in dark and light at 402x874 dsf2 with
transit features rendered (transitFeats 1038/1120, 770/791, 566/569 — all
> 0). Captures and `info.json` are under `qa/faults-next3o-capture/`; the
capture script is `qa/capture-faults-next3o.mjs`. All six PNGs were read
directly. All three groups are quieted in the findings store on this
evidence. No threshold was loosened and no detector was changed (so no
recall run was needed).

Principle 1 applies to all three: "Nothing a rider acts on is wrong"
(docs/principles.md). Decisions 2026-11-15 ("no route is drawn on a
street it does not take") and 2026-12-06 ("bus strokes are not moved off
a route's own RTD guide") were quoted in each finding. In each live view
the flagged bus lines follow their own streets — diagonals and corridor
turns scored by the detector against the window's dominant grid
directions — so both decisions are satisfied and no rider-facing fact is
wrong.

## 941e366c084b — shape-direction (drawing 2, z12.9)

Dark and light captures at z12.9 centred 39.75979,-105.00538 show 41st /
Fox, Union Station and Auraria West Campus fully readable; the FF pink
bus and the south-east grid bus lines follow their own streets. Quieted
with this evidence; no code change.

## 365ffab32a5c — shape-direction (drawing 0, z9.9)

Dark and light captures at z9.9 centred 39.78821,-104.80198 show Denver
Airport and the A-line corridor, with bus/rail lines following their own
streets toward the airport corridor; no bus line is drawn off its street.
Quieted; no code change.

## 3acad4fd2e13 — shape-direction (drawing 1, z10.9)

Dark and light captures at z10.9 centred 39.78821,-104.83897 show Peoria,
Colfax and 61st / Pena; the I-70 EXPR pink bus follows its east-west then
south street through the window, on its street throughout. Quieted; no
code change.
