# 2026-12-15: next three standing fault groups adjudicated on live evidence (next3m)

Groups 87acfd2e1061 (label-under-control, name:?@39.74,-105.02, hidden by
#steps), 84032ec76605 (label-under-control, name:?@39.54,-104.84, hidden by
#credit) and 2e75cc096f59 (label-under-control, name:?@39.66,-105.02,
hidden by #steps) were the next open groups with crops in standing order
after skipping every quieted group in `~/rtd-screen/findings.json`
(including next3l PR #799), gone groups, and the pending needs-Chris asks
for station #251 (3b557209d969) and stations #86/#87 (43020daf8dc4 /
5ab2a1f26277). Live evidence: mac-job 1437 (command job, GitHub run
49626298108, base `ao/nightly-faults-15/next3m` 12446cad) captured the
live site at each finding's worst-place URL in dark and light at 402x874
dsf2 with transit features rendered (transitFeats 1130/1229, 1505/1638,
1587/1734 — all > 0). Captures and `info.json` are under
`qa/faults-next3m-capture/`; the capture script is
`qa/capture-faults-next3m.mjs`. All six PNGs were read directly. All three
groups are quieted in the findings store on this evidence. No threshold
was loosened and no detector was changed (so no recall run was needed).

Principle 2 applies to all three: "It is a pleasure to use, and everything
can be read" (docs/principles.md). Decision 2026-12-11 ("stop-group key
fully on screen (the key, not names, is what that entry keeps clear of the
controls)") was quoted in each finding. A geographically placed label
passing under a fixed on-screen control in one framed grid view is
transient — a small pan clears it — and on the live worst-place views
nothing is under a control, the same pattern already quieted for the
UI-01 groups in next3l and earlier.

## 87acfd2e1061 — label-under-control, hidden by #steps (drawing 2, z12.85)

Dark and light captures at z12.85 centred 39.75623,-104.99858 show Union
Station, 41st / Fox, Auraria West Campus and 10th / Osage all fully
readable; the steps/Key/credit controls sit below with no name under
them. Quieted with this evidence; no code change.

## 84032ec76605 — label-under-control, hidden by #credit (drawing 0, z9.7)

Dark and light captures at z9.7 centred 39.82000,-104.85000 show Eastlake /
124th Ave, Union Stn and Denver Airport fully readable, and the credit
line at the bottom itself readable with no name beneath it.
Quieted; no code change.

## 2e75cc096f59 — label-under-control, hidden by #steps (drawing 1, z10.84)

Dark and light captures at z10.84 centred 39.74369,-104.98468 show
Westminster, Union Station, Perry, Alameda, I-25 / Broadway, Evans and
Englewood all fully readable; no name is under the steps/Key controls.
Quieted; no code change.
