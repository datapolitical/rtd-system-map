# Handover frames: station names and line badges through one zoom sweep

Commit `9ee04b04e2cf4fb2664fbead0f9641bc744988ff`. Union Station at 39.75291, -105.00006; one `easeTo` of 2000 ms per run.
Server: `qa/perf/serve-range.mjs public 8788`. The #poster tile stamp is stale against public/tiles and was stripped by the server; every run asserts transit features drew at the start and end (qa/lib/transit-guard.mjs).
Chromium frames come from a CDP screencast (every compositor frame); WebKit frames from `page.screenshot` in a tight loop. Counts are `queryRenderedFeatures` over the `name-<n>` layers (station names) and the `letter*`, `letter-chip-*`, `letter-disc-*`, `letter-square-*` layers (line badges), read in a requestAnimationFrame loop and joined to each captured frame by its timestamp. Each frame also records the map's own `isStyleLoaded()` and `loaded()`: `queryRenderedFeatures` returns 0 for these layers while the map reports its style not loaded during a drawing handoff, even when the previous drawing's symbols are still on the screen (the during PNG shows the screen).
Every run's error log holds the same three entries: http 404 for /deploy-manifest.json, http 404 for /faults, and one console 404 message.

A drop-and-recover episode starts at a frame whose count is lower than the frame before it, runs while the count stays below that earlier value, and ends at the first frame back at or above it. Vanished = count before the drop minus the lowest count in it. "Start zoom" and "drop zoom" are the zooms of the last frame before the drop and the first below it; "frames below" counts frames under the earlier value and "frames at lowest" those at the lowest count. No judgment is made beyond the numbers.

Only the PNGs named in the tables below are committed; every other captured frame stayed in `qa/.scratch/handover-frames/png/` (git-ignored).

## Runs

| run | capture | frames | rAF frames | transit start -> end | name episodes | badge episodes |
| --- | --- | ---: | ---: | --- | ---: | ---: |
| chromium-phone-light-out | cdp-screencast | 82 | 86 | 432 -> 2304 | 1 | 1 |
| chromium-phone-light-in | cdp-screencast | 98 | 99 | 2304 -> 432 | 0 | 2 |
| chromium-phone-dark-out | cdp-screencast | 88 | 91 | 427 -> 2145 | 1 | 1 |
| chromium-phone-dark-in | cdp-screencast | 97 | 95 | 2145 -> 427 | 1 | 1 |
| chromium-desktop-light-out | cdp-screencast | 68 | 68 | 876 -> 3777 | 1 | 0 |
| chromium-desktop-light-in | cdp-screencast | 70 | 69 | 3775 -> 876 | 0 | 1 |
| chromium-desktop-dark-out | cdp-screencast | 70 | 69 | 854 -> 3587 | 3 | 0 |
| chromium-desktop-dark-in | cdp-screencast | 71 | 70 | 3585 -> 854 | 0 | 1 |
| webkit-phone-light-out | screenshot-loop | 17 | 43 | 432 -> 2304 | 0 | 1 |
| webkit-phone-light-in | screenshot-loop | 17 | 46 | 2304 -> 432 | 1 | 2 |
| webkit-phone-dark-out | screenshot-loop | 16 | 44 | 427 -> 2145 | 0 | 1 |
| webkit-phone-dark-in | screenshot-loop | 19 | 46 | 2145 -> 427 | 1 | 2 |
| webkit-desktop-light-out | screenshot-loop | 16 | 35 | 876 -> 3777 | 1 | 0 |
| webkit-desktop-light-in | screenshot-loop | 15 | 37 | 3775 -> 876 | 0 | 1 |
| webkit-desktop-dark-out | screenshot-loop | 16 | 34 | 854 -> 3587 | 1 | 0 |
| webkit-desktop-dark-in | screenshot-loop | 14 | 37 | 3585 -> 854 | 0 | 1 |

## Frames where counts drop then recover

### chromium-phone-light-out
z15 -> z11, 390x844 at dpr 2, light, 82 frames captured.

| metric | count before -> lowest -> after | start zoom | drop zoom | lowest zoom | end zoom | duration ms | vanished | frames below | frames at lowest | frames at 0 | frames style not loaded | style loaded at lowest | before PNG | during PNG | after PNG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| station names | 2 -> 1 -> 2 | 13.947 | 13.76 | 13.76 | 12.323 | 368 | 1 | 16 | 16 | 0 | 16 | no | png/chromium-phone-light-out/f0017.png | png/chromium-phone-light-out/f0018.png | png/chromium-phone-light-out/f0034.png |
| line badges | 19 -> 7 -> 20 | 13.947 | 13.76 | 13.76 | 11.839 | 568 | 12 | 23 | 11 | 0 | 23 | no | png/chromium-phone-light-out/f0017.png | png/chromium-phone-light-out/f0018.png | png/chromium-phone-light-out/f0041.png |

