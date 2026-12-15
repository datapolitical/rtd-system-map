# 2026-12-15: next three standing fault groups adjudicated on live evidence (next3n)

Groups 45d2187d8f5c (label-under-control, name:?@39.54,-104.82, hidden by
#theme-toggle), 4fd01c62e24b (label-under-control, name:?@39.70,-104.98,
hidden by #theme-toggle) and a4f3870766f7 (label-under-control,
name:?@39.82,-104.92, hidden by #finder) were the next open groups with
crops in standing order after skipping every quieted group in
`~/rtd-screen/findings.json` (including next3m PR #801), and the pending
needs-Chris asks for station #251 (3b557209d969) and stations #86/#87
(43020daf8dc4 / 5ab2a1f26277). Live evidence: mac-job 1438 (command job,
GitHub run 49628477630, base `ao/nightly-faults-16/next3n` debc6e95)
captured the live site at each finding's worst-place URL in dark and
light at 402x874 dsf2 with transit features rendered (transitFeats
1926/2064, 1242/1389, 1587/1734 — all > 0). Captures and `info.json` are
under `qa/faults-next3n-capture/`; the capture script is
`qa/capture-faults-next3n.mjs`. All six PNGs were read directly. All
three groups are quieted in the findings store on this evidence. No
threshold was loosened and no detector was changed (so no recall run was
needed).

Principle 2 applies to all three: "It is a pleasure to use, and
everything can be read" (docs/principles.md). Decision 2026-12-11
("stop-group key fully on screen (the key, not names, is what that entry
keeps clear of the controls)") was quoted in each finding. A
geographically placed label passing under a fixed on-screen control in
one framed grid view is transient — a small pan clears it — and on the
live worst-place views nothing is under a control, the same pattern
already quieted for the UI-01 groups in next3m and earlier.

## 45d2187d8f5c — label-under-control, hidden by #theme-toggle (drawing 0, z9.36)

Dark and light captures at z9.36 centred 39.79534,-105.01159 show
Eastlake / 124th Ave, Wheat Ridge / Ward Road, Union Stn and Littleton /
Mineral all fully readable; Broomfield and Lakewood area names are
clear, and no name is under the theme-toggle/Key/zoom controls. Quieted
with this evidence; no code change.

## 4fd01c62e24b — label-under-control, hidden by #theme-toggle (drawing 1.5, z11.9)

Dark and light captures at z11.90 centred 39.75430,-105.00180 show
41st / Fox, Union Station, Auraria West Campus, Knox, 10th / Osage and
Alameda all fully readable; no name is under the theme-toggle control.
Quieted; no code change.

## a4f3870766f7 — label-under-control, hidden by #finder (drawing 1, z10.84)

Dark and light captures at z10.84 centred 39.74369,-104.98468 show
Westminster, Union Station, Perry, Alameda, I-25 / Broadway, Evans and
Englewood all fully readable; no name is under the finder/search
control. Quieted; no code change.
