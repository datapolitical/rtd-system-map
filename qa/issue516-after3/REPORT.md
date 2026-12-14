# Issue #516 fix v2 check — after3

Checkout: as-run branch `jobs/690`, made from `a140e2986f599f15162773e87658458fde546789`
(`mini/downtown-bus`, the 12 m corner-cap + test-fixture commit). No `npm ci` was run.
Everything below is from a fresh `npm run build:data` and that data.

## Result in one line

The 12 m cap now binds at sheet-3 scale, and the sheet-3 GTFS-vs-drawn measurement
improves slightly (`>20 m` 245 → 225, p90 14.6 → 14.4 m), but the named corner
clusters barely move and the new #516 test **still fails** — `worst = 100.01 px`.
The test's `zoom: 'near'` fixture fix works; its `arms` array still omits the
third (side) street, so the drawn side street is measured against only the two
through arms.

## Data build

`npm run build:data` exit 0, `Wrote public/data in 622.5 s`. Fresh RTD data:
`meta.json` built `2026-12-14T05:04:40.656Z`, web map
`941d6614b0cf4ece851cad9960e295e7` (`System Map v2026`). Counts: 118 routes,
4,567 streets, sheet-3 bus streets 2,924, sheet-4 bus streets 4,646 — same
sources/counts as job 668/679. Tracked build outputs (`public/index.html`,
`public/og.png`, `public/icons/*`) were restored to HEAD after the build, so no
build output is in this branch.

## Tests — full `npm test`

First full run after restoring the tracked outputs to HEAD:

- **1,560 tests, 1,558 pass, 2 fail, 0 skipped** (60.3 s)
- Failure 1: `test/pages.test.mjs:99` — **“the front page shows the rail lines
  drawing in, drawn in the page itself, while the map loads”**. Expected when
  HEAD's `index.html` is restored over the fresh build; job 668 handled the same.
