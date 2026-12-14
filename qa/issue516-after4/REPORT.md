# Issue #516 — diagnose + verify (after4)

Branch: `jobs/709` at pushed HEAD `ab5a7f4` ("test(#516): include the third arm in the corner test (#516)"),
checked out from `mini/downtown-bus`. No `npm ci` was run. No code changes were made or committed by this job;
this report and the two captures are the only new files.

Build: `npm run build:data` was run once (exit 0, "Wrote public/data in 592.1 s"). It rewrote the tracked
`public/index.html`, `public/og.png` and `public/icons/*.png`; all were restored to HEAD afterwards and their
md5s match HEAD (`50281f83…` index.html, `4aab5df7…` og.png, icons unchanged). All data analysis below uses
the fresh `public/data/` on disk from that build. The local dev server used for §3 was stopped by PID
(wrangler children 9245/9252 killed; port 8788 confirmed closed).

## 1) Tests

### `node --test test/sheets.test.mjs` — PASS, 125/125

```
# tests 125
# pass 125
# fail 0
```

Specifically the #516 corner test **passes**:

```
# Subtest: on sheet 3 a corner is rounded on the ground, not most of a block:
#          the curve stays off the corner by metres, not pixels (#516)
ok 74 - on sheet 3 a corner is rounded on the ground, not most of a block: …
  duration_ms: 2.325346
```

(test at `test/sheets.test.mjs:1279`; fixture uses a 6 px turn radius capped by `busCornerMetres`, 12 m —
`scripts/lib/sheets.mjs:219`, applied at `scripts/lib/sheets.mjs:3164`.)

### Full `npm test` — 1559 pass, 1 fail (the known sketch noise)

```
# tests 1560
# pass 1559
# fail 1
```

The only failure is the known-noise pages sketch test:

```
not ok 815 - the front page shows the rail lines drawing in, drawn in the page itself, while the map loads
  location: test/pages.test.mjs:99:1
  error: run node scripts/sketch.mjs   (huge SVG strictEqual mismatch in --t timings)
```

Confirming it is only stale sketch timings: after `node scripts/sketch.mjs`
("wrote the loading sketch into public/index.html (13.6 KB)"), `node --test test/pages.test.mjs` passes
13/13 including that test. `git diff` showed a 1-line change in `public/index.html`, which was then restored
to HEAD as instructed. So with the sketch regenerated the full suite is effectively 1560/1560; the single
failure above is the pre-existing sketch-timing drift, not a #516 regression. No other test failed.

## 2) Diagnosis of the four named sheet-3 clusters

Method: for each cluster, GTFS shape points were read from `public/data/routes.geojson`, carrying streets
from `public/data/streets.geojson`, and sheet features from `public/data/sheet-3.geojson` (sheet 3 =
`SHEETS[3]`, zoom 14, `streets: 'far'` — `scripts/lib/sheets.mjs:25`). Distances use
`metresPerPixel(lat 39.75, zoom 14) = 3.67 m/px` (`scripts/lib/sheets.mjs:412`), so the reported metres are
`px × 3.67`. The exported pipeline was then instrumented: a temporary copy of `scripts/lib/sheets.mjs`
(`scripts/lib/__diag516.mjs`, deleted after use — no committed code change) with probes at each stage of
`busStreets` (exported at `scripts/lib/sheets.mjs:2833`), run on the real fresh-build data via
`busStreets(streets, sheet3, walls, marks, lines, routes)`. Stage labels below: **S1** = edges after the
`zoom` filter (`scripts/lib/sheets.mjs:2843`: `(f.properties.zoom ?? sheet.streets) === sheet.streets`),
**S4** = after fold/keep, **S5** = after kept-street rounding (`rounded(path, cell)`,
`scripts/lib/sheets.mjs:3096`, `cell = mergeDistance(sheet, lat) = busMerge[3] = 7 px`,
`scripts/lib/sheets.mjs:259,402`), **S6** = `drawn` (incl.
`simplify(rounded(simplify(path, 2), 2), 0.3)`, `scripts/lib/sheets.mjs:3153`), **T1–T5** = `noded →
unringed → unslivered → unlooped → unjogged` inside `tidied` (`scripts/lib/sheets.mjs:3160`),
**R0–R9** = the final pipeline `walled → pruned → straightened → evened → arced → filleted → toStations →
onWalls → unstubbed → gathered` (`scripts/lib/sheets.mjs:3164`). `termini` (applied in `drawSheet`,
`scripts/lib/sheets.mjs:4805`) changes none of the four distances.

