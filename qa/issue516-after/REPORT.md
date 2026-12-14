# Issue #516 — downtown bus geometry: AFTER measurement + pictures

Base: `a6566517b8ff6658001a88664cf739ae67a43124` (jobs/668 checkout of
`mini/downtown-bus` at pushed HEAD = merge origin/main + merge
origin/mini/route-streets PR504). No `npm ci` was run (per task; packages
were already installed).

## Headline result

**No change from the before measurement.** Every forward number is
identical to `qa/issue516-before/` at the precision either job reported,
and the per-route tables are identical point for point (max per-route
difference 0.0 m in mean/p90/max/n/segs for all 42 routes in the bbox;
worst-15 lists identical). The merged main + PR504 changes did not move
any downtown bus geometry in `streets.geojson`, `sheet-3.geojson` or
`sheet-4.geojson`:

| reference | median | mean | p90 | max | points >20 m | before (median / p90 / >20 m) |
|---|---|---|---|---|---|---|
| streets.geojson | 0.0 m | 1.1 m | 0.5 m | 85.2 m | 69 | 0.0 / 0.5 / 69 |
| sheet-3 (z14) bus+bus-pair | 4.0 m | 7.3 m | 14.6 m | 124.0 m | 245 | 4.0 / 14.6 / 245 |
| sheet-4 (z16) bus+bus-pair | 1.5 m | 4.0 m | 8.0 m | 121.6 m | 78 | 1.5 / 8.0 / 78 |

`kind=bus` only (the exact before headline) gives the same three rows;
bus-pair adds nothing downtown, as before. Buckets are also identical
(streets ≤5 m: 4104, 5–15: 3, 15–30: 11, 30–60: 27, 60–120: 36;
sheet-3 ≤5: 2344, 5–15: 1432, 15–30: 260, 30–60: 88, 60–120: 41, >120: 16;
sheet-4 ≤5: 3377, 5–15: 724, 15–30: 11, 30–60: 17, 60–120: 40, >120: 12).
Route points in bbox: 4,181 points, 42 routes — same set as before.
No route lacks a carrying segment at any level.

## Data build and tests

- `npm run build:data` completed: "Wrote public/data in 784.8 s"
  (plus tiles/live-tiles/poster). Fresh RTD data:
  `public/data/meta.json` built `2026-12-14T03:23:52.127Z`, web map
  "System Map v2026" `941d6614b0cf4ece851cad9960e295e7` (same source id
  and modified stamp as the before build — RTD source data unchanged
  between the two builds). Counts: streets 4,567; sheet bus streets
  z14 2,924, z16 4,646 — all matching the before build.
  `public/data/` is git-ignored. The build's tracked outputs
  (`public/index.html` sketch, `public/og.png`, `public/icons/*`) were
  restored to HEAD at the end, as in the before job, so this branch
  carries only the evidence below.
- `npm test` (full, `node --test`): **1,559 tests, 1,559 pass, 0 fail,
  0 skipped** (76 s) in the post-build state. Transparency note: a
  first full run scored 1,558 pass / 1 fail — the one failure was
  `test/pages.test.mjs:99` (front-page sketch equals `sketch()` of the
  fresh data), caused by this job having restored HEAD's `index.html`
  between build and test. Regenerating the sketch from the fresh data
  (`node scripts/sketch.mjs`) made `test/pages.test.mjs` pass 13/13 and
  the rerun full suite pass 1,559/0. That is the count above.

## Method (step 2)

Same as `qa/issue516-before/REPORT.md`, script kept in `/tmp`
(`/tmp/issue516-analysis.mjs`, not committed); outputs here are
`analysis.txt`, `analysis.json` (trimmed: summaries/per-route/worst
only) and `clusters.txt`.

- Bbox lon −105.02…−104.96, lat 39.70…39.77.
- Points: every vertex of `routes.geojson` `mode=bus` features in bbox,
  keyed by `properties.route` (4,181 points, 42 routes).
- Headline refs: `streets.geojson` segment carrying the route;
  `sheet-3`/`sheet-4` `kind` bus+bus-pair segment carrying the route.
  A `kind=bus`-only check reproduces the before headline exactly.
- Distance: point-to-segment, equirectangular about lat 39.735,
  R = 6,371,000 m. Median/mean/p90/max and >20 m counts reported.
