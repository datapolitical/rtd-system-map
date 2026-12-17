# 2026-12-16: accept the 563 ms hardware-GPU window for #588

Chris answered the `588-defer-1215` ask on 2026-12-16 by choosing `accept`
(no note). The choice he accepted was: "(a) Accept 563 ms and restate the
target to match". The ask is answered; `answers.jsonl` is left untouched.

## Measured environment

Mac M2 Pro, ANGLE Metal Renderer, Chromium via Playwright at 390x844, device
scale 2, mobile and touch, CDP CPU slowed 4x, 5 return visits per theme;
numbers are medians (jobs 1253 baseline, 1280 prototype).

- Baseline, live build (job 1253): window `map-made`→`rtd:load`
  **563 ms light / 564 ms dark**; TBT total **109/110 ms** (TBT in the window
  0 ms, with the standing caveat that long tasks starting before `map-made`
  are excluded); idle 76/75 ms; full load 836/850 ms.
- Deferral prototype (`?defer588`, branch `ao/rtd-system-map-581-588-defer`,
  job 1280): window **607 ms light / 596 ms dark** -- 13 and 41 ms *slower*,
  not the 114 ms saving needed for 450 ms. Idle/settle rose to about
  **1,030 ms** (measured 1,033/1,012), full load to 920/892 ms, and TBT total
  was 109/113 ms: no speed was bought. At `rtd:load` the water bodies and park
  tints were pale or missing (56,105 pixels differ from the settled frame),
  then popped in. The frame does the same work later, plus a re-placement.

## Decision

Accept the measured window and restate the target for this profile:

- **Window:** median `map-made`→`rtd:load` **≤ 563 ms per theme** (measured
  563/564; a round 600 ms budget is acceptable if headroom is preferred over
  matching the measurement exactly). The old 450 ms figure is retired for
  this hardware-GPU phone profile.
- **TBT to ready:** **≤ 150 ms**, unchanged, and passing at 109/110 ms.
- **Drawing:** opening-view screenshots remain pixel-equivalent in light and
  dark. No label, line or mark moves, drops or hides.

The deferral option is not taken: it was measured worse and it empties the
first frame briefly.

This keeps Principle 1, "Nothing a rider acts on is wrong: which line,
which station, how often, where it goes. A drawing may be tidied; a fact may
not." It also serves Principle 2, "It is a pleasure to use, and everything
can be read. ... Every pan, zoom and tap answers at once and stays smooth on
a mid-range phone; whatever a rider pans or zooms to is already drawn;
nothing makes them wait, hunt or tap twice." (docs/principles.md). Deferring
context layers would trade a complete opening frame for no measured gain.