**Summary verdicts:** none of the four is (a) absent from streets. Speer is (c) displaced already in the
`far` streets centreline; Downing and FreeRide are (c) displaced by `arced`'s sweep replacement (with
rounding contributing first); 0/0L/11/14 is (b) shortened by `unringed`. In no cluster is the #516
corner cap (`filleted` radius `min(busTurn[3]=6, busCornerMetres×perMetre≈3.3 px)`) the cause, and
`simplifyLoops` (`scripts/lib/streets.mjs:246`) removed none of them.

### 2.1 Speer/Broadway — 3L/83D/83L, 37.7 m at (-104.98484, 39.72534) → (c), displaced in `far` streets

- **GTFS** (`routes.geojson`, 3L part 18, idx 83/88): `… (-104.98388,39.72432) → (-104.98484,39.72534) →
  (-104.98545,39.72595) → (-104.98584,39.7263) …` — a genuine corner vertex at the target.
- **Streets:** the `near` chain #3800 (22 pts, `zoom:'near'`) passes through the target exactly:
  `… (-104.98388,39.72432), (-104.98484,39.72534), (-104.98545,39.72595), …` — but `near` streets are
  ineligible on sheet 3 by the S1 filter. The sheet-3-eligible `far` twin #1478 (5 pts) is
  `[(-104.98426,39.72409), (-104.98525,39.72509), (-104.98545,39.72595), (-104.98584,39.7263),
  (-104.98617,39.72655)]` — the corner vertex is replaced by `(-104.98525,39.72509)`, **38.8 m** from the
  GTFS point. The other `far` chain #1461 (`oneway`, 9 pts, `…, (-104.9856,39.72557), (-104.98426,39.72409)`)
  misses by 38.9 m.
- **Sheet-3 nearest:** feature #442 (bus, `3L, 83D, 83L`, c15)
  `[[-104.985554,39.725506], [-104.985395,39.725351], [-104.984222,39.724111]]`; nearest segment
  `(-104.985395,39.725351) → (-104.984222,39.724111)`, **37.7 m** — reproduces the report exactly.
- **Mechanism:** `buildStreets` draws a divided road once down its middle out to MERGED_UNTIL as `far` and
  the two plain carriageways as `near` (`scripts/lib/streets.mjs:1024-1044`); `carriagewayCentres` moves
  carriageway nodes halfway (`scripts/lib/streets.mjs:160-186`) and merged pieces are simplified with
  `MERGED_SIMPLIFY = 8` m (`scripts/lib/streets.mjs:73`, applied `scripts/lib/streets.mjs:996`) instead of the
  1 m plain tolerance. Probe **S1** (already at the `busStreets` filter, before any sheets pass) measures
  38.8 m for #1478 — the displacement pre-exists in `streets.geojson`. Fold averaging moves it slightly
  (S4/S5 ≈ 38.7–39.7 m, `scripts/lib/sheets.mjs:3034-3059`), then R3 `straightened` settles it at 37.7 m.
  Not (a): both graphs carry the stretch. Not the corner cap: `filleted` is never what moves this corner
  (R5→R6 distance unchanged).

### 2.2 Downing/29th — 28/38, 37.8 m at (-104.97371, 39.75871) → (c), `arced` sweep (rounding first)

- **GTFS:** 28 and 38 both pass through `(-104.97371,39.75871)`, with neighbours `(-104.97386,39.7587)`,
  `(-104.97379,39.75869)`, `(-104.97368,39.75873)`, `(-104.97366,39.75881)` — a tight multi-point turn.
- **Streets:** #1168 (untagged, hence sheet-3-eligible, 7 pts)
  `[(-104.97431,39.75903), (-104.97386,39.7587), (-104.97379,39.75869), (-104.97368,39.75873),
  (-104.97366,39.75881), (-104.97367,39.75918), (-104.97371,39.75945)]` passes **0.9 m** from the target.
