# Issue #516 — arced-bound v2 verify (after6)

Branch: `jobs/750` at pushed HEAD `29bf3cf` ("fix(sheets): put the arced bound in the along slot and
honour it in the rail fallback (#516)"), checked out from `mini/downtown-bus`. No `npm ci` was run.
No code changes were made or committed by this job; this report, the measurement files and the three
captures are the only new files (plus logs).

## Headline result

**The new test passes; the older test does not.** The HEAD fix bounds the rail-clearance fallback by
`min(clear, along)` (`scripts/lib/sheets.mjs:2379`) and passes `clear` as `along` at the call site
(`scripts/lib/sheets.mjs:3164`), so a beside-rail sweep that would stray beyond the bound is now
rejected and the turnaround keeps its own path. That is exactly what the new test asserts — and it is
why the older test's `clearOf >= 20` assertion now fails: with the fallback rejected, the drawn path
is its own path, whose nearest point stands 8.0 px from rail, not ≥20 px. The older test's
`off <= 20` assertion (`test/sheets.test.mjs:1520`) is not reached. On the drawn map the fix is
narrow: sheet-3 stays at 225 points >20 m (unchanged from jobs 690/734), but the FreeRide Union
cluster improves from 57.6 m to 48.9 m — the line now follows its own path more closely, though it
still does not reach its northern GTFS apex and its south-east leg still meets the rail fan at the
station bar (§4).

## 1) Build

`npm run build:data` exit 0, "Wrote public/data in 777.9 s" (`build-data.log`). Fresh data:
`meta.built 2026-12-14T07:35:43.532Z`, web map `941d6614…` (System Map v2026); 118 routes, 4,567
streets, sheet-3 bus streets 2,924, sheet-4 4,646 — same sources/counts as jobs 668/679/690/734.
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
2. **`not ok 1312 - a turnaround whose own path runs against rail is drawn as a sweep beside it, and
   keeps its path where rail is far`** (`test/sheets.test.mjs:1508,1519`) —
   `error: 'stands 8.0 px from rail'` (asserts `clearOf >= 20`).

### The two named turnaround tests (quoted; `test-named-turnaround.log`, isolated rerun)

- New test **passes**: `ok 2 - a turnaround beside rail keeps its own path when the only clear sweep
  would stray beyond the bound (#516)` (`test/sheets.test.mjs:1524`). Both tests make the identical
  call — `arced(pair(), rail, 20, 3)` (`test/sheets.test.mjs:1516` and `:1532`) — and assert
  `off <= 20` (older, `test/sheets.test.mjs:1520`) vs `off <= 3` (new, `test/sheets.test.mjs:1534`).
  With the fallback bounded by `min(clear, along) = 3`, the only clear sweep (18.1 px off the street)
  is rejected, the path is kept, `off` is ~0, and the new test's bound holds.
- Older test **does not pass**: `not ok 1 - a turnaround whose own path runs against rail is drawn as
  a sweep beside it, and keeps its path where rail is far` — `error: 'stands 8.0 px from rail'`. The
  kept own path passes 8 px from the rail line at x = −108 (its far side, `test/sheets.test.mjs:1511`),
  so the assertion `clearOf >= 20` at `:1519` fails before `off <= 20` at `:1520` is evaluated. The
  task note's expectation — "with along-honouring fallback it may keep its path, off~0 — fine" — is
  borne out for the `off` half; the `clearOf` half is incompatible with keeping the path. The two
  tests now assert opposite outcomes of the same call (sweep beside rail vs keep own path), so one
  of them must change: either the older test's `clearOf >= 20` / sweep expectation goes, or the
  fallback must still sweep when `along` is small. No fix was applied (verify-only job).

### Pages sketch noise handling (per instruction)

Regenerated the sketch (`node scripts/sketch.mjs`, `sketch.log`: "wrote the loading sketch into
public/index.html (13.6 KB)"), reran pages only: `node --test test/pages.test.mjs` →
13/13 pass, 0 fail (`test-pages-after-sketch.log`). Restored `public/index.html` to HEAD afterwards
(md5 `50281f83…`, matches HEAD). So with the sketch regenerated the only remaining failure in the
full suite is the older turnaround test above (inferred from the pages-only rerun; the full suite was
not rerun, per instruction).

## 3) Downtown GTFS-vs-drawn measurement (job 668/679/690/734 method)

Bbox lon −105.02…−104.96, lat 39.70…39.77; every vertex of `routes.geojson` `mode=bus` features in
the bbox keyed by `properties.route`: **4,181 points, 42 routes** (same as jobs 668–734).
Point-to-segment, equirectangular at lat 39.735, R = 6,371,000 m. Outputs: `analysis.txt`,
`analysis.json`, `clusters.txt` in this directory. The recreated script first reproduced jobs
668–734's control numbers exactly (streets 69, sheet-4 78 >20 m), validating the method. Sheet
`routes` lists are comma-space separated (`'15, FreeRide'`); the script splits on whitespace/commas.

| reference | median | mean | p90 | max | >20 m | before (job 668) | job 690/734 |
|---|---|---|---|---|---|---|---|
| streets.geojson | 0.0 m | 1.1 m | 0.5 m | 85.2 m | 69 | 69 | 69 |
| **sheet-3 (z14) bus+pair** | **4.0 m** | **7.3 m** | **14.4 m** | **124.0 m** | **225** | **245** | **225** |
| sheet-3 bus only | 4.0 m | 7.3 m | 14.4 m | 124.0 m | 225 | 245 | 225 |
| sheet-4 (z16) bus+pair | 1.5 m | 4.0 m | 8.0 m | 121.6 m | 78 | 78 | 78 |

**Sheet-3 headline: 225 points >20 m — unchanged from job 690/734 (225), and still 20 better than
the original 245.** Buckets (sheet-3): ≤5 m 2,356, 5–15 m 1,426, 15–30 m 254, 30–60 m 88, 60–120 m 41,
>120 m 16 (after5: 2,356 / 1,425 / 255 / 88 / 41 / 16 — one point moved from the 15–30 m bucket into
5–15 m; the >20 m total is unchanged).

### Named clusters (sheet-3 bus+pair, max within 100 m of the named point, all routes)

| cluster | before | job 690/734 (job 734 after5) | after6 | change vs before |
|---|---|---|---|---|
| Downing St & 29th Ave, 28/38 (−104.97371, 39.75871) | 37.8 m | 37.8 m | **37.8 m** | 0.0 |
| FreeRide NW of Union Station (−105.00300, 39.75502) | 57.6 m | 57.6 m | **48.9 m** | −8.7 |
| Broadway & Speer Blvd, 3L/83D/83L (−104.98484, 39.72534) | 37.7 m | 37.7 m | **37.7 m** | 0.0 |
| I-25 & Broadway Station, 0/0L/11/14 (−104.98980, 39.70132) | 38.0 m | 38.0 m | **38.0 m** | 0.0 |

Point counts within 100 m match after5 exactly (43 / 19 / 9 / 52). FreeRide is the only per-route
sheet-3 line that moved (mean 11.7 → 10.3 m, max 57.6 → 48.9 m; >20 m count still 7/43, with the
cluster's top points now 48.9 m at (−105.00290, 39.75506), 47.9 m at the named apex
(−105.00300, 39.75502), 31.9 m at (−105.00351, 39.75460)). The other large clusters are unchanged
(124.0 m terminal loops, route 8 58.5 m, FF-group 39.7 m, Speer run 37.4/34.4/34.0 m …). Reverse
(drawn→GTFS, per carried vertex–route): sheet-3 median 2.2 m, p90 10.2 m, max 44.2 m, >20 m
114/4,217; sheet-4 median 1.1 m, p90 6.3 m, max 27.0 m, >20 m 10/7,126.

## 4) Screenshots (phone 390×664, DPR 3, Chromium)

Captured with Playwright Chromium (`browserName: 'chromium'`, iPhone 14 profile, software GL) at
viewport 390×664 CSS px, `deviceScaleFactor: 3`, `?theme=dark|light`, from wrangler pages dev on
port 8788, stopped by PID after capture (port confirmed closed). Every camera read back exactly as
requested (`screenshots-manifest.json`). One page error on the light Union shot only, the
pre-existing `stationEntries is not defined` (unchanged, outside this fix); the dark Union and Civic
shots reported no page errors this run.

- `qa/issue516-after6/union-z14-dark.png` — `#14/39.753/-104.999`
- `qa/issue516-after6/union-z14-light.png` — `#14/39.753/-104.999`
- `qa/issue516-after6/civic-z14-dark.png` — `#14/39.732/-104.986`

### Reading Union z14 (dark and light both read)

**FreeRide now reaches nearer its apex, but still does not reach it.** In both themes the thin mauve
FreeRide line makes a larger inverted-U hook north-west of the Union Station hall than in after5:
the apex now stands just north-west of the hall's west end (by the `15, 19` label and the white bar
at the hall's west end), then the line runs south-east down the north-west side of the hall and ends
at the rail fan at the station bar (by the `A B G N C E W` discs). This matches the §3 improvement
(57.6 → 48.9 m at the GTFS apex): the kept own path carries the line closer to where the route runs.
It still does not turn at the northern GTFS apex (−105.00290, 39.75506; still 48.9 m away) — no
FreeRide ink reaches that far north-west in either capture. Pixel comparison against after5 is not
byte-clean (rendering noise: ~2.4–2.5k pixels differ by >10/255 in the Union shots), so the reading
rests on the captures and §3, not on the diff count.

**Line touching/overlapping rail ink:** FreeRide's south-east leg still ends right at the yellow rail
line where the fan meets the station bar — in both themes it appears to touch/meet that rail ink for
a few pixels at the bar. No other bus line in frame overlaps rail ink; the blue bus streets south of
the station stand clear of the fan. This touching is the same as after4/after5 (the leg ending at
the fan), not a new overlap.

## Files

- `qa/issue516-after6/REPORT.md` (this file)
- `qa/issue516-after6/analysis.txt`, `analysis.json`, `clusters.txt`
- `qa/issue516-after6/test.log`, `test-named-turnaround.log`, `test-pages-after-sketch.log`, `sketch.log`
- `qa/issue516-after6/build-data.log`, `dev-server.log`, `shots.log`, `screenshots-manifest.json`, `measure.log`
- `qa/issue516-after6/union-z14-dark.png`, `union-z14-light.png`, `civic-z14-dark.png`

No code changes were made or committed; the temporary measurement and screenshot scripts stayed in
`qa/.scratch/`. Tracked build outputs (`public/index.html`, `public/og.png`, `public/icons/*`) are
restored to HEAD.
