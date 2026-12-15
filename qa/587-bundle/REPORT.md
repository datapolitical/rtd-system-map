# #587 follow-up: bundle the first-frame graph so rtd:main clears 2.5 s with margin

Profile (the issue's): first visit, cold context (service workers blocked, cache
disabled), 390x844 Chromium, CPU 4x, 1.6 Mbps down / 150 ms RTT,
`qa/587-load/measure.mjs` against `qa/perf/serve.mjs` (gzip, HTTP/1.1),
5 runs per theme. `rtd:main` is the page's own mark at the top of `main.js`,
which runs only after its whole static module graph — including
`maplibre-gl.mjs` (293 KB on the wire) — has downloaded and parsed.

## Where the tree already was

The #587 fix in `6d49d13e` (gate the glyphs/tiles/css/font/loadlog behind
maplibre's download, preload the graph high) had already landed on this
branch. Its report (`qa/587-load/REPORT.md`) recorded median rtd:main
2649/2628 ms and said 2.5 s was not reached: what remains before maplibre
lands is the HTML plus the graph itself, and inlining the small graph
modules was left undone as a restructuring cost.

Re-measured on this tree (same profile/server):

| | rtd:main runs (ms) | median |
|---|---|---|
| light | 2519, 2456, 2459 (3 reps) | 2459 |
| dark | 2463, 2451, 2458 (3 reps) | 2458 |
| light | 2557, 2478, 2478, 2468, 2472 (5 reps) | 2478 |
| dark | 2480, 2481, 2475, 2481, 2471 (5 reps) | 2480 |

So the target was nominally met but with ~20 ms of headroom — inside run-to-
run noise (one light run hit 2557). The waterfall before rtd:main was
exactly 14 requests / ~410 KB: HTML (24.6 KB gz), maplibre (293.6 KB) and
our twelve static modules (92 KB gz, unminified, one RTT wave each).

## Fix

Our static first-frame graph now loads as one minified bundle,
`public/js/sheets/first.js` (43.0 KB gz), packed by
`scripts/bundle-first.mjs` (esbuild, transform-only: no splitting, no
polyfills) and committed; `scripts/publish-check.mjs` fails a deploy whose
committed bundle is stale, and `test/load-speed.test.mjs` demands byte
identity. The page preloads maplibre, then the bundle, both high; the
boot module imports the bundle.

Two scope decisions, both measured:

- MapLibre stays external. Packing it into `js/sheets/` breaks its worker
  URL derivation (it builds `./maplibre-gl-worker.mjs` from its own module
  URL): the prototype map 404'd the worker and never settled. Our code is
  the saving; maplibre is already minified upstream.
- The head gate stays on maplibre's download, NOT on the bundle. The bundle
  lands at ~0.8 s, long before maplibre (~2.4 s unbundled); opening the
  glyph/tile gate then let ~170 KB of early work compete with maplibre and
  rtd:main rose to 2986/2996 ms. Gate on maplibre only.

Dynamic imports (pick/say/locate/key/key-slot/faults/pmtiles/live/panel/
search) stay runtime imports of the source files: the bundle plugin
externalises them, and the bundle sits in `js/sheets/` beside `main.js`, so
every specifier and every `import.meta.url` base (`../../data/...`,
glyphs, landmarks) resolves unchanged. `main.js`'s maplibre import is now
the absolute `/vendor/maplibre-gl.mjs` the bundle preserves (a relative
external was fetched a second time, after our code evaluated).

## After (median of 5, same profile/server)

| theme | rtd:main | runs | spread | rtd:load median | maplibre downloaded median |
|---|---|---|---|---|---|
| light | 2184 ms | 2259, 2180, 2190, 2179, 2184 | 2179–2259 | 4196 ms | 2126 ms |
| dark | 2186 ms | 2194, 2186, 2271, 2183, 2186 | 2183–2271 | 4203 ms | 2128 ms |

2.5 s cleared with ~315 ms of headroom in both themes; every run (max
2271 ms) is under target. Bytes before rtd:main: 363 KB in 4 requests
(HTML 24.5, maplibre 293.6, first.js 42.4, startup.js 2.3 — the boot
module's static import, fetched on demand). rtd:load also improves
(4476/4481 → 4196/4203 ms median), so nothing a rider waits for got later.
The remaining floor is maplibre itself: 293 KB gz at 1.6 Mbps is ~1.5 s of
pure transfer before any RTT wave.

Note the local harness is HTTP/1.1+gzip; prod serves brotli over HTTP/2,
where the priority hints also apply — not measured here, not claimed.

## Screenshots

`evidence/after-{light,dark}.png`: opening view at 390x844, light and dark,
cold load, after `sheetsready` and poster removal (`qa/587-load/shoot.mjs`
unthrottled against `qa/perf/serve-range.mjs`). Pixel-identical to the
pre-bundle shots in both themes: 0 differing pixels (780x1688). Caveat,
same as the #587 report: in this sandbox copy the transit layers do not
render in either version (data/tiles are a copy of the live build against
this branch's code; basemap, labels and chrome are identical and no
console errors), so these shots prove the change alters no pixel of the
opening view here, not that transit lines draw — that needs a matched build.

## Tests

- `test/load-speed.test.mjs`: FIRST_FRAME is now the bundle + maplibre;
  new bundle-freshness test above (fails on a stale bundle, keeps every
  deferred module a dynamic import, keeps maplibre external).
- `test/pages.test.mjs`: the front page "runs the sheets" asserts
  `/js/sheets/first.js`; the static-imports preload check is the bundle's.
- Full suite: 1867 pass / 0 fail / 3 skipped. With the page reverted to the
  pre-bundle tree the two load-speed/pages tests fail (4 failures); with
  the fix, 23/23 in those files.
- `scripts/publish-check.mjs` gains the bundle-freshness check. Its other
  stale-data complaints on this worktree (data/sheets fingerprints predate
  `6d49d13e`) are pre-existing and untouched.
