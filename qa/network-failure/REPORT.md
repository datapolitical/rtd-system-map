# Issue #1119 - Network failure: what the map shows offline, with tiles blocked, or with the live feed down, and whether it recovers

> Riders open the map on weak cellular and in tunnels. Check what they see when
> the network fails part-way through.
>
> Do: on the LIVE site, phone profile (chromium), with Playwright network control:
> (1) go offline after first load, then pan and zoom z12->z16; (2) block the
> sheet/tile requests only; (3) block the Live/Go feed only; (4) restore the
> network. Record captures at each step and console output.
>
> Done when: qa/network-failure/REPORT.md shows each case with pictures and says,
> for each, whether the map stays truthful (no stale vehicles shown as current,
> no blank map without explanation) and recovers on its own when the network
> returns. Each fault found gets its own issue with the capture.

- **Version:** the live site as deployed on 2026-12-21 (the page shows no version
  string, so this run is dated rather than pinned to a commit), opened at its
  documented address; the address is read from `--url` / `RTD_SITE_URL` and is
  deliberately not written here.
- **Setup:** 390x844 Chromium phone profile (mobile, touch, DPR 2), light and dark.
  No local build and no dev server, as the issue asks.
- **Script:** `qa/network-failure/check.mjs`
  (`node qa/network-failure/check.mjs [--url=...] [--themes=light,dark] [--only=offline,tiles,feed,control]`).
- **Raw measurements:** `results.json` (written after every run, keyed situation+theme:
  page state, tile states, failed requests, ink share, console errors).
- **Console output:** `logs/<situation>-<theme>.log`.
- **Captures:** `shots/<situation>-<theme>-<step>.png`.

The map canvas draws on this Mac's GPU, so these are real rendered pixels, read
from the PNGs as the issue's criteria require (not `queryRenderedFeatures`).

## 1. Offline after the first load, then pan and zoom z12 -> z16

The page loads fully, then `context.setOffline(true)`; the view jumps to z12 and
walks to z16 with a pan at each step, then a far hop at z16. The network is
restored with no gesture, then the same view is read again.

| step | what is on screen | tile states (loaded/errored) | failed requests |
|---|---|---|---|
| before, z12 | full opening map | 60 / 0 | 0 |
| z13 -> z16, offline | map keeps drawing: ground, streets, names, transit | 28-39 / 0 | only Cloudflare's analytics beacon |
| z16 far, offline | drawn (rural edge: county roads, ground) | 34 / 0 | only the beacon |
| restored, same view | unchanged 5 s after the network is back | 30 / 0 | 0 |
| restored, pan / z12 | new tiles load normally | 44-54 / 0 | 0 |

![offline at z16](shots/offline-light-z16.png)
![the same view after restore](shots/offline-light-restored-same.png)

**Verdict: PASS.** The saved copy (service worker) answered every tile the walk
needed, so the map never went blank and never had to explain a gap. No vehicles
are drawn (Live is off), so nothing stale is shown. Nothing needed to recover;
after the network returned, new views loaded normally. No fault found.

## 2. The sheet/tile requests blocked, then restored

Service workers are blocked for this run: a service worker answers tile requests
from its cache before the block is reached, which would hide the case (the saved
copy is what case 1 tests).

| step | what is on screen | tile states (loaded/errored) |
|---|---|---|
| before, z12 | full map | 60 / 0 |
| z13 | thinning | 35 / 6 |
| z14 | mostly blank | 28 / 18 |
| z15 | mostly blank | 23 / 16 |
| z16 | almost nothing: boundary line, one road | 18 / 20 |
| restored, 5 s | unchanged: no retry | 18 / 20 |
| restored, pan | a few new tiles, the errored ones stay errored | 32 / 36 |
| restored, back to z14 | still degraded | 24 / 8 |
| reload | full map again | 36 / 0 |

![tiles blocked at z16 (light)](shots/tiles-light-z16.png)
![tiles blocked at z16 (dark)](shots/tiles-dark-z16.png)
![the same view in the control run](shots/control-light-z16.png)
![after the network returns and the rider pans](shots/tiles-light-restored-pan.png)

The control (`control` situation: same views, same context, nothing blocked)
loads 31 tiles with 0 errored at z16 and shows the full street, label and route
detail. Nothing on screen says the map could not load: the loading pill is gone,
and `#map-error` stays hidden. Console output, per step, is MapLibre's `Error`
per failed tile plus `Failed to load resource: net::ERR_FAILED` (in
`logs/tiles-light.log`).

**Verdict: TRUTHFUL NO, RECOVERS NO.**
- A blank map with no explanation (fault A).
- Errored tiles are never retried when the network returns: no request after
  restore, the view stays degraded through pans and zooms, and only a reload
  recovers (fault B).

## 3. The Live/Go feed blocked, then restored

`/live/` HTTP requests are aborted and its WebSocket is closed. Live is turned
on, then Go. The feed is restored and watched. Then it is cut again after a
snapshot (first by going offline, which closes the socket, then with the feed
still blocked while the network is back), to read the stale case.

