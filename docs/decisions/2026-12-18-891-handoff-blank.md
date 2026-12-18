# 2026-12-18: The drawing handoff stages each drawing with its own view

Refs #891 (from #874's handover evidence), #904.

## The fault

`qa/checks/steps.spec.mjs`'s continuous sweep (drawing 0's zoom to 16.5 in 7 s)
recorded rendered frames in which the band's `rail-<id>`/`bus-<id>` layers had
no ink. Per-frame recording (three repeats per theme, Chromium at the spec's
iPhone 14 profile, software GL) shows what those frames are: the band drawing's
layers are gated hidden (`minzoom 24`) and the drawing below is still painted
(`allInk > 0`, `activeAfter` = the previous drawing). So the rider does not see
an empty map - the handoff already keeps the outgoing drawing painted until the
incoming one is ready - but the incoming drawing is not up when its band
begins, which is the pop-in the test guards.

The incoming drawing's tiles were late because of how they were staged.

## What made them late

Each drawing's MapLibre tile managers were staged with
`{ ...liveCamera, zoom: floor(drawing.zoom) }`: the tile zoom was the drawing's,
but the frustum, world size and matrices were the live camera's. From a wide
camera that asks for every tile the wide view could reach at that zoom, and the
set shrinks every frame as the camera zooms in. Tiles that leave the set are
aborted (MapLibre cancels pending requests while zooming), so the drawing was
still loading when its band arrived. A tile trace of one sweep: drawing 1.5 had
15 in-view tiles at the start and 13 of them never got data within the whole
sweep; tiles were requested, dropped and requested again.

## The change

- **Stage each drawing with the view it will be shown at:** the live camera
  state at the drawing's own zoom (`_camera._viewAsDrawn()` projected at that
  zoom with `_projectState`), cached until the center, bearing, pitch, roll or
  size changes. The request set is the boundary viewport's tiles, stable
  through the sweep, so requests are not cancelled and restarted. The live
  camera is still kept for coverage and rendering (`manager.projectedCamera`).
- **Never switch to a drawing that cannot draw yet.** Inside a fade window
  the handoff re-gated the neighbour's labels by making the incoming drawing
  active, even when its tiles were not in; if the outgoing drawing was not
  covered either, every transit layer was hidden for a frame (the throttled
  cold pinch's blank frame). The active drawing now stays, the fade layers are
  re-gated, and the band's drawing takes over as soon as it is covered; only
  while it is not does the adjacent drawing get to be best.
- **Warm only the band and the drawing above it during a move** (`warm`). The
  drawing below is the outgoing one, already painted, and a reversal makes it
  the next drawing again, so one step covers both directions. Nothing extra is
  downloaded on a first visit: warming still starts only after the page is
  ready and only while the map moves (#380). A jump of more than one band (a
  pinch) still keeps coarse cover, so an already-loaded wide drawing stays on
  screen while the target loads.

## Principles

- 2, "It is a pleasure to use, and everything can be read": the incoming
  drawing is ready when its band arrives, so a zoom does not leave the rider on
  the old drawing for the first half of a band.
- 5, "The map is calm, not crowded": fewer speculative tile downloads and no
  per-frame request churn; the same drawing is on screen, just earlier.

## Evidence

- **Mac (the named target environment):** the unmodified sweep check passed
  both runs (`phone-light`, `phone-dark`), and the per-frame diagnostic
  recorded 0 zero-ink frames in Chromium on the Metal GPU and in WebKit, light
  and dark, 2 reps each. Handoff captures at z11 and z13, in and out, in both
  engines and themes all draw transit. Paired strict-4G first visit: main
  3199 ms ready (median of 3), this build 3214 ms, same bytes and requests.
  Paired Union pinch (5 reps, median): main mean gap 33 ms, p95 84 ms, longest
  frame ~139 ms, 0 blank; this build 34 ms, p95 63 ms, ~140 ms, 0 blank.
- **GitHub software-GL runner:** the same build measures very differently from
  job to job (main itself has recorded 0 to 31 zero-ink frames per theme). In
  the paired confirmation runs main failed all 3 and this build passed 2 of 3.
  Every zero-ink frame records the band drawing hidden while the previous
  drawing is painted: no rider-visible blank, but the incoming drawing can lag
  its band on a loaded runner.
- No drawing is shown twice and no frame is left without transit in
  `zoom-handoff.spec.mjs`; its deep tests fail the same way on main in this
  environment.
- `npm test` on the final branch: 2069 of 2070 pass, the failure being the
  pre-existing stale `qa/operate/COVERAGE.md`.

## Not ended by this change

The ghost-doubled names and chips (#922, #923; Union Station at z12 and z14,
48th/Brighton at z11, both themes) are still there: at rest on a drawing
boundary the ±LETTER_FADE crossfade keeps both drawings' copies of a label
visible at half opacity, and the copies are baked at slightly different
places. The handoff switch is not their cause (the after-captures under
`qa/handoff-blank/evidence/` look the same as before), so they need their own
change: snapping shared copies, or showing one drawing's labels at rest.

## Limits

The sweep check remains timing-sensitive on the software-GL CI runner: this
change removes the churn and wasted requests measured above, but a loaded
runner can still start a band before its drawing's tiles finish. The rider
never sees an empty map either way (the handoff keeps the outgoing drawing
painted), and on the Mac GPU the check is clean.
