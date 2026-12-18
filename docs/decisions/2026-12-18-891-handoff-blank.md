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
- **Warm only the band and the drawing above it during a move** (`warm`). The
  drawing below is the outgoing one, already painted, and a reversal makes it
  the next drawing again, so one step covers both directions. Nothing extra is
  downloaded on a first visit: warming still starts only after the page is
  ready and only while the map moves (#380).

## Principles

- 2, "It is a pleasure to use, and everything can be read": the incoming
  drawing is ready when its band arrives, so a zoom does not leave the rider on
  the old drawing for the first half of a band.
- 5, "The map is calm, not crowded": fewer speculative tile downloads and no
  per-frame request churn; the same drawing is on screen, just earlier.

## Evidence

- The unmodified sweep check: on main it failed every run (0 of 3 runs, both
  themes). With this change it passed 2 of 3 runs in one batch and 2 of 4 in a
  later one; the software-GL GitHub runner's timing varies so much between jobs
  that the same build measures differently run to run (main itself has measured
  0 to 31 zero-ink frames per theme). On the Mac, where the check also runs,
  it passed 6 of 6 runs across builds and the per-frame diagnostic recorded no
  zero-ink frame in Chromium (Metal GPU) or WebKit in either theme.
- No drawing is shown twice and no frame is left without transit in
  `zoom-handoff.spec.mjs`; its deep tests fail the same way on main in this
  environment.
- First-visit load on strict 4G and a pinch at Union Station are measured
  paired against main in the same job; see the pull request.

## Limits

The sweep check remains timing-sensitive on the software-GL CI runner: this
change removes the churn and wasted requests measured above, but a loaded
runner can still start a band before its drawing's tiles finish. The rider
never sees an empty map either way (the handoff keeps the outgoing drawing
painted), and on the Mac GPU the check is clean.
