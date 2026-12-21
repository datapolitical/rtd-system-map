# 1065 - the per-pan cost of keeping labels off the phone controls

Branch `mac/1065-resub-1221`, built from `7b559667` (main, 2026-12-21). No production
code is changed; the harness and its records are in this folder.

## What was measured

`namesOffChrome` (main.js) runs on `moveend` and `idle` after every gesture. Its own
handler body only queues steps; the work is the queued source-feature query
(`namesOf`), the per-drawing filter pass (`namesOffChromeFor`) and each
`map.setFilter` it runs. `qa/1065-names-off-chrome/measure.mjs` measures all of them
on the Mac's real GPU, plus what they cost the map:

- Chromium ANGLE Metal on an Apple M2 Pro (`ANGLE (Apple, ANGLE Metal Renderer:
  Apple M2 Pro)`), 390 x 844 css px, dpr 3, touch, no CPU throttling, light and dark.
- The page runs the real `first.js` bundle, rebuilt at startup from this checkout's
  `main.js` with counters around the four named functions and each `setFilter`
  (same esbuild options as `scripts/bundle-first.mjs`). Nothing tracked is edited.
- Per theme, two arms over the same 20 animated pans and 10 animated zooms from
  z12.4 downtown: `on`, and `off` (a control where `namesOffChrome` returns at
  once). The difference between the arms is the step's cost.
- Transit labels were counted before measuring (81 drawn), and the software-GL
  fallback is refused.

Run: `PORT=8794 node qa/1065-names-off-chrome/measure.mjs` (raw records in
`raw.json`).

## Results (30 gestures per theme and arm; ms)

| | light | dark |
|---|---|---|
| `namesOffChrome`, per moveend event (median / p95 / max) | 0.00 / 0.10 / 0.10 | 0.00 / 0.00 / 0.10 |
| `namesOffChrome`, per idle event | 0.00 / 0.10 / 0.10 | 0.00 / 0.10 / 0.20 |
| names work per gesture: query + filter pass + setFilter | **44.2 / 88.0 / 90.4** | **43.5 / 92.2 / 97.2** |
| setFilter calls per gesture | 9 / 18 / 18 (274) | 9 / 18 / 18 (280) |
| setFilter ms per gesture | 37.5 / 73.4 / 73.7 | 36.1 / 75.3 / 83.9 |
| placement passes per gesture, `on` | 36 / 49 / 49 | 36 / 46 / 47 |
| placement passes per gesture, `off` | 22 / 32 / 32 | 22 / 31 / 32 |
| **extra placement passes (on - off)** | **+15 mean, +14 median** | **+14.4 mean, +14 median** |
| extra placement ms | +82.7 mean, +75.1 median | +97.1 mean, +93.4 median |
| extra settle window (moveend to drain) | +427 mean, +441 median | +394 mean, +413 median |
| gestures with a frame over 50 ms | 2 of 30 (max 100) vs 0 in `off` | 2 of 30 (max 66.7) vs 0 in `off` |

Pans alone: 42.6 (light) / 42.8 (dark) ms median of names work, about 9 setFilter
calls each. Zooms alone: 46.0 / 46.6 ms median.

One pan's trace (light, pan4): moveend handler 0 ms, idle 0.1 + 0 ms, 3 source
queries (1 + 2.7 + 1.1 ms), 3 filter passes (0.3 + 0.6 + 0.3 ms), then 9
`setFilter`s - name-2 4.0, letter-2 3.5, letter-chip-2 6.0, name-0 3.5, letter-0
5.9, pointer-0 3.4, name-2.5 3.9, letter-2.5 3.5, letter-chip-2.5 3.7 ms - 35
placement passes and 196 ms of placement in the gesture's window.

## Verdict

The handler itself is free (at most 0.2 ms an event), but the step it triggers costs
about **44 ms per pan/zoom in the median** (p95 about 90 ms), almost all of it in
nine-ish `setFilter`s, each of which forces a placement pass. Against the control it
adds **+14-15 placement passes and +75-97 ms of placement per gesture**, lengthens
settling by about 0.4 s, and gives 2 of 30 gestures a frame over 50 ms in each theme.
That is far over the issue's ~2 ms bar, so a fix issue is warranted (below, since
this job cannot post to GitHub).

## The 13 remaining overlaps