- Failure 2: `test/sheets.test.mjs:1279` — **“on sheet 3 a corner is rounded on
  the ground, not most of a block: the curve stays off the corner by metres,
  not pixels (#516)”**.

To isolate the code result from the restored sketch, I regenerated the sketch
(`node scripts/sketch.mjs`) and re-ran the full suite, then restored
`index.html` to HEAD:

- **1,560 tests, 1,559 pass, 1 fail, 0 skipped** (58.7 s)
- The only remaining failure is the #516 test.

### The #516 test still fails

```
not ok 1299 - on sheet 3 a corner is rounded on the ground, not most of a block:
the curve stays off the corner by metres, not pixels (#516)
test/sheets.test.mjs:1279
error: 'drawn line strays 100.01 px off its streets at the corner
(uncapped 6 px radius it is over 2 px)'
```

So the answer to “does it pass?” is **no**, and the worst-px value is
**100.01 px**. Cause is the fixture, not the cap: the test measures against
`arms = [[[0,0],[100,0]], [[100,0],[140,-20]]]`, but the fixture also draws the
side street `(100,0)->(100,100)`. That side street's far end is ~100 px from
both arms.

A probe with the exact fixture (`qa/.scratch/probe516-3.mjs`, not committed):

| cap | against the test's 2 arms | against all 3 arms |
|---|---|---|
| 12 m (HEAD) | 100.01 px | **0.36 px** |
| 25 m | 100.01 px | 0.66 px |
| uncapped | 100.01 px | 0.66 px |

The 12 m cap now binds at zoom 14 (12 m / 3.673 m/px ≈ 3.3 px, below the 6 px
turn radius), reducing the fixture curve's stray from 0.66 px to 0.36 px.
Including the third street in `arms` would make the test pass (`0.36 < 1.2`);
the committed test still fails at `100.01 px`.

## Downtown GTFS-vs-drawn measurement (job 668/679 method)

Bbox lon −105.02…−104.96, lat 39.70…39.77; every vertex of `routes.geojson`
`mode=bus` features in the bbox keyed by `properties.route`: **4,181 points,
42 routes**. Point-to-segment, equirectangular at lat 39.735, R = 6,371,000 m.
Outputs: `analysis.txt`, `analysis.json`, `clusters.txt`.

| reference | median | mean | p90 | max | >20 m | job 668/679 before |
|---|---|---|---|---|---|---|
| streets.geojson | 0.0 m | 1.1 m | 0.5 m | 85.2 m | 69 | identical |
| **sheet-3 (z14) bus+bus-pair** | **4.0 m** | **7.3 m** | **14.4 m** | **124.0 m** | **225** | **4.0 / 14.6 / 245** |
| sheet-3 bus only | 4.0 m | 7.3 m | 14.4 m | 124.0 m | 225 | same as bus+pair |
| sheet-4 (z16) bus+bus-pair | 1.5 m | 4.0 m | 8.0 m | 121.6 m | 78 | identical |
| sheet-4 bus only | 1.5 m | 4.0 m | 8.0 m | 121.6 m | 78 | identical |

Sheet-3 buckets: ≤5 m 2,356, 5–15 m 1,425, 15–30 m 255, 30–60 m 88,
60–120 m 41, >120 m 16. The 124.0 m max and >120 m count are the known missing
terminal loops (1/10/20/23; route 8 is 58.5 m), not corner fillets.

### Named corner clusters (sheet-3 bus+pair, max within 100 m of the named point)

| corner cluster | before / job 668/679 | after3 | change |
|---|---|---|---|
| 3L/83D/83L at Broadway & Speer Blvd (−104.98484, 39.72534) | 37.7 m | **37.7 m** | 0.0 |
| 28/38 at Downing St & 29th Ave (−104.97371, 39.75871) | 38.9 m | **37.8 m** | −1.1 m |
| 0/0L/11/14 at I-25 & Broadway Station (−104.98980, 39.70132) | 37.9 m | **38.0 m** | +0.1 m |
| FreeRide NW of Union Station (−105.00300, 39.75502) | 57.8 m | **57.6 m** | −0.2 m |

The other large sheet-3 clusters are essentially unchanged: FF-group at I-25/W
38th Ave 38.6 → 39.7 m, route 28 at −104.97813,39.74948 37.5 → 37.2 m, the
3L/83D/83L Speer Blvd run 37.4/34.4/34.0/32.8/30.6 m, route 20 30.1 m. The named
corners are short/trimmed ends or straightened diagonal streets, not fillet
cuts, so the cap changes the fixture but cannot move them much.

## Screenshots

10 captures in this directory (`*.png`): phone 390×664 CSS px, DPR 3, iPhone 14
profile with `browserName: 'chromium'`, software GL, `?theme=dark|light`, Live
off. Dark+light at z14 for Union Station (−104.999, 39.753), Civic Center
(−104.986, 39.732), Auraria (−105.007, 39.744) and 16th & Broadway (−104.988,
39.747), plus z16 dark at Union and Civic. Served by
`wrangler pages dev public --port 8788`, started and stopped by this job's own
PID; port confirmed closed. Every camera read back exactly as requested;
`screenshots-manifest.json` has requested vs actual, theme, viewport/DPR and
per-shot page errors.

### Page errors — `stationEntries is not defined` persists

**6 page errors across 6 of 10 shots**: Union z14 dark+light, Civic z14
dark+light, 16th & Broadway z14 dark+light. None at Auraria z14, Union z16 or
Civic z16. Job 679 saw 13 across 8 shots and job 668 saw 12, so it is still
present.

Runtime stack: `ReferenceError: stationEntries is not defined` at
`public/js/sheets/main.js:1144` in `slotSourceEntries`, called from
`slotScores` at `main.js:1185` and `PR.placeKey` at `main.js:1265`. The function
is exported by `public/js/sheets/key-slot.js:262` but is not imported into
`main.js:1144`. It does not affect the bus drawing; it is unchanged and outside
this fix.

### Visual reading (8 PNGs read)

Read in full: `union-z14-dark`, `civic-z14-dark`, `auraria-z14-dark`,
`16broadway-z14-dark`, `union-z16-dark`, `civic-z16-dark`,
`auraria-z14-light`, `16broadway-z14-light`.

- **Do corners turn as turns?** Yes. At every read picture the bus ink turns at
  the junction with a small rounded turn; no diagonal shortcut across a corner
  is visible. At z16 the lines sit straight on their streets (Broadway/Lincoln
  at Civic; W Colfax/Osage at Auraria; California/19th/Broadway at 16th &
  Broadway; the downtown grid at Union). The long diagonals that remain (Speer
  Blvd, 16th Street/Park Ave West, the 3L/83D/83L run) follow diagonal ground
  streets or straightened stretches; they are not corner fillets.
- **Anything square or broken where rounding shrank?** No. No missing caps,
  right-angle artifacts, doubled lines, stray loops or blank bands. The known
  missing terminal loops and the FreeRide/end shortfalls are unchanged.
- **Against job 679 (`qa/issue516-after2`):** same-named z16 shots differ by
  only 56/89 pixels at max channel 1 (PNG encoding); z14 shots differ in
  8k–28k pixels (the smaller fillets plus fresh label placement), with no
  visible breakage.

## Files

- `qa/issue516-after3/REPORT.md` (this file)
- `qa/issue516-after3/analysis.txt`, `analysis.json`, `clusters.txt`
- `qa/issue516-after3/test.log`, `test-with-fresh-sketch.log`, `sketch.log`
- `qa/issue516-after3/build-data.log`, `dev-server.log`
- `qa/issue516-after3/*.png` (10 screenshots)
- `qa/issue516-after3/screenshots-manifest.json`

No code changes were made or committed; the temporary measurement, screenshot,
probe and diff scripts stayed in `qa/.scratch/`.
