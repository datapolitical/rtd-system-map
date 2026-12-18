# 2026-12-18: #866 fresh bus shape groups on current main adjudicated on live evidence

Issue #866 lists 30 open bus shape groups from an earlier nightly. Those are
not the list used here: PR #899 (4233d584b) restored `shape-direction`'s
nearest-street rule after #880 had made it blind, so the groups were taken
again on current main (5fe967e5e) before any adjudication.

- **Fresh list:** mac-job 1881 (GitHub command job: `job:prepare`,
  `build:sheets`, `check:screen:data`), branch `mac/866-fresh-data-checks2`
  (48cab6d15), findings in `qa/fresh-866/`. It found **35 shape faults: 30
  `shape-direction` and 5 `shape-off`**. All 24 data pins were found and
  none was missed; the downtown direction pins at drawings 1 and 1.5 (d01,
  d02) are still found.
- **Live evidence:** mac-job 1895 (`qa/faults-866.mjs`, branch
  `mac/866-live-probe` 3e415961a) opened a fresh page per group at 402x874,
  asserted the camera (zoom and centre) and that transit features were
  rendered (all 70 views, dark and light, `transitFeats` 8 to 1827, every
  one > 0), and measured each drawn bus sample against the basemap street
  under it, its own RTD guide and its routes' GTFS shapes (`probe.json`).
  mac-job 1897 (`qa/shape-pairs-866.mjs`, branch `mac/866-pairs`
  9f92f6450) drew the pair picture of every group: the drawing's lines on
  the left, the streets the routes really use on the right
  (`qa/faults-866-pairs/`). Every capture and every pair was read.

Principle 1 applies: "Nothing a rider acts on is wrong" (docs/principles.md).
Decisions 2026-11-15 ("No route is drawn on a street it doesn't take") and
2026-12-06 ("Bus strokes are not moved off a route's own RTD guide") are
quoted in each finding.

## Verdicts

