# Issue #516 — downtown bus geometry: analysis + before pictures

Base: `3b302872910c34423419dc4b8c4f8518bc9c4ef7` (jobs/524 checkout of
`mini/downtown-bus` = origin/main + PR #504 merged). No `npm ci` was run.

## Data build

`npm run build:data` completed (exit 0, "Wrote public/data in 489.9 s") on a
first full run after an initial attempt was cut off by the shell tool's
120 s timeout. Fresh RTD data: `public/data/meta.json` built
`2026-12-13T16:24:40.919Z` (web map "System Map v2026"
`941d6614b0cf4ece851cad9960e295e7`, 11 layers; routes 131, stops 7555).
`public/data/` is git-ignored and not committed (per repo rules). The
build also regenerated tracked `public/index.html`, `public/og.png` and
`public/icons/*`; those unrelated build outputs were restored to HEAD so
this branch carries only the analysis evidence below.

## Method

Scripts were kept in `/tmp` (not committed) per the task:
`/tmp/issue516-analysis.mjs`, `/tmp/issue516-clusters.py`,
`/tmp/issue516-shots.mjs`. Their outputs are copied here as
`analysis.txt`, `analysis.json`, `clusters.txt`.

- Bbox: lon −105.02…−104.96, lat 39.70…39.77 (downtown).
- Route shape points: every vertex of `public/data/routes.geojson`
  features with `properties.mode = "bus"`, keyed by `properties.route`
  (the route-name property; `properties.name` is the long name, e.g.
  "Broadway" for route `0`), inside the bbox. **4,181 points, 42 routes.**
- Reference segments carrying that route:
  - `streets.geojson`: features whose space-separated
    `properties.routes` contains the route (4,567 features, all `bus`).
  - `sheet-3.geojson` / `sheet-4.geojson`: features with
    `properties.kind = "bus"` whose `properties.routes` (comma/space
    separated) contains the route. A variant also including
    `kind = "bus-pair"` was computed; it changes nothing downtown
    (bus-pairs there are route `AB` only).
- Distance: point-to-segment, equirectangular projection about
  lat 39.735 (R = 6,371,000 m; x = lon·R·cos(39.735°)·π/180,
  y = lat·R·π/180), in metres. Per route: n, mean, p90 (linear
  interpolation), max.

## Results — overall

| reference | median | mean | p90 | points >20 m | ≤5 m | 5–15 m | 15–30 m | 30–60 m | 60–120 m | >120 m |
|---|---|---|---|---|---|---|---|---|---|---|
| streets.geojson | 0.0 m | 1.1 m | 0.5 m | 69 | 4,104 | 3 | 11 | 27 | 36 | 0 |
| sheet-3 (z14) bus | 4.0 m | 7.3 m | 14.6 m | 245 | 2,344 | 1,432 | 260 | 88 | 41 | 16 |
| sheet-4 (z16) bus | 1.5 m | 4.0 m | 8.0 m | 78 | 3,377 | 724 | 11 | 17 | 40 | 12 |

No route in the bbox lacks a carrying street/sheet segment entirely.

## Streets: per-route (worst first; every other route has max ≤ 1.3 m)

| route | n | mean | p90 | max |
|---|---|---|---|---|
| 23 | 111 | 8.6 | 46.8 | 85.2 |
| 1 | 130 | 7.4 | 34.4 | 85.2 |
| 20 | 176 | 5.6 | 0.9 | 85.2 |
| 10 | 194 | 5.0 | 0.8 | 85.2 |
| 8 | 105 | 4.3 | 0.9 | 56.3 |
| FreeRide | 43 | 1.5 | 0.5 | 22.5 |
| all other 36 routes | — | ≤0.2 | ≤0.7 | ≤1.3 |

Worst 15 street points (the same physical points recur once per route
sharing the stretch):

```
85.2 m  routes 1, 10, 20, 23  lon=-105.012620 lat=39.739600
84.7 m  routes 1, 10, 20, 23  lon=-105.012690 lat=39.739480
82.0 m  routes 1, 10, 20, 23  lon=-105.012800 lat=39.739390
81.9 m  routes 1, 10, 20, 23  lon=-105.012620 lat=39.739730
... (next points descend along the same small loop, 85→~40 m)
```

### Distinct street clusters (>20 m, 69 points total)

| max dist | routes | location (lon, lat) | what it is |
|---|---|---|---|
| 85.2 m | 1, 10, 20, 23 | −105.01262, 39.73960 (loop spans −105.0135…−105.0126, 39.7393…39.7402) | closed-loop line in the route shape (first = last point −105.01359, 39.74024), running SE off the N–S street at lon ≈ −105.0135 |
| 56.3 m | 8 | −104.98639, 39.76977 (loop to −104.98643, 39.76980) | closed-loop line in route 8 stretch 1(shape first = last −104.98690, 39.76945), NE of the drawn street end |
| 22.5 m | FreeRide | −104.98713, 39.74098 | shape point S of the drawn diagonal street segment near Civic Center (Broadway curve) |

## Sheet-3 (zoom 14): per-route worst

| route | n | mean | p90 | max |
|---|---|---|---|---|
| 23 | 111 | 19.2 | 74.5 | 124.0 |
| 1 | 130 | 16.8 | 61.5 | 124.0 |
| 14 | 17 | 15.9 | 30.2 | 37.9 |
| 20 | 176 | 15.0 | 28.1 | 124.0 |
| 11 | 41 | 13.9 | 26.3 | 37.9 |
| 3L | 71 | 13.1 | 32.2 | 37.7 |
| 10 | 194 | 12.8 | 16.8 | 124.0 |
| 83D | 76 | 12.3 | 31.7 | 37.7 |
| FreeRide | 43 | 12.0 | 27.7 | 57.8 |
| 8 | 105 | 8.8 | 23.7 | 58.5 |

Worst 15 sheet-3 points: routes 1/10/20/23 at 124.0 m
(−105.012950, 39.739340), descending 124.0 → 121.1 m along the same loop.

Sheet-3 distinct clusters >30 m (beyond the loop rows above): FreeRide
57.8 m at (−105.00300, 39.75502) by Union Station; routes 28/38
38.9 m at (−104.97371, 39.75871); routes FF/LD1/LX2/RX/120X 38.6 m at
(−104.99200, 39.76945); routes 0/0L/11/14 37.9 m at
(−104.98980, 39.70132) (south edge of bbox); routes 3L/83D/83L
37.7 m at (−104.98484, 39.72534) and 37.4 m at (−104.98331, 39.72383),
plus a ~34 m group near (−104.977, 39.719). In the sheet-3 examples the
nearest drawn segment is typically a short segment whose end the shape
point has passed — i.e. ends/corners trimmed short, on top of the
systematic sheet offsets.

## Sheet-4 (zoom 16): per-route worst

| route | n | mean | p90 | max |
|---|---|---|---|---|
| 23 | 111 | 16.8 | 70.2 | 121.6 |
| 1 | 130 | 14.5 | 58.7 | 121.6 |
| 20 | 176 | 11.2 | 18.1 | 121.6 |
| 10 | 194 | 10.4 | 12.5 | 121.6 |
| 8 | 105 | 6.1 | 14.5 | 54.7 |
| FreeRide | 43 | 5.0 | 10.7 | 27.7 |
| 16 | 85 | 5.0 | 9.0 | 10.8 |
| all other routes | — | ≤4.0 | ≤13.0 | ≤15.6 |

Worst 15 sheet-4 points: routes 1/10/20/23 at 121.6 m
(−105.012950, 39.739340), descending to 118.2 m along the same loop.
Sheet-4 points >20 m total only 78, and apart from the two loops they
are just FreeRide's 27.7 m at (−104.98708, 39.74095).

## Likely mechanism

1. **Closed terminal loops present in RTD's route shapes but absent
   from the street graph are the large outliers at every level**
   (85 m streets / 124 m sheet-3 / 122 m sheet-4 for the
   1/10/20/23 loop; 56–59 m for route 8's loop). In
   `routes.geojson` each is its own line whose first and last points
   coincide, leaving the through street and returning to it. The
   street graph deliberately simplifies such loops
   (`simplifyLoops`, `scripts/lib/streets.mjs:192-211`: "a small loop:
   a stretch that leaves a junction and comes back to it … is a turn
   at that junction, and goes", unless it serves a place with stops,
   in which case it becomes a short end). Whatever the intent, the
   far side of these two loops is drawn nowhere: the
   `loop-1-10-20-23-z16-dark.png` and `loop-8-z16-dark.png` before
   pictures show the drawn street passing the junction with no loop
   drawn (route 8's drawn line ends in a hook at the loop's mouth).
   The shape's loop points are then 55–124 m from the nearest drawn
   segment carrying their route, with the sheet numbers larger
   because the sheet's nearest segment for 1/10/20/23 runs E–W along
   lat ≈ 39.7404 rather than N–S.
2. **Sheet drawing displacement is systematic downtown**: the same
   4,181 points sit a median 0.0 m from their street but 4.0 m
   (sheet-3) / 1.5 m (sheet-4) from their sheet bus line, mean
   7.3 m / 4.0 m, sheet-3 p90 14.6 m. That is the sheet tidying
   pipeline (`scripts/lib/sheets.mjs:2871-2875` — noded/unringed/
   unlooped/unslivered/unparted `tidied`, then filleted/arced/evened/
   straightened/pruned/walled, with rail-ink push-off) moving lines
   by a pixel or two at zoom 14 (≈7 m/px), less at zoom 16, plus
   corner-cutting and end-trimming at junctions (the sheet-3
   30–39 m clusters above, where shape points lie just past drawn
   segment ends). At zoom 16 only the two loops and FreeRide's
   Civic Center corner exceed 20 m, so the z14 drawing is where the
   visible downtown offset lives.
3. Everything else is essentially exact: 36 of 42 routes are within
   1.3 m of their street at every downtown shape point, and no route
   is missing a carrying segment.

## Before pictures (phone 390)

Real built data served by `wrangler pages dev` on port 8788
(started and stopped by this job, by its own process-group PID only),
headless Chromium via Playwright (`devices['iPhone 14']` with
`browserName: 'chromium'`, viewport 390×664 CSS px, DPR 3 — the
existing QA pattern in `qa/checks/sheets-fixture.mjs` /
`qa/screen/inpage.mjs:14` `goTo`). Live relay off (as in the QA
page setup). Every capture's actual camera was read back from the
map and matches the requested zoom/centre; zero page errors in all
17 captures. `screenshots-manifest.json` records requested vs actual
camera, theme and timing per file. Originals also in
`qa/.scratch/issue516/` (git-ignored; copies committed here).

Dark at z12/z14/z16 for all four places, plus light at Union z14 and
Civic Center z14:

- `union-z12-dark.png`, `union-z14-dark.png`, `union-z16-dark.png`,
  `union-z14-light.png` — Union Station (−104.999, 39.753)
- `civic-z12-dark.png`, `civic-z14-dark.png`, `civic-z16-dark.png`,
  `civic-z14-light.png` — Civic Center (−104.986, 39.732)
- `auraria-z12-dark.png`, `auraria-z14-dark.png`, `auraria-z16-dark.png`
  — Auraria (−105.007, 39.744). Note: at z16 this exact centre is
  inside the Auraria campus (no bus street in frame; drawn streets
  only at the top-left corner) — that is the requested coordinate,
  kept as-is.
- `16broadway-z12-dark.png`, `16broadway-z14-dark.png`,
  `16broadway-z16-dark.png` — 16th & Broadway (−104.988, 39.747)

Extra evidence captures (dark z16, centres on the two worst loops):
`loop-1-10-20-23-z16-dark.png` (−105.0129, 39.7397) and
`loop-8-z16-dark.png` (−104.9864, 39.7697), plus
`auraria-z16-light.png`.

Inspected visually before committing: `union-z14-dark.png`,
`union-z14-light.png`, `civic-z14-dark.png`, `16broadway-z14-dark.png`,
`auraria-z14-dark.png`, `auraria-z16-dark.png`,
`loop-1-10-20-23-z16-dark.png`, `loop-8-z16-dark.png` — all show the
real downtown drawing at the requested centres/zooms, with the loop
geometry absent as described above.

## Files in this commit

- `qa/issue516-before/REPORT.md` (this file)
- `qa/issue516-before/*.png` (17 screenshots)
- `qa/issue516-before/screenshots-manifest.json`
- `qa/issue516-before/analysis.txt`, `analysis.json`, `clusters.txt`

Every route in the bbox exceeds 20 m on streets only at the two
closed loops and FreeRide's Civic Center corner; on sheet-3 the
same loops plus a set of junction/end clusters (≤39 m) and a
systematic ~4–15 m drawing offset. Nothing here changes the map —
this is the "before" evidence for the downtown-bus fix branch.
