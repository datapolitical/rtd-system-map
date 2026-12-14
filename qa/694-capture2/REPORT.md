# #694 / PR #698 rerun — consistent-build line check, 2026-12-14

Checkout: branch `mac/698-lines` at `b5f0c09b` (PR #698 base; same code as
`origin/main 1886216c`). Harness: `capture.mjs` in this folder (copied from
`qa/694-capture`, URL passed explicitly). One run = one server + one engine:
first visit in a fresh context, then a return visit (second page, same
context) after polling the service-worker page cache for `/`, at 390×844,
deviceScaleFactor 2, light theme. Times are the page's own marks
(`rtd:load` = `sheetsready`); `sheetsready` alone was not treated as proof —
every PNG was counted (saturated pixels) and read by eye.

## Verdict (read this first)

**PASS — coloured transit lines draw in every cell.** After a consistent
rebuild (`npm run build:sheets`), all 8 matrix cells (cold-200 and 206 ×
Chromium and WebKit × first and return/SW) draw the full map including
coloured rail/bus lines, stations and station labels, with no "Loading…"
left on screen. Saturated-pixel share is **4.22%** in every matrix cell
(prior ground-only capture: 0.00%; loose-tiles control: 4.13% then, 4.22%
now). PNGs are pixel-identical per engine across servers, visits and the
loose control (Chromium md5 `5a45fc01…`, WebKit md5 `1c3e23b8…`), which is
the strongest form of the A-vs-B equivalence claim.

## Consistent build (this job's prerequisite)

- `npm run build:sheets` completed (vendor, sheets, tiles, live-tiles,
  pack-tiles `--remove-loose`, poster-build): "Cut 7791 sheet tiles …
  packed 15516 tiles into 24 PMTiles archives", poster rewritten into
  `public/index.html`. A first foreground attempt was killed by a 600 s
  shell timeout mid-`sheets.mjs`; rerun in background to completion.
- Verification before capturing: **24/24 stamped `.pmtiles` filenames in
  `public/index.html` exist on disk** (24 on disk, 0 missing, 0 extra);
  `public/tiles/archives.json` lists the same 24 files. Opening sheet is now
  `sheet-1-overview-217174177b71.pmtiles` (was the missing
  `sheet-1-overview-bd56674efc98.pmtiles` in `qa/694-capture`).
  `data-drawing` in index.html now matches `public/data/sheets.json`.
- `node scripts/publish-check.mjs` exits 1 for one unrelated reason only:
  `public/data/meta.json`'s build-data code fingerprint predates HEAD code
  (`built 2026-12-12`), i.e. a `build:data` would be needed for deploy —
  the stamp/archive check itself passes (no stamp complaint). Per the job
  instruction, `build:data` was not run because `build:sheets` fixed the
  stamps.
- The rebuild modified committed `public/index.html`, `public/og.png` and
  `public/icons/*` (poster/icon redraw); those are committed with this
  evidence so the stamped build is reproducible from the branch.

## One-line verdicts (matrix)

| Cell | Verdict |
|---|---|
| A cold-200, Chromium, first | Lines drawn (4.22% saturated), no Loading — PASS. |
| A cold-200, Chromium, return (SW) | Lines drawn via SW range cache (13 ranges), no Loading — PASS. |
| A cold-200, WebKit, first | Lines drawn, no Loading — PASS. |
| A cold-200, WebKit, return (SW) | Lines drawn via SW range cache (13 ranges), no Loading — PASS. |
| B 206, Chromium, first | Lines drawn, no Loading — PASS. |
| B 206, Chromium, return (SW) | Lines drawn via SW range cache (13 ranges), no Loading — PASS. |
| B 206, WebKit, first | Lines drawn, no Loading — PASS. |
| B 206, WebKit, return (SW) | Lines drawn via SW range cache (13 ranges), no Loading — PASS. |
| Control `?tiles=loose`, Chromium, first+return (not a matrix cell) | Full map drawn incl. lines/stations; PNG pixel-identical to matrix Chromium cells. |

## Matrix timings (ms, page marks, `rtd:load` = ready)

Unthrottled localhost; wall = goto→screenshot in the harness (includes idle
wait + 1.5 s settle). Full records in the per-run JSON files.