### chromium-phone-light-in
z11 -> z15, 390x844 at dpr 2, light, 98 frames captured.

| metric | count before -> lowest -> after | start zoom | drop zoom | lowest zoom | end zoom | duration ms | vanished | frames below | frames at lowest | frames at 0 | frames style not loaded | style loaded at lowest | before PNG | during PNG | after PNG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| line badges | 15 -> 0 -> 15 | 11.141 | 11.227 | 11.517 | 12.396 | 299 | 15 | 15 | 11 | 11 | 15 | no | png/chromium-phone-light-in/f0006.png | png/chromium-phone-light-in/f0011.png | png/chromium-phone-light-in/f0022.png |
| line badges | 15 -> 0 -> 15 | 12.396 | 12.529 | 12.529 | 14.268 | 558 | 15 | 26 | 22 | 22 | 26 | no | png/chromium-phone-light-in/f0022.png | png/chromium-phone-light-in/f0023.png | png/chromium-phone-light-in/f0049.png |

### chromium-phone-dark-out
z15 -> z11, 390x844 at dpr 2, dark, 88 frames captured.

| metric | count before -> lowest -> after | start zoom | drop zoom | lowest zoom | end zoom | duration ms | vanished | frames below | frames at lowest | frames at 0 | frames style not loaded | style loaded at lowest | before PNG | during PNG | after PNG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| station names | 3 -> 1 -> 3 | 13.591 | 13.456 | 13.456 | 12.028 | 429 | 2 | 20 | 16 | 0 | 20 | no | png/chromium-phone-dark-out/f0020.png | png/chromium-phone-dark-out/f0021.png | png/chromium-phone-dark-out/f0041.png |
| line badges | 23 -> 1 -> 23 | 13.591 | 13.456 | 13.456 | 11.781 | 523 | 22 | 23 | 1 | 0 | 23 | no | png/chromium-phone-dark-out/f0020.png | png/chromium-phone-dark-out/f0021.png | png/chromium-phone-dark-out/f0044.png |

### chromium-phone-dark-in
z11 -> z15, 390x844 at dpr 2, dark, 97 frames captured.

| metric | count before -> lowest -> after | start zoom | drop zoom | lowest zoom | end zoom | duration ms | vanished | frames below | frames at lowest | frames at 0 | frames style not loaded | style loaded at lowest | before PNG | during PNG | after PNG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| station names | 9 -> 0 -> 9 | 11.033 | 11.061 | 11.58 | 12.117 | 327 | 9 | 15 | 7 | 7 | 15 | no | png/chromium-phone-dark-in/f0002.png | png/chromium-phone-dark-in/f0011.png | png/chromium-phone-dark-in/f0018.png |
| line badges | 15 -> 0 -> 15 | 11.12 | 11.188 | 11.58 | 12.117 | 257 | 15 | 13 | 7 | 7 | 13 | no | png/chromium-phone-dark-in/f0004.png | png/chromium-phone-dark-in/f0011.png | png/chromium-phone-dark-in/f0018.png |

### chromium-desktop-light-out
z15 -> z11, 1440x900 at dpr 1, light, 68 frames captured.

| metric | count before -> lowest -> after | start zoom | drop zoom | lowest zoom | end zoom | duration ms | vanished | frames below | frames at lowest | frames at 0 | frames style not loaded | style loaded at lowest | before PNG | during PNG | after PNG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| station names | 5 -> 0 -> 5 | 13.517 | 13.432 | 13.432 | 12.332 | 303 | 5 | 14 | 12 | 12 | 14 | no | png/chromium-desktop-light-out/f0013.png | png/chromium-desktop-light-out/f0014.png | png/chromium-desktop-light-out/f0028.png |

### chromium-desktop-light-in
z11 -> z15, 1440x900 at dpr 1, light, 70 frames captured.

| metric | count before -> lowest -> after | start zoom | drop zoom | lowest zoom | end zoom | duration ms | vanished | frames below | frames at lowest | frames at 0 | frames style not loaded | style loaded at lowest | before PNG | during PNG | after PNG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| line badges | 25 -> 0 -> 25 | 11.061 | 11.123 | 11.614 | 14.464 | 1044 | 25 | 36 | 24 | 24 | 36 | no | png/chromium-desktop-light-in/f0003.png | png/chromium-desktop-light-in/f0007.png | png/chromium-desktop-light-in/f0040.png |