| step | Live pill / status | Go line | vehicles |
|---|---|---|---|
| Live, feed never up | "Live" / Live positions aren't loading right now. | (hidden) | 0 |
| Go, feed never up | same | Around you · Loading live positions… | 0 |
| restored, 10 s | "Live, just now" / (none) | Around you · 7 heading this way · 4 alerts nearby | 231 |
| restored, 60 s | "Live, just now" / (none) | Around you · 14 heading this way · 4 alerts nearby | 232 |
| cut, offline | "Live, just now" / You're offline. Showing the last positions. | Around you · You're offline. Showing the last positions | 232 (frozen) |
| cut, network back, feed still down | "Live, 1 min ago" / Live positions aren't loading. Showing the last positions. | Around you · 14 heading this way · 4 alerts nearby | 232 (frozen) |
| Go, same moment | same | Around you · 14 heading this way · 4 alerts nearby | 232 (frozen) |
| restored again, 45 s | "Live, just now" / (none) | Around you · 12 heading this way · 4 alerts nearby | 231 |

![feed down: Live's words](shots/feed-light-live-down.png)
![offline with the feed cut: both lines are honest](shots/feed-light-live-cut-offline.png)
![network back, feed still down: Go counts frozen vehicles as current](shots/feed-dark-live-cut-online.png)
![after restore](shots/feed-light-restored-10s.png)

While Go treats the positions as current, its line is `.sr` (the list would say
it instead: `go-view.js`, `line.classList.toggle('sr', current)`), so the count
is in the accessible status; the markers are the visible part.
`shots/feed-dark-live-cut-online.png` shows them at full opacity beside "Live,
1 min ago". When the positions are not current (offline, or over 2 minutes old)
the line is shown on screen too, as in `shots/feed-light-go-down.png`.

**Verdict: PARTLY TRUTHFUL, RECOVERS YES.**
- Feed never connected: truthful (Live and Go both say positions are loading) and
  it recovers by itself within 10 s of the feed returning.
- Cut after a snapshot: Live is honest ("Showing the last positions", the age in
  the pill), but Go goes back to asserting "14 heading this way · 4 alerts
  nearby" as current as soon as the browser is online again, from a snapshot the
  feed can no longer refresh. The 2-minute `STALE_S` grace is why (fault C).
- Recovery: yes, the feed reconnects and the counts refresh on their own.

## Faults found (issue drafts; this job cannot create issues)

### A. Tiles blocked: the map goes blank with no explanation

- **Rider consequence:** on a weak network, sheet tiles fail and the map loses
  its streets, names and transit, leaving an almost empty screen with no word
  that anything is wrong or that a reload would help. Truth first (DESIGN.md
  Principle 1), and the issue's own "no blank map without explanation".
- **Evidence:** `shots/tiles-light-z16.png`, `shots/tiles-dark-z16.png` against
  the control `shots/control-light-z16.png`; 20 errored tiles at z16 in both
  themes; `#loading` absent, `#map-error` hidden.
- **Expected:** when tile requests fail, say so (the loading pill or a short
  line, e.g. "The map can't load right now. Check your connection."), and let
  the existing map chrome carry it. Priority: high.

### B. Tiles blocked: no recovery when the network returns

- **Rider consequence:** after the network is back, the map stays degraded until
  the page is reloaded; panning and zooming do not bring the missing tiles back.
- **Evidence:** `shots/tiles-light-restored-5s.png`,
  `shots/tiles-light-restored-pan.png`, `shots/tiles-light-restored-z14.png`
  (8-36 tiles still errored, no retry requests); `shots/tiles-light-reloaded.png`
  (0 errored) is the reload control.
- **Expected:** retry errored tiles when the browser is online again (the
  `online` event, or a bounded retry), so the map heals on its own.
  Priority: high.

### C. Go counts stale vehicles as current while Live says the feed is down

- **Rider consequence:** a rider (especially one listening, since the line is
  `.sr` while Go calls the data current) is told "14 heading this way · 4 alerts
  nearby" from a frozen snapshot, while Live beside it says "Live positions
  aren't loading. Showing the last positions." Markers stay at full opacity.
  This is the residue of #1019 inside the 2-minute `STALE_S` grace.
- **Evidence:** `shots/feed-dark-live-cut-online.png`,
  `shots/feed-light-go-cut.png`; `feedAt` frozen for 30+ s while the line counts
  14.
- **Expected:** when the feed is known to be failing (`failed`, not only age), Go
  says the positions are not current, or carries the age, and the markers dim.
  If the 2-minute grace is intended, say so in the issue and at least carry the
  age. Priority: moderate.

## Not measured

- Real phone feel, a real carrier link and WebKit/Safari (the issue asks for
  Chromium); the slow-network first visit is qa/988-bad-network's case.
- Tile blocks on a return visit: the service worker answers from its cache
  before the block, so the block is only real without it (as run here).
- Go's list rows: this build has no list strip, so Go's claim is its
  screen-reader line and the markers.
- The offline walk stayed inside the saved copy, so a missing range while
  offline is not measured here; when tiles fail the same silent blank applies.
- The deployed commit: the live page carries no version string.
