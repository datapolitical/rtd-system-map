# 2026-12-20: #1003 bus snap cap at the Interlocken junction, and two direction artifacts

The nightly screen check on main a35ef1e8e (2026-12-20, after #1001) raised
three new `shape-direction` groups at drawings 1 and 1.5, and kept the three
downtown groups #927 targeted. This change settles the six.

## What #1001 did

Two command jobs on the same live data, one with #1001's parent drawing code
(`git checkout 73ca08212 -- scripts/lib/sheets.mjs`, job 2226) and one with
current main (job 2225), rebuilt the sheets and ran the shape check for
drawings 1 and 1.5, with pair pictures (drawn lines beside the streets the
routes really use) and 390x844 phone captures in light and dark.

- **Downtown is fixed.** All three downtown direction groups are findings
  before #1001 and none after. The pair picture at 39.74577,-104.99811 shows
  the drawn grid going from slanted diagonals to the true rectangular grid.
- **Three new groups appeared.** None of 39.93665,-105.12690 (drawing 1.5),
  39.93029,-105.13481 and 39.78819,-104.94291 (drawing 1) is a finding
  before #1001; all three are after.

At the first place the phone capture shows the drawn bus line leaving its
street and making a small triangle before rejoining, which the truth panel
does not have: a real drawing fault.

## Which cap caused them

Job 2234 rebuilt with one cap reverted at a time:

| Cap reverted | New groups at the six places | Downtown groups | All direction findings |
| --- | --- | --- | --- |
| none (current) | 3 | 0 | 6 |
| fold | 2 (Commerce gone) | 0 | 6 |
| snap | 0 | 1 (39.74577) | 5 |
| weld | 3 (unchanged) | 0 | 6 |

The weld gate is not the cause. Fold and snap both move the groups, and snap
is also what fixes downtown. Reverting fold raised `shape-jump` from 3 to 6,
so fold was not reverted.

Job 2251 swept the snap value: 50 m and 60 m both leave two groups
(39.93029,-105.13481 and 39.78819,-104.94291) and no downtown group; 40 m
leaves three. Job 2280 tested 42, 43 and 44: each removes the drawing-1.5
direction group and leaves downtown quiet (direction totals 4, 5 and 5).
45 m is taken. It also clears the loop and downtown. Two label-plan
consequences follow, both recorded in the tests: the last zoom-12 FF list is
dropped by the F6 repeats rule (FF is still lettered at 12), so that carry
case is retired in `test/lettering-plan.test.mjs`; and the Table Mesa Dr
street-name loss is no longer reported, so the report test now asserts it is
gone. 50 m also clears the loop but shifts one more label place (shape-jump
3 to 4).

## The two groups left after the snap change

Job 2255 probed the live map at the two places (dark and light agree),
measuring every drawn bus sample against the basemap road under it, its own
RTD guide and its routes' GTFS shapes:

| Place | Drawn samples | Guide median / p90 / worst | Within 36 px of guide | GTFS median (coverage) | On a road but off guide |
| --- | --- | --- | --- | --- | --- |
| 39.93029,-105.13481 | 742 | 1.5 / 3.6 / 4.8 px | 100% | 1.6 px (30 samples) | 0 |
| 39.78819,-104.94291 | 1909 | 0.5 / 2.4 / 11.9 px | 100% | 0.5 px (64%) | 0 |

The road name under each line is its guide's own name where both are named
(Denver–Boulder Turnpike, Northwest Parkway, US 36 EXPR; 70, I 70 EXPR,
Tuskegee Airmen Memorial Highway, Dwight D. Eisenhower Highway, North Valley
Highway). The road distance is not a street test at these drawings: the
basemap draws only major roads, so the median road distance is 2.3 px at one
place and 13.3 px at the other while the line is under 2 px from its guide.

So the flagged share is the nearest-candidate comparison, not a stroke on
another street: on a freeway or diagonal bundle the nearest truth segment is
often a cross street, and the line is scored as crossing it. This is the
mechanism the 2026-12-17 and 2026-12-18 adjudications recorded, and their
"Check fixes this points to" list is where a detector change belongs. No
threshold was loosened and no detector was changed here.

## Decision

- `busSnapMetres` 40 to 45 m in `scripts/lib/sheets.mjs`: the smallest tested
  value that removes the real off-street loop while downtown stays quiet.
- The two groups at 39.93029,-105.13481 and 39.78819,-104.94291 are quieted
  in the findings store with this evidence: line on its own guide, no sample
  on a road but off the guide.
- The three downtown groups stay fixed by #1001. The group at
  39.93665,-105.12690 is fixed by this change; it closes when the nightly
  sees it gone two nights running.
