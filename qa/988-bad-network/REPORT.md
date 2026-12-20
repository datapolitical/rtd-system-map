# Issue #988: bad network check

What a rider sees on the live site over a bad network, scripted for three situations in
light and dark. Nothing was fixed here (the issue says fix nothing); the faults found are
written up below and were not filed from this job, which cannot post to GitHub.

- **Version:** the live site as deployed on 2026-12-20 (main). The page shows no version
  string, so the run is dated rather than pinned to a commit.
- **Setup:** 390x844 Chromium phone profile (isMobile, touch, deviceScaleFactor 2), no
  local build and no dev server, as the issue asks. The site address is
  read from `--url` / `RTD_SITE_URL` (default: the repository's documented live site) and
  is deliberately not written into this folder.
- **Script:** `qa/988-bad-network/check.mjs` (`node qa/988-bad-network/check.mjs`; options
  `--themes`, `--only`, `--url`). **Raw measurements:** `results.json` (written after every
  run, keyed situation+theme). **Captures:** `shots/`.
- **Slow 3G** is Chrome's Slow 3G preset through CDP: 400 ms RTT, 400 kbps down, 400 kbps
  up, cold cache, service workers blocked for a true first visit.

## 1. Slow 3G first visit: what shows at 2, 5, 10, 20 s

| at | capture | what is on screen (read from the PNG) | requests done/started | KiB |
|----|---------|---------------------------------------|-----------------------|-----|
| 2 s | `shots/slow3g-light-2s.png`, `slow3g-dark-2s.png` | poster sketch of the network lines and a **"Loading…"** pill; no map canvas yet | 4/8 | 40 |
| 5 s | `slow3g-light-5s.png`, `slow3g-dark-5s.png` | same sketch, more lines inked, **"Loading…"** pill | 6/8 | 91 |
| 10 s | `slow3g-light-10s.png`, `slow3g-dark-10s.png` | map canvas present (1); poster settling; **"Loading…"** pill still shown | 20/35 | 483 |
| 20 s | `slow3g-light-20s.png`, `slow3g-dark-20s.png` | the map is drawn and usable (ground, lines, station names, controls); poster and loading pill gone | 46/57 | 813 |

**Verdict: PASS.** Something says it is loading at 2, 5 and 10 s, and by 20 s the visible
view is complete enough to use and the claim is dropped. No fault found. Light and dark
are the same, and the dark sketch and pill read clearly on the dark ground.

## 2. Offline return visit (service worker)

First visit online, service worker saved (3 caches, the page's root among them), Live turned
on so the return address carries `mode=live`; then the context goes offline and the same
address reloads.

| at | capture | what is on screen | state |
|----|---------|-------------------|-------|
| 5 s | `shots/offline-light-5s.png`, `offline-dark-5s.png` | the map opens fully from the saved copy; Live is selected; the status bubble reads **"Live positions can’t be drawn right now. Try Live again."** | sheets ready, 1 canvas, 0 vehicles |
| 15 s | `offline-light-15s.png`, `offline-dark-15s.png` | unchanged | 0 vehicles |

**Verdict: PASS on the rider question, with a wording fault.** The map opens offline and
nothing stale is drawn as current (zero vehicles, the status says positions can't be
drawn). But the words blame a transient problem and offer a retry that cannot work while
the device is offline; they never say the rider is offline.

## 3. Live feed unreachable (the live relay's requests blocked)

`/live/*` HTTP requests aborted and every `/live/` WebSocket closed, from the start.

| mode | capture | what is said | vehicles |
|------|---------|--------------|----------|
| Live | `shots/relay-light-live.png`, `relay-dark-live.png` | **"Live positions aren’t loading right now."**, Live dot faded (stale) | 0 |
| Go | `shots/relay-light-go.png`, `relay-dark-go.png` | the same Live status stays visible, but Go's own line reads **"Around you · nothing heading this way"** | 0 |

**Verdict: FAIL for Go, PASS for Live.** Live says it plainly. Go answers as if it knew:
"nothing heading this way" is a positive claim, indistinguishable from a quiet street, and
it is what a screen reader hears because Go's line is screen-reader-only in this build.

### 3b. The relay drops after the first snapshot (added probe)

The first WebSocket reaches the relay and is cut after 1.2 s (one snapshot arrives); every
reconnect is closed at once, as a relay that stays down behaves.

| mode | capture | what is said | vehicles |
|------|---------|--------------|----------|
| Live | `shots/relaydrop-light-live.png`, `relaydrop-dark-live.png` | **"Live positions aren’t loading. Showing the last positions."**; button "Live, 2 min ago" / "Live, just now", dot faded | 317 / 316, feed time frozen |
| Go | `shots/relaydrop-light-go.png`, `relaydrop-dark-go.png` | the same Live status, but Go's line reads **"Around you · 20 heading this way · 8 alerts nearby"** (dark: 21) from the frozen snapshot | unchanged, frozen |

**Verdict: PARTIAL.** Live's own words are honest about the last positions. Go's line
counts the frozen vehicles as heading the rider's way, and its markers stay at full
opacity with no age of their own; only Live's status line carries the warning.

These runs are also the control for the script itself: the same measurements that read
"nothing heading this way" with no feed read 300+ vehicles and a frozen feed time when the
feed was once reachable, so the status strings above are observations, not an empty script.

## Faults found (issue drafts, not filed from this job)

1. **Go claims a live answer when the live feed is down.**
   Rider consequence: a rider (especially one listening, since Go's line is
   screen-reader-only) is told there is nothing heading their way, or that N buses are,
   from data that is not current. Truth first (DESIGN.md Principle 1).
   Evidence: `relay-*-go.png` (never connected: "nothing heading this way");
   `relaydrop-*-go.png` (frozen snapshot: "20/21 heading this way").
   Expected: Go says the live feed is unavailable instead of a count or a zero, and does
   not present frozen vehicles as current. Priority: high for truth, moderate reach.
2. **Offline Live offers a retry that cannot work and never names being offline.**
   Rider consequence: "Try Live again" sends a rider in a tunnel or on airplane mode into
   a loop; "you're offline" would tell them the truth.
   Evidence: `offline-*-5s.png`. Expected: name the offline state (the page can hear
   `navigator.onLine` / the `offline` event) and say Live needs a connection. Priority: low.

## Not measured

- Real phone feel and a real carrier 3G link; WebKit/Safari (the issue asked for Chromium).
- Go's list view: `SHOW_LIST` is false in this build, so Go's line is screen-reader-only and
  the captures show only the markers and the Live status.
- Slow 3G with Live or Go turned on: the first visit has not finished loading inside 20 s,
  so tapping Live was out of scope; 3b covers the live-feed failure instead.
- The relay-drop probe was run in both themes, but intermediate seconds between 5 and 15 s
  (offline) or 18 s (relay drop) were not captured.
