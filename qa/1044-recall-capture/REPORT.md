# #1044 — Recall captures on the current sheet map

## What was wrong

`qa/recall/capture.mjs` called `mapPath()` from `qa/lib/where.mjs`, which only
knows Classic. On the current sheet map it threw:

```
Error: No Classic map at http://127.0.0.1:8788. Select a classic-archive
server with CHECK_URL; use npm run check for the current sheet map.
```

That reproducible failure is kept in `before/error.txt` (the pre-fix script run
against the local current-map server on port 8788). `qa/checks/review-captures.mjs`
had the same fault and also injected `window.__map` through the retired
`/js/main.js` path.

## The fix

- `qa/lib/where.mjs`: added `sheetPath(base)`, an explicit current-map resolver
  that returns `/` only when `/` serves the sheet map and rejects a Classic-only
  site instead of substituting Classic. `mapPath(base)` remains the Classic-only
  resolver and still rejects the current sheet map (Classic stays archive-only).
- `qa/recall/capture.mjs`: uses `sheetPath()` and the sheet map's own
  `window.sheetsReady` / `window.sheetsMap` hooks; no Classic route or fallback.
- `qa/checks/review-captures.mjs`: same current-map resolution and `sheetsMap`
  wait.
- `qa/recall/README.md`: notes that capture works on the current sheet map and
  refuses a Classic-only server.

## Red / green test

`test/pages.test.mjs` — "current-map tools resolve the sheet map and never
silently substitute Classic":

- Red on the pre-fix `where.mjs`: fails at import (`does not provide an export
  named 'sheetPath'`).
- Green with the fix: `node --test test/pages.test.mjs` — **15 pass, 0 fail**.
  The new test checks `sheetPath` resolves `/` on an archive server whose root is
  the sheet map and on a sheet-only host, and rejects a Classic-only host and
  down host. The existing Classic-only test still shows `mapPath` rejects the
  sheet map.

## Real-data capture checks

Local server on port 8788 serving the current build's real RTD data; Chromium
with software GL, 402×874 (the capture tool's pinned phone size), Live off.
Read by eye:

- `after/union-z15-light.png`, `after/union-z15-dark.png` — Union Station,
  rails A/B/G/N and C/E/W, route badges, street names and controls all drawn in
  both themes, no Classic page.
- `after/ninemile-z14-light.png`, `after/ninemile-z14-dark.png` — Nine Mile,
  R line, station name, route/street labels all drawn in both themes.

Each capture also wrote the settled view JSON (zoom, centre, canvas 402×874).

`qa/checks/review-captures.mjs` was also run to `qa/.scratch/review-1044/`
(ignored): all 10 fixed views (light and dark) passed the transit guard and
opened the current sheet map.

## Recall score

`scripts/qa-heavy.sh node qa/recall/recall.mjs` (all five frozen Classic
fixtures):

- finds caught by report: 4/16, 2/6, 10/10, 2/2 — unchanged;
- planted faults: 44/53 by report, 48/53 when pointed there — unchanged;
- output: `nothing worse than baseline.json`; `baseline.json` not changed.

## Test run

`npm test`: **2216 tests, 2214 pass, 1 fail, 1 skipped**. The one failure was
`test/pmtiles-pack.test.mjs` test 1251 (`packTiles swaps archives.json
atomically...`, a pre-existing reader/swap timing assertion unrelated to this
change); rerunning `node --test test/pmtiles-pack.test.mjs` standalone gives
7/7 pass.
