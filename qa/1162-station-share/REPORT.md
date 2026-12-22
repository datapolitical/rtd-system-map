# #1162: a link copied from an open station card reopens it

Before: a station link was a view link (the address carried no station id), so a
cold open showed the map and no card. After: the address carries the station's
RTD id (`#16/39.708681/-104.993167/station/1`), and a cold open reopens the
station card without moving the view. A route picked on the card follows the
station (`…/station/89/bus/15`). An id the build does not know says
"Station 99999999 isn't on this map", like an unknown route (#1149, #1150).

## How it was measured

- Data: the current built RTD data on disk (`public/data`, the live build this
  worktree was made with). No `build:data` was run.
- Browser: Chromium (Playwright), 390 x 844 CSS px at 2x, touch, light and dark,
  service workers blocked. Each cold open is a new browser context.
- Ten served stations from `directory.json`, evenly sampled by id:
  1 Alameda, 60 Englewood, 87 Ball Arena / Elitch Gardens, 126 Yale,
  177 Perry, 210 Lamar, 224 60th/Sheridan-Arvada Gold Strike,
  231 13th Avenue, 249 Lone Tree City Center, 256 Eastlake / 124th Ave.
- Each run opens the station card on the map, copies the page's own address,
  opens that link cold, and checks the card and the camera.

## Results

| Run | Station links that reopen their card, view unchanged | Unknown id said |
| --- | --- | --- |
| Before (first-frame bundle at `169e60b`) | 0 / 20 (10 stations x 2 themes) | 0 / 2 |
| After (this branch) | 20 / 20 | 2 / 2 |

`before/results.json` and `after/results.json` hold every row (link, card
title, camera, screenshot names). Captures are `before/open-*`,
`before/cold-*`, `after/open-*`, `after/cold-*` and `after/unknown-*`.

## Rerun

With the dev server up on the job's port:

```sh
PORT=8792 LIVE_PORT=8793 npm run dev
node qa/1162-station-share/run.mjs http://127.0.0.1:8792/ qa/.scratch/1162-after
node qa/1162-station-share/run.mjs http://127.0.0.1:8792/ qa/.scratch/1162-before --old 169e60b
```

The `--old` run serves `public/js/sheets/first.js` from that commit, so it
reproduces the before state on any build.
