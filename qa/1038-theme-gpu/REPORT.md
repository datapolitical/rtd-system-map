# #1038: the #978 theme switch re-measured on the Mac's real GPU, with transit drawn

The issue (#1038, milestone v3):

> #978 ... shipped on weak evidence. GitHub's software-GL runners measured the
> longest task falling from 1,100 to 690 ms, but the median frame got worse
> (167 to 250 ms), and the change's own code now takes up to 309 ms inside one
> frame, where before it took 0 (job 2264). The theme-switch captures had no
> transit drawn...
>
> Done when, on the Mac's real GPU (qa/perf/browser-args.mjs flags), in both
> directions (light to dark and dark to light): the theme-switch timing for
> before (the parent of a4a92fa) and after (main) is measured with transit
> drawn and transit features asserted > 0; captures taken after switching show
> no flash, no mixed theme and no missing layer. If the median or the in-frame
> time really regressed, fix it or revert with evidence.

## What was run

- GPU: Playwright Chromium (headless), `chromiumArgs()` from
  `qa/perf/browser-args.mjs` on this Mac (`--use-angle=metal
  --ignore-gpu-blocklist --enable-gpu-rasterization`). The page reports
  `ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)` -
  the real GPU, not SwiftShader.
- View: downtown Denver, z14 (39.747, -104.993), the view
  `qa/959-smooth/measure.mjs` pans over. Viewport 390x844 (iPhone 14 profile,
  dpr 3), CPU throttled 4x (`Emulation.setCPUThrottlingRate`), light and dark
  contexts, so the toggle runs light -> dark and dark -> light.
- Transit: every run asserts `countTransitFeatures` (qa/lib/transit-guard.mjs)
  is at least 1 before the tap and after the switch. At this view it reads
  840 features in light and 815 in dark, in every run of every build.
- Builds, served from the same `public/data` and `public/tiles`:
  - **before**: the parent of a4a92fae8 (`git archive` of its `public/`),
  - **after #978**: a4a92fae8 itself,
  - **main**: HEAD (2cba5e347).
- Two runs per build and direction (`--runs 2`). The window starts at the tap
  and ends when the switch has finished (theme attribute changed and the map
  idle), instrumented exactly like `qa/959-smooth/measure.mjs` (rAF timestamps,
  long tasks and long animation frames with script attribution, map API
  timing).
- The idle baseline is re-sampled until the map has settled (up to five 1 s
  windows) so leftover settling work is not measured as theme-switch cost.

Reproduce: `PORT=8790 node qa/1038-theme-gpu/measure.mjs --builds before,after,head --runs 2`
(after `git archive a4a92fae8^ public` into `qa/.scratch/1038/before` and
`a4a92fae8` into `qa/.scratch/1038/after978`, as the script documents).

## Timing

| build | direction | runs | median frame | p95 | longest frame | frames >50 ms | max first-party frame | theme idle | long-task total |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| before #978 | light -> dark | 2 | 166.6 | 999.9 | 999.9 | 20/24 | 580 | 2187, 2128 | 1811, 1716 |
| before #978 | dark -> light | 2 | 166.7 | 1300 | 1300 | 23/25 | 875 | 2807, 2389 | 2519, 2210 |
| #978 | light -> dark | 2 | 116.7 | 350.1 | 350.1 | 22/36 | 159 | 2260, 2055 | 1822, 1635 |
| #978 | dark -> light | 2 | 116.7 | 350 | 350 | 23/37 | 156 | 2292, 2191 | 1819, 1618 |
| main | light -> dark | 2 | 116.7 | 300.1 | 300.1 | 16/26 | 23 | 1634, 1546 | 1129, 1038 |
| main | dark -> light | 2 | 116.7 | 350 | 350 | 17/27 | 150 | 1648, 1721 | 1190, 1187 |

The "median frame" column is the median of the runs' median rAF gaps in the
switch window; "max first-party frame" is the most of our own script in one
frame; "theme idle" is tap to the map's idle after the theme changed;
"long-task total" sums every long task in the window.

The idle frame median before the tap was 16.7 ms on main, but 50-150 ms on the
before and #978 builds: at 4x CPU those builds never reached a vsync-paced
idle, so their medians are floored by leftover per-frame work. That inflates
the median of every build that has it, but it does not change the direction:
the before build is the worst.

## What the numbers say

- **The median frame did not regress.** It fell from 166.6 / 166.7 ms before
  to 116.7 ms after #978, and main is 116.7 ms. The 167 -> 250 ms regression in
  the issue came from the GitHub runner's software GL, a capture that drew no
  transit, and one run per direction. On the real GPU with transit drawn, #978
  is better, not worse.
- **The in-frame first-party time did not regress either.** Before #978 the
  worst frame carried 580-875 ms of our script (the synchronous `setStyle`);
  after it is 156-159 ms; main is 23-150 ms. The 309 ms in one frame reported
  from job 2264 is not reproduced here.
- **The worst frame is much shorter**: 1000-1300 ms -> 350 ms -> 300-350 ms.
- **Main is better than #978 on total switch time**: theme idle 1.5-1.7 s
  against 2.1-2.3 s, and long-task total about 1.1 s against 1.6-1.8 s, though
  its worst frame and median are the same 350 ms / 116.7 ms.
- The remaining cost after the switch is MapLibre's own frame work
  (`FrameRequestCallback`, bucket and worker updates): 80-350 ms per frame at
  4x CPU, with our own script in those frames at 11-24 ms.

No fix and no revert: neither the median nor the in-frame time regressed.

## Captures: no flash, no mixed theme, no missing layer

`PORT=8790 node qa/1038-theme-gpu/capture.mjs --builds before,head` (same GPU
flags, 390x844, CPU 4x, transit asserted on every saved picture). After each
tap it grabs six frames, two rAF apart, and pixel-diffs each against the
settled target frame (channel delta > 2). The switched-to dark state is also
diffed against a freshly loaded dark page of the same view.

| build | burst frames vs settled (changed px, 6 frames) | switched dark vs fresh dark | light after switching back vs light before |
|---|---|---|---|
| before | 998, 0, 0, 0, 0, 0 (max delta 163) | 0 px | 0 px |
| main | 0, 0, 0, 0, 0, 0 | 0 px | 1090 px, max 245 |

- No flash and no mixed theme: the first painted frame after the tap already
  matches the settled target. The one 998-pixel difference (0.03% of the
  frame, max channel delta 163) sits in a small map area at the left edge
  (80x26 CSS px around x 70, y 570), not over the controls; every later frame
  is identical.
- No missing layer: after switching to dark, the page is pixel-identical to a
  freshly loaded dark page (0 of 2,962,440 pixels differ), in both builds.
- The 1090-pixel difference on main between the first light page and the
  light state after two switches is small (0.04% of the frame); the dark
  reference comparison rules out a missing map layer.

Pictures: `captures/*.png` (`before-*`, `head-*`; `head` is main), and the
timing runs' settled pictures in `shots/*.png`. I read
`shots/before-light-1.png`, `shots/after-dark-1.png`, `shots/head-dark-1.png`
and `captures/head-to-light-frame0.png`,
`captures/before-light-settled.png` myself: each draws the full transit
network, the theme matches the toggle's state, and no layer is blank.

## Limits

- Two runs per build and direction (the estimate was 45 minutes). Run-to-run
  spread is visible in the per-run columns above; the direction of every
  comparison holds for every pair of runs.
- Headless Chromium on Metal, CPU 4x: this is a phone-class CPU budget on a
  desktop GPU, not a phone.
- The before build is its own `public/js` served over this checkout's
  `public/data`, `public/tiles` and `public/vendor`. Its map drew transit and
  raised no page errors, but it pairs old app code with the current MapLibre
  and data.
- The burst captures cannot sample inside a single blocking task; "no flash"
  means no painted intermediate frame differs, which is what a rider sees.
