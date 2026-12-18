# #885: first pinch into drawing 4 links 5 GL programs

**Issue:** first pinch after a page load through Union Station stalls 231-257 ms exactly
crossing zoom 16.0 (drawing 3.5 -> 4), with 5 `linkProgram` and 10 `compileShader` calls in
that frame (iPhone 17 Pro, Safari). Later pinches in the same page are 16-21 ms.

## What this found

1. **The programs are not WebKit-specific.** On Chromium at the phone size and Union
   Station, the first pinch into drawing 4 also links exactly 5 programs (10 shaders):
   `chromium.json`, from `probe.mjs`. The issue's premise came from the poster deep pass
   recording "0 new programs", and that pass never drew drawing 4:
   `deep.mjs` at the poster's 480x960 opening view shows the old loose "drawn" wait
   passing with drawing **1** still active and 18 programs linked; only a strict wait
   (the deepest drawing active) reaches drawing **4**, and it links 23, i.e. 5 more.
2. **`public/data/programs.json` was missing those programs**, so the worker prewarm
   (index.html) could not compile them.

## What changed

- `scripts/poster.mjs` records the deepest drawing's programs again, but waits until the
  handoff makes the deepest drawing active (`__handoffDebug().active`) before the
  existing fully-drawn wait. A local run: `deepest drawing recorded (23 programs linked
  on that page, 2 new)`; the opening view alone had 18.
- `public/js/sheets/programs.js` (new, bundled into `first.js`) pre-links the deepest
  handoff's programs in the map's own GL context while the map is idle. It borrows
  MapLibre's real `ProgramConfigurationSet` class from a live bucket, so each cache key
  is exactly the one the bucket asks for, and calls the map's own `programCache`. One
  real link per step, then it yields; a pinch in progress stops it. It runs only from
  drawing 3.5 (the handoff before 4), so earlier drawings pay nothing.
- `test/programs.test.mjs` covers the variant names and the planner; the MapLibre
  internals guard now also names what `programs.js` uses.

## Evidence

`probe.mjs` loads the built site at Union Station on drawing 3.5, pinches into drawing 4,
and counts `linkProgram` calls:

| build | programs linked on first pinch into drawing 4 |
| --- | --- |
| before (`chromium.json`) | **5** |
| after (`after.json`) | **0** (no cache misses) |

Visual check (`capture.mjs`, 390x844, Chromium, real RTD data): Union Station at zoom 16,
light and dark, transit features 95 and 92. Before and after captures are **pixel
identical** (0 of 1,316,640 pixels differ in each theme), so the prewarm changes no
drawing. Pictures: `before/union-z16-{light,dark}.png`, `after/union-z16-{light,dark}.png`.

The prewarm linked 17 programs at idle in this run (18 -> 35 cached) before the pinch.
Those are programs the deepest drawing pair would otherwise link later while the reader
moves; the work is moved, not added.

## Not verified here

No Safari/WebKit browser and no phone are available on this runner, so the iPhone's
236 ms frame was not re-measured. The link calls are removed from the handoff by
construction; a phone check (first pinch into drawing 4 at Union, fresh session, with
and without the prewarm) is the remaining device-specific confirmation.

## Reproduce

```sh
node qa/perf/serve.mjs public 8788
node qa/885-handoff/deep.mjs                 # loose wait: drawing 1; strict: drawing 4, +5 links
node qa/885-handoff/probe.mjs --browser chromium --out qa/885-handoff/after.json
node qa/885-handoff/capture.mjs --out qa/885-handoff/after
```
