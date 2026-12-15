# 2026-12-15: next three standing fault groups adjudicated on live evidence (next3k)

Groups d1f5a15c8a81 (label-under-control, name:?@39.82,-104.82, hidden by
#finder), bfeb2b4ce785 (label-under-control, name:?@39.80,-105.02, hidden by
#live-controls) and 00d688b644e5 (label-under-control, name:?@39.74,-105.00,
hidden by #credit) were the next open groups with crops in standing order
after skipping every quieted group in `~/rtd-screen/findings.json`
(including next3j/PR #795), gone groups, and the pending needs-Chris asks
for station #251 (3b557209d969) and stations #86/#87 (43020daf8dc4 /
5ab2a1f26277). Live evidence: mac-job 1418 (command job, GitHub macos
runner, base `ao/nightly-faults-13/next3k` 4616311be) captured the live
site at each finding's worst-place URL in dark and light at 402x874 dsf2
with transit features rendered (transitFeats 1618/1756, 1242/1389,
1079/1178 — all > 0). Captures and `info.json` are under
`qa/faults-next3k-capture/`; the capture script is
`qa/capture-faults-next3k.mjs`. All six PNGs were read directly. All three
groups are quieted in the findings store on this evidence. No threshold
was loosened and no detector was changed (so no recall run was needed).

Principle 2 applies to all three: "It is a pleasure to use, and everything
can be read" (docs/principles.md). Decision 2026-12-11 ("stop-group key
fully on screen (the key, not names, is what that entry keeps clear of the
controls)") was quoted in each finding. A geographically placed label
passing under a fixed on-screen control in one framed grid view is
transient — a small pan clears it — and on the live worst-place views
nothing is under a control, the same pattern already quieted for the
UI-01 groups 7cba91b8c041, d7b9e482d5d5 and 63e0071a518a.

## d1f5a15c8a81 — label-under-control, hidden by #finder (drawing 0, z9.7)

Dark and light captures at z9.7 centred 39.56,-104.95 show Union Stn,
LAKEWOOD, Littleton/Mineral, Lincoln and RidgeGate Parkway all fully
readable; the search finder sits over empty streets at the top with no
name under it. Quieted with this evidence; no code change.

## bfeb2b4ce785 — label-under-control, hidden by #live-controls (drawing 1.5, z11.9)

Dark and light captures at z11.9 around Union Station show 41st/Fox,
Union Station, Auraria West Campus, Knox, 10th/Osage and Alameda all
fully readable; the Network/Live/Go controls sit over the street grid at
the top-left with no name under them. Quieted; no code change.

## 00d688b644e5 — label-under-control, hidden by #credit (drawing 2, z12.85)

Dark and light captures at z12.85 show 41st/Fox, Union Station, Auraria
West Campus, I-70 and the route numbers all fully readable, and the
credit line at the bottom itself readable with no name beneath it.
Quieted; no code change.