- Extra reverse pass (for the wrong-street question in step 4, labelled
  REVERSE in both files): every drawn bus/bus-pair (and streets)
  vertex in the bbox, distance to the nearest GTFS shape segment
  (consecutive vertices within a route part) carrying that route.
- Clusters: greedy — seed = worst remaining >20 m point, members =
  remaining >20 m points within 100 m of the seed; top-3 examples per
  cluster shown in before-file format. The before script's exact
  grouping was not recorded, so cluster boundaries differ from
  `issue516-before/clusters.txt` (e.g. the 1/10/20/23 loop is one
  57–62-point cluster here where before split it by leg); the >20 m
  counts and distances are grouping-independent and identical.

Reverse summary (drawn vertex → nearest GTFS segment for its route):

| reference | n vertices | median | mean | p90 | max | >20 m |
|---|---|---|---|---|---|---|
| streets | 6,532 | 0.0 m | 1.2 m | 2.6 m | 29.8 m | 84 |
| sheet-3 | 4,372 | 2.5 m | 4.2 m | 10.4 m | 44.6 m | 115 |
| sheet-4 | 7,126 | 1.1 m | 2.2 m | 6.3 m | 27.0 m | 10 |

## Clusters >20 m (forward)

- **Routes 1, 10, 20, 23 closed loop SW of Auraria** — streets max
  85.2 m (57 pts), sheet-3 124.0 m, sheet-4 121.6 m (−105.01295,
  39.73934), loop spanning lon −105.0136…−105.0126, lat 39.7393…39.7402,
  south of W Colfax Ave (nearest drawn bus street to the far side is
  W Colfax Ave, ~170 m N; Auraria Pkwy ~470 m SE). Same as before.
- **Route 8 terminal loop NE of its drawn end** — streets 56.3 m,
  sheet-3 58.5 m, sheet-4 54.7 m (−104.98643, 39.76980), at the Platte
  Maintenance Lot stop (mouth 8 m from that stop; 31st St & Ringsby Ct
  ~124 m from the mouth), south-east of Perkins St. Same as before.
- **FreeRide at Civic Center** — streets 22.5 m, sheet-3 27.7 m,
  sheet-4 27.7 m (−104.98708, 39.74095), the Civic Center Loop stop
  area on Broadway just south of the Colfax curve. Same as before.
- **Sheet-3 only, junction/end clusters ≤39 m** (245 pts total):
  FreeRide 57.8 m NW of Union Station (−105.00300, 39.75502, near
  16th St & Wewatta St); routes 28/38 38.9 m at Downing St & 29th Ave
  (−104.97371, 39.75871); routes FF/LD1/LX2/RX/120X 38.6 m at the
  I-25/W 38th Ave interchange (−104.99200, 39.76945); routes
  3L/83D/83L 37.7 m at Broadway & Speer Blvd (−104.98484, 39.72534)
  and 34.1/32.8/30.8 m along Speer Blvd toward Washington St; route 28
  37.5 m (−104.97813, 39.74948); route 20 30.1 m west
  (−105.01862, 39.74675); routes 0/0L/11/14 37.9 m at I-25 & Broadway
  Station (−104.98980, 39.70132, south edge of bbox, in no screenshot
  frame below); plus the systematic sheet-3 offset (median 4.0 m,
  p90 14.6 m). All identical to before.
- **Sheet-4 only:** apart from the two loops and FreeRide Civic
  Center, nothing exceeds 20 m (max elsewhere 15.6 m, route 6).

Reverse >20 m clusters are all corner/endpoint effects ≤44.6 m:
sheet-3 routes 1/23 vertex 44.6 m at (−105.00004, 39.74936) (Union
west loop junction); sheet-3 Broadway vertex 31.6 m at
(−104.98648, 39.74081) just south of Colfax; 3L/83D/83L vertices
≤29.8 m along Speer Blvd (streets graph follows the Speer Blvd
basemap bend, GTFS shape cuts it); sheet-4 only FreeRide 27.0 m at
(−105.00269, 39.75488) NW of Union and the loop-mouth vertices
22.3 m. No reverse cluster is a whole stretch on a wrong street.

## Screenshots (step 3) and page errors

