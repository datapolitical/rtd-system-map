- 2026-12-15: Serve MapLibre's main module as a q11 brotli body from the Pages
  middleware, because on Fast 4G the wait before `rtd:main` is the module's
  transfer, not its ordering (#587). The live remeasure of build 3685dfb6
  (`qa/589-measure/live-3685/raw.json`) has `rtd:main` landing 50 ms after
  `maplibre-gl.mjs` finishes in all ten Fast-4G runs (median main 2,686/2,761 ms,
  the module ending 2,636/2,712 ms), and 300 KB of that file is the single
  largest item on the wire before it. Sequencing was tried and does not move it
  (a local run with the graph modules at low priority: 2,766 ms vs 2,620 ms
  baseline), so the only lever left is fewer bytes for the same file. Pages
  serves it at its own brotli setting (306,126 bytes measured from the edge);
  quality 11 of the identical 1,080,601 bytes is 245,431, and a controlled local
  A/B (same page and profile, only this file's encoding changed) put Fast-4G
  `rtd:main` at a 2,360 ms median against 2,620 ms with gzip. `scripts/vendor.mjs`
  writes `maplibre-gl.mjs.br`; `functions/_middleware.js` answers
  `/vendor/maplibre-gl.mjs` with it (`Content-Encoding: br`, `Vary:
  Accept-Encoding`, the asset's ETag and a 304 on revalidation) for clients that
  accept brotli, and `public/_routes.json` leaves that one vendor path to the
  Function. This follows Principle 2, "**It is a pleasure to use, and everything
  can be read.** ... nothing makes them wait, hunt or tap twice"
  (docs/principles.md): the rider waits ~300 ms less for a map that cannot run
  without this file, and no feature moves later. Serving the raw file and
  setting only the header was rejected: `_headers` cannot switch the body, and
  the asset server compresses the response itself, so a bare `Content-Encoding`
  would double-encode it.
