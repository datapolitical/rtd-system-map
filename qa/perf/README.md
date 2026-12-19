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
- `interaction.mjs [--modes network,live,go] [--zooms 11,14.5,16] [--cpu 4] [--out FILE] [--theme light|dark] [--dump-long]`
  (`npm run check:interaction`): **a check, not a measurement** (#471). The
  budgets of DESIGN.md "Smooth in use", at phone size with the CPU slowed 4x and
  the Mac's GPU (`browser-args.mjs`); run it as a Mac job. It serves `public/`
  itself and stands in for the relay with the recorded feed in
  `qa/fade-review/recorded`, moving every vehicle a little on each push, so runs
  repeat. In Network, Live and Go downtown at each zoom it does three pans and a
  zoom in and out, and records long tasks (with the script behind each, from the
  long-animation-frame entries; "ours" means first-party scripts, not `vendor/`, account
  for at least 25 ms of it), frame gaps, whether vehicles just off screen are already in the
  mode's source, and whether any vehicle moved when a feed update landed
  mid-pan. It then pushes a minute of refreshes (the main-thread time of the page's message handler and timer callbacks in the 2.5 s after each push, timed in the page; rendering shows in the frame gaps) and enters Go with
  location on and off, counting camera moves. `--profile` adds a CPU profile of the refresh minute (top functions by self time) to the JSON. `--dump-long` adds, for each long task flagged ours, every overlapping long-animation-frame entry with its whole script list, our milliseconds in each, and the largest one's first-party names, to diagnose a one-off without changing the budget or the counting (#901). Exit 1 lists each broken budget;
  the JSON is in `qa/.scratch/interaction/`. Run it on every change to Live, Go,
  panning, zooming or the modes (docs/verification.md). Known failing example:
  today's main in Go (#471).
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
