# Live remeasure after the populated-stamp deploy (3685dfb6)

## Setup

- **When / where:** 2026-12-14 20:44 local (worktree `mac/live-remeasure-3685`),
  against `https://map.chrisfnicholson.com/`. The live `deploy-manifest.json`
  names commit `3685dfb64096ea5081f14a0c03f299d3d4f1f85b` (branch `main`,
  deployed `2026-12-15T03:03:56Z`), the "589 redeploy: restamp opening view
  after rebuild (#727)" commit.
- **Command (same harness as the earlier jobs):**
  `PORT=8788 LIVE_PORT=8789 node qa/589-measure/measure.mjs --url https://map.chrisfnicholson.com --reps 5 --themes light,dark --profiles typical,fast4g --cpu 4 --out qa/589-measure/live-3685/raw.json --shots qa/589-measure/live-3685/shots`
- **Profile:** 390x844, deviceScaleFactor 2, mobile+touch, Chromium, CPU throttled
  4x, fresh context per run (service worker allowed; the measured visit is
  uncontrolled), CDP network emulation. `typical` = 9 Mbps down / 3 Mbps up /
  170 ms RTT (DESIGN Quality floor); `fast4g` = 1.6 Mbps / 750 Kbps / 150 ms.
  Light + dark, 5 reps each: 20 runs. Every run had zero page errors.
- **Renderer:** ANGLE Metal, Apple M2 Pro. No local server was started (the
  harness was pointed at the live URL, so PORT/LIVE_PORT were not used).
- **Ranges are direct and valid now:** in every run the 6 opening tile fetches
  are HTTP 206 range responses over h3, naming the archives in the deployed
  `index.html` stamps (e.g. `/tiles/ground-overview-8675ae169b66.pmtiles`,
  `/tiles/sheet-1-overview-db5b1fa52a52.pmtiles`). The stamps match the build
  that is deployed, so the sheet ranges arrive directly instead of through the
  post-map discovery chain.

## Medians (5 reps per row)

| Case | FCP | TTFB | `rtd:main` | `rtd:map-made` | Sheet drawn (`rtd:load`) | load−map-made | TBT | tiles last end | modules last end | early @main / @map-made | KB | reqs |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| typical, light | 376 | 241 | 959 | 1,656 | **2,614** | 948 | 94 | 2,439 | 1,837 | 10 / 6 | 763.4 | 38 |
| typical, dark | 316 | 164 | 909 | 1,554 | **2,458** | 889 | 90 | 2,320 | 1,732 | 10 / 6 | 763.4 | 38 |
| fast 4g, light | 344 | 178 | **2,686** | 3,880 | 5,209 | 1,342 | 89 | 5,084 | 4,039 | 10 / 6 | 763.0 | 37 |
| fast 4g, dark | 416 | 287 | **2,761** | 3,954 | 5,275 | 1,312 | 88 | 5,151 | 4,114 | 10 / 6 | 763.1 | 37 |

Load spread: typical-light 2403–2833, typical-dark 2414–2953,
fast4g-light 5205–5368, fast4g-dark 5250–5327. Main spread:
874–1082, 873–1419 (one 1419 first rep), 2665–2762, 2727–2814.

## Vs job 1127 (the supplied medians)

| Metric | 1127 light | now light | Δ | 1127 dark | now dark | Δ |
|---|---|---|---|---|---|---|
| typical `rtd:load` | 3,399 | 2,614 | **−785 (−23%)** | 3,449 | 2,458 | **−991 (−29%)** |
| fast4g `rtd:main` | 2,868 | 2,686 | **−182 (−6%)** | 2,854 | 2,761 | **−93 (−3%)** |

## Vs job 1071's controlled proto delta

Job 1071 measured packed baseline vs packed prototype on one local build with
identical conditions (5 reps, typical, light):
`load 3,779 -> 2,679 (-1,100 ms, -29%)`, `main 880 -> 866 (-14 ms)`,
`map-made 1,885 -> 1,940 (+55)`, `load-map-made window 1,962 -> 583 (-1,379)`,
`sheet tiles last end 3,743 -> 2,610 (-1,133)`.

The live typical-light load drop vs 1127 (−785 ms) is about 70% of that
controlled proto delta, and typical-dark (−991 ms) is about 90%; the fast-main
drop is larger than the controlled main delta (−14 ms) and is not attributable
to #713 by itself.

## Is the #713 gain realized live?

**Yes, for the ready/sheet path.** With the populated stamps deployed, the
opening sheet ranges are fetched directly (206) and the tiles finish before
the sheet is ready (2,439 / 2,320 ms vs 2,614 / 2,458 ms at typical), and
typical-4G ready is 0.79–0.99 s below 1127, in the same direction and most of
the magnitude of #713's controlled prototype gain. Fast-4G `rtd:main` is also
below 1127 (−93…−182 ms), but #713's controlled effect on main was only
−14 ms, so most of that difference is live/run variation rather than #713.

## Opening screenshots

All 20 opening PNGs are byte-identical within a theme (light:
`824327404144`, dark: `45b8202a3d81`), read directly: both show the complete
opening sheet in `shots/` (rail corridors, Union Station letters, station and
street labels, basemap, controls) with no blank bands.

## Limits

- Job 1127's raw file and full table are not in this worktree; only the two
  median pairs supplied with the task were used (light/dark in the order
  given). The remaining 1127 metrics could not be compared.
- Job 1071's controlled delta is typical-light only, on a local HTTP/1.1+gzip
  range server and a paravirtual Metal GPU, not live h3+brotli; it is a
  stage-split reference, not a predicted live number.
- Single runner, CDP-emulated network/CPU, one 20-run sample; absolute numbers
  differ on a real phone.