26 captures in this directory (`*.png`, phone 390×664 CSS px, DPR 3,
iPhone 14 profile with `browserName: 'chromium'`, software GL,
`?theme=dark|light`, Live off, hash `goTo` as in
`qa/screen/inpage.mjs`), served by `wrangler pages dev` on port 8788
(started and stopped by this job by its own PID only; port confirmed
closed after). Dark+light at z12/z14/z16 for Union Station
(−104.999, 39.753), Civic Center (−104.986, 39.732), Auraria
(−105.007, 39.744) and 16th & Broadway (−104.988, 39.747), plus
`loop-1-10-20-23-z16-dark.png` (−105.0129, 39.7397) and
`loop-8-z16-dark.png` (−104.9864, 39.7698) — a superset of the before
set (before had light only at Union/Civic z14). Every capture's actual
camera read back from the map matches the requested zoom/centre;
`screenshots-manifest.json` records requested vs actual, theme,
viewport/DPR and timing per file.

Page errors: 12 `stationEntries is not defined` pageerrors across
8 of the 26 shots (Union/Civic/16th&Broadway z14, both themes, and
16th&Broadway z16). A fresh-load probe (direct load at Union z14)
reproduces it after settling, so it is not an artifact of hash
navigation. It is in Key-panel slot scoring
(`public/js/sheets/main.js:1144` calls bare `stationEntries(...)`
while the module is loaded as `keySlotCode`), present at this HEAD
and absent from the before job's zero-error Dec 13 run — i.e. it
arrived with the merged main since the before base. It does not
affect bus drawing (all 26 pictures show the drawn lines, labels and
correct cameras; module tests for key-slot pass). Reported here as an
incidental finding; no code was changed by this job.

## Visual reading (step 4) — 12 PNGs read

Read in full: `loop-1-10-20-23-z16-dark.png`, `loop-8-z16-dark.png`,
`union-z12-dark.png`, `union-z14-dark.png`, `union-z16-dark.png`,
`civic-z14-dark.png`, `civic-z14-light.png`, `civic-z16-dark.png`,
`auraria-z14-dark.png`, `auraria-z16-dark.png`,
`16broadway-z14-dark.png`, `16broadway-z16-dark.png`. Light-theme
geometry is the same drawing in the other theme (civic z14 light read
directly; all light cameras verified in the manifest).

**Wrong-street answer: no.** In every read picture, each drawn bus
line sits on the street its route's GTFS shape runs on (lines track
their labelled ground streets: Broadway/Lincoln at Civic Center,
W Colfax Ave/16th at Auraria, California St/19th St/Broadway at
16th & Broadway, the downtown grid at Union). The reverse measurement
backs this: no drawn vertex is more than 44.6 m (sheet-3, single
corner vertex) / 27.0 m (sheet-4) from its route's GTFS shape, and
the >20 m reverse clusters are corner cuts at junctions, not
stretches displaced to another street. The faults are missing
stretches and short/corner-cut ends, concentrated at z14:

- **Union Station** — z12: nothing resolvable (85 m ≈ 3 px at z12).
  z14: FreeRide's drawn line ends ~58 m short of its GTFS points NW of
  the station (route FreeRide, 16th St/Wewatta St approach,
  −105.00300, 39.75502; sheet-3 57.8 m) — NW quadrant of
  `union-z14-dark.png` shows no FreeRide line reaching those points;
  route 6 corner cut 27.1 m in the drawn 6/43 loop SW of the station
  (−105.00362, 39.74541, visible bottom-left); FF-group end trimming
  38.6 m at I-25/W 38th Ave is at the top edge under the search bar
  (not visible); the 1/10/20/23 loop far side (124.0 m) is at the
  extreme SW corner under the locate button (not distinguishable).
  z16: no forward point >20 m in frame; one reverse FreeRide vertex
  27.0 m off its GTFS segment at the NW approach (−105.00269,
  39.75488), left edge of `union-z16-dark.png` — a corner cut, line
  still on its street.
