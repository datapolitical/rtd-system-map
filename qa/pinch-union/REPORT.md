# Pinch trace at Union Station

**Date:** 2026-12-18T11:35:39.052Z
**Place:** Union Station (39.754278, -105.001775)
**Zoom:** 15 → 16.6 → 15, continuous eased pinches
**Runs:** 5 · **Device:** iPhone 14 profile (390×844, WebKit), headless on the Mac

A frame is a requestAnimationFrame callback. Only gaps between two frames while the map
was moving count, so the pause between the pinches is not a stall. Transit features
drawn are counted at the deepest zoom (a capture with none would prove nothing).

## Summary

| Run | Motion frames | Worst gap (ms) | At zoom | Worst gap crossing 16.0 | Gaps >50 ms | Gaps >100 ms | Transit features |
|---|---|---|---|---|---|---|---|
| 1 | error: Error: page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:8788/?theme=light#15/39.754278/-105.001775
Call log:
  - navigating to "http://127.0.0.1:8788/?theme=light#15/39.754278/-105.001775", waiting until "domcontentloaded"
 | | | | | | |
| 2 | error: Error: page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:8788/?theme=light#15/39.754278/-105.001775
Call log:
  - navigating to "http://127.0.0.1:8788/?theme=light#15/39.754278/-105.001775", waiting until "domcontentloaded"
 | | | | | | |
| 3 | error: Error: page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:8788/?theme=light#15/39.754278/-105.001775
Call log:
  - navigating to "http://127.0.0.1:8788/?theme=light#15/39.754278/-105.001775", waiting until "domcontentloaded"
 | | | | | | |
| 4 | error: Error: page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:8788/?theme=light#15/39.754278/-105.001775
Call log:
  - navigating to "http://127.0.0.1:8788/?theme=light#15/39.754278/-105.001775", waiting until "domcontentloaded"
 | | | | | | |
| 5 | error: Error: page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:8788/?theme=light#15/39.754278/-105.001775
Call log:
  - navigating to "http://127.0.0.1:8788/?theme=light#15/39.754278/-105.001775", waiting until "domcontentloaded"
 | | | | | | |

## Every gap over 50 ms

| Run | Gap (ms) | Zoom | Drawing | Events in the gap |
|---|---|---|---|---|

## Per run

### Run 1

Error: Error: page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:8788/?theme=light#15/39.754278/-105.001775
Call log:
  - navigating to "http://127.0.0.1:8788/?theme=light#15/39.754278/-105.001775", waiting until "domcontentloaded"


### Run 2

Error: Error: page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:8788/?theme=light#15/39.754278/-105.001775
Call log:
  - navigating to "http://127.0.0.1:8788/?theme=light#15/39.754278/-105.001775", waiting until "domcontentloaded"


### Run 3

Error: Error: page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:8788/?theme=light#15/39.754278/-105.001775
Call log:
  - navigating to "http://127.0.0.1:8788/?theme=light#15/39.754278/-105.001775", waiting until "domcontentloaded"


### Run 4

Error: Error: page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:8788/?theme=light#15/39.754278/-105.001775
Call log:
  - navigating to "http://127.0.0.1:8788/?theme=light#15/39.754278/-105.001775", waiting until "domcontentloaded"


### Run 5

Error: Error: page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:8788/?theme=light#15/39.754278/-105.001775
Call log:
  - navigating to "http://127.0.0.1:8788/?theme=light#15/39.754278/-105.001775", waiting until "domcontentloaded"


