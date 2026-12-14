# PR #629 Codex-fix verify (after8)

Branch: `jobs/850` at pushed HEAD `dd3cd6b` ("fix(sheets): register unslivered split pieces at their
actual endpoints, unique split IDs (#629 review)"), checked out from `mini/downtown-bus`. No `npm ci`
was run. No code changes were made; the only new files are in this directory. Tracked build outputs
(`public/index.html`, `public/og.png`, `public/icons/*`) were restored to HEAD after the build.

**Verdict: NOT clean. 1 of 1659 tests fails — the #629-review unslivered test added by the previous
commit `c3e5033`. Of the confirmations requested: #451 passes; the #629-review slice test FAILS; #516
corner passes; arced-bound (merged turnaround) passes; #568 passes. The sheet-3 headline is unchanged
at 225.**

## 1) Build

On-hand `public/data` was stale vs HEAD: `meta.code`/`sheets.code` in the copied mini build
(`3a1f5e5…` / `f385a64…`, built 2026-12-12) did not match HEAD fingerprints
(`503ed1c…` / `93d0a8f…`), because both review commits changed `scripts/lib/sheets.mjs`. Ran
`npm run build:data` → exit 0 (`build-data.log`). Fresh: `meta.built 2026-12-14T10:25:21.582Z`,
`meta.code 503ed1c…`, `sheets.code 93d0a8f…` (both now match HEAD), webmap `941d6614…` (System Map
v2026), GTFS sha `f10f761…` — same sources as after7. It rewrote tracked `public/index.html`,
`public/og.png`, `public/icons/*`; all restored to HEAD afterwards (tree clean apart from this
directory). Measurement and tests below use this fresh build.

## 2) Tests — full `npm test` (`test.log`)

```
# tests 1659
# pass 1658
# fail 1
# skipped 0
```

Every failure (1):

1. **`not ok 1448 - unslivered slices every split piece from the original street, so later pieces
   survive (#629 review)`** (`test/sheets.test.mjs:2402`, asserted at `:2420`):
   `error: 'first covered stretch carried: TRUNK@20-180'`. The middle Broadway piece
   (`TRUNK@20-180`, routes `TRUNK` only) is drawn whole and unsplit: SIDE is carried **nowhere** on
   it, rather than over the two covered stretches (y 20–80 and y 120–180). Confirmed in isolated
   rerun (`test-named-unslivered629.log`: 1 test, 0 pass, 1 fail, same error).

### Requested confirmations

| test | file:line | result |
|---|---|---|
| `unslivered carries a dropped side route only over the stretch it ran beside the kept street (#451)` | `test/sheets.test.mjs:2377` | **PASS** (`ok 1447`) |
| `unslivered slices every split piece from the original street, so later pieces survive (#629 review)` | `test/sheets.test.mjs:2402` | **FAIL** (`not ok 1448`) |
| `on sheet 3 a corner is rounded on the ground, not most of a block: the curve stays off the corner by metres, not pixels (#516)` | `test/sheets.test.mjs:1299` | **PASS** (`ok 1394`) |
| `a turnaround whose own path runs against rail is drawn as a sweep beside it within the bound, and keeps its path where rail is far` (merged arced-bound contract; both halves: `along 3` keeps path, `along 20` sweeps within bound) | `test/sheets.test.mjs:1528` | **PASS** (`ok 1407`) |
| `a hall that is a real room on the ground is marked from the zoom-12 drawing, though it is under hallWide px wide there (#568)` | `test/sheets.test.mjs:515` | **PASS** (`ok 1353`) |

### Failure characterization (read-only; no code changed)

The fixture's middle piece is a single 160 px street `[[0,20],[0,180]]` (route `TRUNK`) beside two
separated SIDE stretches. In the split branch (`scripts/lib/sheets.mjs:2187`), `along` collects the
along-distances of dropped-side points within `slim+snap` of it, `runs` merges covered intervals
within `reachPx`, and `cuts` splits the street at run boundaries. At `scripts/lib/sheets.mjs:2210`,
if a single run spans the whole street (`lo <= 1 && hi >= total - 1`), the street takes all routes
whole and continues. If instead it reaches the split, pieces are built at
`scripts/lib/sheets.mjs:2214` and sliced from `orig` (`:2223`). The observed output (`TRUNK@20-180`
whole, no SIDE) is consistent with **either** the whole-street branch at `:2210` taking the unsplit
path with routes `[TRUNK]` only (i.e. `dropped`/`routes` empty for that piece — `continue` at
`:2190`), **or** all pieces being discarded before output. Which branch fires, and whether
`c3e5033`'s snapshot alone passes this test (it was added in that commit, whose message claims it
"fails without the snapshot") vs `dd3cd6b`'s registration changes (`scripts/lib/sheets.mjs:2229`)
regressing it, was **not** bisected in this verify-only job — no code was reverted or instrumented.
This needs a fix commit: the #629 review commits as pushed do not satisfy the test the first of
them added.

### Pages noise

None this run. The pages sketch test **passed in the full suite** (`ok 865 - the front page shows
the rail lines drawing in…`), because `test.log` was taken immediately after the fresh
`build:data` had regenerated the sketch into `public/index.html`. No regen+rerun of pages was
needed. (If `public/index.html` is restored to HEAD and the suite rerun, the known sketch-timings
mismatch of after6/after7 is expected to return; it is data-build noise, not a code fault.)

## 3) Sheet-3 headline measurement (job668 method)

Bbox lon −105.02…−104.96, lat 39.70…39.77; every vertex of `routes.geojson` `mode=bus` features in
the bbox keyed by `properties.route`: **4,181 points, 42 routes** (same as jobs 668–after7).
Point-to-segment, equirectangular at lat 39.735, R = 6,371,000 m. Outputs: `analysis.txt`,
`analysis.json`, `clusters.txt` (= same content), `measure.log` in this directory. The recreated
script first reproduced the control numbers exactly (streets 69, sheet-4 78 >20 m), validating the
method; forward values match after7 to the printed tenth and to full precision in `analysis.json`.

| reference | median | mean | p90 | max | >20 m | before (job 668) | after7 |
|---|---|---|---|---|---|---|---|
| streets.geojson | 0.0 m | 1.1 m | 0.0 m | 85.2 m | 69 | 69 | 69 |
| **sheet-3 (z14) bus+pair** | **4.0 m** | **7.3 m** | **14.4 m** | **124.0 m** | **225** | **245** | **225** |
| sheet-3 bus only | 4.0 m | 7.3 m | 14.4 m | 124.0 m | 225 | 245 | 225 |
| sheet-4 (z16) bus+pair | 1.5 m | 4.0 m | 8.0 m | 121.6 m | 78 | 78 | 78 |

**Sheet-3 headline: median 4.0 m, p90 14.4 m, 225 points >20 m — unchanged from after7 (225), still
20 better than the original 245.** Full precision (sheet-3): median 4.018 m, mean 7.287 m,
p90 14.434 m, max 123.981 m. Named clusters (sheet-3, max within 100 m) also unchanged from after7:
Downing/29th 37.8 m (route 38 @ −104.97371, 39.75871, n=43), FreeRide NW of Union 48.9 m
(n=19), Broadway & Speer 37.7 m (n=9), I-25 & Broadway 38.0 m (n=52).

Reverse (drawn→GTFS) differs in counting universe from after7 (per-vertex after de-duplication by
(route, x, y) over the whole sheet vs its per-carried-vertex count), so its totals are not
comparable; forward headline above is the job-668 comparison and matches exactly.

Note: the fix under verify touches `unslivered` splitting, which can change drawn streets; on this
data/build the net sheet-3 >20 m count did not move (225). That does not rescue the failing unit
test above — drawn output on the full data is not evidence the split logic is correct.

## Files

- `qa/issue516-after8/REPORT.md` (this file)
- `qa/issue516-after8/analysis.txt`, `analysis.json`, `clusters.txt`, `measure.log`
- `qa/issue516-after8/test.log`, `test-named-unslivered629.log`
- `qa/issue516-after8/build-data.log`

No code changes were made or committed; the temporary measurement script stayed in
`qa/.scratch/issue516-after8/`. Tracked build outputs (`public/index.html`, `public/og.png`,
`public/icons/*`) are restored to HEAD.
