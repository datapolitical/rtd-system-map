# #928: the route-number stack on S Broadway

Scorecard 2026-12-18, problem 9: "The route-number list is a rotated wall of
digits on the line." Place: Broadway, zoom 12, both themes. Pictures:
`qa/scorecard-1218/crops/number-stack-z12-{light,dark}.png`.

## What was measured

The stack was `0, 0L, 3L, 6, 83D,\n83L, 116X, CV, EV, PD` at screen
(277, 550) in the downtown view. A parallel bus street runs **7.3 px** off
the run's middle on the side the stack took. `sideCrowding()` in
`scripts/lib/sheets.mjs` probed only three distances across the lettering's
reach (about 2.5, 11.5 and 20.4 px for two rows), so that street fell between
two probes and both sides looked clear. The near row was set beside the
street it names and the far row over the next one.

## The change

`scripts/lib/sheets.mjs`: probe every 2 px across the band the rows take, not
three samples of it. A street under either row now crowds that side as much
as one under the middle row. The side choice, the rotation, the row height
and the two-row form are unchanged.

On the 2026-12-18 data at zoom 12 the Broadway stack is no longer set. The
same street's list becomes the one-row
`0, 0L, 3L, 6, 83, 116X, CV, EV, PD` (the 83D/83L family in its common code),
which the build places at (277, 532). The page sets the shorter
`0, 0L, PD` there instead: the long one-row copy loses MapLibre's placement
to collisions in the downtown cluster. The full list is still in the tap card,
and `DESIGN.md` already allows a street not labelled on a sheet.

## Pictures

- `before/downtown-{light,dark}.png`: the old build, the wall across both bus
  lines.
- `after/downtown-{light,dark}.png`: the same camera and build settings after
  the change; no wall, `0, 0L, PD` along the street.
- `before|after/number-stack-{light,dark}.png`: the same area cropped
  (130 x 200 CSS px at x 210, y 430), so the wall can be compared directly.

All eight PNGs were read. Both themes show the same change.

## Tests

`test/sheets.test.mjs`, "route numbers go on the side of their street with
room": a two-row stack beside a street 7 px off now has only the far side
feasible. Fails on the old `sideCrowding()` (expected `[-1]`, got `[1, -1]`),
passes with the change.

`npm test`: see the job report for the pass/fail counts.

## Limits

One reviewer, Chromium at the iPhone 14 profile (390 x 664 CSS px, device
scale 3), no physical iPhone. Only the zoom-12 downtown view was captured;
other drawings rest on the build's checks and the lettering-plan check.

## Follow-up: a list that leaves routes out

The wall was gone, but `0, 0L, PD` then stood alone on S Broadway while about
ten routes run there, so it read as the street's whole list. The street's
longer list is in the data; MapLibre drops it in the downtown cluster.

A list set within 40 px of a strictly fuller list now ends in `+N`, N being
the routes it leaves out (`labelRuns` `omitted`, drawn by `bus-number` and
`bus-stack`). On S Broadway that is `0, 0L, PD +7`. Only 2 of the 218 lists in
the z12 drawing are marked; the rest are unchanged. The tail is not counted
in the width a list is placed by, since counting it pushed the Broadway list
out of its short block. The full list stays in the tap card.

`control/treatment-{light,dark}.png` and `control/control-{light,dark}.png`
are the same view and build with the tail on and turned off at runtime: the
rendered lists are identical in both themes (`["48","1, 12, 20, FF,
MetroRide, RX","19, 38, 52","31","8"]`), so the tail costs no list its
placement. In this build neither the short nor the full Broadway list is
placed at all, with or without the tail; the street is unlabelled and a tap
gives the list, which `DESIGN.md` allows. `after/` is the earlier build that
did set the short list, kept for comparison.

`npm test` on the final build: 2074 of 2075 pass. The one failure, "the front
page asks at once for what its opening view needs", compares the build's
regenerated `public/index.html` with the style; the live build now records an
extra early sheet (`sheet-0`) that the committed page does not, and the test
passes on the branch's committed page. It is unrelated to this change.
