# 2026-12-19: first-frame bundle carries the PMTiles loader, preloads lead the head (#967)

Measured in `qa/967-load/REPORT.md` (5 runs per theme, phone profile, 4× CPU,
Fast 4G, software GL on the job runner):

- **`map-made` fell 226 ms in light and 223 ms in dark (−6.6%)**, spreads not
  overlapping, when the PMTiles loader became part of `js/sheets/first.js` and
  the two `modulepreload` links moved to the first bytes of `<head>`.
- `ready` improved 321 ms in dark, unchanged within noise in light (the
  software-GL first draw dominates it here). Return-visit ready 2,741 → 2,615 ms.

Why this direction rather than a smaller MapLibre: MapLibre is already
minified upstream and brotli q11 here; esbuild tree-shaking of the six exports
the page uses saves 314 bytes (−0.13%), and a hand-built MapLibre would have to
keep the worker and main-thread protocol in step. The loader, by contrast, was
on the map-made path but could only start after MapLibre downloaded, because
`main.js` imported it dynamically; packing it into the first-frame bundle costs
17 KB in a file that finishes long before MapLibre and removes a serial
module chain (`pmtiles.js` → `pmtiles.mjs`). Preloading `pmtiles.mjs` or the
worker ahead of MapLibre instead was measured and made `rtd:main` worse
(+200 ms to +800 ms): on a slow link the bytes have to not start until
MapLibre is in (#587).

Not verified: a real phone GPU. The ready result rests on this runner's
software GL, where the drawing stage is inflated; the map-made result is the
clean one, and the two are reported separately.
