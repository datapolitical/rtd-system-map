# #1173: Jefferson CO Govt-Golden at the wide view (z8.9)

Nightly screen check 2026-12-22, group `3c30b3f92381`
(`label-covered_0_Jefferson_CO_Govt-Golden#184`): the station name was reported
100% covered at drawing 0, z8.9 (`#8.90/39.80000/-104.97000`), bus 50% / other
50% of its pixels.

## What the captures show

- `pin-8.9-dark.png`, `pin-8.9-light.png` (390x844): at the nightly's camera the
  station mark sits 37.5 px from the left edge, and the name is placed to its
  left (`anchor: right`, `offset: -0.68 em`, build box `-73..5.2` x `-12.3..27.7`
  around the station). Its text starts 35.5 px off screen. No name is drawn:
  the page leaves a name cut by the screen edge off whole (main.js,
  `namesOffChrome`). The W chip is at the edge.
- `station-centred-dark.png`, `station-centred-light.png`: the same zoom with
  the station centred. The name is drawn and reads cleanly (the screen
  measure's record: `covered 0`, `ink 1`).
- Across the whole drawing-0 band (z8.75 to z9.99, station centred), the
  measured name box holds no bus or rail line at any zoom (screen suite
  capture + measure, dark theme).

So the name is not under bus lines: it is deliberately dropped at that camera
because it would be cut. The C pass (labels alone) still draws it, and the
missing glyphs read as "covered"; the bus half of the attribution is the bus
lines that pass near the W chip.

## Why not move it on screen

Candidate boxes around the station (78x40 text box, 5 px gap), counting line
points inside each: left 6, bottom-left 10, bottom 18, top-left 23,
bottom-right 37, top 67, top-right 109, right 127. The left side is the only
calm one, and it is the side that runs off the screen at this camera. The
existing rule (drop a cut name) is the right outcome.

## Fix

`qa/screen/detect/label-covered.mjs` now skips a label whose glyphs cross the
screen edge (`lab.cut`): it was dropped by the edge rule, not painted over, and
`label-cut` already reports the edge. `qa/screen/pins.json` records Jefferson
as `notReproduced` for the p01-8.9 pin with this evidence. New unit test in
`test/screen-detect.test.mjs` (fails on the old detector, passes now).

## Checks

- `npm run check:plan`: exit 0, the same two pre-existing lost street names
  (Colfax Ave, Table Mesa Dr at 15 -> 16), no overlaps, no unexplained changes.
- `npm run check:recall`: "nothing worse than baseline.json".
- pins set, `--only p01-8.9`: still `found (partly)` (Lincoln), no covered
  finding for Jefferson; controls raise nothing.
- `npm test`: 2342 tests, 2336 pass, 1 fail, 5 skipped. The fail is #587
  (the first-frame bundle is stale), which fails on the base commit with this
  work stashed; it is not this change's.
