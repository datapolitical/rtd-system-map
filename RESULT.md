# Confirm z12 blank (job 609 claim): artifact of stale local tiles, not the live map, not the renderer

Verdict in one line — **Fixes the silent-stale-tiles path that blanked z11.8–12.9 locally: `npm run dev` now recuts tiles that no longer match `drawingTileZooms` before serving (see below). The live site at HEAD draws transit at every tested zoom on the real GPU; the blank reproduced locally in both real GPU and headless SwiftShader, and vanished after recutting tiles.**

Evidence PNGs (390×844 viewport, deviceScaleFactor 2): `qa/z12-confirm/`
(`live-light-union-z12.5.png`, `before-/after-local-light-union-z12.5.png`,
`before-/after-local-dark-ninemile-z12.5.png`). I read these five PNGs myself:
live and after-local show the rail lines in colour (`Union Station` A/B/G/N/C/E/W
fan, R line at Nine Mile); before-local shows only ground, roads and `DENVER`.

## What was run

- Real renderer: Playwright Chromium, **headed**, `browserName: chromium`,
  WebGL probe `ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro)` — the Mac's GPU.
  Viewport 390×844, light + dark, Union Station (−105.001775, 39.754278),
  Nine Mile (−104.845327, 39.65785) and Downtown Boulder (−105.2765, 40.0170),
  zooms 11.8, 12.0, 12.5, 12.9, 13.1. Judged by pixels: share of saturated
  (max−min channel > 70) pixels in the map crop (y 14–82% of frame).
- Same matrix again headless with `--use-angle=swiftshader`
  (SwiftShader Vulkan software GL), and again locally after the tile recut.
- Direct-load network captures (fresh context per view, no zoom-jump churn):
  every `/tiles/sheet-*` response's status, content-type and first body bytes.
