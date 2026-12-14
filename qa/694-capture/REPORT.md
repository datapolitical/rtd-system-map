# #694 / PR #698 capture verification — cold-200 range slicing, 2026-12-14

Checkout: branch `mac/698-capture` at `3dc1dc4f` ("Fixes #694: slice whole-file
range answers…", the PR #698 base, already pushed on mini). Harness:
`capture.mjs` in this folder. One run = one server + one engine: first visit in
a fresh context, then a return visit (second page, same context) after polling
the service-worker page cache for `/`, at 390×844, deviceScaleFactor 2, light
theme. Times are the page's own marks (`rtd:load` = `sheetsready`, as in
`qa/loadspeed-1214`); `sheetsready` alone was **not** treated as proof of
drawing — every PNG below was read by eye and by pixel counts.

## Verdict (read this first)

**Not a full pass in this worktree — and not a sketch-only failure either.**
In all 8 matrix cells the ground, streets and place labels draw, with no
"Loading…" sketch left on screen; the coloured transit **lines do not draw in
any cell**. The blocker is a data/stamp mismatch in this worktree's copied
`public/` build, not the range handling under test: the archive the committed
`public/index.html` stamps for the opening sheet
(`sheet-1-overview-bd56674efc98.pmtiles`) does not exist on disk (the built
archive is `sheet-1-overview-75780a54d56c.pmtiles`), so every sheet-tile read
fails (404 on server B, 200+HTML/416 via slicing on server A) identically on
both servers. A loose-tiles control on the same server/browser draws the full
map including lines, which isolates the blocker to that stamp/archive name.

