# Issue #193 — rail collinear compaction: real-data size + pixel proof (job 163)

Worktree: `/Users/myagent/mac-jobs.noindex/163/wt`, branch `mac/shrink-sheet4-rail-proof`.
Scheduler base: `b290d7c7d7421a93d896cf48e6fdc3055eec5221`. Actual checked-out candidate: `608d909fa1e72287c336c2767ba38d726d540461`
(PR381 `mini/shrink-sheet4`, fetched read-only, verified present, fast-forwarded with `git merge --ff-only` from b290d7c7;
production geometry algorithm identical to b290d7c7 — the follow-up is comments/tests only).
Comparison baseline (current main): `3c845afdcefa5f87885d94977cb3809dd53d079f`.
Servers: `PORT=8792 LIVE_PORT=8793` (both exported in the job environment), `npm run dev`. Live OFF in all captures.
No deploy, no push, no GitHub posting. This is **not** the final visual gate (later enginecodex pass).

## Verdict (measured, honest)

- **Geometry-lossless, but NOT pixel-identical.** Exhaustive decode of all 15,160 tile files passes a new independent
  rail rule (below): 0 errors. But 88/160 before/after screenshots differ. Every differing pixel inspected is
  anti-aliasing/triangulation speckle **on the straight rail lines themselves** (dotted 1px traces along the rail
  pack edges, casing and offset lines). Maximum channel difference: **194** (Union z15 light desktop). Magnitudes: of 145,477 differing pixels, 117,473 (80.8%) differ by ≤8 per
  channel, 24,726 (17.0%) by 9–32, only 474 (0.33%) by >64 and 8 by >128. Max >64 pixels in any single image: 48.
  A moved/hidden label would produce hundreds of high-contrast glyph pixels in one text shape; none exists.
  I read the before/after/diff PNGs myself (Union NE curve, Union SW pack, z8.75 Lincoln/RidgeGate pack, z15.5 pack,
  pick-railA and raillong-se full frames, both themes, phone+desktop): labels, station badges and line positions are
  unchanged by eye; the only diff is the speckle on the lines. **This is reported as a finding, not silently approved:**
  the final gate must decide whether speckle-only AA differences on long straight rail segments are acceptable.
- **Renderer determinism control:** re-capturing 6 differing candidate views gives 6/6 pixel-identical repeats
  (`data/pixel-diff-after-after2.json`), so the speckle is caused by the candidate tiles (line triangulation with
  fewer vertices), not renderer nondeterminism.
- **Payoff: decoded yes, wire no.** 564,944 rail vertices removed (565,016 total incl. duplicate trims).
  Drawing-tile raw bytes: 20,284,691 → 19,160,823 (**−1,123,868, −5.54%**); sheet-4 alone −537,020 (−8.3%).
  But per-file gzip sum rises 10,101,176 → 10,152,901 (**+51,725**) and per-file brotli rises 9,097,657 → 9,185,330
  (**+87,673**). Cold browser views confirm on the actual wire (local wrangler gzip): encodedBodySize **up**
  +98…+2,034 bytes/view, decodedBodySize **down** −8,943…−27,242 bytes/view. The repeated-delta runs along straight
  rail compress almost free in the baseline; removing them shrinks what the phone parses/decompresses but slightly
  increases gzip/brotli wire bytes (verified three ways: node zlib, python zlib, wrangler gzip — same direction).
  So the honest claim is a **parse-size/CPU win, not a bandwidth win**. Do not sell it as a download-size fix.

## Inputs and build (fresh, frozen)

- `npm ci` — exit 0 (`Mac job 163 logs/npm-ci.log`). `npm run build:data` — exit 0, 8m38s (`Mac job 163 logs/build-data.log`), at candidate 608d909f.
  Meta built `2026-12-10T23:23:08.491Z`; GTFS sha256 `bad63717cd9343504e464b37ba032302a4dc7f8c06244941686a1441f98b65d1`,
  version `Sep26-37419-23-24-20261203-104401` (same RTD vintage as job 147). All 547 `public/data` files hashed in
  `data/fresh-candidate-data-sha256.json` and re-verified unchanged at the end (0 mismatches).
