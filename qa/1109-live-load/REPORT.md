# #1109: the live site's load, all of today's load changes together

Measurement only: no site code changed. This job measured the **live site**
(read from `RTD_SITE_URL`; the address is deliberately not written here) on
the Mac's real GPU for the three cases the issue names: **first visit,
return visit, slow-4G zoom**.

## The build measured

- Live `/deploy-manifest.json`, read before and after the runs (unchanged):
  commit `26fd268b14511c902fc7db6664ba2a9a33dfe71c`, branch `main`,
  `dirty: false`, built 2026-12-21T12:04:39Z, deployed 2026-12-21T12:25:47Z.
- That build contains today's load work up to that commit (from this
  worktree's history): #985 (first-frame bundle: PMTiles loader in
  `first.js`, preloads at the top of the head), #1072 (fetch the drawing a
  smooth zoom lands on, read each archive once), #1097 (completed PMTiles
  ranges kept in memory, so a recreated tile is not re-downloaded), #1102
  (keep the drawn drawing's tiles prepared during a handoff), #1104 (names
  off the controls with feature-state, not a filter per layer), plus the
  earlier staged-view tile warming (#968/#1009, #1025). Four commits newer
  than the live build are not in it: #1112 (Live refresh writes), #1111,
  #1107 and #1101. The live build is what a rider gets, so it is what was
  measured.
- Machine: MacBook Pro (Mac14,9, Apple M2 Pro, 16 GB), headless Chromium
  1.55.1 (Playwright) with `--use-angle=metal`; the harness reported
  `ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)`.

## Method

### First visit and return visit

`qa/1109-live-load/measure-visit.mjs`, a copy of `qa/loadspeed-1214/measure.mjs`
(the same 390x844 phone profile, CPU 4x, service workers allowed) with two
changes: the site comes from `RTD_SITE_URL`, and `--typical` selects
DESIGN.md's Speed-floor profile. Per rep a fresh browser context is the
cache: page 1 is the **first visit** (empty cache, the worker registers
mid-load), page 2 is the **return visit** (after waiting for idle and until
the worker's page cache holds `/`), page 3 is a second return. 5 reps x 2
themes, light and dark (`colorScheme`).

- **Fast 4G (strict)**: 1.6 Mbps down / 750 Kbps up / 150 ms RTT (the preset
  of #587/#589, `qa/loadspeed-1214` and `qa/live-load-1218`).
- **Typical 4G**: 9 Mbps down / 3 Mbps up / 170 ms RTT (DESIGN.md "Speed").
- Marks are the page's own performance entries: `rtd:main` = main module
  running, `rtd:map-made` = MapLibre map created, **`rtd:load` = opening
  sheet drawn (`sheetsready`) = "ready"**, `rtd:idle` = map idle. FCP is the
  poster's sketch. Bytes are CDP `encodedDataLength` cut at ready. TBT is
  long tasks over 50 ms between FCP and ready.

### Slow-4G zoom

The #1067 scripts, unchanged, against the live site (service workers
blocked; the opening view loads unthrottled and settled, then a 6 s linear
ease z10 -> z16 on slow 4G, 1.6 Mbps / 150 ms / CPU 4x):

- `node qa/1067-slow-zoom/measure-1056.mjs --url <RTD_SITE_URL> --out qa/1109-live-load/slow-zoom --profiles slow4g --themes light,dark`
  (timing: 2 runs per theme, plus the boundary captures)
- `node qa/1067-slow-zoom/measure.mjs --url <RTD_SITE_URL> --out qa/1109-live-load/slow-waterfall --profiles slow4g --themes light,dark`
  (every PMTiles/glyph request with its Range header, bytes and duplicates;
  one run per theme)

No local dev server was started for this job (the target is the live site),
so no server PIDs were started or stopped.

## Results

### First visit / return visit, fast 4G (median, min-max over 5 runs)

| Case | TTFB | FCP | `rtd:main` | `rtd:map-made` | **ready (`rtd:load`)** | idle | TBT | KB | req |
|---|---|---|---|---|---|---|---|---|---|
| First, light | 88 (77-119) | 324 (300-364) | 2,104 (2,075-2,354) | 2,859 (2,838-3,050) | **4,706 (4,661-5,680)** | 4,750 | 107 (99-1,054) | 743 | 31 |
| First, dark | 121 (79-323) | 304 (292-532) | 2,100 (2,074-2,293) | 2,861 (2,850-3,063) | **4,704 (4,695-4,906)** | 4,745 | 116 (105-122) | 743 | 31 |
| Return, light | 1 | 108 | 181 | 305 | **1,085 (1,029-1,403)** | 1,135 | 135 | 0 | 30 |
| Return, dark | 1 | 124 | 190 | 329 | **1,079 (1,066-1,164)** | 1,132 | 113 | 0 | 30 |
| Second return, light | 1 | 108 | 179 | 283 | **1,007 (999-1,122)** | 1,059 | 107 | 0 | 30 |
| Second return, dark | 1 | 108 | 179 | 286 | **1,011 (985-1,021)** | 1,061 | 99 | 0 | 30 |

Stage split (medians, ms):

| Case | FCP -> main | main -> map-made | map-made -> ready | ready -> idle |
|---|---:|---:|---:|---:|
| First, light | 1,780 | 755 | 1,847 | 44 |
| First, dark | 1,796 | 761 | 1,843 | 41 |
| Return, light | 73 | 124 | 780 | 50 |
| Return, dark | 66 | 139 | 750 | 53 |

One first-visit run (light rep) is the tail of the range: ready 5,680 with a
1,054 ms TBT against ~107 elsewhere, i.e. a long task from the Mac being
shared by another job, not a different page. All other first runs are
4,661-4,906.

### First visit / return visit, typical 4G (median, min-max over 5 runs)

| Case | TTFB | FCP | `rtd:main` | `rtd:map-made` | **ready** | idle | TBT | KB | req |
|---|---|---|---|---|---|---|---|---|---|
| First, light | 92 | 304 | 756 | 1,186 | **2,382 (2,372-2,407)** | 2,421 | 84 | 744 | 32 |
| First, dark | 85 | 292 | 750 | 1,178 | **2,376 (2,356-2,387)** | 2,413 | 90 | 744 | 32 |
| Return, light | 1 | 116 | 181 | 303 | **1,092 (1,060-1,163)** | 1,142 | 110 | 0 | 30 |
| Return, dark | 1 | 120 | 172 | 306 | **1,075 (1,041-1,152)** | 1,131 | 123 | 0 | 30 |
| Second return, light | 1 | 108 | 169 | 265 | **1,002 (946-1,025)** | 1,053 | 97 | 0 | 30 |
| Second return, dark | 1 | 108 | 175 | 268 | **1,007 (991-1,081)** | 1,063 | 99 | 0 | 30 |

Typical-4G first-visit split: FCP -> main 452/458, main -> map-made
430/428, map-made -> ready 1,196/1,198, ready -> idle 39/37. The network
gets the page to a created map ~1.8 s earlier than on strict 4G; the last
stage (drawing the first sheet) is the same ~1.2 s of compute.

### Bytes to ready, first visit (fast 4G; typical is the same 744 KB)

743 KB in 31 requests: document 29 KB x1, script 338 KB x9, style 10 KB x1,
glyphs 46 KB x3, font 39 KB x1, data 20 KB x2, tiles 262 KB x12, other
0 KB x2 (two `/cdn-cgi/rum` beacon requests; `/deploy-manifest.json` finishes
after ready and is not counted). The typical run counts the stylesheet twice
(10 KB, a script-initiated second fetch), hence 32.

### Slow-4G zoom (live, z10 -> z16 over 6 s)

Timing (`measure-1056.mjs`, 2 runs per theme; each run's numbers):

| Theme | run | gesture | window | stretched | share | tail after gesture | longest |
|---|---|---|---|---|---|---|---|
| light | 1 | 6,102 | 6,102 | 3,984 | 65% | 0 | 70 ms |
| light | 2 | 6,081 | 6,081 | 3,998 | 66% | 0 | 68 ms |
| dark | 1 | 6,058 | 6,058 | 3,980 | 66% | 0 | 66 ms |
| dark | 2 | 6,058 | 6,058 | 3,990 | 66% | 0 | 69 ms |

All four runs stopped at `caught-up` **at the end of the gesture**: the
stretched overview is shown for ~4.0 s while the camera moves, and not at
all after the rider's fingers stop. Per-boundary takeover delay (both
themes): z11 3,980-3,998 ms, z12 2,988-3,007, z13 1,980-2,004, z14 985-1,003,
z15 and z16 0 (the landing drawing's tiles arrive at ~2.9 s per the
waterfall, so the deep boundaries are covered before the camera reaches
them). At the end the landing drawing is active with tiles still arriving;
a 1 px nudge finishes them (`tilesLoaded=true`), i.e. the final tiles are
drawn a moment later, not a missing update.

Waterfall (`measure.mjs`, one run per theme):

| Archive | light req / ranges / duplicate ranges / bytes | dark req / ranges / dup / bytes |
|---|---|---|
| sheet-1.5-overview | 5 / 5 / 0 / 173,206 | 5 / 5 / 0 / 173,208 |
| ground-overview | 4 / 4 / 0 / 48,277 | 4 / 4 / 0 / 48,281 |
| sheet-4-street | 2 / 2 / 0 / 35,455 | 2 / 2 / 0 / 35,454 |
| ground-street-sw | 5 / 5 / 0 / 126,615 | 5 / 5 / 0 / 126,617 |
| ground-mid | 11 / 11 / 0 / 253,593 | 11 / 11 / 0 / 253,596 |
| sheet-3.5-street | 3 / 3 / 0 / 57,303 | 3 / 3 / 0 / 57,302 |
| sheet-3-mid | 2 / 2 / 0 / 17,000 | 2 / 2 / 0 / 17,000 |
| glyph `0-255.pbf` | 3 / 1 / 2 / 48,049 | 3 / 1 / 2 / 48,049 |
| glyph `8192-8447.pbf` | 1 / 1 / 0 / 3,301 | 1 / 1 / 0 / 3,301 |

That is 32 PMTiles requests, 711,449 B of PMTiles (695 KB), ~745 KB recorded
in all, per sweep. **Every PMTiles archive was read once per range: no range was
downloaded twice.** The one repeat left is the glyph file `0-255.pbf`,
requested 3 times for one range in both themes (48 KB in total), which the
range cache does not cover; it exists before and after today's changes and
is not a PMTiles re-download.

## Compared with earlier measurements

**First visit, fast 4G, against the 2026-12-18 live measurement**
(`qa/live-load-1218`, live commit ff890e2e, same 390x844/CPU 4x/1.6 Mbps;
that job blocked service workers): ready 4,424/4,419 -> **4,706/4,704 ms**
(+282/+285), `rtd:main` 2,041/2,033 -> 2,104/2,100 (+63/+67), map-made
2,901/2,899 -> 2,859/2,861 (-42/-38). The stages up to a created map are the
same; the extra time is after it (map-made -> ready 1,523 -> 1,847 ms). The
bytes differ too: 643 KB / 29-30 requests then, 743 KB / 31 now, almost all
of it tiles (164 KB x8 -> 262 KB x12) - consistent with the staged-view
tile warming merged on 2026-12-20 (#968/#1009). Different live builds and
the shared Mac make this a direction, not a like-for-like regression.

**First and return visit, against 2026-12-14** (`qa/loadspeed-1214`, live
commit 527bbfac, service workers allowed, same profile): first-visit ready
5,854/5,877 -> **4,706/4,704 ms** (-1.15/-1.17 s) and `rtd:main`
4,537/4,543 -> 2,104/2,100 (-2.43 s); return ready 1,286/1,436 ->
**1,085/1,079** (-201/-357); second return 1,227/1,127 -> 1,007/1,011.
Bytes to ready 783 KB / 37 requests -> 743 KB / 31 (script 400 x15 ->
338 x9, glyphs 75 x3 -> 46 x3, tiles 222 x12 -> 262 x12).

**Against DESIGN.md's Speed floor** ("a usable map in under 2 seconds on a
mid-range phone over typical 4G"): typical-4G ready is **2,382/2,376 ms**,
about 0.38 s over. The 2026-12-18 live run was 2,174/2,181 (0.17-0.18 s
over) and the 2026-11-05 measurement was 1.7 s to rail. At typical 4G the
last stage (map-made -> ready, 1,196 ms) is the wall, not the network.

**Slow-4G zoom, against `qa/1077-live-slow`** (earlier today, live commit
644322e9, measured on a GitHub Actions runner, not this Mac): stretched
share 62-63% there in the runs that landed at the gesture end, with one
light run landing 4.2 s after the gesture (window 10.7 s); here 65-66%
with **zero tail in all four runs**. Bytes 711,449 B of PMTiles here vs
636,861 / 725,502 B there (light/dark), and the duplicate PMTiles range
reads reported there (ground-street-sw 8 requests / 5 ranges) are **0**
here. The ~4 s stretched window matches the transfer floor: 762,799 B
recorded at 1.6 Mbps is ~3.8 s, so the overview cannot be replaced sooner
on this link unless fewer bytes are needed.

## Captures read

- `evidence/first-light-fast4g.png`, `evidence/first-dark-fast4g.png` - the
  opening sheet at ready, 390x844@2x: the full network, station names,
  line letters, controls, Key and attribution; nothing dominating, both
  themes.
- `evidence/return-light-fast4g.png` - the return visit's opening, the same
  drawing from the service worker (0 KB network).
- `evidence/slow-zoom-light-z13.5.png` - the canvas at z13.5 during the
  slow-4G sweep: the overzoomed (stretched) drawing is drawn - thick lines
  and streets, not a blank screen (no type in this frame). This is the state
  the stretched time is spent in: legible linework, but not the drawing the
  zoom asks for.

## Limits

- One runner, headless Chromium with the Mac's Metal GPU; CPU is emulated
  (4x) and network is CDP-emulated. Per `docs/evaluation.md` this does not
  establish physical-phone performance; absolute numbers will differ on a
  mid-range phone.
- Up to four jobs share this Mac and every process here runs at nice 20;
  medians with min-max are reported for that reason. The one first-visit
  outlier above is the visible sign of it.
- The visit harness allows service workers (a real first visit registers
  one); the zoom harness blocks them (every range read is a real network
  read). Each matches the case it measures.
- The live site can redeploy: the manifest was re-read after the runs and
  still named 26fd268b.
- The typical-4G visit run was added here because DESIGN's Speed floor is
  stated at typical 4G; the issue itself names slow 4G for the zoom only.

## Files

- `measure-visit.mjs` - the visit harness (from `qa/loadspeed-1214`, site
  from `RTD_SITE_URL`, `--typical` added).
- `raw-fast4g.json`, `raw-typical.json` - every run: marks, long tasks,
  waterfall, bytes (sanitized: the site is `<RTD_SITE_URL>`).
- `slow-zoom/summary.json`, `slow-zoom/runs/`, `slow-zoom/shots/` - the
  timing sweeps and the boundary captures (PNG + index per theme).
- `slow-waterfall/summary.json`, `slow-waterfall/runs/` - the per-request
  waterfall of the zoom.
- `evidence/` - the four captures read above.
