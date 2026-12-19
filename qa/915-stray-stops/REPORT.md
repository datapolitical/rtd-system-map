# District stop pass: 8 stops are drawn far from every line of their routes (#915)

The stop rule (`qa/drawn/marks.mjs`) calls a stop a fault when no drawn line of
any route it carries comes within 50 px, and the district pass (#914) reports
one only when that holds at both z16 and z17 (a real ground mismatch keeps its
distance; a curb offset only just over the rule at z17 does not). #913 triaged
the first run on fixture `430ea4a` and filed the 68 stops that held at both
zooms. This report is that list on the current build.

## Current result

    node qa/915-stray-stops/reproduce.mjs --json qa/915-stray-stops/stops.json

On this build (a100d6936): **8 stops** are stray at both zooms. z16 alone flags
8, z17 alone 19, and light and dark give identical counts. The frozen fixture
is not on this machine, so the 68 themselves cannot be re-run; the newer data
has 8. That matches the drift #913 already saw in its sample ("the newest
frozen build has 10 such stops, not 68"), so most of the drop is RTD data
corrected after the fixture was frozen, not a change in the rule.

| stop | id | routes | z16 / z17 px (m) | its source shape | its drawn line | nearest other route | departures show | in terminal |
|---|---|---|---:|---:|---:|---|---|---|
| Lee Hill Rd & Broadway | 26096 | 204 SKIP | 57/113 (52/52) | 7 m | 52 m | 2272 m (205) | 204 SKIP | no |
| W 17th Ave & Sheridan Blvd | 34200 | 23 | 136/272 (125/125) | 125 m | 125 m | 125 m (51) | 23 | no |
| Canterbury Dr & Willoughby Blvd | 34847 | 225 DASH | 54/108 (49/49) | 49 m | 50 m | 473 m (JUMP) | DASH 225 | no |
| W Mosier Pl & S Quivas St | 25758 | 11 | 144/289 (132/133) | 132 m | 133 m | 100 m (14) | 11 | no |
| Lincoln St & 17th Ave | 34302 | MetroRide | 184/369 (169/169) | 168 m | 169 m | 9 m (16, 20) | MetroRide | no |
| UMC | hop:161578 | HOP | 76/152 (70/70) | 69 m | 69 m | 11 m (204, 225, AB, FF) | (arrivals only) | no |
| Walnut St & 11th St | hop:161570 | HOP | 142/285 (130/130) | 130 m | 130 m | 74 m (204, 208, 225, AB, DASH, FF, GS, SKIP) | SH | no |
| Walnut St & 14th St (Boulder Station) | hop:161629 | HOP | 195/391 (178/179) | 178 m | 179 m | 6 m (204, 208, 225, AB, DASH, SKIP) | NL HOP | no |

"Source shape" is the nearest drawn shape of the stop's own routes in
`public/data/routes.geojson`, in metres; "drawn line" is the nearest drawn
line of those routes at z17; "other route" is the nearest line of any other
route, to show what is around the dot. Departures are read from the build's
own departure tables. The page at each stop's point agrees with the model:
a query of the rendered lines within 3 px of every stop found none.

## What each one is

### Drawing side (1 of 8): Lee Hill Rd & Broadway

The route's source shape passes **7 m** from the stop, but the drawn line is
**52 m** away. The source shape is a terminal loop (Broadway → Lee Hill Dr →
north → Broadway, about 120 x 120 m). `simplifyLoops` in
`scripts/lib/streets.mjs` shortens a boarded loop to a short end at its
farthest boarding stop; stops on the side that is dropped are left off the
line. Here the kept way is the Broadway/east side and this stop is on the
south-west side. A nearby stop, Front Range Ave & Broadway (z17-only, 86 px),
sits on the same loop.

Option: keep a loop whole when riders board on both sides instead of
shortening it. Measured with the current data by keeping every boarded loop:
the stop goes from 52 m to **5 m** from its line, the district gains 48 street
runs and 294 vertices (4,716 → 4,764 runs; 40,900 → 41,194 vertices), and
loose ends fall from 48 to 24. That is a visible change at many zooms, so it
is a design decision (Principle 6, calm, against Principle 1, a stop on its
line), not a check to change.

### Source side (7 of 8)

For these, the route's own source shape is already 49-178 m from the stop and
the drawn line is at the same distance, so no drawing simplification adds the
separation. Trips do call there (departures above; UMC is arrivals only, and
Walnut & 11th shows SH departures while HOP may call only as a set-down), so
the stop and the route are both real. The mismatch is between the stop's
coordinate and the shape of the trips that call at it, inside the source data.
The map draws both at their source positions, which is what the truth rule
requires; correcting it needs RTD's stop or shape data fixed (outside this
repo), or moving/hiding a real feature (not allowed).

Canterbury Dr & Willoughby Blvd at 49 m is the marginal one; the rest are
clearly beyond a curb or plaza offset.

## Options and their cost

1. **Leave as found.** The pass reports these 8 every run. No code change.
2. **Keep boarded terminal loops.** Fixes Lee Hill (52 m → 5 m); +48 street
   runs / +294 vertices district-wide; needs Chris's sign-off.
3. **Send the 7 source mismatches to RTD.** They are the ids and distances in
   the table above; no repo change.
4. **Stop reporting them.** No principled exclusion was found: none is inside
   a terminal hall (the closest is the Boulder Station HOP stop, 25 m from the
   terminal edge), and a 100 m exclusion around stations, facilities and
   terminals would remove 1 of 8 (and 11 of 145 in #913) while removing real
   findings at gates. Raising `maxStray` loses plants first (#913: at z16,
   75 px keeps 1 of 5).

## Evidence

- `shots/`: 32 captures, each stop at z16 and z17, light and dark, 390x844,
  Chromium, real build data. The page's maximum zoom is 16.6, so `#17` links
  open at 16.6 while the rule is evaluated at z17 in the model; the difference
  is stated where it matters.
- `stops.json`: the table above, machine-readable, written by
  `reproduce.mjs`.
- Captures read by eye: Lee Hill (z16/z17, light/dark), W 17th & Sheridan,
  Canterbury, W Mosier, Lincoln St, UMC and Boulder Station at z17 light.
  No drawing change was made, so there is no after set.

## Limits

- One build, one theme pair (counts identical); the frozen fixture was not
  available, so the 68 could not be re-run item by item.
- The source-side classification cannot tell a wrong stop coordinate from an
  undrawn trip shape: the build's data has the stop's calls but not each
  trip's shape id. It says only that the drawn shape itself is far, so the
  drawing is not the cause.
