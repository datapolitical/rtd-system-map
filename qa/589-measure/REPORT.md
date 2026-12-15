# Issue #589: first-visit load contention — early tiles/glyphs/font vs the module graph

Measurement only — no production code changed. Raw numbers: `raw.json` (full CDP
waterfalls, Resource Timing, marks, long tasks for all 20 runs). Harness:
`measure.mjs` in this folder. Screenshots: `shots/` (20 PNGs, one per run, taken
at `rtd:load`); `fast4g-light-rep1`, `typical-light-rep1` and
`typical-dark-rep1` were read directly — each shows the fully drawn opening
sheet (rail corridors, station letters, place/street labels, basemap, normal
controls), so the marks below mean a drawn sheet, not an empty canvas.

## What was measured

- **Code:** branch `mac/589-measure` at `4a6beef64bb0c2068ce3f839408d6438a289d741`
  (this job's base; `main` at measurement time — no fix is applied here, so
  these are the current-main first-visit numbers to compare a future fix
  against). The working copy's `public/index.html` poster stamps were refreshed
  with `node scripts/poster-build.mjs` (the copied live build's sheet archives
  had been renamed by the local recut, so the stamped direct ranges pointed at
  missing files); tracked `public/` changes from that rebuild were restored
  before committing, and the measurements are of the as-built copy on disk.
  See "Limits" for what that means.
- **Profile:** 390×844, Chromium, `isMobile`, deviceScaleFactor 2, CPU throttled
  4×, real Mac GPU (`ANGLE Metal Renderer: Apple M2 Pro`, via
  `qa/perf/browser-args.mjs`), light and dark via `colorScheme`.
- **Cases, 5 runs each, per theme (20 runs total):** cold **first visit** in a
  fresh browser context (empty HTTP cache; service worker allowed, so the page
  registers it mid-load exactly as a real first visit does — the measured visit
  itself is uncontrolled and uncached).
- **Network profiles (CDP emulation, applied before navigation):**
  - `fast4g` — DevTools/Lighthouse "Fast 4G": 1.6 Mbps down, 750 Kbps up,
    150 ms RTT. This is the `qa/loadspeed-1214` profile, so its numbers are
    directly comparable to the live-site baseline there.
  - `typical` — DESIGN.md Quality floor "Speed": 9 Mbps down, 170 ms RTT
    (CPU still 4×). At this rate the pipe is ~5.6× wider, so transfer floors
    shrink and compute/ordering shares grow.
- **Times** are the page's own Performance entries: first paint = FCP (the
  poster's sketch), `rtd:main` = main module running, `rtd:map-made` = MapLibre
  map created, `rtd:load` = opening sheet drawn (`sheetsready`), `rtd:idle` =
  map idle. Request waterfall and bytes are CDP `Network` events aligned to the
  first request, cut at `rtd:load`. TBT = long tasks over 50 ms between FCP and
  `rtd:load`. All numbers below are medians of 5 unless marked as a spread.
- **Server:** `qa/perf/serve-range.mjs` on `PORT=8790` (this job's assigned
  port), serving `public/` with 206 range answers for `.pmtiles`, as Cloudflare
  Pages does in production. Wrangler's local Pages dev server answers range
  requests with the whole file (200), which would inflate tile bytes ~8× and
  is not what production serves, so it was not used for the primary captures.
  `npm run dev` / `dev:live` on `PORT=8790` / `LIVE_PORT=8791` were started by
  PID and left running untouched by the measurement (see "Limits").

## Results (median, with min–max spread over the 5 runs)

### Times, ms

| Case | First byte (TTFB) | First paint (FCP) | `rtd:main` | `rtd:map-made` | First sheet drawn (`rtd:load`) | Map idle |
|---|---|---|---|---|---|---|
| Fast 4G, light | 3 (3–3) | 352 (348–388) | 3,642 (3,641–3,650) | 4,358 (4,355–4,365) | **5,826 (5,812–5,833)** | 5,902 |
| Fast 4G, dark | 3 (3–3) | 352 (348–352) | 3,644 (3,640–3,651) | 4,363 (4,361–4,368) | **5,831 (5,825–5,847)** | 5,901 |
| Typical 4G, light | 2 (2–3) | 332 (328–340) | 746 (743–749) | 1,559 (1,555–1,567) | **2,989 (2,973–3,008)** | 3,071 |
| Typical 4G, dark | 3 (2–3) | 332 (332–344) | 747 (744–752) | 1,562 (1,559–1,569) | **2,997 (2,989–3,007)** | 3,076 |

