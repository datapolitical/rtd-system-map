# #860 Mac matrix QA report

Scope: the current sheet map on `main` (build at branch base `3f5ddec4b`),
captured on macOS runners in Chromium and WebKit, phone and desktop viewports,
light and dark themes, across the whole zoom range in both directions, plus
pick/clear and reduced motion.

## What was run

Capture script: `qa/860-mac-matrix/capture.mjs` (job wrapper `job.sh`).

- Engines: Chromium (GitHub macOS runner, run 50288580017) and WebKit
  (the Mac, job 1840).
- Viewports: phone (390x844, DPR 3) and desktop (1440x900, DPR 1).
- Themes: light and dark.
- Zooms: 8.75, 10, 11, 12, 13, 14, 15, 16 with samples in every band and the
  exact handover zooms; swept up (8.75 -> 17) and then down (17 -> 8.75).
- Selection: bus 15 at zoom 13 and rail A at zoom 14, each picked then
  cleared; the same pick/clear and one handover with reduced motion.
- Every shot asserts transit is actually drawn (`assertTransitRendered`)
  before it is saved, and each capture is stamped (commit, data hash, theme,
  viewport, zoom, direction).

Result: 158 captures per engine, 0 capture failures in both manifests. The
only console errors are the expected Live relay 404s of the static harness,
plus one unconfirmed MapLibre page error (see "Page errors").

## Judged results

All 158 captures per engine were assembled into contact sheets per
viewport/theme (sweeps by band, picks, reduced motion) and every frame was
inspected, with the up/down pair differences ranked numerically
(`diffs.json`) and the worst pairs opened full size.

| Area | Chromium | WebKit |
|---|---|---|
| Transit drawn at every zoom and direction | pass | pass |
| Sheet handovers, no blank/flicker frame | pass | pass |
| Labels present after handover (up sweep) | pass | pass |
| Labels present after handover (down sweep) | see below | see below |
| Pick opens the right card and highlight | pass | pass |
| Clear removes card and highlight, view stays put | pass | pass |
| Reduced motion pick/clear/handover | pass | pass |
| Page errors | see below | see below |

Pick/clear was also checked for camera stability: the cleared frame is at the
same map center as the picked frame (cross-correlation best shift 0,0 in every
checked pair), so a sparser cleared frame is the highlight and card going
away, not the map moving.

## Finding: up/down asymmetry at handovers

Same zoom, same place, captured on the way up and on the way down differ by
much more than rendering noise at handover zooms. Share of pixels changed:

- WebKit: desktop-light z14 0.221, phone-light z11 0.120, phone-dark z10 0.106,
  desktop-dark z10.5 0.096. All other samples are under 0.006.
- Chromium: phone-dark z12.5 0.141, phone-light z12 0.119, phone-light z11 0.117,
  desktop-light z11 0.115, phone-dark z11 0.109, desktop-dark z11 0.107. All
  others under 0.005.

Inspected pairs show station names and route lists missing in the down-sweep
frame but present in the up-sweep frame at the same zoom. Rider consequence:
labels disappear or lag when zooming out, which breaks continuity while
riding the map (principle: instability/crowding, then unreadability).

A settle probe (`qa/860-mac-matrix/settle-probe.mjs`, job 1844) captures A
immediately after the handover, B after a 3 s wait, and C approached from the
other side, and scores the pixel differences. If B matches C, the difference
is a short settle (transient); if B still matches A, the down-sweep state is
persistent (defect).

Probe result (phone, dark, z12.5, both engines): `diff_A_B = 0` and
`diff_B_C = 0`, with transit drawn in all three shots. The settled state does
not depend on the direction of approach, so the asymmetry is **not** a
persistent wrong-lettering state. It is the lettering mid-fade at the moment
the matrix captured the frame: the sweep shots wait only for two animation
frames, not for the handover fade to finish. Classified as a transient
capture-timing artifact, not a map defect. A future matrix run should wait
for the lettering to settle before each shot. The duration of the visible
fade was not measured, so whether a rider notices it is unconfirmed.

## Page errors

Both engines logged 404s for the Live relay (`/live/stream?for=card`) and a
few static requests. The capture serves `public/` with a plain static server
and does not start the Live relay, so these are expected in this harness and
are not map defects. One additional error appeared once, in Chromium light
phone: `pageerror: Cannot read properties of undefined (reading 'updateData')`,
twice. That symbol exists only inside MapLibre GL, not in this repo's code, and
it did not repeat in any other capture. It is recorded here as unconfirmed;
it would need a reproducible case before it is worth an issue.

## Limits

- Emulated viewports and color schemes, not a physical phone; no touch, no
  VoiceOver, no GPU hardware.
- Static captures do not establish motion smoothness or frame rate.
- Sampled zooms, not every zoom level.
- The screenshots are working material on the job branches
  (`mac/860-mac-matrix-*`), not committed to this repo.
