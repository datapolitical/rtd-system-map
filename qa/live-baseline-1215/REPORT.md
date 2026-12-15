# Live baseline — 2026-12-15 vs https://map.chrisfnicholson.com

Evidence only: no production code changed. Captures were taken from the
live site, read back by eye, and committed on branch
`mac/live-baseline-1215`.

## Live manifest and stamps (from live HTML)

- `deploy-manifest.json`: commit
  `9d6884245c2fdef5e754ef99283bd8707cdbf449`, branch `main`,
  `dirty: false`, built `2026-12-15T09:29:27.207Z`, deployed
  `2026-12-15T09:53:48.106Z`. This is the same commit this worktree was
  made from.
- `data-ranges` (live `/` HTML, 96,732 chars): attribute length
  **2,641 chars**, decoded length **2,161 chars**, **24 entries**.
- `data-early`: attribute length **46 chars**, decoded length
  **26 chars**, **2 entries** —
  `{"ground":10,"sheet-1":10}`.
- For context `data-archives`: attribute 4,798 chars, decoded 2,798
  chars, 24 entries.
- Stamp lengths were parsed in `capture.mjs` from a fresh fetch of the
  live HTML and cross-checked independently with `curl` + a JSON parse
  of the `&quot;`-decoded attributes (same numbers).

## Method

`capture.mjs` (this folder): Playwright Chromium (`chromiumArgs()` from
`qa/perf/browser-args.mjs`, the `qa/589-measure` pattern), context
390x844, `deviceScaleFactor` 2 (PNGs 780x1688), mobile + touch,
`browserName: 'chromium'`, analytics stubbed via `qa/lib/analytics.mjs`.
Live-URL pattern as in `qa/694-live/check.mjs` and
`qa/journeys/harness.mjs`: wait for `window.sheetsReady`, `#poster`
removed, `isStyleLoaded() && areTilesLoaded() && !isMoving()`, then the
journeys **transit>0 gate** (`assertTransitDrawn` from
`qa/journeys/prototype.mjs`, polled up to 30 s) before any screenshot —
a blank map can never pass as a baseline. Fresh context per capture.
No dependencies were installed (`npm ci`/`npm install` not run), and no
local dev servers were started for this live-only check (nothing to
stop; no PIDs started on PORT 8788 / LIVE_PORT 8789).

Captured 2026-12-15T10:12:30Z (recorded in `results.json`). Per-capture
transit counts and cameras are in `results.json`; every capture had
0 page errors.

## Captures (all read by eye)

- `opening-light.png` — opening view, light: full network drawn
  (Union Station with A/B/G/N/C/E/W chips; N, G, B, A, W, E, C, T lines;
  Thornton/Westminster/Wheat Ridge/Lakewood labels), search box,
  Network/Live/Go pill, Key button, no Loading sketch. Transit rendered
  2,176; zoom 10.25, centre -105.00178 / 39.74593.
- `opening-dark.png` — same opening view in dark: identical geometry and
  lines on the dark ground, light theme toggle icon. Transit rendered
  2,001; same camera.
- `sunday-key-light.png` — Sunday Key view: Key panel open showing
  "Showing Sunday, 9am to 3pm" with the Sunday pill pressed, over the
  Sunday-redrawn map (`#10.25/39.7459/-105.0018?time=sunday`). Key text
  read from `#key-time-now` matches the PNG. Transit rendered before
  2,176, after Sunday 1,945 (>0 gate held after the redraw).
- `south-platte-z15-light.png` — South Platte closeup, light, zoom 15 at
  -104.99691 / 39.76253 (the segment picked in `qa/242-rivers`): the
  river's blue band crosses the frame with "South Platte River" lettered
  along it, B/G lines crossing it toward Union Station North. Verified
  in-page: `water-name-3.5` drew 1 feature named "South Platte River"
  (`placed: true`); transit at opening 2,176, at the river view 441.
- `south-platte-z15-dark.png` — same closeup in dark: river name still
  lettered along the water. `placed: true`; transit at river 403.

## Honest limits

- Playwright Chromium on this Mac (real-GPU angle flags), not a real
  phone; timings in `results.json` are capture wall-times only.
- Live site as served at capture time; a redeploy after
  2026-12-15T10:12Z would supersede this baseline.

## Files

- `opening-light.png`, `opening-dark.png` — opening 390x844 @2x.
- `sunday-key-light.png` — Key open on Sunday.
- `south-platte-z15-light.png`, `south-platte-z15-dark.png` — river closeup.
- `capture.mjs` — the capture script (`node qa/live-baseline-1215/capture.mjs`).
- `results.json` — manifest, stamp lengths, per-capture cameras,
  transit counts, errors.