Stage split (medians):

| Case | FCP → `rtd:main` | `rtd:main` → `map-made` | `map-made` → `rtd:load` | `rtd:load` → idle |
|---|---:|---:|---:|---:|
| Fast 4G, light | 3,290 | 716 | 1,466 | 76 |
| Fast 4G, dark | 3,292 | 719 | 1,467 | 70 |
| Typical, light | 414 | 813 | 1,430 | 82 |
| Typical, dark | 415 | 815 | 1,435 | 79 |

Note the local TTFB (2–3 ms) is the range server on loopback, not a network
figure; the CDN/worker cost in production is out of scope here (the live-site
first-visit TTFB medians in `qa/loadspeed-1214` were 68–75 ms, and TTFB is not
the bottleneck in either place). FCP (~330–350 ms) is the inline sketch, drawn
before any module finishes.

### Bytes and requests to map-ready (encoded, as transferred)

| Case | Total | Document | Modules | Style | Tiles | Glyphs | Font | Data | Requests |
|---|---|---|---|---|---|---|---|---|---|
| All four (identical) | 822 KB | 23 KB ×1 | 428 KB ×19 | 10 KB ×1 | 224 KB ×13 | 77 KB ×3 | 39 KB ×1 | 22 KB ×2 | 40 |

Identical in both themes and both network profiles (the waterfall is the same;
only durations differ). Compared with the live build in `qa/loadspeed-1214`
(783 KB, 37 requests, commit `527bbfac`): +39 KB and +3 requests here, from the
deferred-module set (`pmtiles.js`, `pmtiles.mjs`, `fflate.mjs`, `live-phrases.js`)
and the extra sheet-header range now counted to ready. The MapLibre bundle
alone is 294 KB brotli/gzip of the 428 KB module total (69% of module bytes,
36% of all bytes to ready).

## Where the time goes — the contention question

The #589 question: on a first visit, do the eager "early" fetches (opening
tiles, glyphs, font) **delay** the module graph, or does the module graph
delay them — and does ordering cost wall-clock time to the first drawn sheet?
Evidence below is from the median runs' waterfalls in `raw.json`
(`fast4g-light-rep1` and `typical-light-rep1` quoted; dark is the same shape).

### Fast 4G (1.6 Mbps): the module graph gates `rtd:main`; early fetches finish early or wait on it

1. **One slow pipe, everything queued.** 822 KB at 1.6 Mbps is a 4,209 ms
   transfer floor even with perfect parallelism — and it is not perfect:
   MapLibre's own 294 KB (dedicated floor 1,503 ms) takes until 3,620 ms
   (started 210 ms), because it shares the pipe with the other 370 KB of
   modules, the 22 KB of preload data, the 10 KB stylesheet, and the early
   fetches that start alongside it. `rtd:main` fires at 3,648 ms, ~28 ms after
   MapLibre lands. The other 370 KB of scripts finish by ~2.4 s.
2. **Glyphs and font do not gate ready.** The 3 glyph files (77 KB) start at
   ~206 ms and finish at ~1,010 ms; the font (39 KB, the `<link rel=preload
   as=font>`) starts at 212 ms and finishes at ~2,361 ms. Both are done long
   before the 5.8 s ready. They compete for pipe in the first ~2 s (the
   font's transfer overlaps MapLibre's), but neither is on the critical path
   to `rtd:load` — removing them would advance `rtd:main` by at most their
   pipe share (~300–600 ms at this rate, unmeasured), and would not advance
   ready, which is gated later (below).
