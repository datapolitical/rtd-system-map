# Page speed measurements

Scripts used for #105 (symbols read back off the GPU) and #108 (relief). They are
measurements, not checks: nothing here runs in CI. Run them from the repo root
with a build in `public/data/`. Captures go to `qa/.scratch/perf/` (ignored by git).

- `serve.mjs <root> <port>`: a static server on 127.0.0.1 (gzip, no caching),
  so a branch and main can be served side by side on the same data.
- `load.mjs <url> [cpuSlowdown]`: one cold load as a Pixel 7 at the "Quality
  floor" profile (170 ms, 9 Mbps; CPU slowed 4x by default), then a scripted
  pan and zoom. Prints JSON: paint times, long tasks, bytes per host for the
  opening view (`openBytes`) and for the pan and zoom (`panBytes`), the
  biggest files, and frame gaps during the interaction.
- `prof.mjs <url>`: CPU profile of one load; main-thread self time by script
  and by function. `WRF=1` forces `willReadFrequently` on every 2D canvas.
- `same.mjs <urlA> <urlB> [tag] [views]`: the key's pictures and the map at
  four views in both themes, A against B, pixel by pixel. Run A against A
  first to see the noise.
- `relief-zooms.mjs [zooms] [views]`: relief at several elevation-tile maxzooms
  (rewrites `basemap.js` on the fly), screenshots and elevation bytes per view.

Browser: Playwright's Chromium by default; `CHROMIUM=/path` to pick one, and
`SOFTWARE_GL=1` on a machine with no GPU (frame timings are then meaningless).
- `first-visit.mjs <url> [reps] [outfile]`: cold first visit, service worker blocked, Pixel 7
  profile, three network/CPU profiles, median table of first byte, first paint, map ready (the page's
  `sheetsready`), KB, requests, request-chain depth and blocking time. `first-visit-prof.mjs` is a CPU
  profile of the same load; `first-visit-gl.mjs` times each WebGL call. Headless Chromium falls back to
  software GL (SwiftShader), which adds about a second a phone's GPU doesn't: on a Mac use
  `CHROME_ARGS='--use-angle=metal --enable-gpu --ignore-gpu-blocklist'` and check the `GL:` line.

- `return-pairs.mjs <url> [pairs] [linger]` and `timing-dump.mjs <url> [pairs]` (#417): fresh first and
  return visits against a deployed preview (`BROWSER=webkit` for WebKit, `TILES=1` for every tile's
  timing; `timing-dump` saves the page's `?timing` breakdown and long tasks per visit). Both take their
  Chromium flags from `browser-args.mjs`: on a Mac the real GPU, because software GL made `rtd:load`
  bimodal (0.5 s or 1.4 s) with a late tile that is not in the site.
