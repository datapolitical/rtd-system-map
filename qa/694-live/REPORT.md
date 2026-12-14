# #694 live check after PR #698 — deploy run 49357343952

## Deploy wait

- Run: `49357343952` (workflow `Deploy`, ref `main`,
  <https://github.com/datapolitical/rtd-system-map/actions/runs/49357343952>),
  dispatched `2026-12-14T18:12:49Z`, head `1886216c34c7d0eb277c91a074ad809d641743ac`.
- Polled the GitHub API (`/repos/datapolitical/rtd-system-map/actions/runs/49357343952`)
  every 2 min from 18:34Z: `in_progress` at 18:34:52Z, 18:36:53Z, 18:38:53Z,
  18:40:54Z, then `completed` / `success` at 18:42:54Z poll (run
  `updated_at` `2026-12-14T18:41:03Z`, ~28 min after dispatch).
- Production URL confirmed from the repo before loading it:
  `functions/_middleware.js` sets `CANONICAL_HOST = 'map.chrisfnicholson.com'`,
  `README.md` links it as the live site, `.github/workflows/deploy.yml`
  confirms the live commit against
  `https://map.chrisfnicholson.com/deploy-manifest.json`, and
  `public/index.html` carries it as `og:url`. (`public/_headers` itself
  names no host.)
- Live manifest after the run: commit
  `1886216c34c7d0eb277c91a074ad809d641743ac`, branch `main`, built
  `2026-12-14T18:14:21.551Z`, deployed `2026-12-14T18:40:45.933Z`
  (`dirty: true` is the workflow's `--allow-dirty` build:data rewrite).

## Method

`check.mjs` (this folder): Playwright WebKit 26.0 and Chromium
140.0.7339.186 (swiftshader GL flags, as in `qa/playwright.config.mjs`),
viewport 390×844, `deviceScaleFactor` 2 (screenshots 780×1688), light
colour scheme, `serviceWorkers: 'allow'`, analytics stubbed via
`qa/lib/analytics.mjs`. Per engine, in one browser context: first visit,
wait for the service worker to be active and copies saved (after map
idle), close that page, then a return visit in a new page of the **same
context** — the SW-controlled visit. Chromium launched with software GL,
so its timings are not phone timings.

Per visit the script waits for `window.sheetsReady`, for `#poster`
(sketch + “Loading…”) to be removed, and for
`isStyleLoaded() && areTilesLoaded() && !isMoving()`, then waits out
`sheetsAll`, settles 1.2 s, screenshotted, and recorded diagnostics and
errors. Timings in `timings.json` are ms from navigation start;
`screenshotMs` includes that 1.2 s settle sleep. Pixel stats are in
`pixels.json` (195×422 downsample: HSV-saturated pixels S>0.4, and
pixels differing from the light ground colour).

## One line per cell

- webkit first — PASS: sheetsReady 1972 ms, poster gone 2193 ms,
  tiles/idle 6803 ms, screenshot 8102 ms; SW-controlled
  (`sw.js`, activated); 0 page/console/request errors; full map with
  coloured lines (see below).
- webkit return (same context, SW) — PASS: sheetsReady 957 ms, poster
  gone 1292 ms, tiles/idle 3790 ms, screenshot 5063 ms; SW-controlled;
  0 errors; full map with coloured lines.
- chromium first — PASS: sheetsReady 3251 ms, poster gone 3456 ms,
  tiles/idle 3458 ms, screenshot 5409 ms; SW-controlled; 0 errors;
  full map with coloured lines.
- chromium return (same context, SW) — PASS: sheetsReady 1282 ms,
  poster gone 1618 ms, tiles/idle 1619 ms, screenshot 3283 ms;
  SW-controlled (nav `responseEnd` 4 ms); 0 errors; full map with
  coloured lines.

## Visual / pixel evidence

All four captures were read by eye: ground tiles (roads, water, parks),
place and station labels, and saturated coloured transit lines with
station discs (A/B/C/E/G/N/R/T/W around Union Station) — not the pale
loading sketch, and no “Loading…” pill (`#loading` absent, `#poster`
removed in every diagnostics record). Zoom 10 at
39.719298/−105.001777 in all four.

Downsampled pixel stats (195×422): saturated (S>0.4) 4.321% (both
WebKit cells) and 4.323% (both Chromium cells); non-ground 38.7%
(WebKit) / 39.21% (Chromium); ~10.1–10.3k unique colours. As a control,
the sketch-only `qa/694-loading/before-cold200-light.png` measures
12.98% non-ground, 0.000% saturated, 2153 unique colours — well
separated from these captures. First and return screenshots are
byte-identical within each engine (same md5 per pair in `pixels.json`).

## Honest limits

- Playwright WebKit/Chromium on this Mac, not a real iPhone/Safari;
  Chromium used software GL. Return-visit timing gains here (e.g.
  WebKit nav `responseEnd` 379 ms → 19 ms) show the SW answering, but
  are not phone timings.
- Chromium's `isStyleLoaded()/areTilesLoaded()` flicker: the
  wait-for-function gate passed before each screenshot, but the
  diagnostics snapshot ~1.2 s later read `false` for Chromium, and a
  follow-up 2 s-interval sample up to 10 s after ready flickered
  between true/false while the poster stayed gone and the map stayed
  fully drawn — so those booleans are a transient gate, and the
  screenshots above are the load-bearing evidence for “full map draws”.
- No local dev servers were started for this live-only check, so there
  was nothing to stop.

## Files

- `webkit-first.png`, `webkit-return.png`, `chromium-first.png`,
  `chromium-return.png` — 780×1688 captures.
- `timings.json` — per-cell timings, diagnostics, errors, manifest.
- `pixels.json` — per-file pixel stats and cross-cell diffs.
- `check.mjs` — the checker (`node qa/694-live/check.mjs`).
