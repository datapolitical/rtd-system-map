# Pinch at Union Station: what the trace shows

**Place:** Union Station (39.754278, -105.001775) · **Runs:** `run-0..4.json` (old script, raw data kept)
**Device for the phone numbers:** iPhone 17 Pro, iOS 26.3.1, AWS Device Farm (Safari, live site)

## The 500 ms "stall" at 16.6 was the test's own pause

The old trace sampled frames on `map.on('render')` and slept 500 ms between the
eased pinch in and out. rAF stops rendering while the map rests, so the sleep
became one ~500 ms "frame gap" in every run, at 16.6, after the pinch had
already reached the top (`503.5`, `501.4`, `498.6`, `499.7`, `504.5` ms in the
five runs). It was not a frame the phone took to draw, and there is no maxZoom
handoff at 16.6 to blame: 16 is the deepest drawing's zoom and 16.6 is only the
map's maxZoom.

## What is real

- On the phone, the **first pinch after a page load** stalls **231-257 ms
  exactly crossing 16.0** (the switch from drawing 3.5 to drawing 4). Every
  later pinch in the same page is 16-21 ms.
- GL counters wrapped in that page show the stall frame **links 5 programs and
  compiles 10 shaders**, with no texture upload and only ~1 KB of buffers. It is
  shader compilation for drawing 4's layers, paid on first draw.
- The page already builds GL programs ahead in a worker from
  `public/data/programs.json`, but that file was recorded from the opening view
  only, which never draws the deepest drawing.

## Fix and what it buys

`scripts/poster.mjs` now also records programs at the deepest drawing, so the
existing prewarm covers them. Measured on the same phone, fresh session per
number: the first pinch stalls **234 ms** with no prewarm and **103 ms** when the
six captured deep programs are prewarmed first (worker built all six in ~200 ms).
It halves the one-time cost; it does not remove it, because Safari still links
the same programs in the map's own context at the handoff.

## What cannot be verified here

Headless WebKit on the Mac and the GitHub macOS runner both fail to finish
loading the deepest sheet's tiles within the pinch: the captures show ground only
and the trace reports **0 transit features**, so they prove nothing about the
handoff's smoothness. The corrected script refuses that: it counts transit
features at the deepest zoom and prints them in the summary, so a blank capture
reads as blank instead of as a fast handoff.

## The corrected script

`qa/pinch-union-test.mjs` now samples every animation frame continuously
(`requestAnimationFrame`, not `render`), counts a gap only between two frames
while the map is moving, records each data event's `sourceDataType` and the
active drawing, stops at the map's own 16.6, and keeps a capture at the deepest
zoom together with the transit-feature count.
