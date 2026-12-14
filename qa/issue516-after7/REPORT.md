# Issue #516 tests + Downing check (after7)

Branch: `jobs/764` at pushed HEAD `7252513` ("test(#516): reconcile the two arced rail tests into one
bound contract (#516)"), checked out from `mini/downtown-bus`. No `npm ci` was run. No code changes
were made or committed by this job; the temporary instrumentation used for §3 was applied to
`scripts/lib/sheets.mjs`, captured its numbers, and was then restored byte-identical to HEAD
(md5 `da9f7dfbe941dfc036c4015fc3275138` before and after). The only new committed files are this
report, the logs, and the measurement files in this directory.

## 1) Build

`npm run build:data` exit 0, "Wrote public/data in 504.6 s" (`build-data.log`). Fresh data:
`meta.built 2026-12-14T08:08:32.978Z`; 118 routes, 4,567 streets, sheet-3 bus streets 2,924,
sheet-4 4,646 — same sources/counts as jobs 668/679/690/734/750. It rewrote the tracked
`public/index.html`, `public/og.png` and `public/icons/*.png`; all were restored to HEAD afterwards
(`git checkout HEAD -- public/index.html public/og.png public/icons/`, working tree clean apart
from this directory). All analysis below uses the fresh `public/data/` from that build.

## 2) Tests — full `npm test` (`test.log`)

```
# tests 1560
# pass 1559
# fail 1
# skipped 0
```

Every failure (1):

1. **Pages sketch noise (only failure)** — `not ok 815 - the front page shows the rail lines drawing
   in, drawn in the page itself, while the map loads` (`test/pages.test.mjs:99`), the sketch-timings
   strictEqual mismatch expected after restoring HEAD `index.html`.

### The two named turnaround tests (both confirmations requested)

- **PASSES**: `ok 1312 - a turnaround whose own path runs against rail is drawn as a sweep beside it
  within the bound, and keeps its path where rail is far` (`test/sheets.test.mjs:1508`). Also passes
  in isolated rerun (`test-named-turnaround.log`: 1/1 pass).
- **Does not exist (merged)**: no test named `keeps its own path when the only clear sweep` exists
  anywhere in the tree. `grep -rn "keeps its own path when the only clear sweep" test/ scripts/`
  returns nothing, and the string occurs 0 times in the full-suite log. The merged test at
  `test/sheets.test.mjs:1508` carries both halves: `along 3` keeps its path
  (`test/sheets.test.mjs:1519-1520`), `along 20` draws the beside-rail sweep within the bound
  (`test/sheets.test.mjs:1521-1526`).

### Pages sketch noise handling (per instruction, needed and done)

Regenerated the sketch (`node scripts/sketch.mjs`, `sketch.log`: "wrote the loading sketch into
public/index.html (13.6 KB)"), reran pages only: `node --test test/pages.test.mjs` → 13/13 pass,
0 fail (`test-pages-after-sketch.log`). Restored `public/index.html` to HEAD afterwards. So with
the sketch regenerated the full suite's only failure is gone (inferred from the pages-only rerun;
the full suite was not rerun, per instruction).

## 3) DIAGNOSE Downing/29th (28/38, GTFS point −104.97371, 39.75871, sheet-3 37.8 m)

Method: temporary instrumentation of `arced` (`scripts/lib/sheets.mjs:2316`) run once through the
real `drawSheet` pipeline for sheet-3 (zoom 14) on this build's data, then restored. Job 709's
description reproduces exactly; jobs 750/734 did not change it.

### The clear bound in pixels

At sheet-3 the call site passes both `clear` and `along` as
`SIZES.rail[3] + 1.5 * SIZES.gap[3] + SIZES.rail[3] / 2 + 3`
(`scripts/lib/sheets.mjs:143,144,3164`) = `5.6 + 1.5×2.0 + 5.6/2 + 3` = **14.4 px**
(14.3999… in floating point). At lat 39.75871, zoom 14, `metresPerPixel` = 3.67 m/px
(`scripts/lib/sheets.mjs:412`), so 14.4 px ≈ 52.9 m.

### Is the first-passage sweep within(clear-as-along) of the pre-arced path? Yes.

The one `arced` pair captured within 80 px of the GTFS point is the `28 38` street (cls `c30`),
chord A(−104.97431, 39.75903)→B(−104.974045, 39.759163), chord 7.37 px (27.1 m), reach
`h = 11.06` px, `far = 11.11` px, `pull = 0.511`. `h` was never tightened (the
`curve.some(p => away(p) < clear)` loop at `scripts/lib/sheets.mjs:2356` never fired: the street
stands 275.3 px from rail ink, so `ownRail = curveRail = 275.3 px` and the bound is
`own >= clear`, i.e. the rail-clearance fallback at `scripts/lib/sheets.mjs:2379` is never reached
for this street — which is why jobs 750/734 changed nothing here).

`within(x, y, most)` resamples `x` at 2 px and requires every point within `most` px of `y`
(`scripts/lib/sheets.mjs:2360`). Measured both ways against the 14.4 px bound:

| direction | max distance | in metres | vs 14.4 px |
|---|---|---|---|
| curve → pre-arced path | **3.63 px** | 13.3 m | passes, 10.77 px headroom |
| pre-arced path → curve | **5.27 px** | 19.4 m | passes, 9.13 px headroom |

### Why it still moves the GTFS point 37.8 m

`within()` is satisfied with room to spare, but the displacement is concentrated exactly where the
GTFS point sits. Distance from the GTFS point (−104.97371, 39.75871) to each drawn path:

| drawn path | distance (px) | distance (m) |
|---|---|---|
| pre-arced path (after rounding, before `arced`) | 4.70 px | **17.3 m** |
| first-passage sweep (`out[i]`, `scripts/lib/sheets.mjs:2362`) | 9.96 px | **36.6 m** |
| sweep after filleting (`scripts/lib/sheets.mjs:3164`) | 10.29 px | **37.8 m** |

The pre-arced path already stands 17.3 m from the GTFS point — the rounded/noded street is not on
the GTFS shape there. The specific pre-arced point the sweep leaves is **path[3]**
(−104.973796, 39.75885): the sweep's nearest point to it is 5.27 px (19.4 m) away, and the GTFS
point lies 4.70 px beyond path[3] on roughly the same side (GTFS − path[3] = [+2.01, +4.25] px;
path[3] → curve = [−2.74, −4.50] px). The errors add: 4.70 px (street already short of GTFS) +
5.27 px (sweep short of path[3]) ≈ the 9.96 px (36.6 m) to the sweep, to within projection
geometry. Filleting at radius `min(SIZES.busTurn[3], 12 m × perMetre) = 3.27 px`
(`scripts/lib/sheets.mjs:3164`) then carries it a further 0.34 px to 10.29 px = 37.8 m — the
sheet-3 measurement value.

So: **the sweep passes `within(clear-as-along)` comfortably (both ways ≤5.3 px vs a 14.4 px
bound), yet moves the GTFS point from 17.3 m to 37.8 m**, because `within()` bounds the sweep's
distance from the *street* (≤14.4 px ≈ 52.9 m), not from the GTFS shape — and here the street is
already 17.3 m short of the shape at path[3], the point of maximum sweep-vs-path separation, with
the two offsets roughly collinear. No code change is proposed beyond this evidence.

## 4) Downtown GTFS-vs-drawn measurement (job 668/679/690/734/750 method)

Bbox lon −105.02…−104.96, lat 39.70…39.77; every vertex of `routes.geojson` `mode=bus` features in
the bbox keyed by `properties.route`: **4,181 points, 42 routes** (same as jobs 668–750).
Point-to-segment, equirectangular at lat 39.735, R = 6,371,000 m. Outputs: `analysis.txt`,
`analysis.json`, `clusters.txt` in this directory. The recreated script first reproduced jobs
668–750's control numbers exactly (streets 69, sheet-4 78 >20 m), validating the method. Sheet
`routes` lists are comma-space separated (`'15, FreeRide'`); the script splits on commas/whitespace.

| reference | median | mean | p90 | max | >20 m | before (job 668) | job 750 (after6) |
|---|---|---|---|---|---|---|---|
| streets.geojson | 0.0 m | 1.1 m | 0.5 m | 85.2 m | 69 | 69 | 69 |
| **sheet-3 (z14) bus+pair** | **4.0 m** | **7.3 m** | **14.4 m** | **124.0 m** | **225** | **245** | **225** |
| sheet-3 bus only | 4.0 m | 7.3 m | 14.4 m | 124.0 m | 225 | 245 | 225 |
| sheet-4 (z16) bus+pair | 1.5 m | 4.0 m | 8.0 m | 121.6 m | 78 | 78 | 78 |

**Sheet-3 headline: 225 points >20 m — unchanged from job 750 (225), and still 20 better than
the original 245.** Reverse (drawn→GTFS, per carried vertex–route): sheet-3 median 2.2 m,
p90 10.1 m, max 44.2 m, >20 m 114/4,217; sheet-4 median 1.1 m, p90 6.3 m, max 27.0 m,
>20 m 10/7,126.

### Named clusters (sheet-3 bus+pair, max within 100 m of the named point, all routes)

| cluster | expected | after7 | Δ vs expected |
|---|---|---|---|
| Downing St & 29th Ave, 28/38 (−104.97371, 39.75871) | 37.8 m | **37.8 m** | 0.0 |
| FreeRide NW of Union Station (−105.00300, 39.75502) | 48.9 m | **48.9 m** | 0.0 |
| Broadway & Speer Blvd, 3L/83D/83L (−104.98484, 39.72534) | 37.7 m | **37.7 m** | 0.0 |
| I-25 & Broadway Station, 0/0L/11/14 (−104.98980, 39.70132) | 38.0 m | **38.0 m** | 0.0 |

Point counts within 100 m match after6 exactly (43 / 19 / 9 / 52). All four named clusters are
unchanged; the headline is unchanged. (Cluster max points: Downing 37.8 m at
(−104.97371, 39.75871) route 38; FreeRide 48.9 m at (−105.00290, 39.75506); Speer 37.7 m at
(−104.98484, 39.72534); 0/11 38.0 m at (−104.98980, 39.70132).)

## Files

- `qa/issue516-after7/REPORT.md` (this file)
- `qa/issue516-after7/analysis.txt`, `analysis.json`, `clusters.txt`
- `qa/issue516-after7/test.log`, `test-named-turnaround.log`, `test-pages-after-sketch.log`, `sketch.log`
- `qa/issue516-after7/build-data.log`, `measure.log`

No code changes were made or committed; the temporary measurement, diagnostic and instrumentation
scripts stayed in `qa/.scratch/issue516-diag/`. Tracked build outputs (`public/index.html`,
`public/og.png`, `public/icons/*`) are restored to HEAD.