**Real, left open (3):** the downtown direction groups at drawing 1 and 1.5
(39.74577,-104.99811; 39.74556,-105.00538; 39.75991,-104.99811). These are
the pinned downtown faults (d01/d02, qa/screen/pins-data.json; the
qa/screen/notes/shape.md section 2 judgement). In the pair picture the drawn
grid and its forks run at angles the real diagonal downtown grid does not
have. Their samples also sit on RTD's guide, but for `shape-direction` the
guide is a route line, not the street, so guide agreement does not clear
them (the reason the earlier store entries gave when they were quieted on
2026-12-15 and 2026-12-17). They are left open: the store entries for them
are set back to `open` on this evidence, so the known downtown fault is not
hidden. The fix is the drawing/street-graph geometry at the coarse drawings
(the work session 850's street-graph rebuild holds); nothing in this change
touches it.

**Artifacts, quieted (32):** the other 27 `shape-direction` groups and all 5
`shape-off` groups. In every one the live view shows each drawn bus stroke on
a street or on its own RTD guide, and the flagged share comes from the
nearest-candidate comparison or from RTD's guide being offset, not from a
stroke drawn on another street:

- `shape-direction`: 100% of samples in every group are within 36 px of the
  line's own RTD guide (median 0.5 to 1.5 px). On a diagonal street or a rail
  corridor inside a square grid the nearest truth segment is often a cross
  street, so a line exactly on its street is scored as crossing it. Where the
  basemap is coarse (drawing 0 to 1) the nearest rendered road can be tens of
  px away while the guide is under the line (40.12923: road 71.5 px, guide
  0.6 px; 39.61767,-104.76500: road 61.6 px, guide 1.3 px); the captures, which
  show the pale street under each line, decide those.
- `shape-off`: the stretch past the 36 px allowance is RTD's guide offset or
  station access. 39.83367,-104.68597: 84% within 36 px of the guide, and the
  only off stretch is the connector between two guide streets (both
  horizontal runs sit on their streets). 39.80524,-105.00537: the 19 line runs
  on the Osage Street loop and the short diagonal is station access; the guide
  for 19 is offset there (median 56.9 px, GTFS 56.1 px). 39.76697,-104.85101:
  87% within 36 px of a road (median 4.9), guide median 2.3, none of the
  off-guide stretch off the road. 39.56195,-104.96056: the 24 line on South
  University Boulevard, guide median 2 px, road median 5.2 px. 39.80595,
  -105.00538: guide median 4.7 px, road median 3.1 px, named streets the
  guide's own.

No threshold was loosened and no detector was changed, so no recall run was
needed (`npm run check:recall` is for a detector rule or threshold change).
The detector changes this points to are the four listed in the 2026-12-17
shape850 decision ("Check fixes this points to"); they are not made here.

## Groups

| Group (place) | Kind | Drawing (zoom) | Verdict | Live evidence (dark; light agrees) |
|---|---|---|---|---|
| 40.12923,-105.09783 | shape-direction | 0 (9.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 0.6 px, worst 11.7); road median 71.5 px; GTFS 0.6 px (100% ≤36) |
| 40.01555,-105.31971 | shape-direction | 0 (9.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 0.9 px, worst 6.6); road median 25.4 px; GTFS 1 px (86% ≤36) |
| 39.98614,-105.23728 | shape-direction | 0 (9.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 1.3 px, worst 6.6); road median 25.4 px; GTFS 1.4 px (83% ≤36) |
| 39.95786,-105.12690 | shape-direction | 0 (9.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 1 px, worst 5.5); road median 4.8 px; GTFS 1.2 px (59% ≤36) |
| 39.87303,-104.97971 | shape-direction | 0 (9.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 1.4 px, worst 13.9); road median 7.5 px; GTFS 1.3 px (94% ≤36) |
| 39.84475,-105.09010 | shape-direction | 0 (9.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 1 px, worst 9.1); road median 16.2 px; GTFS 1 px (100% ≤36) |
| 39.78819,-104.86932 | shape-direction | 0 (9.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 1 px, worst 11.3); road median 16.5 px; GTFS 1.1 px (96% ≤36) |
| 39.78819,-104.75893 | shape-direction | 0 (9.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 1.4 px, worst 6.6); road median 5 px; GTFS 1.4 px (100% ≤36) |
| 39.78819,-104.94991 | shape-direction | 0 (9.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 0.9 px, worst 11.3); road median 12.4 px; GTFS 0.9 px (94% ≤36) |
| 39.61852,-104.86932 | shape-direction | 0 (9.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 1.2 px, worst 7.4); road median 25.4 px; GTFS 1.2 px (100% ≤36) |
| 39.61767,-105.17179 | shape-direction | 0 (9.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 1.2 px, worst 6.3); road median 17.4 px; GTFS 1.2 px (100% ≤36) |
| 39.56083,-104.94991 | shape-direction | 0 (9.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 1.3 px, worst 7.1); road median 11.6 px; GTFS 1.3 px (100% ≤36) |
| 40.14167,-105.12690 | shape-direction | 1 (10.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 0.5 px, worst 6.4); road median None px; GTFS 0.6 px (100% ≤36) |
| 39.98713,-105.28273 | shape-direction | 1 (10.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 1 px, worst 7.9); road median 36 px; GTFS 1.1 px (74% ≤36) |
| 39.97200,-105.23728 | shape-direction | 1 (10.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 1.2 px, worst 6.3); road median 21.1 px; GTFS 1.5 px (84% ≤36) |
| 39.95871,-105.13481 | shape-direction | 1 (10.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 1.5 px, worst 10.7); road median 1.8 px; GTFS 1.6 px (16% ≤36) |
| 39.84475,-104.97971 | shape-direction | 1 (10.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 0.7 px, worst 13.3); road median 3.1 px; GTFS 0.7 px (92% ≤36) |
| 39.80233,-104.92452 | shape-direction | 1 (10.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 1 px, worst 12.5); road median 2.8 px; GTFS 1.2 px (56% ≤36) |
| 39.78819,-104.83253 | shape-direction | 1 (10.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 0.6 px, worst 5.7); road median 13.7 px; GTFS 0.8 px (88% ≤36) |
| 39.75977,-104.76500 | shape-direction | 1 (10.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 1.1 px, worst 6.5); road median 34.7 px; GTFS 1.2 px (100% ≤36) |
| 39.74577,-104.99811 | shape-direction | 1 (10.9) | **real** (pinned d01/d02) | drawn grid and forks at angles the real diagonal grid does not have (pair picture); the guide is the route line, not the street, so guide agreement does not clear it |
| 39.63266,-104.90612 | shape-direction | 1 (10.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 0.7 px, worst 11.7); road median 8.2 px; GTFS 0.7 px (100% ≤36) |
| 39.61767,-104.76500 | shape-direction | 1 (10.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 1.3 px, worst 8.9); road median 61.6 px; GTFS 1.3 px (100% ≤36) |
| 39.79526,-105.08090 | shape-direction | 1.5 (11.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 0.8 px, worst 8.3); road median 10.1 px; GTFS 0.8 px (100% ≤36) |
| 39.75991,-104.99811 | shape-direction | 1.5 (11.9) | **real** (pinned d01/d02) | drawn grid and forks at angles the real diagonal grid does not have (pair picture); the guide is the route line, not the street, so guide agreement does not clear it |
| 39.74556,-105.00538 | shape-direction | 1.5 (11.9) | **real** (pinned d01/d02) | drawn grid and forks at angles the real diagonal grid does not have (pair picture); the guide is the route line, not the street, so guide agreement does not clear it |
| 39.93312,-105.12690 | shape-direction | 2 (12.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 0.5 px, worst 7.7); road median 0.5 px; GTFS None px (0% ≤36) |
| 39.75977,-105.00538 | shape-direction | 2 (12.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 1.1 px, worst 15); road median 3.9 px; GTFS 1.1 px (100% ≤36) |
| 39.85569,-104.98689 | shape-direction | 3.5 (15.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 4 px, worst 19.4); road median 3.7 px; GTFS 3.2 px (100% ≤36) |
| 39.70204,-104.98920 | shape-direction | 3.5 (15.9) | artifact | line on its own guide: 100% of samples ≤36 px (median 3.3 px, worst 13.6); road median 3.7 px; GTFS 3.4 px (100% ≤36) |
| 39.80595,-105.00538 | shape-off | 3.5 (15.9) | artifact | stretch past the allowance is guide offset/station access: 96% ≤36 px of guide (median 4.7), road median 3.1 px, on-road-but-off-guide 16 px; no stroke off a street in the capture |
| 39.83367,-104.68597 | shape-off | 4 (16.6) | artifact | stretch past the allowance is guide offset/station access: 84% ≤36 px of guide (median 0.9), road median 5.4 px, on-road-but-off-guide 0 px; no stroke off a street in the capture |
| 39.80524,-105.00537 | shape-off | 4 (16.6) | artifact | stretch past the allowance is guide offset/station access: 30% ≤36 px of guide (median 56.9), road median 20.2 px, on-road-but-off-guide 16 px; no stroke off a street in the capture |
| 39.76697,-104.85101 | shape-off | 4 (16.6) | artifact | stretch past the allowance is guide offset/station access: 69% ≤36 px of guide (median 2.3), road median 4.9 px, on-road-but-off-guide 0 px; no stroke off a street in the capture |
