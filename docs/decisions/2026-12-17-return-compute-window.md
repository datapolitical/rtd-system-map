# 2026-12-17: the return-visit opening window is at target on current main

Issue B of `qa/loadspeed-1214/REPORT.md` (return visit: `rtd:map-made` ->
`rtd:load` is ~0.9 s of compute with every byte cached) asked for a median
window <= 450 ms and TBT to ready <= 150 ms. The report's 876/905 ms baseline
was measured on the 2026-12-14 build `527bbfac`. On current main the window
on the same profile is 454/449 ms, so most of the gap was closed by later
work (#587's first-frame bundle, #589, #406); the 450 line was still just
missed in light.

## Measured

Paired A/B in one Mac job (1725), same machine and data set, alternating
A,B / B,A: A = `origin/main` (`d13096230`), B = this branch (`53ad007` plus
one commit). 390x844, device scale 2, mobile and touch, Chromium on the Mac's
Metal GPU, CDP CPU slowdown 4x, Fast 4G shaping (1.6 Mbps / 750 Kbps /
150 ms RTT), 5 return visits per theme after a warmed service-worker context.
Numbers are medians; the paired difference is the median of the per-pair
differences. Harness: `qa/return-compute/ab.mjs`, raw result
`qa/return-compute/ab-result-fast4g.json`.

| | light A | light B | dark A | dark B |
|---|---:|---:|---:|---:|
| `map-made` -> `rtd:load` | 454 | **426** | 449 | **433** |
| paired difference | | **-20** | | **-15** |
| TBT to ready | 141 | **131** | 148 | **142** |
| style build | 88 | 83 | 87 | 82 |
| render total | 106 | 104 | 108 | 106 |
| placement | 47 | 49 | 50 | 50 |
| renders | 7 | 7 | 7 | 7 |

Opening-view screenshots at `rtd:load` and at idle are pixel-identical in
both themes: 0 of 1,316,640 pixels differ (max channel difference 0).

## Decision

Keep the change: the opening style installs tile sources only for the
drawing it draws, and the other drawings' sources and tile managers join
after the first sheet is drawn (`addOtherSheets`). That is the part of the
window the first view does not need. The busiest street and label layers are
untouched, so nothing is deferred past its first use and nothing pops in;
the pixel comparison above is the evidence.

A second, small part is lower allocation: `withLists` keeps a layer's objects
when no list expression is rewritten and compiles each list expression once,
and the SDF image generators write their pixels directly instead of
allocating an array per pixel.

The window now passes at 426/433 ms and TBT at 131/142 ms. The earlier
accepted 563 ms window (`2026-12-16-588-accept-window.md`) is below this
too; that decision remains the record for the hardware-GPU profile it names.

## Principles

1. Nothing a rider acts on is wrong: the drawing is pixel-identical.
2. A pleasure to use: the opening sheet is ready sooner and the first view
   still draws everything it drew before.
