# 2026-12-18: whole-district off-street pass at two zooms (#891)

The recall diagnosis (`qa/recall-diag-offstreet-slot/REPORT.md`, PR #937)
measured the Classic/recall `off-street` plant caught 0 of 5 by the default
scan and 1 of 5 when the checks were pointed at it: `streetFaults` ran only at
the 22 default places, and every plant was outside every frame. The diagnosis
proposed a whole-district pass at z16 and z17.

`qa/drawn/model.mjs` now has `basemapAlong(z, parts)`: it reads only the
basemap vector tiles the route lines touch (plus a neighbour at a tile edge)
and keeps only street runs within a 64 px cell of a route vertex. `run.mjs`
runs it for z16 and z17, then `consistentStreetFaults` in
`qa/drawn/streets.mjs` reports the z17 fault only when the same route is off
the street grid at z16 too. The district pass accepts a single off-street
vertex (`minRun` 1) because the two-zoom agreement is the noise control, and
requires a bounded excursion (street nearby just before and after), so a route
missing from OpenStreetMap for a long stretch is not called a slot. One row is
reported per route at its worst vertex.

Rider consequence: a bus drawn off the street grid is a rider waiting where no
bus stops, and a two-zoom, bounded, same-route fault is the part that is worth
a report rather than the OSM disagreement around it (Principle 2).

Evidence: unit tests in `test/drawn-streets.test.mjs` (bounded excursion
reported; marginal one-zoom offset, other route, aligned line and unbounded
stretch not; one row per route). `npm run check:recall` before (main,
18d54e1ec) and after (this branch, 8ff6ffc57): `off-street` 0/5 to 4/5 in the
default scan and 1/5 to 4/5 targeted; planted faults 35/53 to 44/53 default
and 41/53 to 48/53 targeted; nothing worse than `baseline.json`. The district
pass still surfaces many unclassified `off-street` rows (72 on the 3e38acb
fixture in the final run, down from hundreds in the first unbounded pass).
They are not under 50; triaging them against the basemap is the remaining
work, and no threshold was tightened to hide them. `baseline.json` records the
rise.