### chromium-desktop-dark-out
z15 -> z11, 1440x900 at dpr 1, dark, 70 frames captured.

| metric | count before -> lowest -> after | start zoom | drop zoom | lowest zoom | end zoom | duration ms | vanished | frames below | frames at lowest | frames at 0 | frames style not loaded | style loaded at lowest | before PNG | during PNG | after PNG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| station names | 5 -> 0 -> 5 | 13.54 | 13.443 | 13.443 | 12.263 | 326 | 5 | 15 | 11 | 11 | 15 | no | png/chromium-desktop-dark-out/f0015.png | png/chromium-desktop-dark-out/f0016.png | png/chromium-desktop-dark-out/f0031.png |
| station names | 6 -> 1 -> 17 | 12.137 | 11.993 | 11.993 | 11.084 | 734 | 5 | 22 | 2 | 0 | 22 | no | png/chromium-desktop-dark-out/f0032.png | png/chromium-desktop-dark-out/f0033.png | png/chromium-desktop-dark-out/f0055.png |
| station names | 17 -> 4 -> 17 | 11.084 | 11.049 | 11.049 | 11 | 505 | 13 | 11 | 11 | 0 | 11 | no | png/chromium-desktop-dark-out/f0055.png | png/chromium-desktop-dark-out/f0056.png | png/chromium-desktop-dark-out/f0067.png |

### chromium-desktop-dark-in
z11 -> z15, 1440x900 at dpr 1, dark, 71 frames captured.

| metric | count before -> lowest -> after | start zoom | drop zoom | lowest zoom | end zoom | duration ms | vanished | frames below | frames at lowest | frames at 0 | frames style not loaded | style loaded at lowest | before PNG | during PNG | after PNG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| line badges | 25 -> 0 -> 28 | 11.043 | 11.092 | 11.583 | 14.372 | 1000 | 25 | 36 | 30 | 30 | 36 | no | png/chromium-desktop-dark-in/f0003.png | png/chromium-desktop-dark-in/f0008.png | png/chromium-desktop-dark-in/f0040.png |

### webkit-phone-light-out
z15 -> z11, 390x844 at dpr 2, light, 17 frames captured.

| metric | count before -> lowest -> after | start zoom | drop zoom | lowest zoom | end zoom | duration ms | vanished | frames below | frames at lowest | frames at 0 | frames style not loaded | style loaded at lowest | before PNG | during PNG | after PNG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| line badges | 13 -> 7 -> 23 | 14.485 | 13.787 | 13.787 | 11.746 | 621 | 6 | 4 | 2 | 0 | 4 | no | png/webkit-phone-light-out/f0002.png | png/webkit-phone-light-out/f0003.png | png/webkit-phone-light-out/f0007.png |

### webkit-phone-light-in
z11 -> z15, 390x844 at dpr 2, light, 17 frames captured.

| metric | count before -> lowest -> after | start zoom | drop zoom | lowest zoom | end zoom | duration ms | vanished | frames below | frames at lowest | frames at 0 | frames style not loaded | style loaded at lowest | before PNG | during PNG | after PNG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| station names | 8 -> 1 -> 9 | 11.082 | 11.388 | 11.881 | 12.612 | 287 | 7 | 2 | 1 | 0 | 2 | no | png/webkit-phone-light-in/f0000.png | png/webkit-phone-light-in/f0002.png | png/webkit-phone-light-in/f0003.png |
| line badges | 15 -> 1 -> 16 | 11.082 | 11.388 | 11.881 | 12.612 | 287 | 14 | 2 | 1 | 0 | 2 | no | png/webkit-phone-light-in/f0000.png | png/webkit-phone-light-in/f0002.png | png/webkit-phone-light-in/f0003.png |
| line badges | 16 -> 0 -> 23 | 12.612 | 13.123 | 13.609 | 13.918 | 245 | 16 | 2 | 1 | 1 | 2 | no | png/webkit-phone-light-in/f0003.png | png/webkit-phone-light-in/f0005.png | png/webkit-phone-light-in/f0006.png |

### webkit-phone-dark-out
z15 -> z11, 390x844 at dpr 2, dark, 16 frames captured.