- **Civic Center** — z12: sub-visual as above. z14: 3L/83D/83L drawn
  line cuts/ends short at the Broadway & Speer Blvd junction
  (37.7 m, −104.98484, 39.72534) and along Speer Blvd SE toward
  Washington St (34.1 m at −104.97685, 39.71909; 32.8/30.8/30.0 m
  between) — the diagonal Speer line in `civic-z14-dark.png` (and
  light) is present throughout but straightened across the GTFS
  bends; FreeRide's Civic Center Loop bulge south of the drawn
  Broadway segment is missing by 27.7 m (sheet-3, −104.98708,
  39.74095, top-centre under the pills in both themes); reverse
  Broadway vertex 31.6 m west of GTFS at the same curve.
  z16: clean — Broadway and Lincoln St lines sit exactly on their
  streets in `civic-z16-dark.png`; no >20 m point of any kind in
  frame at z16 (FreeRide Civic point is 1.0 km north, out of frame).
- **Auraria** — z12: sub-visual. z14: the 1/10/20/23 closed loop is
  missing its far side SW of campus (124.0 m sheet-3; in
  `auraria-z14-dark.png` the SW quadrant below W Colfax Ave shows
  ground streets with no bus loop drawn, while the drawn W Colfax
  line (route 16) and the 1/6/10/23 line NE of campus are present);
  route 20 drawn segment offset/end-trimmed 30.1 m at the west edge
  (−105.01862, 39.74675, ~4 px at z14, not separately resolvable).
  z16: centre is inside the campus — no bus street in frame except a
  sliver at the top-left corner, as in the before job; nothing to
  fault in frame (the loop is ~520 m west, outside the z16 frame;
  see the dedicated loop shot).
- **16th & Broadway** — z12: sub-visual. z14: routes 28/38 drawn
  segments end 38.9 m short at Downing St & 29th Ave
  (−104.97371, 39.75871, NE corner of `16broadway-z14-dark.png`,
  where the 38/43 line exits the top-right); route 28 single point
  37.5 m at (−104.97813, 39.74948) at the top edge under the search
  bar (not visible); FreeRide Civic Center 27.7 m and reverse
  Broadway 31.6 m in the lower centre near the Wade Blank Civic
  Center label (lines present, corner-scale offsets). The FF jog
  down Broadway at 18th Ave in the picture matches its GTFS shape
  (sheet-4 route 28 max is 12.9 m — the 38.9 m fault is z14-only
  end trimming). z16: clean — `16broadway-z16-dark.png` lines
  (Broadway, California St, 19th St routes 1/20/28/FF/MetroRide/RX,
  route 28 curve) all sit on their streets; no >20 m point in frame.
- **Loop centres, z16 dark** — `loop-1-10-20-23-z16-dark.png`: the
  drawn W Colfax Ave line (route 16 group, labelled "16") crosses the
  top third; below it, where routes 1/10/20/23's GTFS loop runs SE
  from (−105.01359, 39.74024) to (−105.01262, 39.73960) and back,
  **no bus line is drawn at all** (121.6 m sheet-4 to the nearest
  carrying segment; the dark oval in frame centre is ground street,
  not a bus line). `loop-8-z16-dark.png`: route 8's drawn line ends
  in a hook at the Platte Maintenance Lot mouth (−104.98690,
  39.76945) and runs SE; the GTFS loop's NE leg to
  (−104.98637, 39.76980) by 31st St & Ringsby Ct is **not drawn**
  (54.7 m sheet-4) — the hook's stop circle sits at the mouth with
  empty ground street NE of it, under the N line/Perkins St.

Mechanism is unchanged from the before report: the two loops are
removed by `simplifyLoops` (`scripts/lib/streets.mjs:246`, comment at
line 201) and never re-enter the sheets; the z14 offsets are the
sheet tidying pipeline plus end/corner trimming (sheet-3 only —
sheet-4 is clean outside the loops and FreeRide Civic Center).

## Files in this branch

- `qa/issue516-after/REPORT.md` (this file)
- `qa/issue516-after/analysis.txt`, `analysis.json`, `clusters.txt`
- `qa/issue516-after/*.png` (26 screenshots)
- `qa/issue516-after/screenshots-manifest.json`

Nothing else was changed. In particular the downtown bus geometry at
`a656651` measures **exactly** as at the before base `3b30287`: the
merges brought no downtown-bus fix, so #516's faults (two missing
terminal loops at every zoom, FreeRide shortfalls, z14 corner/end
trimming and the ~4 m median / 14.6 m p90 sheet-3 offset) all stand
as measured before.
