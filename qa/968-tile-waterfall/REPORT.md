# #968: the opening tile waterfall after the map is made

## The finding

The opening view is `10.25/39.74593199/-105.00177700` (`#poster` `data-view`),
a quarter step into sheet-1's band. The head warm-up (`public/index.html`)
computed the opening tile coverage at that fractional zoom (10.25), while
`drawing-handoff.js` stages each drawing's tile managers at
`Math.floor(drawing.zoom)` — 10 for sheet-1. At the staged zoom a 390×844
phone covers x=212 and x=213; at 10.25 it covers only x=213. So half the
opening columns were not warmed.

The stamped ranges (`data-ranges`, written by `scripts/poster.mjs`) did cover
x=212 (they are recorded at 480×960 and 1800×1200, and the wide size reaches
it), but `__startEarlyTiles` only starts the stamped ranges whose path is in
the head's warm set. The x=212 tiles therefore waited for the map loader
after `rtd:map-made`: in this build two 16 KiB archive header reads, then the
six remaining tile ranges, one discovery wave after another. That is the
issue's ~6-request, ~150 KB chain (measured here as 8 requests, ~130 KB,
because this build's archive layout needed two headers and no extra leaf
reads).

## The fix

- `public/index.html`: compute the opening coverage at
  `Math.floor(view zoom)`, the staged zoom (`stagedZoom`).
- `scripts/lib/opening-tiles.mjs` (new): the same coverage math shared by the
  head script's counterpart in `scripts/poster.mjs`, so the `data-ranges`
  stamp is computed at the staged zoom too.
- `scripts/poster.mjs`: uses `openingTilePaths` instead of its own copy.
- `test/pmtiles-warm.test.mjs`: two tests. One runs the real head script with
  a fractional `data-view` and a scripted range network and requires every
  staged tile range (including the staged-only x=212 column) to start at
  `__startEarlyTiles`, with no header reads. The other requires the stamp to
  cover every path the phone warm set asks for. Both fail when the stage is
  reverted to the fractional zoom (`not ok 3`, `not ok 4`) and pass with it
  (`ok`).

## Measured before / after

Profile: 390×844, deviceScaleFactor 2, mobile + touch, Chromium (SwiftShader
on this runner), CPU 4×, Fast 4G (1.6 Mbps down / 750 Kbps up / 150 ms RTT),
service workers allowed; first visit is a fresh context, return visit is a
second page in it after the worker is ready. Three first+return runs per
theme, medians. Raw medians in `summary.json`.

| Metric | Before | After | Change |
|---|---:|---:|---:|
| First-visit ready (`rtd:load`), all runs | 6,501 ms | 5,982 ms | **−519 ms** |
| First-visit ready, light | 6,507 ms | 6,166 ms | −341 ms |
| First-visit ready, dark | 6,496 ms | 5,923 ms | −573 ms |
| `rtd:map-made` → ready | 2,922 ms | 2,420 ms | **−503 ms** |
| Requests after `rtd:map-made` | 14 | 12 | −2 |
| Bytes after `rtd:map-made` | 267,787 B | 234,419 B | **−33,368 B** |
| Return-visit ready | 5,563 ms | 5,335 ms | −228 ms |
| Return requests after `rtd:map-made` | 14 | 12 | −2 |
| Return bytes | 0 B | 0 B | 0 |

The bytes do not grow: the after run fetches the same twelve opening tiles
directly, where the before run fetched six of them early and the other six
after two 16 KiB header reads. Return visits transfer nothing either way
(service worker range cache); they ask for two fewer ranges.

Return ready is noisy at three runs per theme (before spread 4,717–6,223 ms,
after 4,522–6,648 ms): the combined median improves, dark improves
(5,562 → 5,135 ms) and light's median in this sample is one 6,648 ms outlier
above the other two runs (5,209, 5,770). Requests and bytes are exact and
better.

## Captures

`before-{light,dark}.png` and `after-{light,dark}.png`: 390×844, real data,
light and dark, taken at the settled opening view. Transit features were
rendered at ready in every run (2,535 in light, 2,359 in dark by
`queryRenderedFeatures` over the sheet layers) and a zero would have failed
the run. The before and after images are byte-identical
(sha256 `fe0b748b…` light, `029511c7…` dark): the fix changes when bytes are
asked for, not what is drawn.

## Limits

- Local run on a GitHub Actions runner with software GL: drawing stages are
  inflated and the absolute times are not comparable with the live-site
  report (`qa/960-load/REPORT.md`). The before/after comparison is on the same
  machine, profile and build.
- The checkout's packed archives were regenerated locally from
  `public/data` (`scripts/tiles.mjs`, `scripts/pack-tiles.mjs`), and the
  `#poster` stamp was regenerated for those archives in a scratch copy of
  `index.html` (not committed), because a build's archive hashes differ from
  another build's. The request dependency chain is the same; byte counts are
  this build's.
- The local server is HTTP/1.1 with byte-range support, not the live edge's
  HTTP/2/3.

## Checks run

- `node --test test/pmtiles-warm.test.mjs`: 13/13 pass (red/green above).
- `node --test test/load-speed.test.mjs test/pmtiles-startup.test.mjs test/pages.test.mjs`:
  28/28 pass.
- `npm test`: 2,104 of 2,106 pass. The two failures are in
  `test/place-label-contrast.test.mjs` (#948 label/ground contrast), whose
  files this change does not touch; they are not caused by it.
- No detector or check rule was changed, so `check:recall`'s score is
  untouched; it was not rerun for this tile-warm change.
