# 2026-12-17: 30 open bus shape groups from the nightly run adjudicated on live evidence

The nightly screen run of 2026-12-17 left 30 open groups of the two shape
kinds that say a bus line is not where it should be: 24 `shape-direction`
("A bus line runs off the direction of its street") and 6 `shape-off`
("A bus line drawn off its street"), in `~/rtd-screen/findings.json`.
All 30 are now quieted on the evidence below: 0 fixed, 30 quieted, 0 left.
No threshold and no detector was changed, so no recall run was needed.

The shape kinds carry no crop picture ("Picture: none (no picture for this
kind)"), so the evidence is live:

- mac-job 1766 (command job on GitHub/Linux, base 764e6d5e6, branch
  `mac/shape850-triage2`) opened a fresh page per view at 402x874,
  asserted the camera (zoom and centre within tolerance) and that transit
  features were rendered, in dark and light, and for every drawn bus
  sample within the finding's window measured the distance to the nearest
  basemap road, the nearest street of its own RTD guide and the nearest
  RTD GTFS shape of its routes. Its output is `qa/faults-850/probe.json`;
  the light captures are `qa/faults-850/light/`. Script `qa/faults-850.mjs`,
  places `qa/faults-850-places.json`.
- mac-job 1770 (command job on GitHub/Linux, base b1e75a3db, branch
  `mac/shape850-pairs`) rendered the drawn-vs-truth pair picture of each
  group at the same view: the drawing's lines on the left, the streets the
  routes really use (RTD route lines plus GTFS shapes) on the right. Its
  output is `qa/faults-850/pairs/`. Script `qa/shape-pairs-850.mjs`.

The two scripts and the places list are in this change too, so the
evidence can be reproduced: `qa/faults-850.mjs` (live capture and probe),
`qa/shape-pairs-850.mjs` (pair pictures) and `qa/faults-850-places.json`.

Principle 1 applies: "Nothing a rider acts on is wrong" (docs/principles.md).
Decisions 2026-11-15 ("No route is drawn on a street it doesn't take") and
2026-12-06 ("Bus strokes are not moved off a route's own RTD guide") are
quoted in each finding. In every live view the drawn line follows a street
or its own RTD guide, so both decisions are satisfied. Two causes cover all
30:

1. **The direction groups: the detector's nearest-candidate comparison.**
   In all 24, the drawn line lies on its own RTD guide: 100% of samples are
   within 36 px of it, median 0.5 to 3.3 px. The GTFS shape agrees where
   the feed covers the branches (the feed covers only 16 to 88% of the
   branches in eight of them, which is a gap in the feed, not the drawing).
   The flagged "off-direction" share comes from judging each drawn sample
   against the nearest truth segment of *every route in the bundle*: on a
   diagonal street or a rail corridor inside a square grid the nearest
   segment is often a cross street, so a line that is exactly on its own
   street is scored as crossing it. The captures show the lines on their
   streets. This is the mechanism already recorded for the 2026-12-15
   headline5 shape-direction groups and for the earlier quieted groups at
   these places (23 of the 30 have an earlier quiet group within 10 m).

