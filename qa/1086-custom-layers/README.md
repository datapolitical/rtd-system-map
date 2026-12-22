# #1086: can vehicle markers leave MapLibre's symbol pipeline?

This folder holds the investigation for #1086 (a feed refresh redraws the map
4-5 times; the done-when is Live and Go refresh p90 under 16 ms with one
redraw per update). Nothing here is wired into the site: the prototype was
measured on a branch, then removed from the production tree because adopting
it is a decision that also changes how several QA harnesses read the map.

## What round 2 left

Each GeoJSON `setData` rebuilds the source's symbol bucket with a new bucket
instance. MapLibre regenerates cross-tile ids, marks placement stale, and with
`fadeDuration: 0` it forces a full placement on every following frame. That is
MapLibre-level work; more batching in our code cannot remove it
(`docs/decisions/2026-12-22-1086-vehicle-placement.md`).

## What this prototype did

`live-canvas.js` draws Live's capsules, pointers and round bodies (and Go's
pills and pointers) as MapLibre **custom layers** instead of symbol layers:

- the existing marker images are shelf-packed into one atlas texture;
- each layer draws all its markers in one instanced call (instance = mercator
  point, half size, turn, pointer offset, atlas rect, opacity);
- instances are rebuilt only when the data changes; pan and zoom touch no
  per-vehicle code (the matrix is MapLibre's, a zoom ramp is one uniform);
- the vehicle sources stay as data holders but are no longer rewritten on a
  refresh (a source write reloads its tiles and repaints by itself);
- taps are hit-tested in the app, since `queryRenderedFeatures` cannot see a
  custom layer.

`live-canvas.test.mjs` covers the pure parts (ramp, mercator, atlas packing,
instance order). Run it with
`node --test qa/1086-custom-layers/live-canvas.test.mjs` (5 tests, all pass).

The rejected alternatives are in the round-2 record and the branch report:
`feature-state` cannot move geometry, `icon-translate` is constant and is a
placement input, DOM markers cannot sit under map labels (#622), and a
nonzero `fadeDuration` raised redraws to 8-10.

## Measured on the CI runner (Chromium, SwiftShader, CPU x4)

`qa/perf/interaction.mjs --modes live --zooms 14.5 --refreshes 6`:

| build | refresh p90 | median | redraws/update |
|---|---|---|---|
| before (main) | 45.8 ms | 21.1 ms | 4.8 |
| custom markers, source still written | 43.0 ms | 27.7 ms | 3.5 |
| custom markers, source off the refresh path | 43.1 ms | 25.9 ms | 3.7 |

The raw results are `perf-before-main.json`, `perf-after-source-written.json`
and `perf-after.json`.

In a settled map (8 refreshes with no gestures first) the prototype measures
**1.3-1.6 redraws per update**. The official check's larger count comes from
ground tiles still loading during its refresh window, which repaint the map
independently of the feed; that was true before this change too.

A stage breakdown of the message handler at CPU x4 (the handler runs the whole
refresh synchronously): snapshot 5-9 ms, decorate 6-14 ms, deStack 5-10 ms,
marker instances 2-7 ms. **p90 is still over 16 ms**; the cost is now our own
preparation, not MapLibre's placement.

## Visual parity

Same recorded snapshot, downtown z14.5, iPhone 14 profile (390x844 screen; the page viewport is 390x664), both themes, before (main)
and after (prototype): `before-light.png` / `after-light.png`,
`before-dark.png` / `after-dark.png`. Over the 2,330,640 pixels of each pair,
32,148 (light) and 27,890 (dark) differ by a channel value over 8, all at
marker edges (anti-aliasing between the two rasterizers). A capsule's drawn
box is within 1 px, and positions, text, colours and map labels match.
`capture.mjs` is the script that made them.

## What adopting it costs

Several harnesses draw their conclusions from the `live-vehicles`,
`live-go` and `live-alerts` GeoJSON sources, and plant faults by rewriting
them. A custom layer does not read those writes:

- `qa/screen/live.mjs` (the screen check: planted vehicle/alert faults,
  rendered-feature comparisons) and `qa/screen/inpage.mjs`;
- `qa/1019-feed-down/check.mjs`, `qa/1142-feed-drop/check.mjs`;
- `qa/13-alerts-vehicle/capture.mjs`, `qa/fade-review/capture.mjs`.

They would need to read and write the drawn data through new QA hooks (the
page already has `qa.drawSnapshot`), and the screen check's comparison of
*rendered* features would have to become a comparison of our instances, which
is a weaker check of what pixels appear. That migration is real work, and it
is why this is not shipped by default here.

## The options

- **A. Redefine the measure.** Treat "one redraw" as one placement pass, or
  measure redraws only in a settled map (the 1.3-1.6 above), and keep the
  symbol layers. Cheapest; it accepts MapLibre's placement cost.
- **B. Adopt custom layers fully.** Migrate the harnesses above, keep the
  source writes only for QA, and optimize the handler (decorate/deStack/
  snapshot) to chase 16 ms. Largest; it is the only path that removes the
  placement invalidation, but it does not by itself meet the 16 ms bar.
- **C. Accept the floor.** Close the issue with the round-2/3 numbers and the
  statement that the bar as written is out of reach at 4x CPU on the
  available hardware.

The recommendation is A or C for the 16 ms/one-redraw bar as written, and B
only if the placement invalidation itself is worth the migration.
