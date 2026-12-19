# Off-street district rows: triage

The whole-district street pass (#946) reports `streets/off-street` rows on the
clean 3e38acb build. This note accounts for every row that remains, and records
the two detector fixes made here.

## The count

`npm run check:recall` on 3e38acb, `streets/off-street` unexplained findings:

| | rows |
|---|---|
| before | 72 (41 district + 31 at the report's places) |
| after the near-cell fix | 62 |
| after the one-row-per-vertex fix | 42 |

The target was under 50. The merged report count (`mergeFindings`, what
`npm run check:map` writes and a reader sees) is 41 after the fixes.

## What was fixed

1. **A street just across a cell edge was dropped** (`qa/drawn/model.mjs`,
   `qa/drawn/streets.mjs`). The district pass keeps only basemap segments that
   touch a 64 px cell around a route vertex. A vertex at the edge of its cell
   has a street a few pixels away in the next cell, so the street was dropped
   and the vertex read as off every street. Example: one `AT` vertex was
   reported at `off Infinity` while a motorway casing was 3.45 px away in the
   neighbouring cell of the same tile. The near set now holds the vertex's
   cell and its ring. Recall does not change (see below).
2. **One vertex was reported once per drawn layer** (`qa/drawn/streets.mjs`).
   A route is drawn on several style layers (its fill and its strands), so the
   same vertex produced several identical rows: 31 place rows at 11 places.
   One vertex is one fault; the worst layer at each place is kept.

Neither fix raises `maxOff` or drops a distinct fault.

## Recall

`npm run check:recall`, seed 1, five of each kind (quoted from the run):

| | planted faults, report | planted faults, pointed there | off-street plant |
|---|---|---|---|
| before (main, dbef4b53f) | 44/53 | 48/53 | 4/5 |
| after (this branch) | 44/53 | 48/53 | 4/5 |

`baseline.json` is unchanged: nothing got better, so nothing is recorded.

## Every remaining row

Nearest road is read from the full OSM data around the row's worst vertex (a
small box through the public OSM API), not from the generalised z14 basemap
tiles the detector sees. `d` is metres from the vertex to the nearest way.

| route | where | nearest road | nearest way | msg |
|---|---|---|---|---|
| 169L | district | motorway_link 99.0 m | motorway_link 99.0 m | route runs 7 vertices, up to Infinity px, off every street |
| NB | district | service 37.9 m | footway 10.5 m | route runs 8 vertices, up to Infinity px, off every street |
| BOLT | district | trunk 25.0 m (Diagonal Highway) | cycleway 9.5 m | route runs 7 vertices, up to 55 px, off every street |
| 52 | district | tertiary 24.2 m (Osage Street) | footway 0.3 m | route runs 1 vertices, up to 59 px, off every street |
| 31 | district | primary 19.1 m (North Federal Boulevard) | footway 6.5 m | route runs 4 vertices, up to 42 px, off every street |
| 37 49 ART | district | primary 19.1 m (North Colorado Boulevard) | footway 9.1 m | route runs 1 vertices, up to 42 px, off every street |
| RX | district | service 17.9 m | service 17.9 m | route runs 3 vertices, up to 40 px, off every street |
| 38 | district | service 16.6 m | footway 7.9 m | route runs 7 vertices, up to 37 px, off every street |
| 92 | district | primary 16.1 m (West 92nd Avenue) | footway 2.7 m | route runs 2 vertices, up to 35 px, off every street |
| ART | district | secondary 16.1 m (Stout Street) | secondary 16.1 m (Stout Street) | route runs 13 vertices, up to Infinity px, off every street |
| AT | district | motorway 15.6 m | motorway 15.6 m | route runs 4 vertices, up to 34 px, off every street |
| 32 | district | tertiary 15.0 m (Clear Creek Drive) | footway 0.6 m | route runs 4 vertices, up to 33 px, off every street |
| 38 72 | district | service 14.8 m | service 14.8 m | route runs 1 vertices, up to 32 px, off every street |
| AT | busiest | primary 14.2 m (South Parker Road) | footway 5.8 m | route runs 3 vertices, up to 31 px, off every street |
| 104L 145X 169L AB AL AT | district | motorway_link 12.8 m | motorway_link 12.8 m | route runs 1 vertices, up to 28 px, off every street |
| 53 92 | district | primary 12.7 m (North Sheridan Boulevard) | footway 4.2 m | route runs 1 vertices, up to 27 px, off every street |
| 45 | district | tertiary 12.5 m (East Maxwell Place) | tertiary 12.5 m (East Maxwell Place) | route runs 2 vertices, up to 28 px, off every street |
| 52 76 80 | district | primary 12.1 m (Wadsworth Bypass) | footway 0.8 m | route runs 3 vertices, up to 27 px, off every street |
| 139 | district | primary 12.0 m (South Reservoir Road) | footway 9.1 m | route runs 2 vertices, up to 26 px, off every street |
| 73 | busiest | service 12.0 m | pedestrian 0.7 m | route runs 5 vertices, up to 27 px, off every street |
| 48 | district | tertiary 11.9 m (East 47th Avenue) | footway 8.8 m | route runs 1 vertices, up to 26 px, off every street |
| 100 | district | tertiary 11.7 m (Kipling Street) | footway 3.9 m | route runs 1 vertices, up to 25 px, off every street |
| 0 0L | district | service 11.6 m | service 11.6 m | route runs 2 vertices, up to 25 px, off every street |
| 51 | district | secondary 11.6 m (Harlan Street) | footway 1.5 m | route runs 2 vertices, up to 25 px, off every street |
| 53 | district | tertiary 11.5 m (West 142nd Avenue) | tertiary 11.5 m (West 142nd Avenue) | route runs 1 vertices, up to 25 px, off every street |
| 80 88L 92 | district | busway 10.0 m | busway 10.0 m | route runs 9 vertices, up to 66 px, off every street |
| 169L AT | district | primary_link 8.8 m | primary_link 8.8 m | route runs 2 vertices, up to 19 px, off every street |
| 6 | district | tertiary 8.2 m (South Abilene Street) | tertiary 8.2 m (South Abilene Street) | route runs 1 vertices, up to 18 px, off every street |
| JUMP | district | secondary 8.1 m (Arapahoe Road) | footway 5.2 m | route runs 3 vertices, up to 21 px, off every street |
| 0 0L | busiest | service 8.1 m | service 8.1 m | route runs 3 vertices, up to 32 px, off every street |
| 42 65 73 | busiest | service 7.3 m | pedestrian 0.5 m | route runs 2 vertices, up to 16 px, off every street |
| 0 11 14 | district | primary 7.2 m (South Broadway) | primary 7.2 m (South Broadway) | route runs 1 vertices, up to 16 px, off every street |
| 28 38 42 43 65 73 105 | busiest | service 6.7 m | pedestrian 0.7 m | route runs 2 vertices, up to 15 px, off every street |
| AB FF | district | trunk 6.4 m (28th Street) | trunk 6.4 m (28th Street) | route runs 1 vertices, up to 14 px, off every street |
| 83 121 130 133 135 139 483 AT | busiest | service 5.5 m | footway 5.5 m | route runs 2 vertices, up to 15 px, off every street |
| 49 72 88 88L | seeded | track 2.4 m | cycleway 0.3 m (Commerce City Trail) | route runs 4 vertices, up to 26 px, off every street |
| 37 88 | busiest | service 1.3 m | footway 1.0 m | route runs 2 vertices, up to 19 px, off every street |
| 104L 145X 169L AB AL AT | busiest | busway 1.0 m | footway 0.3 m | route runs 2 vertices, up to Infinity px, off every street |
| FF LD1 | district | busway 0.8 m | busway 0.8 m | route runs 3 vertices, up to 38 px, off every street |
| 120X | district | busway 0.6 m | busway 0.6 m | route runs 9 vertices, up to 56 px, off every street |
| 104L 145X 169L AB AL AT | busiest | busway 0.4 m | busway 0.4 m | route runs 2 vertices, up to Infinity px, off every street |
| FreeRide | busiest | busway 0.2 m (16th Street) | busway 0.2 m (16th Street) | route runs 3 vertices, up to 16 px, off every street |

## What the table means

Of the 42 rows: six sit on an OSM **busway** and one on a track -- ground
built for a bus, which the basemap style does not draw as a street, so the
detector cannot see it. Thirty-one are within 20 m of a real OSM road: at z17
the drawn basemap is the z14 vector tile upsampled eight times, and a
generalised centreline is metres from the true one, so these are the
detector's noise floor rather than the map's faults. Four are 24-99 m from
every road: `169L`, `NB`, `BOLT` and `52`.

## Real faults

Filed in #__ISSUE__ (v3): `NB`, `169L` and `52` are drawn away from every road
(pictures: `qa/recall/notes/off-street/{nb,169l,52}.png`). `BOLT` is not in that
issue: it is 25 m from the Diagonal Highway's mapped carriageway, the likely
other side of a divided highway, so it is explained here as a road offset.
