# 2026-12-19: The remaining drawings install in short slices, not one task

Refs #970.

## The fault

A tap just after load answered 1.2-3 s late (issue title). Measured on the Mac's
Metal GPU at the iPhone 14 profile with the CPU slowed 4x, the cause is one long
task at `rtd:load`: `addOtherSheets` (main.js) took 855 ms, of which ~520 ms was our
code - 74 ms building the full style and 448 ms calling `map.style.addLayer` for the
366 layers the opening style leaves out - and a tap queued behind it answered
~720 ms late, worst 919 ms in dark.

## The change

`installDrawingLayersSoon` (drawing-handoff.js) runs the same per-layer install as
`installDrawingLayers` in slices of about 10 ms, yielding with `setTimeout` between
them (it still runs in a hidden tab, unlike `requestAnimationFrame`). `addOtherSheets`
attaches each slice's layers (`handoff.attachLayers`), so a layer is gated as soon as
it exists and the final layer order is unchanged.

## Principles

- 2, "It is a pleasure to use": a tap answers at once instead of waiting for the
  layer install.
- 1, accuracy: no layer, gate or order changes - the same style is installed, only
  spread over several turns.

## Evidence

- Worst task in the 1.5 s after load: 525/601 ms -> 158/158 ms (light/dark); the
  our-code part 511/506 -> 74/68 ms. Tap input delay after load p90: 555/917 ->
  268/331 ms; worst 556/919 -> 290/351 ms.
- Old against new bundle, same cameras, both themes: 0 changed pixels in all 8 views
  (opening, z12, z14, z16).
- `npm run check:interaction` (network): PASSED, 0 long tasks of ours during pans and
  zooms.
- The new unit test keeps each slice within its budget and the final order equal to
  the full style's.

## Limits

The remaining work after load at 4x CPU is MapLibre's own render (100-600 ms frames
while tiles stream in) and the idle handlers (50-130 ms), not this install. The
physical-phone numbers in the issue are not reproducible here; this is the same
mechanism measured under the repo's 4x-CPU methodology on a real GPU.