What *is* verified: the existing ground archive (the PMTiles range path from
the #694 incident, whose stamped name does exist) renders **pixel-identically**
under cold-200 and under 206, on first and on (service-worker-controlled)
return visits, in both engines — where the pre-fix code stranded the map on
the sketch (`qa/694-loading/before-cold200-light.png`).

## One-line verdicts (matrix)

| Cell | Verdict |
|---|---|
| A cold-200, Chromium, first | Ground+labels drawn, lines absent (stamped sheet archive missing) — partial. |
| A cold-200, Chromium, return (SW) | Ground+labels drawn via SW range cache, lines absent — partial. |
| A cold-200, WebKit, first | Ground+labels drawn, lines absent (stamped sheet archive missing) — partial. |
| A cold-200, WebKit, return (SW) | Ground+labels drawn via SW range cache, lines absent — partial. |
| B 206, Chromium, first | Ground+labels drawn, lines absent (stamped sheet archive 404) — partial. |
| B 206, Chromium, return (SW) | Ground+labels drawn, lines absent — partial. |
| B 206, WebKit, first | Ground+labels drawn, lines absent (stamped sheet archive 404) — partial. |
| B 206, WebKit, return (SW) | Ground+labels drawn, lines absent — partial. |
| Control `?tiles=loose`, Chromium, first+return (not a matrix cell) | Full map drawn incl. lines/stations — drawing code is fine; blocker is the pmtiles stamp. |
| B 206 throttled (4×CPU+Fast4G), Chromium (timing supplement) | Ground drawn, lines absent; first 4,756 ms / return 613 ms — not worse than the loadspeed baselines (see Timing). |

## Matrix timings (ms, page marks, `rtd:load` = ready)

Unthrottled localhost unless stated. Wall = goto→screenshot in the harness
(includes waiting for idle + 1.5 s settle, so it is not the comparable number;
`ready` is). Full records, console errors and response lists: the per-run
JSON files in this folder. Baselines from `qa/loadspeed-1214/REPORT.md`
(live site, 390×844 Chromium, CPU 4×, Fast 4G, median of 5, light):
first ready **5,854** (5,674–5,884), return ready **1,286** (1,262–1,526).

| Server | Engine | Visit | FCP | `rtd:main` | map-made | **ready** | idle | Wall | SW-controlled | `.pmtiles` page-side | SW range cache (return) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| A cold-200 | Chromium | first | 160 | 143 | 252 | **376** | 378 | 2,091 | yes* | 200×12, 206×1 | — |
| A cold-200 | Chromium | return | 44 | 38 | 93 | **231** | 233 | 1,829 | yes (`/sw.js`) | 206×7, 416×6 | 7 |
| A cold-200 | WebKit | first | 120 | 187 | 295 | **564** | 578 | 2,187 | yes* | 200×13 | — |
| A cold-200 | WebKit | return | 410 | 73 | 179 | **546** | 548 | 2,133 | yes (`/sw.js`) | 206×7, 416×6 | 7 |
| B 206 | Chromium | first | 148 | 115 | 179 | **312** | 315 | 2,041 | yes* | 206×6, 404×7 | — |
| B 206 | Chromium | return | 56 | 37 | 85 | **213** | 220 | 1,910 | yes (`/sw.js`) | 206×6, 404×7 | 6 |
| B 206 | WebKit | first | 77 | 131 | 217 | **387** | 389 | 2,151 | yes* | 206×6, 404×7 | — |
| B 206 | WebKit | return | 390 | 68 | 157 | **532** | 546 | 2,292 | yes (`/sw.js`) | 206×6, 404×7 | 6 |

\* Controlled already on first visits in these local runs (worker installs +
`skipWaiting`/`clients.claim` fast on localhost); returns are second pages in
the same context after the page cache held `/` (37 files), i.e. genuinely
SW-served. "Page-side" statuses are what the page sees (after SW slicing/
replay); the server-side answers were probed with curl below.

Supplementary throttled run (same profile as loadspeed-1214: CDP CPU 4× +
Fast 4G 1.6 Mbps/150 ms, Chromium, server B, n=1): first ready **4,756 ms**
(FCP 404, main 3,672, map-made 4,392) and return ready **613 ms**
(44→ main 153, map-made 263) — both under the loadspeed light medians/ranges
quoted above. Caveats that keep this from being a like-for-like pass: n=1, not
a median of 5; localhost origin behind CDP emulation, not the live edge; and
the throttled build is ground-only (sheet tiles fail fast instead of
transferring/decoding), so it does less work than the live first visit.
Server A was not throttled: at 1.6 Mbps a cold-200 answer sends the whole
1.7 MB ground archive per requested range, so its time would measure repeated
whole-file transfers, not the slicing mechanism.

All unthrottled ready times are far below the 5.9 s / 1.3 s baselines, but
that profile (unthrottled localhost, no CPU throttle) is **not comparable** to
loadspeed-1214 and is reported only as the local mechanism check.

## Pixel evidence (read by eye + counted)

PNGs are 780×1688 (390×844 @2). Saturated-pixel share (max−min channel
> 70, sampled every 4th pixel; rail/bus line colours are saturated, the
ground palette is not):

| Capture set | Saturated | Reading |
|---|---|---|
| All 8 matrix cells | **0.00%** | Ground, streets, place labels (DENVER, LITTLETON…); **no transit lines, no "Loading…"**. |
| Control `?tiles=loose` first+return | **4.13%** | Full map: coloured lines (A/B/C/E/G/N…), stations and station labels. |

File hashes make the A-vs-B point without eyeballing: Chromium ground PNGs
are byte-identical across servers and visits (`md5 b63208c4…` for
A-first, A-return, B-first, B-return); WebKit likewise (`392d1464…`).
First and return PNGs are identical within each server/engine pair.
The throttled first PNG differs only trivially (`35a5cbd8…`, same reading).

## Servers

- **A cold-200**: `npm run dev` (`PORT=8794`, wrangler pages dev over
  `public/`). Curl probe with `Range: bytes=0-16383`: the existing ground
  archive answers **200, whole file** (1,717,918-byte file, chunked, no
  `Content-Range`) — i.e. wrangler/Pages-style cold answers, exactly the
  server the fix is for. The stamped (missing) sheet archive answers
  **200 `text/html`**, the `index.html` SPA fallback (same ETag/size as `/`).
  `npm run dev` also auto-recut tiles on startup (its stale-tile guard):
  "Cut 7791 sheet tiles … packed 15516 tiles into 24 PMTiles archives" —
  this rewrote only gitignored `public/tiles/**` + `archives.json`.
- **B 206**: existing `qa/perf/serve-range.mjs public 8794` (repo harness),
  stopped/started on the same assigned port sequentially (exact PIDs only).
  Curl probe: ground archive answers **206** `Content-Range: bytes
  0-16383/1717918`, length 16384; stamped sheet archive answers **404**.
- **`npm run dev:live` could not run**: attempted with `LIVE_PORT=8795`;
  wrangler reported `Address already in use (localhost:8795)`. Port 8795 is
  held by a pre-existing node process (PID 56307 at the time, serving the
  "Work status" page) that is not this job's — it was not killed or touched.
  The opening Network view draws without the live relay in all cells above;
  nothing in this matrix depends on Live.

## The stamp mismatch (evidence, not a claim of pass)

- Committed `public/index.html` stamps poster `data-drawing=
  f32a3848…`, while `public/data/sheets.json` says `drawing=23b58f95…`,
  `code=f385a644…`, and `public/data/meta.json` says `code=3a1f5e5e…`,
  built `2026-12-12T20:18:04Z`.
- Stamped archives: 24. Built `public/tiles/archives.json` after the dev
  recut: 24. **Matching: 12. Missing stamps: 12** (all `sheet-*`, plus
  `routes-0/1/1.5`). The opening view needs `ground` (stamp matches:
  `ground-overview-5bf22d7553b4.pmtiles` exists — hence ground draws) and
  `sheet-1` at z10 (stamp `sheet-1-overview-bd56674efc98.pmtiles` missing;
  built file is `sheet-1-overview-75780a54d56c.pmtiles` — hence no lines).
  Direct stamped ranges for sheet-1 tiles (e.g. bytes 321818–335737 inside
  the missing archive) are also meaningless against the built archive.
- Before the dev recut the copy was worse: no `.pmtiles` files and no
  `archives.json` on disk at all, and loose `sheet-1` held z9 only. The
  recut fixed loose zoom coverage and `archives.json`, but not the stamps
  baked into the committed `index.html` (that needs a poster rebuild, which
  would rewrite a committed file — deliberately not done in this capture job).
- Failure shape per server follows from the missing file, not from slicing:
  on B the sheet reads are plain 404s; on A the SPA-fallback HTML is sliced
  by the fixed code (SW returns 416 for ranges past its end — the 6×416 per
  return visit, and the head warm-up's slices are empty), and the loader
  rejects the HTML as a PMTiles archive. Ground ranges, where the archive
  exists, decode correctly under both answers (206 on B; 200-sliced in the
  head warm-up, the loader and the SW on A — SW range cache holds 7 entries
  after an A return vs 6 on B; the page cache held `/` (37 files) after the
  first visit in both).
- Console/page errors per cell are the sheet-tile failures above
  (A: 8 tile `Error`s + 6×416 on return; B: 7×404 + tile errors per visit;
  WebKit first also logs one unhandled "Extra bytes past the end" rejection).
  No ground-decode errors were observed in any cell.

### Method note — a discarded pilot

The first A/Chromium pilot drew full lines. Investigation showed why: this
worktree's copied `public/vendor/` was missing `pmtiles.mjs` and
`fflate.mjs`, so `import('./pmtiles.js')` failed, the loader fell back to
`null`, and tiles were read loose — bypassing the PR's code path entirely.
`node scripts/vendor.mjs` (the normal build step, existing `node_modules`
only, no install) restored both files into gitignored `public/vendor/`, and
every capture above was (re)run after that, with the loader active. The
loose control below is the honest version of that accidental pilot, labelled
as a control rather than a matrix cell.

## Control (detector control, not a pass)

`control-loose-B206-chromium-{first,return}.png` (`?tiles=loose`, server B,
Chromium): full map — ground, coloured lines, stations, station labels —
ready 394 ms / 340 ms, no `.pmtiles` requests. Same browser, same server,
same drawing code; only the tile source differs. This is the control that
shows the matrix's ground-only result is the missing stamped archive, and
that "lines draw" would be visible in these captures if the stamped
archive existed (compare `qa/694-loading/after-*.png`, same ground-only
reading, and `before-cold200-light.png` for the pre-fix sketch).

## Limits

- No real iPhone: WebKit is Playwright WebKit with an iPhone UA at 390×844;
  Chromium uses the repo's Metal-GPU args (`qa/perf/browser-args.mjs`).
- Light theme and the opening view only (no pan/zoom, no dark captures);
  n=1 per cell (n=1 throttled supplement). The matrix is a mechanism check
  on the range path, not a loadspeed re-measurement.
- Live relay unavailable (8795 occupied, above); departures/Live layers are
  not part of the opening-sheet claim.
- To get a full-map pass for the sheet archives, rebuild the poster stamps
  from the built archives (`scripts/poster-build.mjs`, which rewrites
  committed `public/index.html`) in a build job and re-run this harness —
  expected to draw lines, by the loose-control evidence above, but that
  rebuilt-stamp configuration was not captured here.

## Files

- `capture.mjs` — harness (reuse: `--server=… --browser=chromium|webkit
  [--throttle=fast4gcpu4] --url=…`).
- `A-cold200-{chromium,webkit}-{first,return}.png` + `{…}.json` (timings,
  marks, SW caches, pmtiles statuses, console/page errors).
- `B-206-{chromium,webkit}-{first,return}.png` + `{…}.json`.
- `B-206-throttled-chromium-{first,return}.png` + `.json` (timing supplement).
- `control-loose-B206-chromium-{first,return}.png` + `.json` (control).