3. **Ground tiles finish early; the sheet tiles wait for the map.** The 6
   direct-stamped ground ranges (70 KB) start at ~316 ms and finish by
   ~2,735 ms — done before `rtd:main`. The sheet-1 tiles, however, do **not**
   start at page load: their header range starts at 4,493 ms (128 ms after
   `rtd:map-made` at 4,365 ms) and the 6 tile ranges follow it serially,
   finishing at 5,150–5,795 ms. Last tile ends 5,788 ms, 38 ms before ready.
   **The sheet tiles are the last bytes to arrive and are on the critical
   path**, not because they contend with early fetches, but because nothing
   asks for them until the map exists and the PMTiles discovery chain runs
   (header → directory → tiles, serially, ~1.3 s of the 1,466 ms
   `map-made`→`load` window at Fast 4G). The head script's direct-stamped
   ranges cover only the ground archive in this build (15 ranges, all
   `ground-overview`), so the sheet archive has no direct path.
4. **Compute in the window is small on the main thread.** `map-made`→`load`
   is 1,466 ms wall but only ~210 ms of long tasks (TBT window median 47 ms
   light / 54 ms dark): the window is dominated by waiting for tile bytes and
   worker bucket work, not by main-thread JS. This differs from the return
   visit, where the same window is ~0.9 s of pure compute with all bytes
   cached (see "Numbers vs main").

**Verdict at Fast 4G:** contention is real but mis-ordered, not symmetric.
The module graph (428 KB, MapLibre last) gates `rtd:main` at 3.6 s; the early
glyphs/font (116 KB) finish by 2.4 s and do not gate ready; the ground tiles
(70 KB) finish by 2.7 s; the only early-fetch group on the ready critical path
is the sheet tiles, and they are late because they start at 4.5 s, not because
they started too early. Deferring glyphs/font would buy pipe for MapLibre in
the first 2 s but cannot move ready past the sheet-tile chain; starting the
sheet tiles earlier (or stamping their ranges directly) attacks the actual
gate. Neither change is made here — measurement only.

### Typical 4G (9 Mbps, DESIGN.md Quality floor): transfer stops gating; compute and the serial chain remain

1. **`rtd:main` at 746 ms, ready at 2,989 ms.** MapLibre (294 KB, floor
   267 ms) finishes at 715 ms (started 186 ms); the 822 KB total floor is
   748 ms. FCP→`rtd:main` is only 414 ms. At this rate the pipe is no longer
   the story for the module graph.
2. **Early fetches overlap everything but gate nothing early.** Glyphs finish
   at ~956 ms, font at ~860 ms — both after `rtd:main` (746 ms) but ~2 s
   before ready. 17 of the 17 early requests (tiles+glyphs+font) are still
   running at `rtd:main`; 9 are still running at `rtd:map-made`. Their bytes
   (339 KB, floor 309 ms) do not delay the module graph measurably at 9 Mbps:
   MapLibre's measured duration (529 ms) is ~2× its dedicated floor, consistent
   with sharing, but `rtd:main`→`map-made` (813 ms) is parse/eval + data +
   camera + map construction, not network.
3. **The `map-made`→`load` window is unchanged at 1,430 ms** — essentially
   the same as at Fast 4G (1,466 ms). Its shape: map-made 1,559 ms → sheet
   header 1,675–1,871 ms → sheet tiles serially to 2,949 ms (last tile 40 ms
   before ready at 2,989 ms). At 9 Mbps the sheet-tile transfers themselves
   are fast (~200–400 ms each); the window is the serial discovery chain
   (header, then directory-resolved ranges) plus worker parse/placement and
   renders, at 4× CPU. TBT in the window is 33–36 ms (median); long tasks are
   three small ones (~62/71/55 ms at ~1.5 s and ~2.2 s, i.e. style/map setup
   and first-tile placement), not a single block.
4. **Shader warm does not gate.** `window.warmed` completes in every run
   window (Fast 4G ~216–1,757 ms; Typical ~220–946 ms, 7 programs) — finished
   before or around `rtd:main`, never on the ready path.