- **Sheet-3 nearest:** feature #1556 (bus, `28, 38`, c30), 10 pts from `(-104.97431,39.75903)` to
  `(-104.974045,39.759163)`; nearest segment `(-104.973991,39.758982) → (-104.973918,39.75901)`,
  **37.8 m**.
- **Mechanism (staged distances to the GTFS point):** S1 edges **0.9 m** → S4 kept **1.0 m** → S5
  `unrounded` 1.0 m but `path` (after `rounded(…, cell=7)`, `scripts/lib/sheets.mjs:3096`) **13.0 m** →
  S6 `drawn` **17.3 m** (the `simplify(rounded(simplify(path,2),2),0.3)` at `scripts/lib/sheets.mjs:3153`
  cuts the tight turn further; `rounded` is the 2-pass moving average, `scripts/lib/sheets.mjs:497-518`,
  `r = round(radius) = 7`) → R0 tidied 17.3 m → R3 `straightened` re-ends it at `(-104.974045,39.759163)`
  (still 17.3 m) → **R5 `arced` 36.6 m** → R6 `filleted` **37.8 m** (final). `arced`
  (`scripts/lib/sheets.mjs:2316`) found the pair sharing endpoints
  `A=[-104.97431,39.75903]`, `B=[-104.974045,39.759163]` — this street (9 pts pre-arced) vs the straight
  2-pt `28 38 43` partner — and replaced the longer one's interior with a cubic sweep between the same
  endpoints (conditions at `scripts/lib/sheets.mjs:2328-2345`; sweep/shrink loop `:2348-2365`). The apex
  the sweep bows away from is exactly the offending vertex. `pruned`/`unstubbed`/`termini` change nothing
  here (R2/R9 counts and distances identical).

### 2.3 — 0/0L/11/14, 38.0 m at (-104.98980, 39.70132) → (b), shortened by `unringed`

- **GTFS:** route 0 part 7 idx 2 `(-104.9898,39.70132)`, neighbours `(-104.98982,39.70133)` (2 m),
  `(-104.98972,39.7013)` (7 m), `(-104.98991,39.70187)` (62 m).
- **Streets:** #11 (untagged, 5 pts)
  `[(-104.98985,39.70147), (-104.98982,39.70133), (-104.98972,39.7013), (-104.989,39.70134),
  (-104.989,39.70152)]` passes **0.4 m** from the target.
- **Sheet-3 nearest:** feature #230 (bus, `0, 0L, 11, 14`, c10)
  `[[-104.989872,39.701783], [-104.989743,39.701698], [-104.989324,39.70149]]`; nearest segment
  `(-104.989743,39.701698) → (-104.989324,39.70149)`, **38.0 m**. The target lies in the piece that was
  gathered away: #230's east end `(-104.989324,39.70149)` and north end `(-104.989872,39.701783)` are the
  ring middle, not the GTFS corner.
- **Mechanism (staged):** S1 **0.4 m** → S5 `unrounded` 1.0 m → S5 `path` 7.3 m → S6 `drawn` 13.8 m →
  R0 tidied **37.8 m**, and within `tidied` the jump is T1 `noded` **13.8 m** → **T2 `unringed` 37.8 m**
  (T3–T5 and R3–R9 unchanged). `unringed` (`scripts/lib/sheets.mjs:1829`, called with
  `ring = min(busRing=32 px, 2×keepEnd)` at `scripts/lib/sheets.mjs:3158`) groups corners of small rings,
  replaces their endpoints with the group middle (`scripts/lib/sheets.mjs:1889-1917`), and drops pieces
  whose both ends are gathered (`scripts/lib/sheets.mjs:1914`). Here the several `0/0L/11/14` scraps
  around the corner form a sub-`ring` loop, so the through-piece carrying the GTFS corner is gathered to
  its middle. Rounding contributes only to 13.8 m beforehand.

### 2.4 FreeRide at Union — 57.6 m at (-105.00300, 39.75502) → (c), `arced` sweep (bridging/rounding first)

- **GTFS:** FreeRide part 1 idx 1 `(-105.003,39.75502)`, neighbours `(-105.0029027,39.7550589)` (9.4 m NE)
  and `(-105.00351,39.7546)` (64 m S) — the northern apex of the Union loop.
