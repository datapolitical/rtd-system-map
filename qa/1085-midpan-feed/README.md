# #1085: the mid-pan feed message

Evidence for #1085 (from #1063's Mac re-measure): a feed update pushed during
pan2 ran up to 147 ms of first-party script in `/js/live-feed.js onmessage`
(dark, Live z14.5; 97 ms light), with 25 first-party long tasks in pan2 over
six runs. The rider consequence: the map stalls when vehicle positions arrive
mid-pan.

## What changed

- **Marker images are kept across installs** (`public/js/live.js`). Every
  `install()` cleared the capsule/dot image cache, and the idle re-install
  after Live starts happens just before the check's first mid-pan push: 161
  capsule and dot images were then rebuilt inside the message's task.
  `pillOf` already tests `map.hasImage`, so an image a replaced style lost is
  still made again, lazily.
- **Text de-stacking only looks at marks that can be on screen**
  (`deStackFeatures`, exported from `public/js/live.js`). It used to project
  every vehicle in the network on every update. It now takes the marks within
  one viewport of the view (exact for what is on screen, with a viewport of
  margin so a pan cannot bring in an unconsidered mark before the next
  update); marks outside keep the text they had. Its test is
  `test/live-map.test.mjs`, which fails on the old all-marks behavior.

No budget in `qa/perf/interaction.mjs` changed.

## Measurement

`qa/perf/interaction.mjs --modes live --zooms 14.5 --dump-long`, one run per
theme, on this job's Linux runner (GitHub Actions, ubuntu-24.04), Playwright
Chromium headless with software GL (SwiftShader), 390x844 iPhone 14 profile,
CPU slowed 4x. Transit was asserted drawn on every open. Raw results and logs
are beside this file.

| run | pan2 long tasks flagged ours | pan2 culprits | mid-pan vehicles moved | refresh p90 |
|---|---:|---|---:|---:|
| light, before | 3 | `live-feed.js onmessage` 36 ms x2, `live.js run` 36 ms | 583/583 | 40.3 ms |
| light, after | 1 | `sheets/first.js i` 37 ms (the settling queue, #1084) | 583/583 | 19.6 ms |
| dark, after | 0 | - | 583/583 | 18.8 ms |

The mid-pan feed handler no longer appears as a long task in either theme, and
the update is still applied: every vehicle moved during the pan.

`profile-light.json` is a `--profile` run after the change: the refresh
minute's top self-time entries are MapLibre's own render functions and GC; no
first-party function is in the top 25.

## Limits

- The Mac GPU runs the issue's done-when asks for (3 light + 3 dark) are not
  available in this environment. Software GL frame timings are not meaningful;
  only the first-party script time above is. The Mac numbers are unmeasured.
- The refresh p90 is still over the 16 ms budget locally (18.8-19.6 ms). It is
  much closer than before (40.3 ms light), but the budget is not met here.
- One settling-queue step can still be flagged in pan2 (light run); that is
  #1084's remaining single-callback cost, not the feed handler.
