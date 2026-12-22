# #1216: light-theme card paint p90 at 1 s after ready

## The issue (read from the public GitHub page)

`gh` is blocked in this job, so the issue was read from
https://github.com/datapolitical/rtd-system-map/issues/1216. Its text:

> Follow-up to #1154, from the landed fix (PR to come).
>
> The first tap's input delay is fixed (p90 39-53 ms light, 38 dark at 1 s after
> ready), and tap-to-card fell from ~342 ms to ~96/74 ms. What remains is the
> card's first paint in the light theme: p90 ~115 ms (p50 ~101) over 10 reps at
> CPU 4x, and ~126 over 20 reps. Dark is ~97 p90 and passes.
>
> The remaining time is MapLibre's own render frames while the opening tiles
> stream (vendor time; our share 0-20 ms) plus single settling queries, not the
> drawing install or the card modules. Getting under 100 ms p90 would need
> either drawing less in the opening (a design tradeoff) or scheduling the
> card's paint around MapLibre's frames.
>
> Done when: light-theme card paint p90 is under 100 ms at 1 s after ready on a
> phone profile at CPU 4x, with first visit no slower.

## Where the time went first

`qa/1154-first-tap/run.mjs` (390x844 iPhone 14 profile, Chromium, CPU 4x, one
real touch tap at the map's centre 1 s after `sheetsready`, paint = first
animation frame after the card's `hidden` comes off). On this runner:

| run | n | input p90 | tap -> card p90 | card paint p90 |
|---|--:|--:|--:|--:|
| first run after the browser starts | 10 | 200 | 236 | 267 |
| quiet run | 20 | 19 | 49 | 75 |
| quiet run | 30 | 19 | 46 | 69 |

So the metric already passes on this runner in a quiet batch; the issue's 115
comes from a busier or slower one. One cold first page (ready 1310 ms against
~950) is enough to push a 10-rep p90 over 100.

A CDP CPU profile of the tap window (10-20 reps, CPU 4x) attributed about
83 ms/rep to MapLibre and about 22 ms/rep to our code; of ours, the departures
draw and first.js. At CPU 8x (to amplify a busy runner) input delay is 67-100
ms p50 and MapLibre's opening frames are 56-160 ms each: the paint proxy is
dominated by waiting for the next frame, which is MapLibre's own render while
the opening tiles stream. That matches the issue's diagnosis.

What our own share held: the tap handler made up to **eleven** separate
`queryRenderedFeatures` calls over the same 9 px box (one per mark family:
rail, letter, station, name, group-stop, pick-letter, stop-letter, bus, stop,
pick-stop, hall, hall-label, picked-number, picked-stack, bus-number,
bus-stack), each walking the same rendered tiles. The card also did its
departures placeholder and speech work before making itself visible.

## What changed

- `public/js/sheets/main.js`, the map click handler: one `queryRenderedFeatures`
  for the union of every mark family the tap can ask for, then each family reads
  its own layers from that result (`hit(ids)` filters by layer id). The
  per-family results, and their order, are the same as the separate queries.
- `public/js/sheets/main.js`, `tell()`: the card is made visible right after its
  HTML is set, before the departures placeholder and the spoken summary - its
  first paint is the rider's answer.
- `public/js/panel/departures.js`, `clockIn()`: one `Intl.DateTimeFormat` per
  time zone is reused instead of one built per call (a card calls it more than
  once per draw).
- `public/js/sheets/first.js`: rebuilt bundle (`scripts/bundle-first.mjs`).

## Results (CPU 4x, light, 20 reps a run unless noted)

Paint is the issue's proxy: tap to the first animation frame after the card is
shown. Handler is `tap -> card` minus input delay (our work after the tap is
dispatched).

| run, in order | input p50/p90 | handler p50/p90 | tap -> card p50/p90 | card paint p50/p90 |
|---|---|---|---|---|
| base | 9 / 16 | 31 / 37 | 36 / 49 | 53 / 77 |
| new | 12 / 25 | **17 / 31** | 34 / 47 | **45 / 70** |
| new (final build) | 9 / 19 | **25 / 33** | **32 / 47** | **51 / 69** |
| base again, after the new runs | 11 / 20 | 30 / 34 | 41 / 52 | 58 / 74 |

The base repeated at 74 p90 after the new runs, so the drop in paint p90 (77
and 74 base against 70 and 69 new) is not drift alone. The handler, our own
code, fell from 31/30 to 17/25 p50 and 37/34 to 31/33 p90.

At CPU 8x the machine drifts more than the effect: base 277 and 247 paint p90
against new 253 and 248, in opposite orders. It is reported, not claimed.

## First visit

`sheetsready` (marked with `rtd:load`) medians over 20 reps: base 934 and 948,
new 945 and 961 (p90 1004-1019 base, 988-994 new). This shared Mac's run-to-run
spread is +-20-30 ms (the same unchanged main gave 934 and 948). Every change
runs after `rtd:load` is marked, on a tap or on the card's draw, so the load
mark itself cannot move.

## Pictures

390x844, real RTD data, Chromium, light and dark, 1 s after ready then a tap at
the centre: `shots/base-light.png`, `base-dark.png`, `new-light.png`,
`new-dark.png`. I read `new-light`, `new-dark` and `base-light`: the card is
"Auraria West Campus / Rail station / Next departures, scheduled" with the same
three lines in both builds, and the map under it is the same. The card text
after taps at four spots (opening, Union Station, Civic Center, Broadway and
Market) is identical between base and new.

## Checks

- `npm test`: **2393 tests, 2388 pass, 5 skipped, 0 fail**.
- `qa/1120-taps/capture.mjs` and `scan.mjs` fail in this worktree ("no target
  drawn" for the hall and stop-group spots) **identically on base and new**, so
  it is a pre-existing condition of this checkout, not this change.

## Unmet / unmeasured

- On a runner as busy as CPU 8x emulates, the paint proxy is still far over 100
  ms, and that remainder is MapLibre's opening frames. Getting it under 100
  there would mean drawing less in the opening - the design tradeoff the issue
  names - which needs Chris's decision.
- The 0.5 s, 2 s and 5 s points were not re-run; only the 1 s point the issue
  names.
- A browser session's cold first page can still exceed 100 ms p90 on its own
  (ready 1310 against ~950); the tap itself was not the cause.
- The `Intl` cache saves construction on redraws, but the profile still charges
  ~11 ms/rep to `clockIn` at 4x, mostly `formatToParts`, so no drop is claimed for it.
