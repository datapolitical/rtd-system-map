# 2026-12-18: a cold pinch keeps a drawing on screen

Refs the handoff checks (`qa/checks/zoom-handoff.spec.mjs`,
`qa/checks/steps.spec.mjs`), #891 (handoff staging), #904 (handoff cost).

## The fault

On a throttled, cold connection a fast pinch from the whole-district drawing
to zoom 16 reaches frames in which nothing is painted. The drawing the camera
lands on has no tiles yet, and the handoff has stopped keeping the drawing
that was on screen, so its tile managers unload it.

The frames are at rest as well as during the gesture. After `touchend` the
camera is parked at 16, the landing drawing's last tiles are still arriving,
and `warm()` no longer runs (it is gated on the camera moving), so the
whole-district cover kept during the pinch is released exactly when the map
has nothing else to paint. A captured end frame at Alameda, light: active
drawing 0, target 4, `best` null, drawing 0's ground tiles 4 of 4 loaded but
its sheet (transit) tiles 12 in view and 0 loaded, drawing 4's tiles cold too.

The continuous sweep is the same timing on a warm connection: the band's
drawing is requested but its tiles are still loading when the band begins.
Its layers are gated hidden while the outgoing drawing paints, so the rider
sees the old drawing - not a blank - but the band's drawing is late. On the
software-GL CI runner a band can last two frames while a drawing takes ten to
load.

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

Numbers from the queue jobs on GitHub runners, paired base against this build
on the same runner. Files are in the job results branches recorded with each
run; the summary of each is in `qa/handoff-893/`.

- **Paired checks** (the two specs the task names, macOS runner, twice each):
  base failed 7 and 8 tests, this build 10 and 7. Every run, base and this
  build, fails the continuous sweep in both themes and the Alameda and
  Boulder cold pinches in both themes. This runner is far slower than the one
  #922's pairing used: a cold pinch takes about two minutes here against 30 s
  there, and unrelated checks (the #508 tap rest, the whole-district control)
  fail run to run on both builds. The change cannot be shown to close those
  checks here; it does not regress them either way.
- **End-of-gesture pictures** (9 Mbps cold pinch to zoom 16, both themes,
  Alameda and Boulder): both builds end on a blank canvas in all four
  combinations. The state record above says why: the cover's transit tiles are
  requested, not loaded. Keeping the cover requested starts those tiles; it
  cannot make a 9 Mbps cold load finish sooner.
- **In-use cost, no regression:** strict-4G first visit, median ready time
  base 11554 ms (11362 / 11554 / 11629) against 11560 ms (11449 / 11638 /
  11560), bytes 11320 against 11347 KB. Union Station pinch (median of 3):
  mean frame gap 42 ms against 44 ms, p95 102 against 105 ms, frames over
  50 ms 8 against 7, frames with no transit 25 against 24. All inside the
  run-to-run spread.
- **Warming-variant sweep statistics** (6 executions each): zero band frames
  base 24, cover 12, cover + one more warm 17, cover at canCover 3 32,
  cover + one more at 3 15, at 3.5 19. Flaky, and no variant is close to
  zero.
- **`npm test`:** 2096 of 2099 passed, 3 skipped, exit 0.

## What is not fixed

The checks still fail on the software-GL GitHub runner. The band drawing is
requested but its tiles arrive after the band begins, and at the end of a
cold pinch the cover's transit tiles are cold too. The Mac (the named target
environment) was clean for this check before this change (#891's evidence),
so the remaining work is making the CI runner's numbers trustworthy, or a
readiness signal that knows a drawing can paint, not just that its tiles are
loaded.
