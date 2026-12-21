# 2026-12-20: Verified off-street bus shapes move onto their street (#957)

## Context

The whole-district off-street triage (#946/#956) found four routes whose drawn
line sat 24–99 m from every drivable road in the basemap:
`qa/recall/notes/off-street-triage.md` and the pictures in
`qa/recall/notes/off-street/`. Issue #957 names three of them: `169L`, `NB`
and `52`.

Checked against the streets they should use and against OpenStreetMap:

- **169L** (the second `169L` feature, the hourly shape; `39.83580,-104.77033`)
  leaves the ramps at the old airport interchange and crosses ground that is
  not a road. Its source shape runs up to about 99 m from every drivable way
  (the replacement pass measures 104 m at its worst point). OpenStreetMap's
  ramp ways go to North Tower Road, the street the route continues on.
- **52** (northbound part 7; `39.76178,-105.00528`) cuts through a park about
  24 m east of Osage Street on a footway. The southbound part already follows
  Osage Street. Its stop distances improve on the street.
- **NB** (`39.93788,-105.58384`) is the loop through Eldora Mountain Resort's
  parking and drop-off area. The loop is plainly visible in satellite imagery
  and stop 18032 (Eldora Mountain Resort) is inside it, but the basemap has no
  drivable way for it. Moving the line onto the nearest road would take it off
  the stop and away from the place the loop serves.
- **BOLT** (not in #957, explained by the triage) runs about 25 m beside the
  Diagonal Highway's mapped trunk carriageway: the other side of a divided
  highway, not an off-street shortcut.
- **72** at Clear Creek Crossing Transfer Center has an internal loop beside
  three gate stops. Full OpenStreetMap has service ways there that the z14
  basemap pack does not carry; replacing the loop with the mapped road would
  retrace West 40th Avenue and duplicate the route's other part.

## Decision

A generic build-time pass, `scripts/lib/roadmatch.mjs`, reads the committed
basemap pack's z14 drivable road segments (the classes the sheets draw:
`motorway`, `trunk`, `primary`, `secondary`, `tertiary`, `minor`, `service`,
with tunnels excluded) and runs before part-time snapping and street
building (`scripts/build-data.mjs`, after `shortenAtHall`).

For each bus shape part it finds bounded off-road runs whose worst point is
more than 20 m from every road, whose boundary vertices are within 6 m of a
road, whose own vertex is more than 20 m off, and whose entry and exit road
graph has a path. The path replaces the excursion only when all the guards
hold:

- the replacement path is no longer than 500 m (or 2.5× the old stretch + 100 m);
- it is at least 1.1× the old stretch: a path of about the same length is a
  parallel carriageway offset (BOLT), not a shortcut;
- the part is not a closed loop;
- the excursion is not within 300 m of a station, terminal or facility;
- no stop within 30 m of the old line is left farther from the new line, and
  the excursion does not hold two or more clustered stops (transfer-center
  loops such as 72);
- when a cut reaches a part end, that exact endpoint is kept so adjacent
  parts still meet; otherwise the cut's off-road boundary vertices are removed
  so the replacement does not leave a spur back to the old line.

Only geometry changes; feature properties are untouched. The road path is
simplified to the same precision as the other bus shapes. This refines two
earlier decisions:

- **2026-11-15, "No route is drawn on a street it doesn't take":** still
  holds. A route is never moved onto a parallel or different street; only a
  bounded off-road line with a road path between its own entry and exit is
  replaced.
- **2026-12-06, "Bus strokes are not moved off a route's own RTD guide"
  (#310):** still governs how the street drawing follows a route's selected
  guide. Where RTD's guide itself crosses ground the map does not draw as a
  street, this pass moves the route geometry onto the verified drivable road
  before streets and picked lines are built, for the three route shapes that
  were triaged as real faults.

## Consequences

- On the real build, exactly two shapes move: `169L` (104 m off, part 3 of the
  hourly feature; 346 m old stretch to a 448 m ramp path to North Tower Road)
  and `52` (24 m off, northbound part 7; 56 m old stretch to a 98 m Osage
  Street path). `NB`, `72` and `BOLT` are unchanged. The build logs
  `bus lines moved onto their street: 169L (104 m off), 52 (24 m off)`.
- `NB` remains on its resort loop because the map does not draw that drive;
  its loop and stop are correct until the basemap carries the way. `72`'s
  transfer-center loop remains because the z14 pack omits its service ways.
- `test/roadmatch.test.mjs` adds nine synthetic unit tests covering the block
  shortcut, stop and transfer-center preservation, divided-highway offset,
  station area, ramp spur removal, part-end continuity, duplicate route codes
  by feature index, and untouched rail. Against an identity stub four targeted
  tests fail; with the module all nine pass.
- `npm test` passes on the branch: 2133 tests, 0 failures.
- `npm run check:recall` stays on its baseline: known case/build pairs 18/34,
  planted faults 44/53 in the report and 48/53 pointed at them, the off-street
  plant still 4/5. Nothing is worse than `baseline.json`.
- The whole-district off-street pass (`qa/checks/run.mjs`, the street pass at
  z16 and z17, light theme) reports 30 rows on the build before this change and
  28 after. The only two rows that go are `169L` at `39.83580,-104.77033`
  (`up to Infinity px`) and `52` at `39.76178,-105.00528` (`up to 59 px`); no
  route gains a row and every other row is unchanged. `NB` keeps its row, as
  decided above. Rows are in `qa/957-captures/offstreet-{before,after}.txt`.
- Before/after phone pictures at zooms 13, 14, 15 and 16 (390×844, light and
  dark, real data, each shot asserted to have transit drawn) are committed
  under `qa/957-captures/`. At z16 both changed lines now sit on the street
  (169L on the North Tower Road ramp, 52 on Osage Street) instead of crossing
  open ground.