**Verdict at Typical 4G:** below DESIGN.md's 2 s Speed target? No — ready is
2,989 ms, over the 2 s "usable map" line (see Principles below). But the
overage is not contention: ~1.4 s is the post-`map-made` chain (serial sheet
discovery + first-draw compute at 4× CPU), and ~0.8 s is module eval + map
construction. The early fetches finish inside the first second and are not
what holds the sheet. A fix that only reorders early fetches cannot close a
2,989 ms → 2,000 ms gap; it must also shorten the serial sheet chain and/or
the map-made→load compute (the #588 return-visit window, below).

## Numbers vs main

Two baselines exist for "main"; both are quoted so the comparison is honest.

### Baseline A — live site, same first-visit profile (`qa/loadspeed-1214`, commit `527bbfac`, Fast 4G)

| Metric (median) | Live (`527bbfac`) | This job (`4a6beef6`, local copy) | Δ |
|---|---:|---:|---:|
| First paint | 476–504 ms | 352 ms | −120 to −150 ms |
| `rtd:main` | 4,537–4,543 ms | 3,642–3,644 ms | **−895 to −901 ms** |
| `rtd:map-made` | 4,908–4,913 ms | 4,358–4,363 ms | −545 to −555 ms |
| First sheet drawn | 5,854–5,877 ms | 5,826–5,831 ms | −23 to −51 ms |
| Bytes to ready | 783 KB | 822 KB | +39 KB |
| MapLibre end | 4,489 ms | 3,620 ms | −869 ms |
| Tiles last end | 3,143 ms (all early) | 5,788 ms (sheet chain last) | +2,645 ms |

Reading: local `rtd:main` is ~0.9 s earlier than the live build at the same
profile. That is **not** evidence the page got faster to ready — ready is
unchanged (−23 ms), because the sheet tiles moved from "finish at 3.1 s,
waiting for the map" (live, loose-early era) to "start at 4.5 s, finish at
5.8 s" (current PMTiles discovery chain). The bottleneck moved from the
module graph to the tile chain; the total did not move. (Caveat: live is
Cloudflare-served with brotli + HTTP/3 and a real RTT; local is loopback
gzip + the range server, TTFB 3 ms vs 68–75 ms. The stage split — script-
gated then, tile-chain-gated now — is the finding, not the absolute delta.)

### Baseline B — return visit on main (`qa/588-profile`, commit `a324607`, CPU 4×, no network throttle, SwiftShader)

| Metric (median) | Return visit (588) | This job, first visit Typical | This job, first visit Fast 4G |
|---|---:|---:|---:|
| `rtd:map-made` → `rtd:load` | 922–923 ms | 1,430–1,435 ms | 1,466–1,467 ms |
| Style build inside it | 120 ms | — (not separately timed) | — |
| First-sheet draw inside it | 772–774 ms | — | — |
| Module eval (`rtd:main`) | 530–597 ms (from nav) | 746–747 ms | 3,642–3,644 ms |
| `rtd:load` (from nav) | 1,576–1,649 ms | 2,989–2,997 ms | 5,826–5,831 ms |

Reading: on a first visit the `map-made`→`load` window is ~0.51 s longer
than on a return visit (1.43–1.47 s vs 0.92 s), at both network rates. The
return-visit window is pure compute with bytes cached (style build 120 ms +
first-sheet draw 774 ms, `(program)` 477 ms of it on SwiftShader). The
first-visit window adds the serial sheet-archive discovery (header at
map-made+~120 ms, tiles ~1.3 s later) on top of comparable draw work — but
note the GL backends differ (588: SwiftShader software GL, which inflates
native draw; this job: Metal GPU), so the +0.51 s is a lower bound on the
discovery-chain cost, not a clean subtraction. The 588 targets
(`map-made`→`load` ≤ 450 ms, TBT in window ≤ 150 ms) are not met on first
visits either (1,430 ms; TBT-window-by-start-time 33–54 ms here, but see the
588 caveat: tasks starting before the window and running into it are excluded
by a start-time filter — total TBT to ready is on record in `raw.json`'s long
tasks, 3 tasks per run).

## Principles quoted (DESIGN.md → docs/principles.md)

This measurement is judged against Principle 2 first (load speed is part of
"use"), with Principle 1 as the constraint any future fix must respect:

> 2. **It is a pleasure to use, and everything can be read.** Second only to
>    the facts (Chris, 2026-12-12: "UX is the most important thing other than
>    it being informationally accurate"). Every pan, zoom and tap answers at
>    once and stays smooth on a mid-range phone; whatever a rider pans or zooms
>    to is already drawn; nothing makes them wait, hunt or tap twice.

> 1. **Nothing a rider acts on is wrong:** which line, which station, how
>    often, where it goes. A drawing may be tidied; a fact may not.

And the Quality floor's Speed line this job measures against
(DESIGN.md, "Quality floor" → "Speed"):

> **Speed:** a usable map in under 2 seconds on a mid-range phone over
> typical 4G (170 ms latency, 9 Mbps, a 4x slower CPU), with slow 4G (150 ms,
> 1.6 Mbps) as a stretch.

Against that line: Typical-4G first-visit ready is 2,989 ms median — **over
the 2 s target by ~1.0 s on this profile** — and Fast-4G ready is 5,826 ms.
The rider sees the poster's sketch at ~0.35 s (FCP) and the finished lines
hold until the sheet lands, so the wait is not a blank screen; but "nothing
makes them wait" is not met on a cold first visit at either rate. Any fix
that defers early fetches must still show the complete first sheet at ready
(Principle 1 over Principle 2 speed: a faster `rtd:main` that draws an
incomplete sheet trades a fact for speed and is not acceptable).

## Limits

- One runner (Apple M2 Pro, Metal GPU), headless Chromium, CPU throttled 4×,
  network CDP-emulated. Absolute numbers will differ on a real mid-range
  phone (GPU, radio, V8); the stage split (Fast 4G: pipe-queued module graph
  then serial tile chain; Typical 4G: compute + serial chain) is the finding.
  Emulation of CPU/network does not establish physical-phone performance
  (docs/evaluation.md: "Emulation and software rendering do not establish
  physical-phone performance").
- Local serving differs from production in transfer encoding (gzip from the
  range server vs brotli/Cloudflare at the edge) and TTFB (3 ms loopback vs
  68–75 ms live). Bytes-to-ready are therefore ± a few percent vs production;
  durations at Fast 4G are correspondingly optimistic by the encoding gap.
- The measured copy is the as-built `public/` after a local
  `build:sheets` + `poster-build.mjs` restamp (see "What was measured"):
  sheet archive hashes differ from the committed `public/index.html` stamps
  by construction (content-derived names). Tracked `public/` files were
  restored to `4a6beef6` before commit; only this folder's evidence is new.
  A committed-`index.html`-over-copied-tiles run was also captured during
  development (58.3 s ready, 10.6 MB of whole-archive answers through
  Wrangler) and discarded as a serving artifact, not a site measurement.
- The issue body's "Done when" text could not be read here (`gh` blocked in
  this job, no token forwarded); the targets quoted are DESIGN.md's Speed
  line and the earlier #588 profile's window/TBT targets, not a re-read of
  #589. No GitHub text was posted anywhere.
- Screenshots prove the sheet drew at ready in the inspected runs; they are
  samples (3 of 20 read directly), not a pixel comparison. TBT here counts
  long tasks starting inside the window (see Baseline B caveat).
- `npm run dev` (PID 50473) and `npm run dev:live` (PID 50826) were started
  on this job's assigned ports (8790/8791) and stopped by exact PID at the
  end of the job; the measurement server (`serve-range.mjs`, PID 74439) was
  likewise stopped by PID. No process was killed by name or pattern.

## Evidence

- `raw.json`: 20 runs — marks, nav/paint, per-group bytes and last-ends,
  full waterfalls (CDP + Resource Timing), long tasks, LoAF top scripts,
  `warmed`, screenshots paths, medians block.
- `shots/*.png`: 20 opening-sheet captures at `rtd:load` (390×844).
- `measure.mjs`: the harness (fresh context per run, CDP network + CPU
  emulation, range-server self-serve unless `--url` is given).
