# #1064 cold pinch on the Mac real GPU

Ran the issue's instrumented probe (`qa/handoff-1064/cold-pinch.mjs`, unchanged)
on macOS 26.5, Apple Silicon (arm64), Chromium under the Playwright iPhone 14
profile on the real GPU. Alameda Station, cold cache, 9 Mbps / 400 ms network,
pinch z8.75 to z16. Each rep is a fresh page.

| theme | build | blank frames per rep (1-5) |
|---|---|---|
| light | before (origin/main `be8c0d91a`) | 0, 0, 0, 0, 0 |
| light | after (this branch, #1064 fix) | 0, 0, 0, 0, 0 |
| dark | before (origin/main `be8c0d91a`) | 0, 0, 0, 0, 0 |
| dark | after (this branch, #1064 fix) | 0, 0, 0, 0, 0 |

The blank did **not** reproduce on the real GPU: 0 blank frames in all 20 reps
(1,711 recorded frames in total). Every saved final frame draws transit.
Counts: `mac-before-fix-5x2.json`, `mac-after-fix-5x2.json`; final frames:
`../captures/mac-1064/`.

The blank was only ever seen under software GL (1 rep of 5, light) and under a
CPU throttle, so this run matches "it does not reproduce on the GPU" and no
further fix is implied by the issue's "if it reproduces" branch.
