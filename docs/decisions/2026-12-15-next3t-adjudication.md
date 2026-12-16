# 2026-12-15: next three standing fault groups adjudicated on live evidence (next3t)

Groups 20a6ad788f67 (label-under-control, name:?@39.60,-104.90, 31% under
#theme-toggle), 9b27ebcd2ee5 (label-under-control, name:?@39.60,-105.00,
34% under #locate-wrap) and 1cb6c4fed9da (label-under-control,
name:?@39.62,-104.90, 91% under #key-toggle) are the next open groups
with crops in the fresh nightly pack (`nightly-results` at 1279f299,
job 1492 evidence), in pack order, after skipping every quieted group
in `~/rtd-screen/findings.json` (including headline5, PR #822, and the
chip739 recurrence, PR #821), gone groups, and the needs-Chris station
groups #251 (3b557209d969) and #86/#87 (43020daf8dc4 / 5ab2a1f26277).
All three share the same worst place: drawing 1.5, pin-p07,
z11.1 centred 39.69,-104.96. Their pack crops were read directly:
in each, the red detector box sits over the fixed-controls column
with no name glyphs visible inside it on the rider's screen, while
the map-alone panel shows the names (Orchard, Arapahoe at Village
Center, Littleton/Downtown) outside the controls.

Live evidence: mac-job 1518 (command job, base a100d8081) captured
the live site at the worst-place URL in dark and light at 402x874
dsf2 with transit features rendered (transitFeats 1827 dark / 1995
light — all > 0; mac-job 1516 ran the same captures first but left
them uncommitted). Captures and `info.json` are under
`qa/faults-next3t-capture/`; the capture script is
`qa/capture-faults-next3t.mjs`. The dark and light PNGs were read
directly (the three ids share the view, so their PNGs are identical
per theme). All three groups were seeded into the findings store
from the pack and quieted with `findings-list.mjs --quiet` on this
evidence. No threshold was loosened and no detector was changed
(so no recall run was needed).

Principle 2 applies: "everything can be read" (docs/principles.md).
Decision 2026-12-11 ("stop-group key fully on screen (the key, not
names, is what that entry keeps clear of the controls)") is quoted
in each finding. In each live view every rendered name — Union
Station, Auraria West Campus, 10th/Osage, Alameda, I-25/Broadway,
Evans, Englewood, Louisiana/Pearl, University of Denver, Colorado,
Yale, Southmoor, Belleview, Orchard — is fully readable, and no
name sits beneath the theme-toggle, Key or locate controls. A
geographically placed label passing under a fixed control in one
framed grid view is transient (a small pan clears it), the same
adjudication as the UI-01 groups (2026-12-15-ui01-names-under-fixed-controls).

## 20a6ad788f67 — label-under-control (dark, 31% claimed under #theme-toggle)

Live dark and light captures show no name under the theme toggle;
the toggle itself is readable bottom-right and Belleview/Southmoor
are clear of it. Quieted; no code change.

## 9b27ebcd2ee5 — label-under-control (light, 34% claimed under #locate-wrap)

Live light (and dark) captures show Evans fully readable above the
locate button and no name beneath it. Quieted; no code change.

## 1cb6c4fed9da — label-under-control (dark, 91% claimed under #key-toggle)

Live dark (and light) captures show the Key button readable with no
name beneath it, despite the detector's 91% measure against its 0.1
threshold. Quieted; no code change.