2. **The off groups: RTD's guide is offset from the street.** In each, the
   bus line runs on the street under it (the named street under the line is
   the guide's own name where both are named), and the stretch past the
   allowance is where the guide is offset, at loops and station access. The
   check allows for a corridor and for the build's corner smoothing but not
   for a guide that runs parallel to the street at an offset; c8bff9e is the
   widest, with the guide 57 px (about 34 m) from the drawn line at z16.6.

| Group | Kind | Drawing (zoom) | Guide median / in 36 px | GTFS median / in 36 px | Road median / in 36 px | Named street under the line | Earlier quiet at this place |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 074a263ef110 | direction | 2 (12.9) | 1.1 px / 100% | 1.1 px / 100% | 3.9 px / 85% | I 25 EXPR | 941e366c084b |
| 0c817fc9f138 | direction | 0 (9.9) | 1.4 px / 100% | 1.4 px / 100% | 5 px / 93% | Tuskegee Airmen Memorial Highway, 225, E-470 | 9255e38cbf13 |
| 0d25055ba4a0 | direction | 1 (10.9) | 1.2 px / 100% | 1.5 px / 84% | 21.1 px / 59% | Denver–Boulder Turnpike | d9dc6540129e |
| 1ca716f90d84 | direction | 0 (9.9) | 1 px / 100% | 1.2 px / 59% | 4.8 px / 66% | Northwest Parkway, Denver–Boulder Turnpike | - |
| 234e15992f1b | direction | 1 (10.9) | 1 px / 100% | 1.1 px / 74% | 36 px / 46% | Denver–Boulder Turnpike | c14d5ef2c965 |
| 274f34e11d6f | direction | 0 (9.9) | 1 px / 100% | 1.1 px / 96% | 16.5 px / 73% | Tuskegee Airmen Memorial Highway, 225, Dwight D. Eisenhower Highway | 080eb5080941 |
| 2831d3163504 | direction | 3.5 (15.9) | 3.3 px / 100% | 3.4 px / 100% | 3.7 px / 100% | West Kentucky Avenue, Bannock Street, South Bannock Street | af751246baed |
| 314802f18333 | direction | 0 (9.9) | 0.9 px / 100% | 0.9 px / 94% | 12.4 px / 79% | 70, North Valley Highway, I 25 EXPR | - |
| 3731a6b7e56d | direction | 0 (9.9) | 1.2 px / 100% | 1.2 px / 100% | 25.4 px / 63% | South Valley Highway, 225, C-470 | - |
| 6102ab356681 | direction | 1.5 (11.9) | 0.8 px / 100% | 0.8 px / 100% | 10.1 px / 94% | Heartland Expressway, 70 | 645edf100e69 |
| 745ee023190e | direction | 1.5 (11.9) | 0.7 px / 100% | 0.7 px / 99% | 9.3 px / 86% | North Valley Highway, I 25 EXPR | - |
| 7b8b847e516e | direction | 1 (10.9) | 1.1 px / 100% | 1.2 px / 100% | 34.7 px / 51% | Tuskegee Airmen Memorial Highway, I 70 EXPR, Dwight D. Eisenhower Highway | 50774f2d9393 |
| 8476579727f2 | off | 4 (16.6) | 6 px / 86% | 6 px / 86% | 8.4 px / 99% | York Street | 7ae614907896 |
| 8a27cb6cc5e5 | direction | 1 (10.9) | 1 px / 100% | 1.2 px / 56% | 2.8 px / 89% | Dwight D. Eisenhower Highway, Tuskegee Airmen Memorial Highway, I 70 EXPR | d60ef8acbc71 |
| 94d5791cccf2 | off | 4 (16.6) | 2 px / 92% | 2.2 px / 92% | 5.2 px / 100% | South University Boulevard | ea798d2edc53 |
| 9d38c1f63fa8 | direction | 0 (9.9) | 0.6 px / 100% | 0.6 px / 100% | 71.5 px / 0% | - | - |
| 9d5560b09857 | off | 4 (16.6) | 2.3 px / 69% | 2.2 px / 69% | 4.9 px / 87% | - | 763811ea23df |
| a2e58d5edca9 | direction | 0 (9.9) | 1 px / 100% | 1 px / 100% | 16.2 px / 82% | Denver–Boulder Turnpike, Heartland Expressway, 70 | 307374bf1962 |
| aa6b8973dae2 | direction | 1 (10.9) | 0.5 px / 100% | 0.6 px / 100% | none / - | - | - |
| ac070a8eddb2 | direction | 2 (12.9) | 0.5 px / 100% | none / - | 0.5 px / 96% | US 36 EXPR, Denver–Boulder Turnpike | 8aa5097ec7ee |
| afbda051d2a2 | off | 4 (16.6) | 0.9 px / 84% | 1.2 px / 83% | 5.4 px / 82% | - | 78a485444c35 |
| b774a669f10c | direction | 1 (10.9) | 1.3 px / 100% | 1.3 px / 100% | 61.6 px / 1% | E-470 | eb2ed1dc5386 |
| b8b101aea747 | off | 3.5 (15.9) | 4.7 px / 96% | 4.7 px / 96% | 3.1 px / 100% | Pecos Street, West 62nd Parkway, Osage Street | e0c99d104283 |
| c8bff9e67018 | off | 4 (16.6) | 56.9 px / 30% | 56.1 px / 30% | 20.2 px / 84% | Osage Street | ff235fd060fc |
| cf50c928c7bf | direction | 1.5 (11.9) | 0.5 px / 100% | 0.5 px / 99% | 2.5 px / 100% | I 25 EXPR, 6 | - |
| d73d065a80f5 | direction | 1 (10.9) | 1.5 px / 100% | 1.6 px / 16% | 1.8 px / 79% | Denver–Boulder Turnpike, Northwest Parkway, US 36 EXPR | e560fd53944a |
| e4d88d0d2871 | direction | 0 (9.9) | 1.2 px / 100% | 1.2 px / 100% | 17.4 px / 71% | West Hampden Avenue Freeway, 285, C-470 | 3386ae85e187 |
| ee0078f53071 | direction | 0 (9.9) | 1.3 px / 100% | 1.3 px / 100% | 11.6 px / 73% | South Valley Highway, C-470, 25 | d924f0172bf2 |
| f7e94b448e8d | direction | 1 (10.9) | 0.6 px / 100% | 0.8 px / 88% | 13.7 px / 80% | Tuskegee Airmen Memorial Highway, I 70 EXPR, 225 | d46b41b6897f |
| f89337c73970 | direction | 1 (10.9) | 0.5 px / 100% | 0.5 px / 100% | 25.5 px / 61% | I 25 EXPR, North Valley Highway, West 6th Avenue Freeway | 29e9ba2f6216 |

The road distance is not a street test at the coarse drawings: the basemap
there draws only the major roads, so a bus on a minor arterial reads tens
of px from the nearest rendered road (b774a669, 61.6 px; 9d38c1f6, 71.5 px
in a Longmont window with one rail line). The captures, which show the
pale street under each line, are what decide those.

## Check fixes this points to

These are detector changes, not threshold changes; none was made here.

1. `shape-direction` (qa/screen/detect/shape-direction.mjs): the direction
   is taken from the nearest truth segment among all routes of the drawn
   line, with only 5 m of slack for other candidates. In a grid, a line on
   its own street is judged against a cross street a few metres nearer.
   Judge against the candidate the sample is actually on: require the
   candidate to be within the 12 m data-noise floor before judging its
   direction, or take the best-matching direction among every candidate in
   the search radius, not only those within `slackM` of the nearest.
2. `shape-direction`: the window mixes every route drawn in it, so a
   bundle on a diagonal rail corridor inside a square grid reads as a
   wrong direction mix even when each line is on its street. Consider
   judging per drawn line against its own routes and reporting the worst,
   or weighting by line rather than by window.
3. `shape-off` (same file, `off` in lib/shape-config.mjs): the allowance
   covers a corridor and the build's smoothing but not an RTD guide that
   runs parallel to the street at an offset (c8bff9e: 57 px at z16.6).
   When the drawn line is on a basemap road and the guide is the offset
   one, this should be a guide-offset note, not a drawn-off fault.
4. Feed coverage: in eight windows the GTFS shapes cover 16 to 88% of the
   branches, so the truth mix and the GTFS distance there rest on part of
   the routes. The check could say when the feed does not cover the judged
   branches, so a low GTFS share is not read as a drawing fault.

No check level was loosened and no threshold was changed.
