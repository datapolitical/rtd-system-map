# #1141: blocked tiles, then the network back

Run on the local build (real RTD data, 390x844 Chromium, device scale 2, both
themes, service worker blocked so every tile read is a page request the check
can block and restore). `capture.mjs --label=before` / `--label=after` produced
`before/` and `after/`; `results.json` in each holds the numbers below.

Each theme: a reference load with the network up, then a load with every
`.pmtiles` range read aborted (`internetdisconnected`), then the same reads
restored. "Alike" is the share of pixels within 16 levels of the reference
capture, so it measures the map itself, not a query.

| | blocked state | after restoring | alike |
|---|---|---|---|
| before, light | blank map, no line | 0 tile responses in 20 s | 83.7% |
| before, dark | blank map, no line | 0 tile responses in 20 s | 84.6% |
| after, light | line shown, Loading… still up | ready in 3.96 s, 23 tile responses | 100% |
| after, dark | line shown, Loading… still up | ready in 3.94 s, 23 tile responses | 100% |

Normal loading (the paired check), 6 cold loads each, median of the page's own
`rtd:load` mark: 478 ms before, 481 ms after (ranges 457-493 and 466-513) - no
measurable slowdown.

Captures (read at phone size, both themes): `before/blocked-*.png` and
`before/restored-*.png` are the same blank map with no explanation;
`after/blocked-*.png` is the loading sketch with "The map can't load right now.
Retrying…"; `after/restored-*.png` is the full map. `after/reference-*.png` is
the unblocked control.

Limits: the block is an aborted request, not a real tunnel; the browser's
`online` event did not fire (the route abort leaves `navigator.onLine` true), so
these captures show the backoff path, not the online wake (covered by
`test/net-retry.test.mjs`). No physical phone was used. The service worker is
blocked, so its saved-copy path is out of scope here (it has its own tests).
