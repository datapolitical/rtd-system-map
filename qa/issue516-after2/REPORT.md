# Issue #516 fix check — after2

Checkout: `jobs/679`, made from `796967711e5f2e6abb2ae0571ba43144773264e8`
(`mini/downtown-bus`, the #516 corner-cap commit). No `npm ci` was run.
Everything below is from a fresh `npm run build:data` and that data.

## Result in one line

The fix does **not** change the downtown bus geometry: sheet-3 forward
measurement and every named corner cluster are identical to
`qa/issue516-before/` and job 668, and the new #516 test **fails** (its
fixture draws no streets). The cap never binds: at z14 the map is on
512 px tiles, so 25 m is 6.81 px while `busTurn[3]` is 6 px.

## Data build

`npm run build:data` exit 0, "Wrote public/data in 503.9 s". Fresh RTD
data: `meta.json` built `2026-12-14T04:24:46.641Z`, web map
`941d6614b0cf4ece851cad9960e295e7`. Counts: routes 118, streets 4,567,
sheet-3 bus streets 2,924, sheet-4 bus streets 4,646 — the same counts
as job 668. Tracked build outputs (`public/index.html`, `public/og.png`,
`public/icons/*`) were restored to HEAD, so no build output is in this
branch.

## Tests

First full `npm test` after restoring the tracked outputs to HEAD:

- **1,560 tests, 1,558 pass, 2 fail, 0 skipped** (50.6 s)
- `test/pages.test.mjs:99` — front-page sketch equals `sketch()` of the
  fresh data. Expected when HEAD's `index.html` is restored over the
  fresh build; job 668 had the same failure and handled it the same way.

To isolate the code result from that restore, I regenerated the sketch
(`node scripts/sketch.mjs`) and re-ran the full suite, then restored
`index.html` to HEAD again:

- **1,560 tests, 1,559 pass, 1 fail, 0 skipped** (53.5 s)

The one failure is the new #516 test:

```
not ok 1299 - on sheet 3 a corner is rounded on the ground, not most of a
block: the curve stays off the corner by metres, not pixels (#516)
test/sheets.test.mjs:1279
error: 'the streets are drawn'
expected: true
actual:   0
```

It fails on `assert.ok(bus.length, 'the streets are drawn')`, so the
assertion message contains **no worst-px value**. Cause: the fixture
declares its streets with `zoom: 'far'`, but `drawSheet(data, near)` uses
`near` = sheet 3 with `streets: 'near'`; `busStreets` keeps only
features whose `zoom` equals the sheet's `streets`, so zero streets (and
zero bus features) are drawn. This is a fixture bug, not the cap.

`qa/issue516-after2/test-probe.txt` records a separate probe (script
kept out of git). Even with the fixture's street `zoom` changed to
`'near'` to match the sheet, the test's own `arms` omit the third
street `(100,0)->(100,100)`, so its measured worst is **100.01 px**, not
<1.8. Measured against only the two through streets, the drawn stray is
**0.66 px both with the 25 m cap and with it disabled** — i.e. the
fixture does not fail without the cap either, contrary to the commit
message.

## Why the cap is a no-op

`metresPerPixel(lat, zoom)` uses MapLibre's 512 px world:

- at z14, lat 39.75: **3.673 m/px**; a 6 px turn radius is **22.0 m**,
  not the ~44 m in the commit message (that uses a 256 px world);
- `busCornerMetres * perMetre` = 25 m / 3.673 = **6.81 px**;
- `busTurn[3]` = **6 px**, so `Math.min(6, 6.81)` = 6 both capped and
  uncapped.

A direct check confirms it on the real data: `busStreets` on
`public/data/streets.geojson` at sheet 3 gives **0 of 2,923 features
different** between `SIZES.busCornerMetres = 25` and unlimited; with the
cap set to 0, 1,425 features differ, so the fillet stage runs but the
25 m cap never reduces its 6 px radius.

## Downtown GTFS-vs-drawn measurement (same method as job 668)

Bbox lon −105.02…−104.96, lat 39.70…39.77; every vertex of
`routes.geojson` `mode=bus` features in the bbox keyed by
`properties.route`: **4,181 points, 42 routes**. Point-to-segment,
equirectangular at lat 39.735, R = 6,371,000 m. Outputs:
`analysis.txt`, `analysis.json`, `clusters.txt`.

| reference | median | mean | p90 | max | >20 m | job 668 / before |
|---|---|---|---|---|---|---|
| streets.geojson | 0.0 m | 1.1 m | 0.5 m | 85.2 m | 69 | identical |
| **sheet-3 (z14) bus+bus-pair** | **4.0 m** | **7.3 m** | **14.6 m** | **124.0 m** | **245** | **4.0 / 14.6 / 245** |
| sheet-3 bus only | 4.0 m | 7.3 m | 14.6 m | 124.0 m | 245 | identical |
| sheet-4 (z16) bus+bus-pair | 1.5 m | 4.0 m | 8.0 m | 121.6 m | 78 | identical |

