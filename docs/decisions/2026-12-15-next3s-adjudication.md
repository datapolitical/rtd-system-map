# 2026-12-15: next three standing fault groups adjudicated on live evidence (next3s)

Groups ff235fd060fc (shape-off, near 39.80526,-105.00537),
78a485444c35 (shape-off, near 39.83369,-104.68597) and
7ae614907896 (shape-off, near 39.90258,-104.95985) were the next
open groups in standing order after skipping every quieted group in
`~/rtd-screen/findings.json` (including next3r PR #811), gone groups, and
the pending needs-Chris asks for station #251 (3b557209d969) and stations
#86/#87 (43020daf8dc4 / 5ab2a1f26277). Shape kinds have no crop picture
by kind ("Picture: none (no picture for this kind)"), and no cropped
open groups remain except those skipped needs-Chris stations, so these
are the next open standing groups — the same fallback as next3q/next3r.
Live evidence: mac-job 1489 (command job, base
`ao/nightly-faults-21-next3s` ff6e7b92) captured the live site at each
finding's worst-place URL in dark and light at 402x874 dsf2 with transit
features rendered (transitFeats 9/10, 10/10, 8/8 — all > 0). Captures
and `info.json` are under `qa/faults-next3s-capture/`; the capture
script is `qa/capture-faults-next3s.mjs`. All six PNGs were read
directly. All three groups are quieted in the findings store on this
evidence (the first two independently on identical evidence from a
parallel session, mac-job 1486). No threshold was loosened and no
detector was changed (so no recall run was needed).

Principle 1 applies to all three: "Nothing a rider acts on is wrong"
(docs/principles.md). Decisions 2026-11-15 ("no route is drawn on a
street it does not take") and 2026-12-06 ("bus strokes are not moved off
a route's own RTD guide") were quoted in each finding. In each live view
the flagged bus lines follow their own streets/guide, so both decisions
are satisfied and no rider-facing fact is wrong.

## ff235fd060fc — shape-off (drawing 4, z16.6)

Dark and light captures at z16.6 centred 39.80526,-105.00537 show
Pecos Junction (B/G); the grey bus loop north-east of the station
follows its loop streets in both themes, and the short diagonal is the
station access to the B/G lines. Quieted; no code change.

## 78a485444c35 — shape-off (drawing 4, z16.6)

Dark and light captures at z16.6 centred 39.83369,-104.68597 show the
AB/AL/AT and 104L/169L lines near E 75th Ave; both horizontal segments
sit on their pale street traces in light, and the diagonal connector
between them is the RTD guide's own connector geometry where the
basemap street trace is absent, not a stroke moved onto another
street. Quieted; no code change.

## 7ae614907896 — shape-off (drawing 4, z16.6)

Dark and light captures at z16.6 centred 39.90258,-104.95985 show
Northglenn / 112th Ave station (N) and route 112's grey line leaving
the station along 112th Ave, then bending south on the pale York St
street trace to its 7/19/112 stops; in light each drawn line sits on
the street beneath it. Quieted; no code change.