- Baseline tiles were cut with `3c845afd:scripts/tiles.mjs` on the **same** fresh data and page assets (only
  `scripts/tiles.mjs` swapped); candidate tiles then regenerated from `608d909f:scripts/tiles.mjs`. Tile canary
  (`sheet-4/15/6827/12433.pbf`) verified through the dev server in both phases. Raw GeoJSON is byte-identical in both
  phases (per-file measure equal; 16 sheet files, 31,847,380 raw bytes).
- Job 147 scripts (`184983088cda7c6ba5c9af96e3d570095b809a07:qa/evidence/issue193/scripts/`) were the starting material
  (present in shared git objects, extracted to scratch); adapted copies are in `scripts/` here. The old
  distinct-sequence audit rule was replaced by an independent rail rule (below). A determinism re-capture script
  (`capture-one.mjs` + `analyze-diff.mjs`) was added.

## Tile audit (independent of the production algorithm)

`scripts/audit-tiles.mjs qa/.scratch/.../baseline-tiles-fresh public/tiles` — exhaustive decode of all 15,160 files
(7,427 drawing + 7,733 ground):

- Feature count/order/id/type/properties identical everywhere; ground tiles byte-identical; no files only on one side.
- Changed files: 795/15,160. Removed vertices: **565,016** (rail 564,944; bus 20; bus-pair 0; route-line 52).
  Sheet-4 rail removed 270,060 = 269,980 exactly-collinear interiors (matches job 147's diagnosis) + 80 duplicate trims.
  Candidate tiles contain **zero** remaining collinear rail interior points in every directory (measure JSONs).
- **Rail rule (new, does not mirror the production stack-pop):** candidate line must be a subsequence of the baseline
  line (exact point equality, in order) preserving first/last endpoints and part count; every omitted baseline point
  must lie **exactly** on its replacement integer segment (cross product == 0, no epsilon), with its projection
  between the segment endpoints (dot in [0, |seg|²]) in nondecreasing order — so bends, reversals, overshoots and
  closed-path closures cannot be skipped. **0 errors.**
- Non-rail strokes (bus/bus-pair/route-line): only consecutive-duplicate removal, exactly as before. All other
  types/kinds byte-identical geometry. Collapsed lines unchanged.

## Sizes (all 8 sheet + 8 route-tile directories; raw decoded, per-file gzip/brotli sums)

| dir | raw before | raw after | Δraw | gzip before | gzip after | Δgzip | brotli before | brotli after | Δbrotli |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| sheet-0 | 1,204,765 | 1,193,253 | −11,512 | 472,466 | 471,161 | −1,305 | 391,551 | 391,239 | −312 |
| sheet-1 | 385,732 | 372,806 | −12,926 | 166,468 | 167,221 | +753 | 145,828 | 147,085 | +1,257 |
| sheet-1.5 | 522,799 | 504,219 | −18,580 | 228,867 | 230,348 | +1,481 | 202,505 | 204,990 | +2,485 |
| sheet-2 | 679,096 | 645,041 | −34,055 | 305,582 | 307,377 | +1,795 | 275,152 | 279,401 | +4,249 |
| sheet-2.5 | 972,368 | 898,353 | −74,015 | 442,102 | 447,194 | +5,092 | 401,647 | 410,001 | +8,354 |
| sheet-3 | 1,581,110 | 1,433,774 | −147,336 | 734,160 | 744,111 | +9,951 | 668,906 | 683,524 | +14,618 |
| sheet-3.5 | 2,604,946 | 2,316,626 | −288,320 | 1,224,924 | 1,241,409 | +16,485 | 1,117,753 | 1,140,698 | +22,945 |
| sheet-4 | 6,452,879 | 5,915,859 | −537,020 | 3,152,662 | 3,170,224 | +17,562 | 2,846,923 | 2,881,097 | +34,174 |
| routes-0 | 1,209,317 | 1,209,317 | 0 | 403,149 | 403,149 | 0 | 322,598 | 322,598 | 0 |
| routes-1 | 363,216 | 363,216 | 0 | 165,473 | 165,473 | 0 | 146,326 | 146,326 | 0 |
| routes-1.5 | 403,453 | 403,453 | 0 | 202,929 | 202,929 | 0 | 183,613 | 183,613 | 0 |
| routes-2 | 474,742 | 474,714 | −28 | 260,696 | 260,675 | −21 | 241,468 | 241,451 | −17 |
| routes-2.5 | 595,066 | 595,038 | −28 | 353,259 | 353,237 | −22 | 328,500 | 328,463 | −37 |
| routes-3 | 745,953 | 745,925 | −28 | 474,697 | 474,674 | −23 | 433,012 | 432,993 | −19 |
| routes-3.5 | 912,148 | 912,144 | −4 | 625,364 | 625,360 | −4 | 568,114 | 568,102 | −12 |
| routes-4 | 1,177,101 | 1,177,085 | −16 | 888,378 | 888,359 | −19 | 823,761 | 823,749 | −12 |
| **total** | **20,284,691** | **19,160,823** | **−1,123,868 (−5.54%)** | **10,101,176** | **10,152,901** | **+51,725** | **9,097,657** | **9,185,330** | **+87,673** |

Removed vertices by directory (audit): sheet-0 5,754; sheet-1 6,464; sheet-1.5 9,312; sheet-2 17,150;
sheet-2.5 37,212; sheet-3 74,054; sheet-3.5 144,944; sheet-4 270,074; routes total 104 (route-line duplicates).
Ground tiles identical (28,442,675 raw, 7,733 files, both phases).

Historical context, honestly: the original #193 numbers (1.2 MB sent / 6.6 MB parsed for whole sheet-4) predate
area-based loading, which is already the baseline — every cold view below requests **0** whole-sheet GeoJSON files.
This candidate's new saving is the −1.12 MB decoded tile bytes above (≈ −537 KB on sheet-4), bought at +52 KB gzip /
+88 KB brotli aggregate wire estimate. That is the whole payoff; do not inflate it.

## Cold browser bytes (actual local gzip wire; headers excluded; ResourceTiming = Playwright body accounting)

Fresh contexts, service workers blocked, wrangler dev server (`Content-Encoding: gzip`). Neighboring staged
drawings counted separately in `data/cold-{baseline,candidate}.json` (`resourceTimingByDir`); district aggregates
are not viewports. z16 Union/Civic views do request changed sheet-4 rail tiles (e.g. Union z16 phone: sheet-4 tile
encoded 15,398 → 15,869, decoded 39,357 → 35,327).

| view | drawing tiles | encoded before → after | decoded before → after |
|---|---:|---:|---:|
| union z16 phone light | 2 | 35,292 → 36,322 (+1,030) | 89,425 → 80,482 (−8,943) |
| union z16 desktop light | 5 | 70,264 → 72,298 (+2,034) | 175,374 → 157,736 (−17,638) |
| union z16.6 desktop dark | 3 | 48,732 → 50,098 (+1,366) | 122,621 → 110,966 (−11,655) |
| busheavy-civic z16 phone dark | 8 | 83,123 → 84,205 (+1,082) | 194,589 → 185,415 (−9,174) |
| civic z16 desktop dark | 8 | 83,123 → 84,205 (+1,082) | 194,589 → 185,415 (−9,174) |
| union z10 phone light | 9 | 280,132 → 281,435 (+1,303) | 657,371 → 634,295 (−23,076) |
| union z8.75 desktop light | 17 | 307,489 → 307,587 (+98) | 819,518 → 800,834 (−18,684) |
| raillong-se z14 phone light | 12 | 91,765 → 92,929 (+1,164) | 206,941 → 186,583 (−20,358) |
| raillong-se z15 desktop dark | 16 | 48,981 → 49,335 (+354) | 101,573 → 91,605 (−9,968) |
| raillong-se z12.5 phone dark | 10 | 176,748 → 178,482 (+1,734) | 413,590 → 386,348 (−27,242) |

Whole-sheet GeoJSON requests: **0 in every view, both phases** (ResourceTiming and response accounting).
Cloudflare may serve brotli in production; brotli figures above/below are per-file node-zlib estimates, not wire captures.

## Visual verification (pixels, read by me)

Method: Chromium 140.0.7339.186, software GL (`--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`),
DSF 1, service workers blocked, fresh contexts, fonts settled, `sheetsReady` + networkidle + 2.5 s, Live OFF,
page `http://127.0.0.1:8792/`. Actual cameras recorded per shot in `data/capture-*.json` — all 326 records (320
matrix + 6 determinism) match the requested hash zoom within 0.01.
Locations are data-derived (`scripts/measure.mjs`), identical to job 147: Union Station Transit Center
`[-105.00067, 39.7536]`; bus-heavy Civic Center Station (16th Drop-Off) `[-104.98706, 39.74157]` (13 lines);
express/airport/pair-plane sheet-3 longest-feature midpoints. Long-rail held-out views (`data/rail-views.json`) are
centers of the most-changed tiles outside Union/Civic: `raillong-se [-104.85352, 39.70719]` (sheet-2 z11 tile
427/777, 2,963 rail vertices removed) at z11/12/12.5/13/14/15, and `raillong-north [-104.99634, 39.76633]`
(sheet-3.5 z14 tile 3413/6216, 2,671 removed) at z13/14/15.

Matrix (160 views/phase): sheet-4 Union+Civic at z15.99/16/16.25/16.5/16.6 (40); other drawings at Union
z8.75/10/11/12/13/14/15/15.5 (32); express/airport/pair-plane at z14/15/16 (36); picks bus-15@Civic + rail-A@Union
at z14/16 (16); raillong held-out (36). Each × light/dark × phone 402×655/desktop 1440×900.

**Result: 72/160 pixel-identical; 88 differ, all diagnosed as rail-line AA speckle** (`data/pixel-diff.json`,
`data/diff-analysis.json`; absolute-diff PNGs in `pngs/diff/`). Identical: all express (12), airport (12),
pair-plane (12) and busheavy-civic (20) views — their viewports request no changed tiles (Civic cold view: sheet-4
tiles byte-identical, sheet-3.5 staged tiles changed but off the Civic rail corridor). Differing: every Union view
(52), rail-A picks (8), most raillong (26/36; the identical ones are zooms whose tiles are unchanged), 2 bus-15
desktop z14 views (wide frame includes rail). No `queryRenderedFeatures` visibility claims anywhere.

Diagnosis of the speckle: removing exactly-collinear interior vertices changes MapLibre's line triangulation along
long straight segments (including slot-offset rail/casing lines); edge anti-aliasing then differs by small channel
amounts on scattered edge pixels. The invisible keep-off rail collision markers did **not** move any label in the
inspected frames: I read before/after pairs and amplified diffs for Union z15 light desktop (NE junction curve +
SW pack), Union z8.75 light phone/desktop (Lincoln / RidgeGate Parkway / Parker labels and E/R/T badges — unchanged),
Union z15.5 (SW pack), pick-railA z14, raillong-se z11/z12/z13 (offset, curve at Pecos Jct/Alameda, adjacent labels —
unchanged), and Union z16.6 dark phone. Diagnostic crops are in `pngs/zooms/` (before/after pairs + ×4 amplified diff).
The final gate should still eyeball `pngs/before|after` pairs themselves; the claim here is only what the pixels show.

## Tests and checks (candidate tree, server PORT=8792)

- Candidate `test/tiles-compact.test.mjs` on **baseline** `scripts/tiles.mjs` (3c845afd): **5 pass / 8 fail** —
  the 4 kind duplicate tests, multipart trim, straight-rail, exact-diagonal and clipped-endpoint tests fail;
  the 5 control tests (label kinds, turns/reversals/collapsed, points/polygons, reversal/bend/closed, solid-paint
  guard) pass. (`Mac job 163 logs/test-candidate-on-baseline.log`)
- Same file on **candidate**: **13/13 pass**. (`Mac job 163 logs/test-candidate-on-candidate.log`)
- `npm test`: **947/947 pass** (`Mac job 163 logs/npm-test-candidate.log`).
- `npm run check` against the served candidate at 127.0.0.1:8792: **44/44 pass** (`Mac job 163 logs/npm-check-candidate.log`).
- `npm run build` (vendor + candidate tiles + publish-check): **exit 0**, “15780 files to publish / Publishing the
  data built 2026-12-10T23:23:08.491Z (GTFS Sep26-…-20261203-104401)” (`Mac job 163 logs/npm-build-candidate.log`).
  Generated tracked files it touched (index.html sketch, icons, og.png) were restored afterwards; this branch
  commits evidence only (`scripts/tiles.mjs` restored to candidate 608d909f, working tree otherwise clean).

## Compact table for the PR

| | before (3c845afd) | after (608d909f) | Δ |
|---|---:|---:|---:|
| drawing-tile raw bytes (7,427 files) | 20,284,691 | 19,160,823 | −1,123,868 (−5.54%) |
| sheet-4 raw | 6,452,879 | 5,915,859 | −537,020 (−8.3%) |
| vertices removed | — | — | rail 564,944; bus 20; route-line 52 |
| per-file gzip sum | 10,101,176 | 10,152,901 | **+51,725** |
| per-file brotli sum | 9,097,657 | 9,185,330 | **+87,673** |
| tile audit (independent rail rule) | — | — | 0 errors / 15,160 files |
| screenshots pixel-identical | — | 72/160 | 88 differ: AA speckle on straight rail only |
| 13-case tile tests on baseline → candidate | 5/13 | 13/13 | npm test 947/947; check 44/44; publish-check pass |

## Selected PNG evidence

The full 160-case matrix is in [pixel-diff.json](data/pixel-diff.json), with actual cameras in the capture JSONs,
all cold requests in [cold-baseline.json](data/cold-baseline.json) and [cold-candidate.json](data/cold-candidate.json),
and the exhaustive geometry check in [tile-audit.json](data/tile-audit.json). Representative images are committed below.
The complete full-resolution PNG set is preserved in Mac result commit `8008493626ca169fd2d4b172ee644ee3dbfd1ea8`
and the session's registered proof artifact. Absolute diff PNGs use unamplified channel differences.

| View | Before | After | Absolute diff |
|---|---|---|---|
| union-z16-light-phone402x655 | [before](pngs/before/union-z16-light-phone402x655.png) | [after](pngs/after/union-z16-light-phone402x655.png) | [diff](pngs/diff/union-z16-light-phone402x655.png) |
| union-z16-dark-phone402x655 | [before](pngs/before/union-z16-dark-phone402x655.png) | [after](pngs/after/union-z16-dark-phone402x655.png) | [diff](pngs/diff/union-z16-dark-phone402x655.png) |
| union-z16-light-desktop1440x900 | [before](pngs/before/union-z16-light-desktop1440x900.png) | [after](pngs/after/union-z16-light-desktop1440x900.png) | [diff](pngs/diff/union-z16-light-desktop1440x900.png) |
| union-z16.6-dark-desktop1440x900 | [before](pngs/before/union-z16.6-dark-desktop1440x900.png) | [after](pngs/after/union-z16.6-dark-desktop1440x900.png) | [diff](pngs/diff/union-z16.6-dark-desktop1440x900.png) |
| union-z15-light-desktop1440x900 | [before](pngs/before/union-z15-light-desktop1440x900.png) | [after](pngs/after/union-z15-light-desktop1440x900.png) | [diff](pngs/diff/union-z15-light-desktop1440x900.png) |
| raillong-se-z12.5-dark-phone402x655 | [before](pngs/before/raillong-se-z12.5-dark-phone402x655.png) | [after](pngs/after/raillong-se-z12.5-dark-phone402x655.png) | [diff](pngs/diff/raillong-se-z12.5-dark-phone402x655.png) |

Reproduce from one `npm ci && npm run build:data`, freeze its inputs, and cut baseline/current tiles using only each
commit's `scripts/tiles.mjs`. Serve the same page assets in each phase; capture the recorded cameras after fonts/tiles
settle, with service workers blocked. Compare decoded PNG channels without a threshold. The original reproducible
measurement/capture/diff/audit scripts and full logs are preserved in the Mac result commit above under
`qa/evidence/issue193-rail/`; those scripts are working material, not additional application code.

## Final combined-branch gate

Pending: final Codex Mac gate after merging main `50763dc5` (loading-picture cleanup). This report is the measured
Muse pass at `608d909f`, not an assertion that the latest combined branch is approved. No deployment.

## Partial / honest limits

- **Not pixel-identical.** The candidate changes rasterization speckle along straight rail segments (88/160 views,
  ≤32 channel diff on 97.8% of differing pixels). Geometry is provably unchanged (tile audit), and no label/line
  position change was found in any inspected frame or in the magnitude statistics — but “pixel-lossless” must not be
  claimed for this candidate, unlike job 147's duplicate-only candidate. Whether the speckle is acceptable is the
  final gate's call.
- Wire bytes (gzip locally, brotli estimated per-file) go **up** slightly while decoded bytes go down; Cloudflare's
  brotli chunking in production may differ from both local numbers. The win is decoded size / parse work only.
- Software-GL Chromium only, DSF 1; no physical-device check. One fresh `build:data`; another day's RTD data could
  shift counts slightly (job 147's independently downloaded fresh build produced byte-identical baseline tiles to
  this run's, since the GTFS vintage is the same).
- `keep-off` collision effects are evidenced by pixel identity of labels in inspected frames + the determinism
  control, not by a direct symbol-placement dump.