Buckets are unchanged: streets ≤5 m 4104, 5–15 3, 15–30 11, 30–60 27,
60–120 36; sheet-3 ≤5 2344, 5–15 1432, 15–30 260, 30–60 88, 60–120 41,
>120 16; sheet-4 ≤5 3377, 5–15 724, 15–30 11, 30–60 17, 60–120 40,
>120 12.

### The named corner clusters: not improved, identical

| corner cluster | before / job 668 | after2 | verdict |
|---|---|---|---|
| 3L/83D/83L at Broadway & Speer Blvd (−104.98484, 39.72534) | 37.7 m | **37.7 m** | unchanged |
| 28/38 at Downing St & 29th Ave (−104.97371, 39.75871) | 38.9 m | **38.9 m** | unchanged |
| 0/0L/11/14 at I-25 & Broadway Station (−104.98980, 39.70132) | 37.9 m | **37.9 m** | unchanged |
| FreeRide NW of Union Station (−105.00300, 39.75502) | 57.8 m | **57.8 m** | unchanged |

Also unchanged: FF-group 38.6 m at I-25/W 38th Ave, route 28 37.5 m,
route 20 30.1 m, the 3L/83D/83L 34.4/34.1/32.8/30.8 m run down Speer
Blvd, and the two missing terminal loops (1/10/20/23 sheet-3 124.0 m,
route 8 58.5 m). The forward corner points are short/trimmed ends or
straightened diagonal streets, not fillet cuts, so the cap cannot move
them.

The extra reverse pass (drawn vertex → nearest GTFS segment) is in
`analysis.txt`, but its vertex set differs from job 668's (1,484 vs
4,372 on sheet-3), so I do not use it as a before/after comparison here.

## Screenshots

24 captures in this directory (`*.png`): phone 390×664 CSS px, DPR 3,
iPhone 14 profile with `browserName: 'chromium'`, software GL,
`?theme=dark|light`, Live off. Dark+light at z12/z14/z16 for Union
Station (−104.999, 39.753), Civic Center (−104.986, 39.732), Auraria
(−105.007, 39.744) and 16th & Broadway (−104.988, 39.747). Served by
`wrangler pages dev public --port 8788` started and stopped by this
job's own PID; port confirmed closed. Every camera read back exactly as
requested; `screenshots-manifest.json` has requested vs actual, theme,
viewport/DPR and per-shot page errors.

### Page errors

**13 `stationEntries is not defined` page errors across 8 of 24 shots**
(Union z14 both themes; Civic z14 both themes; 16th & Broadway z14 both
themes and z16 both themes). Job 668 saw 12 across 8 shots, so it is
**still present** at this HEAD. `public/js/sheets/main.js:1144` still
calls bare `stationEntries(...)`, while `stationEntries` is exported by
`public/js/sheets/key-slot.js:262` and not imported into `main.js`. It
does not affect the bus drawing; it is unchanged and outside this fix.

### Visual reading (8 new PNGs + 4 old same-named PNGs read)

Read in full: `union-z14-dark`, `union-z16-dark`, `civic-z14-dark`,
`civic-z16-dark`, `civic-z14-light`, `auraria-z14-dark`,
`16broadway-z14-dark`, `16broadway-z16-dark` from this run, plus the
same-named files from `qa/issue516-after/`.

- **Do corners turn as turns?** Yes, in every read picture the bus ink
  turns at the junction with a small rounded turn; no diagonal shortcut
  across a corner is visible. At z16 the lines sit straight on their
  streets (Broadway/Lincoln at Civic, W Colfax/16th at Auraria,
  California/19th/Broadway at 16th & Broadway, the downtown grid at
  Union). The long diagonal lines that remain (e.g. Speer Blvd, and the
  diagonal street by Welton/19th) follow diagonal ground streets or
  straightened stretches; they are not corner fillets.
- **Anything broken or square?** No. No missing caps, right-angle
  artifacts, doubled lines, stray loops or blank bands; the two known
  missing terminal loops and the FreeRide/end shortfalls are unchanged.
- **Does it look different from `qa/issue516-after/`?** No, at the zooms
  that resolve corners. Pixel comparison against the old same-named
  shots: civic z14/z16 dark and 16th & Broadway z14/z16 dark have
  **0 changed pixels**; Union z14/z16 dark are byte-identical. (Some
  PNG hashes differ from encoding only.) At z12 the pictures differ
  because fresh RTD data changed route lists/labels (e.g. Union z12 and
  16th & Broadway z12), not bus corner geometry; z12 is sub-visual for a
  6 px turn. Auraria z14 differs only in a 72-pixel label patch at the
  top-left.

## Files

- `qa/issue516-after2/REPORT.md` (this file)
- `qa/issue516-after2/analysis.txt`, `analysis.json`, `clusters.txt`
- `qa/issue516-after2/test-probe.txt`
- `qa/issue516-after2/*.png` (24 screenshots)
- `qa/issue516-after2/screenshots-manifest.json`

No code changes were made or committed; the temporary measurement,
screenshot and probe scripts stayed in `/tmp` / `qa/.scratch/`.
