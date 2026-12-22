# #1154: the first tap after the map is ready

## The issue (read from the public GitHub page)

`gh` is blocked in this job (HTTP 401, and the job rules forbid working around
it), so the issue was read from its public page,
https://github.com/datapolitical/rtd-system-map/issues/1154. Its text:

> Taps that answer at once (DESIGN.md "Smooth in use"). The tap check (#1120,
> job 2645) measured warm taps at p50 19 ms but the first tap after the map is
> ready waits 79-108 ms of input delay (cold first tap 24-132 ms to card).
>
> Do: on a locally served build of main, phone profile (chromium, CPU 4x),
> measure the first tap at 0.5 s, 1 s, 2 s and 5 s after ready, 5x both themes:
> input delay, handler time, time to card paint; profile what the main thread is
> doing when the tap lands (long tasks after ready, lazy imports of the card
> code, first queryRenderedFeatures). Fix the largest cause (e.g. preload the
> card module after ready, split a post-ready long task) without slowing first
> visit (#1113 floor) - paired before/after on the same runner.
>
> Done when: first-tap input delay under 50 ms at 1 s after ready (p90), card
> paint under 100 ms, first-visit not slower.

## Method

`run.mjs` (390x844, iPhone 14 profile, Chromium, CPU 4x, ANGLE Metal on the M2
Pro, service workers blocked, `public/` served locally with range support).
Each run is a fresh page and one real touch tap at the map's centre
(195,422), `--delay` ms after `sheetsready` (the first drawn sheet, `rtd:load`).
It records, from event timing and the page's own marks:

- **input delay**: `processingStart - startTime` of the tap's `pointerdown`;
- **handler time**: tap timestamp to the map's `click` handler;
- **time to card**: tap to the card's `hidden` attribute coming off;
- **card paint**: tap to the first animation frame after that (a proxy for
  paint; the real paint is that frame's raster);
- long tasks and long-animation frames around the tap, the resource timing of
  the tap-time modules, and (with `measure.mjs --profile`) a CDP CPU profile.

The full 5-rep matrix (0.5/1/2/5 s, light and dark) ran before and after, same
runner; then 10 reps at 1 s a side for a steadier p90 (p90 of 5 samples is the
maximum). Raw summaries: `measurements.json`; full records and logs were in
`qa/.scratch/1154/` (git-ignored).

## What the main thread was doing (attribution)

- **Installing every drawing right after ready was the largest cause.**
  `addOtherSheets` installed all 421 layers (8 drawings) in 10 ms slices. An
  instrumented run at 4x put install start at ready+30 ms and its last slice at
  ready+3.1 s: about 30 slices, each followed by a MapLibre render frame of
  50-150 ms. With the install delayed 2 s, the 1 s tap's input delay fell from
  89.4 to 4.7 ms (4x); with it skipped, tap-to-card at 1x fell from 156.6 to
  68.7 ms.
- **The card modules had not loaded.** The pick/say imports sat in a
  `requestIdleCallback` with a 2 s timeout. While the map streamed its opening
  tiles that callback ran only at the timeout or when the tap itself called
  `loadPick()`. Resource timing shows pick.js/say.js starting at the tap in
  most runs (e.g. tap 455.8, pick.js 515.3-520.8), and the 1 s tap's handler
  then waiting for the module's evaluation.
- **First `queryRenderedFeatures`**: about 10 ms at 1x (marks: imports done to
  queries done), not the largest cost.
- **Card paint**: the departures panel's timetable read and rows were built in
  the same frames as the card's first paint (the card is shown right after
  `showDepartures` starts), which at 4x pushed the paint out.

## What changed

- `public/js/sheets/main.js`, `addOtherSheets`: install a drawing's layers (in
  slices, #970) only the first time `handoff.needed()` asks for it, re-checking
  on `moveend` and `idle`, instead of every drawing at ready. The opening needs
  drawings 1 and 0 only; a drawing never visited installs nothing (its tiles
  are not requested either). Live's wide-band re-install, the locate dot's
  raise and the program warm run after each drawing installs.
- `public/js/sheets/main.js`, at `load`: pick/say start at ready (the first
  frame is drawn), not in idle time; key, key-slot and locate stay on idle
  (locate replays a tap that lands early, and the key is not on the tap path).
- `public/js/sheets/main.js`, `showDepartures`: the card is shown first; the
  timetable work starts one frame later.
- `public/js/sheets/first.js`: rebuilt bundle (`scripts/bundle-first.mjs`).

## Results (CPU 4x, p90 unless noted)

1 s after ready, 10 reps a theme; before is the same runner on main:

| theme | input delay | tap -> card | card paint |
|---|---|---|---|
| light before | 174 | 341.9 | 381 |
| light after | **52.8** (p50 32.9) | 96.2 | **115** (p50 100.6) |
| dark before | 149.3 | 338.9 | 399.8 |
| dark after | **37.9** (p50 27.8) | 74.2 | **97** (p50 83.9) |

A 5-rep run a side (the issue's 5x) met every target: light input 39.4, paint
97.6; dark input 32.3, paint 90.4. A 20-rep light run at 1 s: input p90 39.4
(p50 22.8) passes, paint p90 126.5 (p50 74.5) does not - 2 of 20 runs painted at
122-184 ms in a long MapLibre frame.

The full 5-rep matrix (input p90, before -> after): 0.5 s 267.7 -> 227.2 light,
203.4 -> 220.6 dark (unchanged within noise; this window is MapLibre's own
opening render); 1 s 113.9 -> 60.7, 113 -> 91.6 (this matrix ran while the Mac
was busier: its ready median was 1025 ms against 960 ms before); 2 s 172.8 ->
19, 135.8 -> 13.2; 5 s 15.5 -> 18.4, 23.6 -> 14.8.

## Checks

- `npm test`: **2330 tests, 2325 pass, 5 skipped, 0 fail**.
- `smoke.mjs`: on main it fails ("421 layers at ready: every drawing was
  installed", "zoom 12 installed no drawing"); with the change it passes (92 at
  ready, 188 after a zoom to 12, no page errors).
- Pictures (`shots.mjs`, 390x844, light and dark, read by me): the opening
  view is pixel-identical (0 changed pixels of 2,330,640 in both themes). At
  zoom 12 after 4 s, 690 (dark) / 699 (light) pixels differ - one basemap label
  (I-70) is placed in the after shots; no transit line, name or stop is missing.
  Before/after PNGs are in `shots/`.
- First visit: every changed piece of work runs after `rtd:load` is marked, so
  the load mark itself cannot move. `ready` medians: 960/967 ms before,
  1025/1024/984 ms after - within this shared Mac's run-to-run spread (a second
  run of the unchanged main gave 990 ms against its earlier 958 ms), and the
  fastest after run (928 ms) is near the fastest before (912 ms).

## Unmet / unmeasured

- The strict p90 targets straddle at 1 s: input delay passes with more reps
  (39.4 light, 37.9 dark; one 10-rep light batch gave 52.8), but card paint does
  not reliably (115/126.5 light, 97 dark; median 74.5-100.6). The remaining
  delay is MapLibre's own render frames while the opening tiles stream (vendor
  time in the long frames; our share 0-20 ms) and single settling queries
  (`streetNames:*`, one map query per idle step), not the install or the card
  imports.
- The 0.5 s tap is still about 200 ms input delay, dominated by the opening's
  own render work; reducing it would mean drawing less in the opening, a design
  tradeoff, not this fix.
- Only the 1 s point was re-run at 10 reps; the 0.5/2/5 s points are 5 reps.
- The pinch/zoom-handoff browser check was not run (it needs software GL and is
  red on main on this runner); the drawing handoff's unit tests pass and a
  zoom installs drawings on demand as the smoke check shows.
