# 2026-12-15: next three standing fault groups adjudicated on live evidence (next3u)

Groups 7e4b8b554292 (label-under-control, name:?@39.70,-105.00, 100%
hidden by #credit), 80479065be7a (label-under-control,
name:?@39.86,-104.98, 100% hidden by #finder) and d18fda69beca
(label-under-control, name:?@39.78,-104.94, 97% hidden by
#live-controls) are the next open groups with crops in the fresh
nightly pack (`nightly-results` at 1279f299, job 1492 evidence), in
standing order (kind, then rank), after skipping every quieted group
(including next3t PR #823, headline5 PR #822, chip739 PR #821),
closed/no-crop groups (colour-*, shape-*), and the needs-Chris station
groups #251 (3b557209d969) and #86/#87 (43020daf8dc4 / 5ab2a1f26277).
Their pack crops were read directly: in each, the red detector box
sits over a fixed control (the #credit line, the #finder search box,
the #live-controls Key button) with no name glyphs visible inside it
on the rider's screen, while the map-alone panel shows the names
(I-25 / Broadway; Original Thornton / 88th Ave; 40th / Colorado)
outside the controls.

Live evidence: mac-job 1527 (command job, base 44a0e6b44, no
Claude/Codex) captured the live site at each worst-place URL in dark
and light at 402x874 dsf2, a fresh page per framing, with a camera
assert on zoom/centre (all within tolerance) and transit features
rendered (transitFeats 1686–2059 — all > 0). Captures and `info.json`
are under `qa/faults-next3u-capture/`; the capture script is
`qa/capture-faults-next3u.mjs`. All six PNGs were read directly. All
three groups were seeded into the findings store from the pack and
quieted with `findings-list.mjs --quiet` on this evidence. No
threshold was loosened and no detector was changed (so no recall run
was needed).

Principle 2 applies: "It is a pleasure to use, and everything can be
read" (docs/principles.md). Decision 2026-12-11 ("stop-group key
fully on screen (the key, not names, is what that entry keeps clear
of the controls)") is quoted in each finding. In each live view every
rendered name — 48th Ave / Brighton Blvd, 41st / Fox, Union Station,
38th / Blake, Empower Field at Mile High, Auraria West Campus,
10th / Osage, Alameda, Westminster, Clear Creek / Federal, Pecos Jct,
Perry, Louisiana / Pearl, University of Denver, Evans, I-25 /
Broadway, Colorado, Yale, Southmoor, Belleview, Englewood — is fully
readable, and no name sits beneath the credit line, the finder box or
the live controls. A geographically placed label passing under a
fixed control in one framed grid view is transient (a small pan
clears it), the same adjudication as the UI-01 groups
(2026-12-15-ui01-names-under-fixed-controls) and next3t (PR #823).

## 7e4b8b554292 — label-under-control (dark, 100% claimed hidden by #credit)

Live dark and light captures (z12.00/39.75430/-105.00180) show the
credit line readable at the foot with no name beneath it; I-25 /
Broadway in the pack crop is a map-alone label, not a rider-screen
name under #credit. Quieted; no code change.

## 80479065be7a — label-under-control (light, 100% claimed hidden by #finder)

Live light (and dark) captures (z11.10/39.75800/-104.99000) show the
finder search box readable with no name beneath it; Westminster and
Clear Creek / Federal are clear of it in light, and the pack crop's
Original Thornton / 88th Ave sits outside the finder in the
map-alone panel. Quieted; no code change.

## d18fda69beca — label-under-control (light, 97% claimed hidden by #live-controls)

Live light (and dark) captures (z11.10/39.69000/-104.96000) show the
Key / live controls readable with no name beneath them, despite the
detector's 97% measure against its 0.1 threshold; 40th / Colorado in
the pack crop is outside the controls in the map-alone panel.
Quieted; no code change.