| Server | Engine | Visit | FCP | `rtd:main` | map-made | **ready** | idle | Wall | SW-controlled | `.pmtiles` page-side |
|---|---|---|---|---|---|---|---|---|---|---|
| A cold-200 | Chromium | first | 196 | 157 | 244 | **516** | 536 | 2,286 | yes | 200×12, 206×1 |
| A cold-200 | Chromium | return | 56 | 37 | 84 | **334** | 354 | 2,033 | yes (`/sw.js`) | 206×13 |
| A cold-200 | WebKit | first | 78 | 142 | 240 | **540** | 567 | 2,309 | yes | 200×13 |
| A cold-200 | WebKit | return | 385 | 71 | 167 | **648** | 676 | 2,296 | yes (`/sw.js`) | 206×13 |
| B 206 | Chromium | first | 88 | 56 | 110 | **350** | 369 | 2,083 | yes | 206×13 |
| B 206 | Chromium | return | 52 | 36 | 87 | **331** | 345 | 2,078 | yes (`/sw.js`) | 206×13 |
| B 206 | WebKit | first | 68 | 117 | 184 | **450** | 477 | 2,191 | yes | 206×13 |
| B 206 | WebKit | return | 401 | 70 | 156 | **664** | 691 | 2,425 | yes (`/sw.js`) | 206×13 |

Control `?tiles=loose` (B, Chromium): first ready 341 ms / return 324 ms, no
`.pmtiles` requests (loose `.pbf` instead). Return visits in all cells are
second pages in the same context after the page cache held `/` (38 files)
and the SW range cache `sheets-pmtiles-ranges-v1` held 13 entries, i.e.
genuinely SW-served. Cold-200 ready times are in the same range as 206
locally (unthrottled localhost; not comparable to the throttled
loadspeed-1214 profile, and no throttle supplement was run in this rerun —
the prior throttled supplement was ground-only and superseded).

## Pixel evidence (read by eye + counted)

PNGs are 780×1688 (390×844 @2). Saturated-pixel share (max−min channel
> 70, sampled every 4th pixel; rail/bus line colours are saturated, the
ground palette is not):

| Capture set | Saturated | Reading |
|---|---|---|
| All 8 matrix cells + loose control (10 PNGs) | **4.22%** each (3472 sampled px) | Full map: ground, streets, coloured lines (A/B/C/E/G/N/R/T/W…), stations and station labels. No "Loading…". |
| Prior `qa/694-capture` matrix (stamp mismatch) | 0.00% | Ground+labels only — the failure this rerun fixes. |

File hashes: Chromium PNGs byte-identical across A/B/control and
first/return (`md5 5a45fc01…`); WebKit likewise (`1c3e23b8…`). Two PNGs
were read by eye (A-Chromium-first, B-WebKit-return): full coloured lines
in both.

## Servers

- **A cold-200**: `npm run dev` (`PORT=8790`, wrangler pages dev over
  `public/`; npm PID 1893, subtree 1911/2032/2033/2034/2036/2040/2041).
  Curl probe with `Range: bytes=0-16383`: both
  `sheet-1-overview-217174177b71.pmtiles` and
  `ground-overview-5bf22d7553b4.pmtiles` answer
  **200, chunked, whole file** (no `Content-Range`) — the cold-200 shape the
  #694 fix handles. Tiles were already fresh, so dev's stale-tile recut did
  not trigger.
- **B 206**: `node qa/perf/serve-range.mjs public 8791` (PID 2601). Curl
  probe: both archives answer **206** with `Content-Range: bytes
  0-16383/<size>`, length 16384.
- **`npm run dev:live` was not run**: its assigned port (8791) is server B's
  port in this matrix, and the opening Network view does not depend on the
  Live relay (prior capture established the same). LIVE_PORT=8791 was used
  for B instead; nothing in the sheet-tile claim depends on Live.
- Both servers were stopped by exact PID at the end of the job.

## Errors noted (not failures)

- Server B cells (and the loose control on B) log 3 console
  "404 (Not Found)" resource errors per visit; server A cells log none.
  The 404s are non-tile resources the wrangler SPA/asset handling masks on
  A (present identically in the loose control, which draws the identical
  PNG); all 13 `.pmtiles` page-side responses per B visit are 206 and the
  pixels are identical to A, so they do not affect the verdict. Their URLs
  were not isolated in this harness.
- No page errors, no failed requests, no stuck Loading in any cell
  (`loadingVisible: null` everywhere).

## Limits

- No real iPhone: WebKit is Playwright WebKit with an iPhone UA at 390×844;
  Chromium uses the repo's Metal-GPU args (`qa/perf/browser-args.mjs`).
- Light theme, opening view only (no pan/zoom, no dark captures); n=1 per
  cell. Unthrottled localhost — a mechanism/equivalence check, not a
  loadspeed re-measurement.
- `build:sheets` redrew sheets from the on-disk RTD data copy; the
  build-data code fingerprint in `meta.json` still predates HEAD (see
  Consistent build) — irrelevant to this capture, relevant to deploy.

## Files

- `capture.mjs` — harness (`--server=… --browser=chromium|webkit --url=…`).
- `A-cold200-{chromium,webkit}-{first,return}.png` + `{…}.json`.
- `B-206-{chromium,webkit}-{first,return}.png` + `{…}.json`.
- `control-loose-B206-chromium-{first,return}.png` + `.json` (control).