| metric | count before -> lowest -> after | start zoom | drop zoom | lowest zoom | end zoom | duration ms | vanished | frames below | frames at lowest | frames at 0 | frames style not loaded | style loaded at lowest | before PNG | during PNG | after PNG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| line badges | 10 -> 7 -> 20 | 14.608 | 14.114 | 14.114 | 11.932 | 602 | 3 | 4 | 3 | 0 | 4 | no | png/webkit-phone-dark-out/f0001.png | png/webkit-phone-dark-out/f0002.png | png/webkit-phone-dark-out/f0006.png |

### webkit-phone-dark-in
z11 -> z15, 390x844 at dpr 2, dark, 19 frames captured.

| metric | count before -> lowest -> after | start zoom | drop zoom | lowest zoom | end zoom | duration ms | vanished | frames below | frames at lowest | frames at 0 | frames style not loaded | style loaded at lowest | before PNG | during PNG | after PNG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| station names | 9 -> 6 -> 15 | 11 | 11.063 | 11.3 | 11.734 | 234 | 3 | 2 | 1 | 0 | 2 | no | png/webkit-phone-dark-in/f0000.png | png/webkit-phone-dark-in/f0002.png | png/webkit-phone-dark-in/f0003.png |
| line badges | 15 -> 14 -> 23 | 11.063 | 11.3 | 11.3 | 11.734 | 164 | 1 | 1 | 1 | 0 | 1 | no | png/webkit-phone-dark-in/f0001.png | png/webkit-phone-dark-in/f0002.png | png/webkit-phone-dark-in/f0003.png |
| line badges | 23 -> 12 -> 26 | 11.734 | 12.245 | 13.206 | 13.75 | 376 | 11 | 3 | 1 | 0 | 3 | no | png/webkit-phone-dark-in/f0003.png | png/webkit-phone-dark-in/f0006.png | png/webkit-phone-dark-in/f0007.png |

### webkit-desktop-light-out
z15 -> z11, 1440x900 at dpr 1, light, 16 frames captured.

| metric | count before -> lowest -> after | start zoom | drop zoom | lowest zoom | end zoom | duration ms | vanished | frames below | frames at lowest | frames at 0 | frames style not loaded | style loaded at lowest | before PNG | during PNG | after PNG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| station names | 3 -> 1 -> 3 | 14.527 | 13.509 | 13.509 | 12.667 | 216 | 2 | 2 | 1 | 0 | 2 | no | png/webkit-desktop-light-out/f0001.png | png/webkit-desktop-light-out/f0002.png | png/webkit-desktop-light-out/f0004.png |

### webkit-desktop-light-in
z11 -> z15, 1440x900 at dpr 1, light, 15 frames captured.

| metric | count before -> lowest -> after | start zoom | drop zoom | lowest zoom | end zoom | duration ms | vanished | frames below | frames at lowest | frames at 0 | frames style not loaded | style loaded at lowest | before PNG | during PNG | after PNG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| line badges | 24 -> 0 -> 25 | 11.124 | 11.725 | 11.725 | 14.465 | 838 | 24 | 7 | 4 | 4 | 7 | no | png/webkit-desktop-light-in/f0000.png | png/webkit-desktop-light-in/f0001.png | png/webkit-desktop-light-in/f0008.png |

### webkit-desktop-dark-out
z15 -> z11, 1440x900 at dpr 1, dark, 16 frames captured.

| metric | count before -> lowest -> after | start zoom | drop zoom | lowest zoom | end zoom | duration ms | vanished | frames below | frames at lowest | frames at 0 | frames style not loaded | style loaded at lowest | before PNG | during PNG | after PNG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| station names | 5 -> 2 -> 5 | 13.709 | 13.21 | 13.21 | 12.316 | 248 | 3 | 2 | 1 | 0 | 2 | no | png/webkit-desktop-dark-out/f0002.png | png/webkit-desktop-dark-out/f0003.png | png/webkit-desktop-dark-out/f0005.png |

### webkit-desktop-dark-in
z11 -> z15, 1440x900 at dpr 1, dark, 14 frames captured.

| metric | count before -> lowest -> after | start zoom | drop zoom | lowest zoom | end zoom | duration ms | vanished | frames below | frames at lowest | frames at 0 | frames style not loaded | style loaded at lowest | before PNG | during PNG | after PNG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| line badges | 25 -> 0 -> 25 | 11.025 | 11.537 | 11.537 | 14.557 | 968 | 25 | 7 | 6 | 6 | 7 | no | png/webkit-desktop-dark-in/f0000.png | png/webkit-desktop-dark-in/f0001.png | png/webkit-desktop-dark-in/f0008.png |
