# markers-ship — PR #465 / commit b31f97230 — Mac job 364

Branch in this worktree: `mac/markers-ship2`, HEAD at start `b31f972301b7eed5940eda7ff5873d452f6f2515`
(task's `ao/vehicle-capsules/tighter-v5` merged main tip). Ports used: `PORT=8788`, `LIVE_PORT=8789` (already exported).
Servers: `npm run dev` (site, 8788) + `npm run dev:live` (Live relay, 8789), started in this job only.
Real RTD data build, real Live relay — **no synthetic/injected vehicles** (no `qa.drawSnapshot` used in `capture-real.mjs`).

## 1) `npm ci` + `npm run build:data`

- `npm ci`: exit 0 (`added 73 packages`).
- `npm run build:data`: exit 0. Key lines (full log: `build-data.log`):
  - `Checking counts against 2026-12-12T12:10:01.537Z`
  - `web map: System Map v2026 (941d6614b0cf4ece851cad9960e295e7), 11 layers`
  - `Wrote public/data in 422.6 s` — 245 landmarks, 77 stations, 7527 stops earlier in log line `7527 stops`, 118 routes, 9 rail…
  - `Cut 7427 sheet tiles and unpacked 7733 ground tiles into public/tiles`
  - `live-tiles: 16 tiles from routes bounds [-105.58406, 39.4565, -104.66933, 40.20672]`
- Effect on tracked files: `build:data` rewrote the poster drawing hash in `public/index.html` (1 line).
  That file was **reverted after capture** (`git checkout -- public/index.html`) so this results branch carries
  no stray hash-only change; `public/data/`, `public/tiles/`, `public/vendor/`, `public/poster/` are gitignored build output.

## 2) `npm test` — FAIL (1 failure)

Full log: `test.log` (288K). Summary verbatim:

```
1..1348
# tests 1348
# suites 0
# pass 1344
# fail 1
# cancelled 0
# skipped 3
# todo 0
# duration_ms 30721.662917
```

Exit code 1. The single failure, verbatim:

```
not ok 530 - enabling during tile loading and changing theme restore vehicles with recolored images
  ---
  duration_ms: 32.21025
  type: 'test'
  location: '/Users/myagent/mac-jobs.noindex/364/wt/test/live-map-ui.test.mjs:8:1'
  failureType: 'testCodeFailure'
  error: |-
    five vehicle layers, three Live 2b alert layers and two Go layers, pill and pointer (#400)
    
    13 !== 10
    
  code: 'ERR_ASSERTION'
  name: 'AssertionError'
  expected: 10
  actual: 13
  operator: 'strictEqual'
  stack: |-
    TestContext.<anonymous> (file:///Users/myagent/mac-jobs.noindex/364/wt/test/live-map-ui.test.mjs:63:10)
    async Test.run (node:internal/test_runner/test:1054:7)
    async startSubtestAfterBootstrap (node:internal/test_runner/harness:296:3)
  ...
```

i.e. the test at `test/live-map-ui.test.mjs:63` expects 10 layers matching its count but finds 13
(vehicle layers are now 8 in `vehicleLayers()` + 3 alert + 2 Go = 13 — the test's hardcoded "five vehicle layers"
wording/count has not been updated for the v5 layer set). This is a test-count failure, not a capture failure;
no code was changed in this job.

Skipped (3): `# SKIP` on tests 751, 752, 754 in `test.log` (second script waits, orphan lock, over-cap kill).

## 3) Captures (real Live, iPhone 14 Chromium 3x, modelled on `mac-checks/markers-capsule/cap.mjs` minus injection)

Script: `capture-real.mjs` (this folder). It sets `localStorage live=on`, waits for `sheetsReady`,
waits for the real `live-vehicles` source to hold vehicles, waits tiles loaded + 2.5s, then screenshots.
Views: Union `[16, 39.7551, -105.0025]`, downtown `[13, 39.7510, -104.9900]`, region `[11, 39.7050, -104.9800]`
(same coordinates as `mac-checks/markers-capsule/cap.mjs`).

| Capture | Path | Live source total | Unique vehicles in view | By mode | Rendered (deduped by layer+id) | Live button |
|---|---|---|---|---|---|---|
| Union z16 light | `qa/.scratch/markers-ship/union-z16-light.png` | 39 | 9 | bus 6, rail 3 | live-buses 7, live-bus-tips 7, live-trains 3, live-train-tips 3 | `Live, just now` |
| Union z16 dark | `qa/.scratch/markers-ship/union-z16-dark.png` | 28 | 6 | bus 4, rail 2 | live-buses 4, live-bus-tips 4, live-trains 2, live-train-tips 2 | `Live, just now` |
| Downtown z13 light | `qa/.scratch/markers-ship/downtown-z13-light.png` | 168 | 46 | bus 40, rail 6 | live-buses 40, live-bus-tips 40, live-trains 6, live-train-tips 6 (+alert layers) | `Live, 1 min ago` |
| Downtown z13 dark | `qa/.scratch/markers-ship/downtown-z13-dark.png` | 160 | 42 | bus 36, rail 6 | live-buses 36, live-bus-tips 36, live-trains 6, live-train-tips 6 (+alert layers) | `Live, just now` |
| Region z11 light | `qa/.scratch/markers-ship/region-z11-light.png` | 517 | 116 | rail 15, bus 101 | live-trains 16, live-train-tips 16, live-bus-dot-headings 106 | `Live, just now` (+ toast `Zoom in for route numbers.`) |
| Region z11 dark | `qa/.scratch/markers-ship/region-z11-dark.png` | 506 | 113 | rail 15, bus 98 | live-trains 16, live-train-tips 16, live-bus-dot-headings 102 | `Live, just now` (+ same toast) |

Machine-readable detail (samples with route/mode/bearing/pill/dot/tipOff per vehicle): `capture-report.json`.
Console/page errors during capture: **0 pageerrors and 0 console errors in every view/theme**
(`pageErrorsThisView: []`, `consoleErrorsThisView: []` for all 6 entries). Live vehicle counts >0 at z13 and z16 as expected
(and also z11, since the source is metro-wide and ~100 vehicles fall in the region view).

Enlarged crops (2x nearest-neighbour) made only for visual inspection: `crop-*.png` (6 files).

## 4) Comparison vs approved v5

**Reference files not available on this Mac:** both
`/srv/projects/internal-site/public/markers-capsule/sheet-light-v5.png` and `sheet-dark-v5.png`
return `No such file or directory` (`/srv` does not exist here). A pixel-to-pixel comparison against those
panels was therefore **not possible in this job**. The check below is (a) my own visual inspection of the
6 PNGs + crops, against (b) the task's parenthetical description of the approved panels
("capsules with orbiting pointers, joined-heading dot noses, dark rims") and (c) the v5 design as written in
`DESIGN.md:417-425` and `docs/decision-log.md:3-13` at this commit (level-text capsules, tighter even padding;
z10–12 bus dot = short attached heading nose, plain circle if heading unknown; below z10 round;
dark bus dots full fill, thinner softer/muted rim, no shadow).

Zoom gates in code (`public/js/live.js`): bus capsules from `NUMBERS_FROM=12`, train capsules from
`TRAINS_FROM=9.75`, bus dot-heading layer z10–<12 (`live-bus-dot-headings`). So "dot noses" apply only at z11
of these captures; at z13/z16 bus dots are replaced by capsules (N/A, not a fail).

### Per-capture verdicts (visual)

| Capture | Capsules present | Pointers correct (orbiting) | Dot noses joined | Dark rims |
|---|---|---|---|---|
| union-z16-light | **PASS** — 0, FF, 15, 43, FR bus capsules + E/W/A rail, level white text | **PASS** — white triangles sit just past capsule edges on the heading side (e.g. 6 SW, FF SE, 43 NE, FR N) | N/A (z16: no bus dots) | **PASS** — capsules have a clear black/dark outline |
| union-z16-dark | **PASS** — FR, 43×2 bus; W, E, 6 rail/bus capsules | **PASS** — white triangles past edges (W NE, FR NE, 43 E/N) | N/A (z16) | **FAIL literal / PASS v5-theme** — capsule rim is light (white) on dark, by design `live-markers.js:53` dark theme `rgba(240,244,250,0.92)`. There is no dark rim on the dark map. |
| downtown-z13-light | **PASS** — ~40 bus capsules (FR, 43, 38, 15L, 83L…) + 6 rail (A/G/N/E…) | **PASS** — orbiting triangles visible on many sides (38 N, 43 NW, 0 SW, FR SE/N…); some hidden inside stacks, as expected | N/A (z13 ≥12: bus capsules) | **PASS** — dark/black capsule outlines throughout |
| downtown-z13-dark | **PASS** — FR, 15L, 83L, 38, 43… + rail | **PASS** — white triangles at edges (38 N, 43 N, 20 SE, FR SE) | N/A (z13) | **FAIL literal / PASS v5-theme** — white/light capsule rims on dark (same line 53) |
| region-z11-light | **PASS (rail)** — round single-letter rail capsules E/W/T/C; bus capsules absent below z12 by design, buses are dots | **PASS (rail)** — white triangles past rail capsule edges (T and lower C point N in crop); buses use joined nose instead of separate pointer, by design | **PASS** — bus dots are single joined teardrop silhouettes (circle + attached nose), rotated along their streets; no detached white pointers, no orbiters | **MIXED** — rail capsules: dark rim **PASS** (T/C black outline). Bus dots: rim is a thin **white** stroke in light theme (`live-markers.js:74` light `rgba(255,255,255,0.96)`), **FAIL literal** for dots |
| region-z11-dark | **PASS (rail)** — E/W/T/C capsules | **PASS (rail)** — triangles past edges (T N, E SE…); bus dots joined-nose as above | **PASS** — joined teardrops, same as light | **MIXED / closest to literal** — bus dots: thinner muted grey rim `#8995a5`, no shadow (`live-markers.js:73-74`), as v5 intends; rail capsules: light rim, **FAIL literal** |

Overall vs the approved-v5 *design* (code + DESIGN.md): the captures match it — level tighter capsules,
orbiting pointer triangles for capsules, joined heading noses for z11 bus dots, theme-appropriate rims.
Overall vs the task's literal phrase "dark rims" in **every** capture: **not met** — on the dark theme the
capsule rim is deliberately light, and light-theme bus dots have a white rim. If mini's approved
`sheet-dark-v5.png` was generated from this same code (it must have been — same `capsuleImage`/`dotImage`),
its dark panel will show the same light rims, so the literal phrase is best read as shorthand for the
light-panel dark capsule outlines / the dark-dot muted rim. **Mini should confirm against the actual
/srv panels; this Mac job could not open them.**

Notable non-marker observations (not v5 failures):
- union-z16-light: the E rail capsule at top-centre is partly covered by the Search/Live pill chrome.
- downtown captures: alert `!`/`X` badges overlay a few capsules (e.g. 43 under an X at z13) — alert layers unchanged in v5 (DESIGN.md:425).
- region captures: `Zoom in for route numbers.` toast is showing, as designed below z12.
- Some source features carry `bearing: 0` (see `capture-report.json` samples) and show a north pointer; whether
  that is a genuinely northbound/stationary vehicle or an unreported heading encoded as 0 cannot be told from
  the PNG alone and was not counted as a pointer failure.

## 5) Servers

Started in this job (exact PIDs recorded in `server-pids.txt` and in the job transcript):
site npm `9153` (dev.mjs `9170`, wrangler `9173/9174`, workerd `9215/9216`),
live npm `9218` (dev.mjs `9234`, wrangler `9236/9238`, workerd `9244/9259`).
Stopped with `kill -TERM 9153 9218` (exact npm PIDs only, no pkill/killall, no kill-by-port).
Afterwards `ps` showed none of 9153/9170/9173/9174/9215/9216/9218/9234/9236/9238/9244/9259 alive,
and `lsof` showed nothing listening on 8788 or 8789.

Logs: `dev-site.log`, `dev-live.log` (live relay logged repeated `live vehicles: source=public reason=no-key` polls, no errors).
