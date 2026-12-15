# 2026-12-15: next three standing fault groups adjudicated on live evidence (next3l)

Groups da12533a67fd (label-under-control, name:?@39.56,-105.06, hidden by
#steps), 2ce66082d41f (label-under-control, name:?@39.54,-104.90, hidden by
#credit) and 015012f305ab (label-under-control, name:?@39.56,-105.08,
hidden by #steps) were the next open groups with crops in standing order
after skipping every quieted group in `~/rtd-screen/findings.json`
(including next3k PR #796), gone groups, and the pending needs-Chris asks
for station #251 (3b557209d969) and stations #86/#87 (43020daf8dc4 /
5ab2a1f26277). Live evidence: mac-job 1420 (command job, GitHub macos
runner 49618705798, base `ao/nightly-faults-14/next3l` 10dd0caf) captured
the live site at each finding's worst-place URL in dark and light at
402x874 dsf2 with transit features rendered (transitFeats 1727/1865,
1505/1638, 1926/2064 — all > 0). Captures and `info.json` are under
`qa/faults-next3l-capture/`; the capture script is
`qa/capture-faults-next3l.mjs`. All six PNGs were read directly. All three
groups are quieted in the findings store on this evidence. No threshold
was loosened and no detector was changed (so no recall run was needed).

Principle 2 applies to all three: "It is a pleasure to use, and everything
can be read" (docs/principles.md). Decision 2026-12-11 ("stop-group key
fully on screen (the key, not names, is what that entry keeps clear of the
controls)") was quoted in each finding. A geographically placed label
passing under a fixed on-screen control in one framed grid view is
transient — a small pan clears it — and on the live worst-place views
nothing is under a control, the same pattern already quieted for the
UI-01 groups in next3k and earlier.

## da12533a67fd — label-under-control, hidden by #steps (drawing 0, z9.7)

Dark and light captures at z9.7 centred 39.813,-104.900 show Eastlake /
124th Ave, THORNTON, Union Stn and Denver Airport all fully readable;
the steps/Key/credit controls sit below with no name under them.
Quieted with this evidence; no code change.

## 2ce66082d41f — label-under-control, hidden by #credit (drawing 0, z9.7)

Dark and light captures at z9.7 centred 39.820,-104.850 show Eastlake /
124th Ave, Union Stn and Denver Airport fully readable, and the credit
line at the bottom itself readable with no name beneath it.
Quieted; no code change.

## 015012f305ab — label-under-control, hidden by #steps (drawing 0, z9.36)

Dark and light captures at z9.36 centred 39.79534,-105.01159 show
BROOMFIELD, LAKEWOOD, Eastlake / 124th Ave, Wheat Ridge / Ward Road,
Union Stn and Littleton / Mineral all fully readable; no name is under
the steps/Key controls. Quieted; no code change.