`npm run check:screen -- --url http://127.0.0.1:8794 --set pins --only p05,p06`
(402 x 874, dpr 3, dark, Metal) finds **13** `label-under-control` labels, all notes
(the run's own rule makes only station names faults: `qa/screen/config.mjs`,
`control.faultClasses`). The issue says 12; this is the 2026-12-21 build and the
pins' 402 x 874 viewport, so one more (the T chip behind the credit at z9.7) is
counted. The run's records are `screen-findings.json`; each item's capture is a
context crop from that view's `rider.png` with the measured box outlined, plus the
run's own rider / controls-hidden pair, in `overlaps/` (`overlaps.json` holds the
list with verdicts).

| # | view | label | hidden under | verdict |
|---|---|---|---|---|
| 1 | p05-9.7 | letter-chip T | #credit 68% | acceptable |
| 2 | p05-cc | express-shield | #live-controls 97% | acceptable |
| 3 | p05-wm | freeway | #finder 77% | acceptable |
| 4 | p05-cc | freeway | #live-controls 84% | acceptable |
| 5 | p05-wm | letter B | #live-controls 100% | acceptable |
| 6 | p05-wm | letter C | #steps 86% | acceptable |
| 7 | p05-eng | letter C | #locate-wrap 100% | acceptable |
| 8 | p06-11.9 | letter E | #key-toggle 96% | acceptable |
| 9 | p06-11.9 | letter G | #live-controls 85% | acceptable |
| 10 | p05-cc | letter N | #finder 100% | acceptable |
| 11 | p06-12.85 | freeway | #finder 99% | acceptable |
| 12 | p06-12.85 | letter C | #locate-wrap 92% | acceptable |
| 13 | p05-osage | letter E | #steps 88% | acceptable |

Why acceptable, one by one (full reasons in `overlaps.json`): the four basemap
labels (2, 3, 4, 11) are freeway names and an express shield - ground decoration,
not what a rider acts on, and they return on pan. The nine letter chips (1, 5-10,
12, 13) lose the chip, not a station name: the line stays drawn and tappable, the
key names it, and in the crops only a disc rim shows beside the control - no
fragment that could be read as a different letter. Item 1 is the whole-district
sheet, where the chip is deliberately kept at its station even when its name is
dropped (#925); it sits behind the credit text at the screen's bottom edge.
None is a fault under the project's rule. If the chips should stay clear of the
controls too, that is a policy change (the chips are excluded from the filter on
the whole sheet by design), not a defect in an individual view.

## Proposed fix issue (gh is blocked in this job; text only)

> **Title:** Settling: a pan runs ~9 name `setFilter`s, each a placement pass (~44 ms)
>
> After #972, `namesOffChrome` keeps labels off the phone controls by setting a
> filter on each name/letter/pointer layer whose held set changed. On the Mac's
> real GPU at 390 x 844 (light and dark, 20 pans + 10 zooms, `qa/1065-names-off-chrome`)
> that is a median 9 calls per gesture (up to 18 across handoff drawings), 37-39 ms
> in `setFilter` alone, and 44 ms of names work per gesture. A control arm with the
> step disabled shows +14-15 placement passes and +75-97 ms of placement per
> gesture, ~0.4 s more settling, and 2 of 30 gestures with a frame over 50 ms
> (none in the control).
>
> Done when: the per-gesture names cost is at or under ~2 ms, or the placement-pass
> delta is ~0, with `qa/1065-names-off-chrome/measure.mjs` showing it and no new
> under-control findings. Directions to weigh: apply all changed filters in one
> task (one placement, but one longer task - on a phone #979 measured 30-56 ms per
> filter, so this may only move the cost), or make fewer layers change (one union
> clause where a layer's held set is a subset), or keep the names out with
> feature-state instead of buckets.

## Limits

- Other jobs shared this Mac during the run (load average 6.67 on 10 CPUs), which
  can inflate absolute times; the on/off arms ran under the same load and their
  difference is the more robust number. One run per theme and arm.
- Native CPU, no throttling: this is the Mac GPU answer the issue asks for, not a
  phone's. On a phone the same 9 `setFilter`s are the 30-56 ms each #979 measured.
- The settle window ends at a 800 ms quiet threshold, so its absolute value is
  longer than the real settling; the on/off difference is unaffected.
- The timing run serves the page from the harness's own static server (it swaps in
  the instrumented `first.js`); the overlap run used `npm run dev` on port 8794.