- **Streets:** #2513 (untagged, 6 pts)
  `[(-105.0029027,39.7550589), (-105.003,39.75502), (-105.00351,39.7546), (-105.00358,39.75452),
  (-105.00351,39.75409), (-105.00343,39.75388)]` contains the apex **exactly (0.0 m)**.
- **Sheet-3 nearest:** feature #15 (bus, `FreeRide`, c3)
  `[[-105.00244,39.754702], [-105.002672,39.754557], [-105.003167,39.754191], [-105.003312,39.754071],
  (-105.003383,39.753972)]`; nearest segment `(-105.00244,39.754702) → (-105.002672,39.754557)`,
  **57.7 m** (reported 57.6 m). Its partner #17 (`15, FreeRide`) is the straight 2-pt line between the
  same endpoints `(-105.00244,39.754702) → (-105.003383,39.753972)`.
- **Mechanism (staged):** S1 edges **0.0 m** (the `walkTo` bridging at `scripts/lib/sheets.mjs:2875-2892`
  has already joined #2513's end to #692's start) → S4 kept 0.0 m → S5 `unrounded` 0.2 m → S5 `path` 9.1 m
  (`rounded` cell 7, no `fixed` corner held) → S6 `drawn` 13.8 m (`byRoutes` split at the
  `FreeRide`/`FreeRide 15` set boundary, `scripts/lib/sheets.mjs:3109-3117`, plus the `:3153` simplify;
  pre-arced drawn path is the 9-pt bow through `(-105.003012,39.754893)`) → R0 tidied 13.8 m → **R5
  `arced` 57.1 m** → R6 `filleted` **57.7 m** (final). `arced` paired this street with the straight
  `15 FreeRide` 2-pt partner (same endpoints `A=[-105.00244,39.754702]`, `B=[-105.003429,39.75397]`) and
  replaced the bow with a sweep (`scripts/lib/sheets.mjs:2328-2365`, rail-clearance shrink `:2350-2355`;
  rail C/E/W and the Union bar sit 10–16 px from the apex, which is why the shrink/fallback branch at
  `:2368-2385` engages). The northern apex stretch is thus present in streets and still 13.8 m-close in
  `drawn`, but the sweep redraws the whole inter-endpoint course south of it.

## 3) Screenshots (phone 390×664, DPR 3, Chromium, dark, zoom 14)

Captured with Playwright Chromium (`browserName:'chromium'`, software GL) at viewport 390×664 CSS px,
`deviceScaleFactor: 3`, `colorScheme:'dark'`, from the local dev server on port 8788, then **read**:

- `qa/issue516-after4/civic-center-z14-dark.png` — `http://127.0.0.1:8788/#14/39.732/-104.986`
  (Civic Center, -104.986, 39.732). **The flagged Speer/Broadway corner
  (-104.98484, 39.72534) is not in frame** — it is ~0.9 km south of the frame centre and falls below the
  bottom edge. What is visible in the lower third is the Speer diagonal (labelled `3L, 83, 116X, CV, EV`)
  crossing the Broadway/Lincoln verticals (labelled `0, 0L, 3L, 6, 83D, 83L, 116X, CV, EV, PD`): it reads
  as a hard diagonal X across the verticals with no wide cut-across-the-junction bow at the visible
  crossings, but this capture cannot confirm or deny the specific flagged vertex, which is off-frame.
- `qa/issue516-after4/union-z14-dark.png` — `http://127.0.0.1:8788/#14/39.753/-104.999`
  (Union, -104.999, 39.753). FreeRide (thin mauve line) is drawn as a hook/loop hugging the north-west
  side of the Union Station hall, ending by the `15, 19` label; southward it dives under the rail fan
  (`A B G N C E W` discs) and its end is tucked out of sight against the station bar. The drawn FreeRide
  **does not reach the northern GTFS apex** (-105.003, 39.75502): instead of turning at that northern
  point it cuts inside the loop, consistent with the §2.4 sweep (the visible end stops short/west of
  where GTFS turns, inside the rail fan).

Recommendation (for mini/Chris to act on, not done here): the four offenders are three distinct
mechanisms — `far`-centreline construction in `streets.mjs` (Speer), `arced`'s endpoint-preserving sweep
replacement (Downing, FreeRide), and `unringed`'s ring-gathering (0/0L/11/14). The `busCornerMetres`
cap itself verified clean (§1), so no change to the corner cap is indicated by this evidence.
