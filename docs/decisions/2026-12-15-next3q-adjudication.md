# 2026-12-15: next three standing fault groups adjudicated on live evidence (next3q)

Groups a05d4b2643ac (shape-direction, near 39.73137,-105.17179),
ea798d2edc53 (shape-off, near 39.56198,-104.96056) and
66afae45d06b (shape-off, near 39.70139,-104.98972) were the next
open groups in standing order after skipping every quieted group in
`~/rtd-screen/findings.json` (including next3p PR #807), gone groups, and
the pending needs-Chris asks for station #251 (3b557209d969) and stations
#86/#87 (43020daf8dc4 / 5ab2a1f26277). Note: shape kinds have no crop
picture by kind ("Picture: none (no picture for this kind)"), so these are
the next open standing groups; the only remaining cropped open groups are
the skipped needs-Chris stations. Live evidence: mac-job 1450 (command
job, base `ao/nightly-faults-19-next3q` 1719bb28) captured the live site
at each finding's worst-place URL in dark and light at 402x874 dsf2 with
transit features rendered (transitFeats 496/503, 15/15, 65/67 — all
> 0). Captures and `info.json` are under `qa/faults-next3q-capture/`; the
capture script is `qa/capture-faults-next3q.mjs`. All six PNGs were read
directly. All three groups are quieted in the findings store on this
evidence. No threshold was loosened and no detector was changed (so no
recall run was needed).

Principle 1 applies to all three: "Nothing a rider acts on is wrong"
(docs/principles.md). Decisions 2026-11-15 ("no route is drawn on a
street it does not take") and 2026-12-06 ("bus strokes are not moved off
a route's own RTD guide") were quoted in each finding. In each live view
the flagged bus lines follow their own streets — diagonals and loop
geometry scored by the detector against the window's dominant grid
directions or the street trace — so both decisions are satisfied and no
rider-facing fact is wrong.

## a05d4b2643ac — shape-direction (drawing 0, z9.9)

Dark and light captures at z9.9 centred 39.73137,-105.17179 show Wheat
Ridge / Ward Road and Jefferson CO Govt-Golden; the FF pink bus at the
top follows its diagonal US-36 street, and the G and W lines follow
their own streets through the grid window. Quieted with this evidence;
no code change.

## ea798d2edc53 — shape-off (drawing 4, z16.6)

Dark and light captures at z16.6 centred 39.56198,-104.96056 show route
24 along S University Blvd; in both themes the line and its parallel
loop streets sit on the pale street lines, with no bus stroke leaving
its street. Quieted; no code change.

## 66afae45d06b — shape-off (drawing 4, z16.6)

Dark and light captures at z16.6 centred 39.70139,-104.98972 show
I-25 / Broadway; the 0 / 0L / 11 bus loop east of the station follows
its loop streets and the C/E/T rail lines follow their corridor. The
detector's measure at the loop is the RTD guide's loop geometry against
the street trace, not a line drawn on another street. Quieted; no code
change.