- Servers: local `npm run dev` on PORT=8788 and `npm run dev:live` on
  LIVE_PORT=8789 (exact PIDs recorded in the job log, stopped at the end);
  live site `https://map.chrisfnicholson.com/` (deploy manifest commit
  `673f0fe5…`, i.e. this branch's base HEAD).
- Job 609's branch `mac/gh-160-band12-14b`: `git fetch origin` reports
  "couldn't find remote ref" — its evidence was not present to fetch.

## Pixels (saturated share of map crop, %)

Live, real GPU — transit present at **every** zoom/place/theme:

| place | theme | 11.8 | 12.0 | 12.5 | 12.9 | 13.1 |
|---|---|---|---|---|---|---|
| Union | light | 7.48 | 7.94 | 8.79 | 8.95 | 9.72 |
| Union | dark | 6.57 | 7.22 | 8.11 | 8.28 | 9.02 |
| Nine Mile | light | 3.36 | 2.00 | 2.29 | 2.33 | 2.03 |
| Nine Mile | dark | 1.25 | 1.30 | 1.57 | 1.71 | 1.44 |
| Boulder | light | 1.97 | 1.49 | 1.58 | 1.45 | 1.28 |
| Boulder | dark | 1.36 | 1.23 | 1.20 | 1.30 | 1.14 |

Local server (HEAD code over the worktree's on-disk tiles), real GPU —
**0.00 at 11.8, 12.0, 12.5 and 12.9 in all six place/theme rows; present again
at 13.1** (e.g. Union light 9.85, matching live shape). After `node scripts/tiles.mjs`
local matches live (Union light z12.5: 0.00 → 9.03; Nine Mile dark z12.5: 0.00 → 1.60).

Headless SwiftShader is pixel-identical to the real GPU on this matrix
(no cell differs by ≥0.3 percentage points): live draws, stale-local blanks.
**The renderer is not the cause; the blank is whatever the tiles on disk are.**

## Network: no 404s — missing tiles come back as index HTML with status 200

Direct loads at z12.5, Union (light) — the page requests exactly:

```
200 /tiles/sheet-2/12/853/1553.pbf
200 /tiles/sheet-2/12/853/1554.pbf
```

- Live: body is protobuf (`…_geojsonTileLayer`). Transit draws.
- Local (stale tiles): same URLs return **200 with body `<!doctype html>`** —
  the SPA fallback serving `index.html` (wrangler locally; Cloudflare Pages
  does the same live for a genuinely absent tile, verified at
  `/tiles/sheet-2/12/0/0.pbf`). MapLibre cannot parse it, so the band is empty.
  No drawing tile returned an HTTP 404 in any direct load.

Same pattern at z11.8 (`/tiles/sheet-1.5/11/426/776.pbf`, `…/777.pbf` → HTML
locally, protobuf live) and z12.5 Nine Mile dark
(`/tiles/sheet-2/12/854/1555.pbf`, `855/1555`, `854/1556`, `855/1556` → HTML locally).

## Cause

HEAD's `drawingTileZooms` (`public/js/sheets/style.js:25`, #530/#532) advertises
a finer cut for wide drawings: sheet-0 to z9, sheet-1 to z10, sheet-1.5 to z11,
sheet-2 to z12. `scripts/tiles.mjs` cuts exactly that, and the live deploy
(rebuilt at deploy time from HEAD `673f0fe5`) serves those tiles — live is fine.

This worktree's `public/tiles/` is the copied Dec-12 mini build, cut **before**
#530 (maxzoom = floor(drawing zoom) − 1 everywhere): sheet-2 only z11, sheet-1.5
only z10, sheet-1 only z9, sheet-0 only z0–7. Serving HEAD code over it blanks
11.8–12.9 (and, by the same token, the other wide bands below 11.8). Job 609 ran
headless against such a local build, so its "12.0–12.9 NO transit" report is
exactly reproducible — on any renderer — from stale tiles, not from the map code
being deployed. `node scripts/publish-check.mjs` already named every missing zoom
(`sheet-2 needs tile zooms [11, 12], found [11]`, etc.) and now passes the tile
check after the recut in ~5 s (`Cut 7791 sheet tiles and unpacked 7733 ground`).
Recut counts: sheet-2 now z11 (42) + z12 (104); `public/` holds 16,155 files
actual, 16,121 estimated by `scripts/file-count.mjs` — under the 18,000 limit.
No network fact is hardcoded; zooms still derive from `DRAWINGS`/`drawingTileZooms`.

The gap that let this present as a P0: publish-check guards **deploys**, but
`npm run dev` (and every QA/server-of-your-own run) served the stale tiles
silently, with the SPA fallback hiding even the 404.

## Fix (this commit)

- `scripts/lib/tile-zooms.mjs`: `staleTiles(tileRoot, dataRoot)` — true only when
  `tileZoomProblems` is non-empty **and** every drawing GeoJSON is present in
  `public/data/` to cut from (a fresh checkout with no built data is not stale).
- `scripts/dev.mjs`: for the site server only, before spawning wrangler, recut
  via `scripts/tiles.mjs` when `staleTiles` is true, logging each problem;
  abort serving if the recut fails. Live-relay dev is unchanged.
- `test/tile-zooms-check.test.mjs`: three new tests — stale sheet-2-at-z11-only
  with data on hand is flagged; matching tiles are not; missing data is not
  flagged; and `dev.mjs` checks before wrangler starts. Without the fix the file
  fails at import (`does not provide an export named 'staleTiles'`).

Verification: `node --test test/tile-zooms-check.test.mjs test/ports.test.mjs`
(12 pass); full `npm test` (**1535 tests, 1532 pass, 0 fail, 3 skipped**);
end-to-end: deleted `sheet-2/12` + `sheet-1.5/11`, restarted `npm run dev`,
log shows both problems, `Cut 7791 sheet tiles…`, folders restored, then served.

Checks correction for job 609's finding: treat a blank band on a **local** server
as a tiles-vs-style mismatch until publish-check's tile-zoom list is clean —
check the response *body* (SPA fallback returns 200 HTML), not just status, and
not the renderer. Headless vs GPU made no difference here (SwiftShader ≡ M2 Pro).
