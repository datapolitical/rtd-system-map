# 2026-12-15: next three standing fault groups adjudicated on live evidence (next3r)

Groups 6db5d5b0f961 (shape-off, near 39.76690,-104.85168),
763811ea23df (shape-off, near 39.76699,-104.85101) and
08bb0c762e41 (shape-off, near 39.79160,-105.11066) were the next
open groups in standing order after skipping every quieted group in
`~/rtd-screen/findings.json` (including next3q PR #810), gone groups, and
the pending needs-Chris asks for station #251 (3b557209d969) and stations
#86/#87 (43020daf8dc4 / 5ab2a1f26277). Note: no cropped open groups remain
except those skipped needs-Chris stations (the other crops are quieted),
and shape kinds have no crop picture by kind ("Picture: none (no picture
for this kind)"), so these are the next open standing groups — the same
fallback as next3q. Live evidence: mac-job 1458 (command job, base
`ao/standing-nightly-faults-2/root` c16634cf) captured the live site at
each finding's worst-place URL in dark and light at 402x874 dsf2 with
transit features rendered (transitFeats 16/19, 14/17, 18/20 — all > 0).
Captures and `info.json` are under `qa/faults-next3r-capture/`; the
capture script is `qa/capture-faults-next3r.mjs`. All six PNGs were read
directly. All three groups are quieted in the findings store on this
evidence. No threshold was loosened and no detector was changed (so no
recall run was needed).

Principle 1 applies to all three: "Nothing a rider acts on is wrong"
(docs/principles.md). Decisions 2026-11-15 ("no route is drawn on a
street it does not take") and 2026-12-06 ("bus strokes are not moved off
a route's own RTD guide") were quoted in each finding. In each live view
the flagged bus lines follow their own streets, so both decisions are
satisfied and no rider-facing fact is wrong.

## 6db5d5b0f961 — shape-off (drawing 3.5, z15.9)

Dark and light captures at z15.9 centred 39.76690,-104.85168 show the
Peoria station (A/R) and the bus loop south of it; the blue bus line
follows the loop streets around the block in both themes. Quieted with
this evidence; no code change.

## 763811ea23df — shape-off (drawing 4, z16.6)

Dark and light captures at z16.6 centred 39.76699,-104.85101 show the
same Peoria loop closer: in light the pale street trace runs under the
blue bus line along the curve, and the short diagonal up to the R/A
lines is the station access. The detector's farthest measure is that
loop/access geometry against the street trace, not a line drawn on
another street. Quieted; no code change.

## 08bb0c762e41 — shape-off (drawing 4, z16.6)

Dark and light captures at z16.6 centred 39.79160,-105.11066 show
Arvada Ridge (G) and route 100 by Kipling Pkwy/Kipling Ct; in light the
grey 100 line sits on the pale street traces down to Kipling Ct and
east, with no bus stroke leaving its street. Quieted; no code change.
