# Issue #516 — arced-bound verify (after5)

Branch: `jobs/734` at pushed HEAD `6c5d4d9` ("fix(sheets): bound arced's rail-clearance sweep by where
the street runs (#516)"), checked out from `mini/downtown-bus`. No `npm ci` was run. No code changes
were made or committed by this job; this report, the measurement files and the three captures are the
only new files (plus logs).

## Headline result

**The new test does NOT pass, and the drawn map is unchanged.** The `arced` call-site change at HEAD
appended a fifth argument, but `arced` (`scripts/lib/sheets.mjs:2316`) takes only four parameters
`(streets, away, clear = 0, along = Infinity)`, so the appended bound is ignored in JavaScript,
`along` remains `SIZES.rail[sheet.id]` (5.6 px on sheet 3), and the rail-clearance fallback still
bounds a sweep by `within(..., clear)` (`scripts/lib/sheets.mjs:2379`, clear = 14.4 px on sheet 3 at
the call site, 20 px in the tests). Consequently sheet-3 measurement and the Union/Civic drawings are
identical to job 690 / after4. Details below; no fix was applied (job was verify-only).

## 1) Build

`npm run build:data` exit 0, "Wrote public/data in 790.9 s" (`build-data.log`). Fresh data:
`meta.built 2026-12-14T07:07:42.961Z`, web map `941d6614…` (System Map v2026); 118 routes, 4,567
streets, sheet-3 bus streets 2,924, sheet-4 4,646 — same sources/counts as jobs 668/679/690.
It rewrote the tracked `public/index.html`, `public/og.png` and `public/icons/*.png`; all were
restored to HEAD afterwards and their md5s match HEAD (`50281f83…` index.html, `4aab5df7…` og.png).
All analysis below uses the fresh `public/data/` from that build.

## 2) Tests — full `npm test` (`test.log`)

```
# tests 1561
# pass 1559
# fail 2
# skipped 0
```

Every failure (2):

1. **Known noise** — `not ok 815 - the front page shows the rail lines drawing in, drawn in the page
   itself, while the map loads` (`test/pages.test.mjs:99`), the sketch-timings strictEqual mismatch
   expected after restoring HEAD `index.html`.
2. **`not ok 1313 - a turnaround beside rail keeps its own path when the only clear sweep would stray
   beyond the bound (#516)`** (`test/sheets.test.mjs:1524`) —
   `error: 'drawn within 18.1 px of where it runs, not swept 18.1 px away'` (asserts `off <= 3`).

### The two named turnaround tests (`test-named-turnaround.log`, isolated rerun)

- Older test **passes**: `ok 1312 - a turnaround whose own path runs against rail is drawn as a sweep
  beside it, and keeps its path where rail is far` (`test/sheets.test.mjs:1508`).
- New test **fails**: `not ok … a turnaround beside rail keeps its own path when the only clear sweep
  would stray beyond the bound (#516)` (`test/sheets.test.mjs:1524`), off = **18.1 px** > 3 px bound.

These two tests make the identical call — `arced(pair(), rail, 20, 3)` (`test/sheets.test.mjs:1516`
and `:1532`) — and assert `off <= 20` (passes at 18.1) vs `off <= 3` (fails at 18.1). 18.1 px is the
rail-clearance fallback sweep (`scripts/lib/sheets.mjs:2372-2380`), bounded by `clear` (20), not by
`along` (3); nothing in the HEAD commit changes that fallback. The call site
(`scripts/lib/sheets.mjs:3164`) now passes five arguments to `arced` — `(…, railOff, clearExpr,
SIZES.rail, clearExpr)` — while the signature has four, so the appended bound is inert.

### Pages sketch noise handling (per instruction)

Regenerated the sketch (`node scripts/sketch.mjs`, `sketch.log`: "wrote the loading sketch into
public/index.html (13.6 KB)"), reran pages only: `node --test test/pages.test.mjs` →
13/13 pass, 0 fail (`test-pages-after-sketch.log`). Restored `public/index.html` to HEAD afterwards
(md5 `50281f83…`, matches HEAD). So with the sketch regenerated the only remaining failure in the
full suite is the new #516 test above (inferred from the pages-only rerun; the full suite was not
rerun, per instruction).

## 3) Downtown GTFS-vs-drawn measurement (job 668/679/690 method)

Bbox lon −105.02…−104.96, lat 39.70…39.77; every vertex of `routes.geojson` `mode=bus` features in
the bbox keyed by `properties.route`: **4,181 points, 42 routes** (same as jobs 668–690).
Point-to-segment, equirectangular at lat 39.735, R = 6,371,000 m. Outputs: `analysis.txt`,
`analysis.json`, `clusters.txt` in this directory. The recreated script first reproduced jobs
668–690's control numbers exactly (streets 69, sheet-4 78 >20 m), validating the method.

| reference | median | mean | p90 | max | >20 m | before (job 668) | job 690 (after3) |
|---|---|---|---|---|---|---|---|
| streets.geojson | 0.0 m | 1.1 m | 0.5 m | 85.2 m | 69 | 69 | 69 |
| **sheet-3 (z14) bus+pair** | **4.0 m** | **7.3 m** | **14.4 m** | **124.0 m** | **225** | **245** | **225** |
| sheet-3 bus only | 4.0 m | 7.3 m | 14.4 m | 124.0 m | 225 | 245 | 225 |
| sheet-4 (z16) bus+pair | 1.5 m | 4.0 m | 8.0 m | 121.6 m | 78 | 78 | 78 |

**Sheet-3 headline: 225 points >20 m — unchanged from job 690 (225), and still 20 better than the
original 245.** Buckets (sheet-3): ≤5 m 2,356, 5–15 m 1,425, 15–30 m 255, 30–60 m 88, 60–120 m 41,
>120 m 16 (identical to after3).

### Named clusters (sheet-3 bus+pair, max within 100 m of the named point, all routes)

| cluster | before | job 690/after3 | after5 | change vs before |
|---|---|---|---|---|
| Downing St & 29th Ave, 28/38 (−104.97371, 39.75871) | 37.8 m | 37.8 m | **37.8 m** | 0.0 |
| FreeRide NW of Union Station (−105.00300, 39.75502) | 57.6 m | 57.6 m | **57.6 m** | 0.0 |
| Broadway & Speer Blvd, 3L/83D/83L (−104.98484, 39.72534) | 37.7 m | 37.7 m | **37.7 m** | 0.0 |
| I-25 & Broadway Station, 0/0L/11/14 (−104.98980, 39.70132) | 38.0 m | 38.0 m | **38.0 m** | 0.0 |

Point counts within 100 m match after3 exactly (43 / 19 / 9 / 52). The other large clusters are
likewise unchanged (124.0 m terminal loops, route 8 58.5 m, FF-group 39.7 m, Speer run
37.4/34.4/34.0 m …). Reverse (drawn→GTFS, per carried vertex–route): sheet-3 median 2.2 m, p90
10.1 m, max 44.2 m, >20 m 112/4,218; sheet-4 median 1.1 m, p90 6.3 m, max 27.0 m, >20 m 10/7,126.

## 4) Screenshots (phone 390×664, DPR 3, Chromium)

Captured with Playwright Chromium (`browserName: 'chromium'`, iPhone 14 profile, software GL) at
viewport 390×664 CSS px, `deviceScaleFactor: 3`, `?theme=dark|light`, from wrangler pages dev on
port 8788, stopped by PID after capture (port confirmed closed). Every camera read back exactly as
requested (`screenshots-manifest.json`). One page error on each shot, the pre-existing
`stationEntries is not defined` (unchanged, outside this fix).

- `qa/issue516-after5/union-z14-dark.png` — `#14/39.753/-104.999`
- `qa/issue516-after5/union-z14-light.png` — `#14/39.753/-104.999`
- `qa/issue516-after5/civic-z14-dark.png` — `#14/39.732/-104.986` (byte-identical to after4's Civic shot)

### Reading Union z14 (dark and light both read)

**No — FreeRide does not reach its GTFS apex, and does not follow the loop.** In both themes the
thin mauve FreeRide line makes the same small inverted-U hook north-west of the Union Station hall
(apex by the white bar at the hall's west end, labelled `15, 19`), then runs south-east down the
north-west side of the hall and ends tucked against the rail fan at the station bar (by the
`A B G N C E W` discs), cutting inside the loop exactly as in after4. It does not turn at the
northern GTFS apex (−105.003, 39.75502; still 57.6 m away, §3). The Union dark capture differs from
after4's by only 2,347 pixels at max channel difference 1 (PNG/labelling noise), confirming the
drawing is unchanged.

**Line touching/overlapping rail ink:** FreeRide's south-east leg ends right at the yellow rail
line where the fan meets the station bar — it appears to touch/meet that rail ink for a few pixels.
No other bus line in frame overlaps rail ink; the blue bus streets south of the station stand clear
of the fan. This touching is the same as after4 (the leg ending at the fan), not a new overlap.

## Files

- `qa/issue516-after5/REPORT.md` (this file)
- `qa/issue516-after5/analysis.txt`, `analysis.json`, `clusters.txt`
- `qa/issue516-after5/test.log`, `test-named-turnaround.log`, `test-pages-after-sketch.log`, `sketch.log`
- `qa/issue516-after5/build-data.log`, `dev-server.log`, `shots.log`, `screenshots-manifest.json`
- `qa/issue516-after5/union-z14-dark.png`, `union-z14-light.png`, `civic-z14-dark.png`

No code changes were made or committed; the temporary measurement and screenshot scripts stayed in
`qa/.scratch/`. Tracked build outputs (`public/index.html`, `public/og.png`, `public/icons/*`) are
restored to HEAD.
