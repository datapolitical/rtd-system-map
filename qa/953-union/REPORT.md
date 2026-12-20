# #953 Union Station: the concourse's walk, and the letters on its bars

Issue #953 (Scorecard: blank BUS CONCOURSE slab and oversized blank platform pills
at Union Station). Done when: the hall and platforms read as a station drawn on
purpose at z12, z14 and z16 in both themes, rail lines meet it cleanly, with
before/after captures.

## What was wrong

- **The walk between the platform groups was not drawn.** DESIGN.md, "Platform
  groups", says a station's marks are joined by a row of dots, the walk between
  them, and at Union Station the walk runs down the middle of the bus concourse.
  The `join` lines are built into `public/data/platforms.geojson` (a `join` from
  the train hall to the light-rail mark) but the sheets never drew them: at z16
  the concourse was a blank grey slab with only its name.
- **A station's bar lost its letters when its name ran off the screen.** The
  page drops a station name whole when its measured box crosses the screen edge
  (`edgeLabels`, main.js `namesOffChromeFor`), and it dropped the name's
  `letter-chip`/`letter-square` layer with it. At z16 on a 390 px phone Union
  Station's name box runs 20 px past the right edge, so the east bar stood with
  no name and no letters: the "white staple bar".
- The hall's name had no halo, so the walk's dots would run through its letters.

## What changed

- `scripts/lib/sheets.mjs`: `stationMarks` records `walks`, a segment from the
  station's own bar's middle to each other platform group's bar's middle, from
  zoom 11 (where stations become capsules and a group gets its mark). `drawSheet`
  writes each as a `walk` feature. Nothing is named or hardcoded: the bars come
  from the lines that stop there, as before.
- `public/js/sheets/style.js`: a `walk` line layer, a row of round dots in the
  station's ink: line widths 1.4 px at z10, 2 at z13, 2.6 at z16 (DESIGN.md's dot
  sizes), dash `[0.01, 2.2]` in line widths, so the dots stay a little over two
  apart as they grow. The ink is `markEdge` in light (as DESIGN says, the
  station's edge ink) and `mark` in dark, where the edge would not clear the
  hall. The hall name gets a halo in the hall's own colour so the dots pass
  behind its letters.
- `public/js/sheets/main.js`: a name cut by the screen edge is still left off
  whole, but its station's letters (held at the mark, which is on the screen)
  stay; under a control both still go.
- `public/js/sheets/first.js`: rebound from those sources
  (`node scripts/bundle-first.mjs`).
- `test/sheets.test.mjs`: a new test, "a station's platform-group marks are
  joined by the walk between them, from zoom 11": two platform groups 60 px
  apart at sheet 4 get one walk from bar middle to bar middle, and sheet 1 has
  no walk. It fails if `walks` is emptied (shown by running it with the line
  reverted: 1 fail).

## Captures

`before/` and `after/`, 390x844 Chromium (iPhone 14 profile, Chromium), light
and dark, on the same cameras (z12, z14, z16 at 39.7537 / -105.0011). All six
after captures were read, and the z16 pair also at 3x crop.

- z16: the walk runs from the east bar down the concourse to the west mark;
  A B G N chips now stand on the east bar; the hall name is clear of the dots.
- z14: the walk joins the two bars across the concourse; the hall is no longer
  a blank slab.
- z12: unchanged (the two platform groups are one bar at this scale, so there
  is no walk to draw; the beads along the corridor are other stations' marks,
  which this issue does not name).

## Still open

- The z16 name itself is still dropped at this camera (it runs past the screen
  edge); its letters stay. Moving the name to a side that fits is a build-side
  placement decision, not taken here.
- The pills are not made smaller: at z14 and z16 each bar measures half a pitch
  past its outer line on each side, as DESIGN.md specifies, so the "oversized"
  reading is addressed by putting the letters on them, not by shortening them.
