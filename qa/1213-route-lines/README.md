# #1213 Route lines: does every drawn route follow RTD's own route shape?

Measured on the built sheets (`public/data`, redrawn from the sources on disk
with this branch's code) against RTD's own bus route layer and its GTFS
shapes. Short answer: RTD's own line and its GTFS shape agree, the picked
route line follows RTD's guide, and the bus streets are drawn on RTD's lines
except where the whole-district drawing merged streets - one such carry is
fixed here.

## RTD's two sources agree

`node qa/accuracy.mjs` source summary: 109 of 110 bus routes have GTFS shapes
in the feed; RTD's route line is a median 0.3 m from them, 0.6 m at p90 and
1 m at p99; no route's line runs more than 50 m off its shape for over 200 m.
So "RTD's own route shape" is one thing, not two.

## The picked route line

`node qa/1213-route-lines/measure.mjs` (`measure.txt`) compares every
`route-line` feature with RTD's guide of the same route, per sheet. Most
points are within 1.5 px (92% at the overview, 95% at z10, 96% at z12, 91%
at z14, 80% at z16), but worst points reach 8.25 px on the
whole-district sheet, 13.09 px at z12, 20.15 px at z14 and 39.15 px at z16,
where a guide exists nearby. These are not adjudicated one by one here: the
picked line is allowed to follow the street where RTD's guide has a gap, and
telling that from a real departure needs each case read. Left as a follow-up.

## The bus streets

`qa/accuracy.mjs` on the whole-district sheet, before this change:

- wrong street: route 80 on "7, 80, 120X, LX2" (1300 m) and route 23 on
  "9, 23" (1800 m) - pieces drawn 1.3 to 1.8 km from the route's own line;
- off: route 80, 1320 m, and a station case.

They came from `unslivered` (a strip of two streets drawn as one): a route
that had been carried onto a dropped side by an earlier merge was pooled onto
the kept side along its whole length, even where its own RTD line never ran
beside it. `unslivered` now carries a guided route only where its own line
has a covered stretch on the kept street (the same cover the #451 rule
already used for partial carries), so a chain of merges cannot walk a route
kilometres onto another route's street.

After (`accuracy-after.json`): wrong street 0, off 0; sheets 1 to 4 are
unchanged. The one remaining reported fault is 740 m of route 23's peak-only
part-time line; part-time lines are drawn on sheets 1 to 4 and the page's
part-time layer is not shown at the whole-district zoom, so it is not a
rider-visible fault at z8.75.

## Pictures

`before/` and `after/` are 390x844 phone captures (Chromium, light and dark)
at the two places, from one build with only the four affected bus features
reverted for `before/`; the `-crop.png` files enlarge the centre 300 CSS px.
The merged line's bus ink is one step lighter after; rail and the rest of the
drawing are identical.

## Checks

- `npm test`: 2394 tests, 2389 pass, 0 fail, 5 skipped.
- The new unit test ("a merged strip does not carry a guided route that never
  ran beside it") fails without the one-line change and passes with it.
