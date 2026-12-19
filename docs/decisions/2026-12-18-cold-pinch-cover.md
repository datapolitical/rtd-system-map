# 2026-12-18: cold pinch and handoff sweep keep a drawing on screen

Refs the handoff checks (`qa/checks/zoom-handoff.spec.mjs`,
`qa/checks/steps.spec.mjs`), #891 (handoff staging), #904 (handoff cost).

## The fault

On a throttled, cold connection a fast pinch from the whole-district drawing
to zoom 16 reaches frames in which nothing is painted. The drawing the camera
lands on has no tiles yet, and the handoff has stopped keeping the drawing
that was on screen, so its tile managers unload it. The same happens on the
way back out just after each boundary: the drawing below was unloaded on the
way in, so there is nothing covered to fall back to while the upper drawing
reloads.

The frames are at rest as well as during the gesture. After `touchend` the
camera is parked at 16, the landing drawing's last tiles are still arriving,
and `warm()` no longer runs (it is gated on the camera moving), so the
whole-district drawing that was kept during the pinch is released exactly
when the map has nothing else to paint.

The continuous sweep is the same timing on a warm connection: the band's
drawing is requested but its tiles are still loading when the band begins.
Its layers are gated hidden while the outgoing drawing paints, so the rider
sees the old drawing - not a blank - but the band's drawing is late. On the
software-GL CI runner a band can last two frames while a drawing takes ten to
load, so this is a race the check records.

## The change

- **Keep the whole-district drawing requested through every move.** It is
  already in memory from the opening and costs a handful of overview tiles.
  It used to be kept only for a jump of two or more bands; a one-band pinch
  could leave no covered drawing to fall back to.
- **Hold that cover from `moveend` until `idle`,** and while the active
  drawing cannot draw at all. The post-gesture frames are the ones that were
  blank; the cover is released once MapLibre is idle, or as soon as the
  active drawing can draw again. A tile that errored never finishes loading,
  so the last rule also covers an idle map with an unpaintable active
  drawing.

The switch itself is unchanged: one drawing's lines are shown at a time, and
the incoming drawing takes over only when it is covered, so nothing is shown
twice and nothing pops.

## Principles

- 1 (accurate): the fallback is a real drawing of the network, not a
  placeholder.
- 2 (a pleasure to use): the rider never sees an empty map, and the map does
  not wait for the band's drawing before showing something.

## Evidence

(to fill in from the paired queue runs)
