# #1203: stops RTD's schedule serves that were missing from the map

The issue reports **578 stops RTD's schedule serves are missing from the map
(no mark, no card)**. This folder holds the measurement, the fix's evidence
and pictures of it.

## What was measured

The build on disk is from GTFS `f10f761…` (`public/data/meta.json`), and the
feed downloaded for this work has the same hash, so the numbers below are the
build's own feed, not a newer one.

    node qa/1203-missing-stops/audit.mjs --feed <unpacked GTFS> --data public/data

Before the fix:

    8040 boarding stops in stops.txt, 7579 stops on the map
    missing from the map: 578
      no trip calls there, ever: 497
      a trip calls there: 81
        on a drawn line: 35 (28 of them served only from the next period)
        only on a line the map does not draw: 46 (131)

So the 578 is the gap between RTD's GTFS `stops.txt` (8040 rows of
`location_type` 0) and the map's stops layer (7579, of which 117 are the HOP's
or ids the feed does not know). Most of the 578 are not served: 497 have no
`stop_times` row at all in the feed. 33 of those lie outside the RTD district
(Colorado Springs, Fort Collins, Grand Junction and the like are listed in
stops.txt); the rest are stops RTD lists but no trip calls at, which the map
already leaves off by #168/#452. Of the 81 that are called at, 46 are served
only by route 131, which RTD's own ArcGIS routes layer does not carry (the
build says so: "GTFS routes not on RTD's map: 131"), and 28 are served only
from the next period (`*_3883` services, starting 2027-01-03).

## The fix

Two rules in the build:

1. **Service is judged from the whole timetable** (`timetableStopIds`,
   scripts/lib/stops.mjs; used in scripts/build-data.mjs). Before, a stop was
   dropped unless a trip on one of the three representative days called there,
   which also had to have a shape and a drawn route. A stop served on any
   other day was dropped as unserved. Now a stop is dropped only when no trip
   in the feed ever calls there.
2. **A stop the timetable calls at that RTD's stops layer leaves out is added
   from GTFS** (`stopsMissingFromLayer`), at the feed's position, with the
   drawn lines whose trips call there. Only stops on a drawn line are added:
   a stop called only by an undrawn route has no line under it and no card to
   open, so it waits until its line is drawn.

After the fix:

    8040 boarding stops in stops.txt, 7587 stops on the map
    missing from the map: 570
      no trip calls there, ever: 497
      a trip calls there: 73
        on a drawn line: 27 (27 of them served only from the next period)
        only on a line the map does not draw: 46 (131)

Eight stops came back: the seven stops served *now* on drawn lines that RTD's
layer did not list (added), and one stop in the layer whose only calls are in
the next period (Denver Premium Outlets, kept by rule 1). The other 73 served
stops remain for the reasons above: 46 await route 131 being drawn, 27 await
their period.

## Pictures

`capture.mjs` takes the `/` page at 390x844 in Chromium, light and dark, at
z16 (where stops are drawn), centred on one of three stops: Midway Blvd & Ash
St (the nearest other stop is over 600 m away), 8th & Coffman PnR Gate F, and
W 32nd Ave & Youngfield St (a control: an existing stop 20 m away, so the ring
merges and the card is the change). `before-*` is the build already in
`public/`; `after-*` is the same page after this branch's build.

- midway: a stop ring with its direction arrow appears where there was none.
- cofrman: a ring and arrow appear at 8th Ave.
- youngfield: the ring stays, and its arrow goes: two stops now share it, in
  opposite directions, so no one arrow is true (the existing rule for a
  merged ring). The new stop has its own card.

The dark pair reads the same.

## Limits

- This fixes the missing stops that RTD's timetable calls at *and* whose line
  is drawn. Route 131's 46 stops need route 131 itself drawn, which is RTD's
  ArcGIS routes layer not carrying it yet.
- The 497 stops no trip calls at are not added: a mark with no service would
  contradict #168 and #452.
- One stop kept by rule 1 (Denver Premium Outlets) still has no ring or card,
  because RTD's ROUTES field for it says "No route information available" and
  its only service is next period. When that period is in effect the
  timetable's lines will give it both.
