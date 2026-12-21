# #955 z13-16 pass

Job 2370 (before, from main `f2f141ff6`) and job 2380 (after, from the fix),
command jobs on GitHub, 2026-12-20. Both were seeded with the same live build
(`build-62da43eeeb069924`) and rebuilt the sheets from it, so the only
difference between the two sets is this change's `scripts/lib/sheets.mjs`.

- `capture-zooms.mjs`: 390x844 Chromium, light and dark, at the eight
  scorecard places at z13, z14, z15 and z16, and at the six #1003
  bus-direction cameras at their judged zooms. 38 views x 2 themes = 76 a
  pass; every view asserts transit drew (minimum 8 rendered transit features,
  no page errors).
- `diff-zooms.mjs`: the changed-pixel count and mean channel difference per
  pair (`diff.json`), and a before|after composite per pair.

## Changed pixels (share of the 390x844 view)

Every view is 0 except these (light / dark):

| View | z13 | z14 | z15 | z16 |
|---|---:|---:|---:|---:|
| Union Station / FreeRide | 0.39 / 0.38% | 0.84 / 0.84% | 0.57 / 0.57% | 2.11 / 2.08% |
| I-25 / Broadway | 0.01 / 0.01% | 0.22 / 0.21% | 0.12 / 0.11% | 0 |
| Federal Center | 0 | 0 | 0.47 / 0.45% | 0 |
| #1003 downtown 1.5a | 0.11 / 0.11% at its zoom | | | |
| #1003 downtown 1.5b | 0.11 / 0.10% at its zoom | | | |

The other five scorecard places (Eastlake, Nine Mile, University of Denver,
Belleview, Perry) and the other four #1003 places (downtown drawing 1 at
z10.9, Broomfield x2, Commerce City) are pixel-identical.

## Reading the changes

- **Union Station:** the fix, at every zoom: the FreeRide loop is no longer
  bridged across the block it goes round (composites in `pairs/`).
- **I-25 / Broadway:** only the "S Broadway" street name, which now draws
  (before it did not). The bus lines are unchanged; rendered transit count
  moves by +2 to +3 (z13, z14) and -7 (z15), i.e. a label or two, of 150-500.
- **Federal Center:** a "W" station chip moves along its line. The loop
  itself is unchanged; transit count +3.
- **#1003 downtown 1.5a/1.5b:** a thin rail edge shifts by about a pixel
  along the Pecos Jct-Union corridor; no bus line is added or lost (crop
  checked). Rendered transit count -6 of ~1500 in each. The downtown drawing
  1 view (z10.9), the one the d01 pin names, is unchanged.

No view loses a bus line, and no view is worse than a label moving.
