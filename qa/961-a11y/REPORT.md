# Issue #961: live accessibility audit

**Audit target:** the live site, `https://map.chrisfnicholson.com/` (the live redirect
target of `https://rtd-system-map.pages.dev/`). `RTD_SITE_URL` was not set to a local
build and no dev server was used.

**Build audited (from the live `/deploy-manifest.json`):**

- commit `a732fdbe32916ccce1ae8e591a9cca5c78eded9f`, branch `main`, `dirty: true`
- built `2026-12-19T03:58:17.965Z`, deployed `2026-12-19T04:18:12.314Z`
- live sheets hub `[-105.001777, 39.754298]`; station picked from
  `sheets.stations[0]` (`Union Station`); route picked dynamically from
  `directory.json` as the busiest numeric bus route (`15`). No RTD network facts are
  hardcoded in the audit scripts.

**Run:** 2026-12-19, `auditedAt` `2026-12-19T07:23:33.834Z`, follow-up probes through
07:42 UTC. Playwright Chromium `140.0.7339.186`, iPhone 14 device profile constrained
to `browserName: 'chromium'`, viewport 390x844 at 2x, light and dark colour schemes,
`prefers-reduced-motion: no-preference` and `reduce`.

**Nothing was fixed in this issue.** No production file was changed. GitHub writes are
disabled in this job, so proposed issue texts are at the end of this report instead of
being filed.

## Method and artifacts

Scripts (all read-only against the live site):

- `qa/961-a11y/audit.mjs` — main audit. Axe (`wcag2a, wcag2aa, wcag21a, wcag21aa,
  wcag22aa, best-practice`), computed/pixel contrast, Tab focus walks, accessible-name
  snapshots, Escape tests, footer backdrop pixel sampling, and reduced-motion camera
  sampling. Run with `node qa/961-a11y/audit.mjs`; `--reduced-only` re-measures the
  reduced-motion section without repeating the state walks.
- `qa/961-a11y/extra-checks.mjs` — focused follow-up for card chip clipping, search
  popup focus, dialog Tab cycle, and Escape from a card.
- `qa/961-a11y/extra-probes.mjs` — focused follow-up for the credit footer ring, the
  station-card Escape path, and the focused alert list.

Committed evidence:

- `qa/961-a11y/results.json` (main run), `qa/961-a11y/extra.json`, `qa/961-a11y/probes.json`
- cited captures in `qa/961-a11y/shots/`
- raw run logs and unfiled captures are in `qa/.scratch/961-a11y/` (git-ignored)

States audited in **both light and dark**: `network-rest`, `key-open`, `search-open`,
`station-card`, `route-card`, `route-card-more`, `live-mode`, `live-station-card`,
`go-mode`, `go-search-open`, `load-details-dialog`. Go mode currently exposes only
`#go-line` and its live controls (`SHOW_LIST=false`); `.go-rows` and related list rows
are not rendered on the live site and were not audited.

Map labels painted inside the canvas are excluded from this audit (#948). The audit
covers the DOM controls, overlays, cards, footer and dialog around the map.

### Capture index

All captures below are committed in `qa/961-a11y/shots/` and are cited evidence:

- State captures (light and dark each): `network-rest-light.png`,
  `network-rest-dark.png`, `key-open-light.png`, `key-open-dark.png`,
  `search-open-light.png`, `search-open-dark.png`, `station-card-light.png`,
  `station-card-dark.png`, `route-card-light.png`, `route-card-dark.png`,
  `route-card-more-light.png`, `route-card-more-dark.png`, `live-mode-light.png`,
  `live-mode-dark.png`, `live-station-card-light.png`,
  `live-station-card-dark.png`, `go-mode-light.png`, `go-mode-dark.png`,
  `go-search-open-light.png`, `go-search-open-dark.png`,
  `load-details-dialog-light.png`, `load-details-dialog-dark.png`.
- Focus and follow-up captures: `focus-canvas-light.png`,
  `focus-canvas-dark.png`, `focus-credit-link-light.png`,
  `focus-credit-link-dark.png`, `focus-credit-details-light.png`,
  `focus-credit-details-dark.png`, `focus-credit-light.png`,
  `focus-station-chip-light.png`, `focus-route-chip-light.png`,
  `focus-search-pop-light.png`, `focus-route-alerts-light.png`,
  `focus-dialog-pre-light.png`.

Detector controls and caveats:

- Axe `color-contrast` was **incomplete** on 294 nodes across the run (9–34 per state),
  mostly because of map/background images, partially obscured footer text, single
  glyphs and separators. Incomplete is not a pass; each was checked with computed
  styles and, for the footer, pixel sampling behind the credit line.
- Axe did not flag missing/clipped focus rings or low-contrast state indicators; those
  were measured manually. A synthetic check confirmed axe catches normal text contrast
  but manual computed/pixel contrast is needed for icons, pseudo-elements and
  single-character controls.
- The focus-ring contrast measurement in `results.json` compares an outline against
  the element's own background. That gives false lows for outlines with a positive
  offset on elements whose fill differs from the card behind them (for example
  `#key-times > button:nth-of-type(1)` reports 1:1 against its dark pressed fill, but
  the dark ring sits on the white card and is visible). Those were manually verified;
  only the real clipping and contrast findings below are counted.
- In the modal `load-details` dialog, the generic Tab walk cannot start from `body`
  (the modal makes the page inert), so `results.json` records only 2 stops there. A
  dedicated dialog Tab-cycle probe replaced it; see the dialog findings.

## Axe results

Tags: `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`, `best-practice`.
Total: **6 violation nodes in 6 state runs**, all `scrollable-region-focusable`
(serious). Incomplete `color-contrast` counts are shown for every state.

| Theme | State | Violations | Incomplete `color-contrast` | Notes |
|---|---|---:|---:|---|
| light | network-rest | 0 | 10 | |
| light | key-open | 0 | 12 | |
| light | search-open | 1 | 13 | `.pop` scrollable region |
| light | station-card | 0 | 10 | |
| light | route-card | 0 | 11 | see probe: alert `ul` appears once live alerts load |
| light | route-card-more | 0 | 11 | focus walk found the alert `ul` stop; axe snapshot ran earlier |
| light | live-mode | 0 | 10 | |
| light | live-station-card | 0 | 34 | |
| light | go-mode | 0 | 9 | |
| light | go-search-open | 1 | 12 | `.pop` scrollable region |
| light | load-details-dialog | 0 | 0 | |
| dark | network-rest | 0 | 10 | |
| dark | key-open | 0 | 12 | |
| dark | search-open | 1 | 13 | `.pop` scrollable region |
| dark | station-card | 0 | 34 | |
| dark | route-card | 1 | 17 | `ul` inside `.card-alerts` |
| dark | route-card-more | 1 | 14 | `ul` inside `.card-alerts` |
| dark | live-mode | 0 | 10 | |
| dark | live-station-card | 0 | 31 | |
| dark | go-mode | 0 | 9 | |
| dark | go-search-open | 1 | 12 | `.pop` scrollable region |
| dark | load-details-dialog | 0 | 0 | |

The violation message in every case was: `Element should have focusable content` /
`Element should be focusable` (`scrollable-region-focusable`, serious). The exact
targets were `.pop` in `search-open` and `go-search-open` (both themes) and `ul` in
`route-card` and `route-card-more` (dark; the same element was demonstrated in light
by `extra-probes.mjs` once live alerts loaded). The dialog had 0 violations and no
incomplete contrast nodes in both themes.

## Manual contrast

Thresholds: 4.5:1 for normal text, 3:1 for large text, icons and non-text UI state
indicators. Totals across all 22 state runs: **720 checks** = 578 text, 82 icons,
60 indicators; **21 failures, all light-theme indicators**, **0 text or icon
failures**.

| Theme | State | Checks | Failures |
|---|---|---:|---:|
| light | network-rest | 18 | 1 |
| light | key-open | 38 | 1 |
| light | search-open | 38 | 1 |
| light | station-card | 44 | 5 |
| light | route-card | 26 | 1 |
| light | route-card-more | 50 | 1 |
| light | live-mode | 18 | 2 |
| light | live-station-card | 51 | 6 |
| light | go-mode | 12 | 1 |
| light | go-search-open | 33 | 1 |
| light | load-details-dialog | 25 | 1 |
| dark | network-rest | 18 | 0 |
| dark | key-open | 38 | 0 |
| dark | search-open | 38 | 0 |
| dark | station-card | 51 | 0 |
| dark | route-card | 33 | 0 |
| dark | route-card-more | 50 | 0 |
| dark | live-mode | 18 | 0 |
| dark | live-station-card | 51 | 0 |
| dark | go-mode | 12 | 0 |
| dark | go-search-open | 33 | 0 |
| dark | load-details-dialog | 25 | 0 |

Light-theme failures (element, measured colours, ratio, threshold):

| Element | State / mode | Foreground / background | Ratio | Required |
|---|---|---|---:|---:|
| `#network-button`, `#live-button`, `#go-button` pressed-state inset ring `box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--ink) 38%, transparent)` | Network (`#network-button`) in all states; Live (`#live-button`) in `live-mode`, `live-station-card`; Go (`#go-button`) in `go-mode`, `go-search-open` | `color(srgb 0.086 0.109 0.156 / 0.38)` on `rgb(255, 255, 255)` | 2.36:1 | 3:1 |
| `#live-button::before` amber live dot in pressed state | `live-mode`, `live-station-card` (mode Live) | `rgb(232, 154, 0)` on `rgb(222, 223, 225)` | 1.74:1 | 3:1 |
| `#card .departures ul.next time.live::before` amber live-departure dot (4 instances in station card) | `station-card` (mode Network), `live-station-card` (mode Live) | `rgb(232, 154, 0)` on `rgb(255, 255, 255)` | 2.32:1 | 3:1 |

Dark theme had no computed contrast failures; the same indicators pass in dark
(`#live` amber on the dark card and the light ink ring on the dark card).

### Credit text over the translucent map backdrop

`#credit` has `background: color-mix(in srgb, var(--ground) 82%, transparent)`, so the
map varies behind its 10px `--note` text. The audit hid the credit box, screenshotted
the live map beneath it (footbox `x=8 y=806 width=382 height=30` at 390x844), mixed
the map colour with 82% ground, and computed contrast against `--note` for every pixel:

| Theme | `--note` | `--ground` | min | p05 | median | p95 | max | pixels < 4.5:1 |
|---|---|---|---:|---:|---:|---:|---:|---:|
| light | `#656a74` | `#f5f3ef` | **4.28:1** | 4.65:1 | 4.90:1 | 4.99:1 | 4.99:1 | **1.3%** |
| dark | `#8592a6` | `#0e141d` | 5.29:1 | 5.70:1 | 5.86:1 | 5.88:1 | 5.89:1 | 0% |

On the light theme the worst sampled map backdrop under the footer drops below 4.5:1;
most of the box passes (p05 4.65). This is a measured backdrop risk, not an axe
violation, and is listed separately in the issue proposals.

## Focus, accessible names and keyboard results

### Tab walks and accessible names

For all non-dialog states in both themes:

- **0 controls missing an accessible name** (`unnamed: []`).
- **0 controls unreachable by Tab** (`unreachable: []`) for the non-modal states.
- Stop/control counts: network-rest 17/16; key-open 22/21; search-open 19/17;
  station-card 23/22 light and 25/24 dark; route-card 20/19 light and 21/19 dark;
  route-card-more 22/20; live-mode 17/16; go-mode 13/11; go-search-open 15/11. The
  extra stop over visible `button/a/input` controls is `#inview` and auto-focusable
  scrollable regions; `#inview` is a visually-hidden-until-focused live-region button
  and has the themed focus ring.
- Accessible-name evidence captured in `results.json.accessibleNames`:
  - Search is a `combobox` named `Search routes, stations and stops`, with
    `aria-expanded="true"` and `aria-activedescendant="so-0"` when open; options are
    `role=option` with full labels such as `Union Station, Rail station, A, B, C, E,
    G, N, W` and `C Line, Union Station to Mineral, Every 15 min`, grouped under
    labelled groups.
  - Station card is a region named `Union Station` with heading, live/scheduled
    departure text, rail-chip buttons (`A Line`, `C Line`, `E Line`, `W Line`),
    `Lines here`, and `Close`; aria snapshot matches visible labels.
  - Route options include `Route 15, East Colfax Avenue, Every 10 min`; the
    expanded route card's timetable link is exposed as `Timetable on RTD’s site
    (opens in a new tab)` with `target=_blank rel=noopener`.
  - Load-details `<dialog>` is labelled by `load-details-h` (`Load details`), with
    Share, Copy, Close buttons and a focusable log `<pre>`.
  - Scrolling search results `.pop` and alert list `ul` are the exceptions: they have
    **no role, no aria-label and no tabindex** yet become Tab stops by browser
    scroll-container focusability; see below.

### Focus indicator findings

All non-dialog controls are reachable, but the following focus indicators are
missing, clipped or fall back to the browser's default outline. Captures were inspected
visually (`focus-canvas-light.png`, `focus-canvas-dark.png`,
`focus-credit-details-light.png`, `focus-credit-link-light.png`,
`focus-credit-light.png`, `focus-station-chip-light.png`,
`focus-route-chip-light.png`, `focus-search-pop-light.png`,
`focus-route-alerts-light.png`, `focus-dialog-pre-light.png`,
`load-details-dialog-light.png`, `load-details-dialog-dark.png`, `live-mode-light.png`,
`live-station-card-light.png`, `key-open-light.png`, `route-card-more-light.png`,
`search-open-dark.png`, `go-mode-light.png`, `go-search-open-light.png`).

| # | Element | Rule | Themes | Modes / states | Measured evidence |
|---|---|---|---|---|---|
| F1 | `#finder > .pop` scrollable results popup | axe `scrollable-region-focusable` (serious), 2.4.1 Keyboard, 2.4.7 Focus Visible / 1.4.11 Non-text Contrast, 4.1.2 | light + dark | Network `search-open`, Go `go-search-open` | Client height 476 vs scrollHeight 505; 8 options and no focusable descendants; auto Tab stop #3 from top; `role=null`, `aria-label=null`, `tabindex=null`; UA `auto 1px rgb(229,151,0)` outline: 2.4:1 on white in light (passes 6.67:1 in dark). Capture `focus-search-pop-light.png`; `extra.json.checks.searchPop`. |
| F2 | `#card .route-alerts .card-alerts ul` scrollable alert list | axe `scrollable-region-focusable` (serious), 2.4.1, 2.4.7 / 1.4.11, 4.1.2 | light + dark | Network route card (`route-card`, `route-card-more`; no link in alert) | Probe: 5 alerts, clientHeight 253 vs scrollHeight 879, 0 links, `role=null`, `aria-label=null`, `tabindex=null`; Tab stop #4 from top; UA `auto 1px rgb(229,151,0)` outline 2.4:1 light / 6.67:1 dark. Axe flagged `ul` in dark route-card and route-card-more; the light route-card-more focus walk also recorded the `ul` stop, and the focused light probe confirms it: `probes.json.checks.routeAlerts`, capture `focus-route-alerts-light.png`. |
| F3 | `#card.route .head .routes > button.bus[aria-pressed="true"]` (picked route chip, e.g. route 15) | 2.4.7 Focus Visible, 2.4.11 Focus Not Obscured (Minimum), 1.4.11 | light + dark | Network route card (`route-card`, `route-card-more`) | Outline `solid 2px rgb(22,28,40) offset 2px` is clipped by ancestor `div.routes` (`overflow: auto`, rect 22,651,38x32, scrollHeight 33) which is the button's exact box; ring is completely outside the clip box (invisible). `results.json` focus walk reports `clipped: true` / `outside overflow` in both themes; capture `focus-route-chip-light.png`; `extra.json.checks.routeChip`. |
| F4 | `#card .departures ul.next > li > button.chip.rail` (A/C/E/W rail chips) | 2.4.7 Focus Visible, 2.4.11 Focus Not Obscured (Minimum) | light + dark | Network `station-card`, Live `live-station-card` | Outline `solid 2px rgb(22,28,40) offset 2px` offset 2px is clipped left (and partially top) by `ul.next` (`overflow: auto`, rect 23,560,344x147; chips at x=23). Left ring completely clipped, top ring partly clipped; 8 rail-chip stops flagged `clipped: true` across both themes. Capture `focus-station-chip-light.png`; `extra.json.checks.stationChip`. |
| F5 | `canvas.maplibregl-canvas` | 2.4.7 Focus Visible, 2.4.11, 1.4.11 | light (low contrast); clipped both themes | all modes (`network-rest`, `live-mode`, `go-mode`, all overlays) | UA default `auto 1px rgb(229,151,0) offset 0` outline; 2.16:1 on light ground (fails 3:1), 7.71:1 on dark; canvas rect 0,0,390x844 and outline clipped by `#map` overflow (`clipDetail: outside overflow of #map`). Captures `focus-canvas-light.png`, `focus-canvas-dark.png`. |
| F6 | `#credit > a` (OpenStreetMap, OpenFreeMap, City of Boulder HOP) and `#credit-details` button | 2.4.7 Focus Visible / 1.4.11 | light (low contrast); dark passes contrast | all modes/states (persistent footer) | UA default `auto 1px rgb(229,151,0) offset 0/1px`; 2.16:1 on light ground (fails 3:1), 7.71:1 dark. Captures `focus-credit-link-light.png`, `focus-credit-details-light.png`; `results.json` footer-focus-suspects. |
| F7 | `#credit` footer itself (`tabindex="0"`) | 2.4.7 / 2.4.11 (ring clipped) | light + dark | all modes/states | Solid 2px `currentColor` outline has 4.9:1 (light) / 5.86:1 (dark) contrast, but box rect `[8,806,382,30]` reaches the right viewport edge at 390px; outline `offset: 2px` + 2px width is clipped on the right (18/18 walks `clipped: true`, `outside viewport`). Capture `focus-credit-light.png`. |
| F8 | `#load-details > pre` scrollable log | 2.4.7 / 1.4.11 | light (low contrast); dark passes contrast | load-details dialog (opened from footer) | `tabindex="0"`, clientHeight 374 vs scrollHeight 4283; UA default `auto 1px rgb(229,151,0) offset 0`; 2.23:1 on the light dialog card (fails 3:1). Capture `focus-dialog-pre-light.png`; `extra.json.checks.dialog.preFocus`. |
| F9 | `#load-details` Tab cycle | 2.4.3 Focus Order / 2.4.7 | light (probe; same cascade in dark) | load-details dialog | Native modal dialog has 0 axe violations and Escape closes it, returning focus to `#credit`. Tab sequence from initial focus is Share → Copy → Close → **`body` (no outline, `focusVisible:false`)** → `pre` → Share. One Tab press lands on `body` outside the dialog with no visible indicator before wrapping back into the modal. `extra.json.checks.dialog.sequence`; `load-details-dialog-light.png` / `-dark.png`. |

Detector false positives resolved manually: `#key-times > button:nth-of-type(1)` reported
ring contrast 1:1 only because the ring is compared with the pressed button's own dark
background while the 2px ring is offset 2px onto the white card; it is visible. The
route/rail chip outlines similarly reported lows against their fills, but their ink
rings sit on the white card and are high contrast where not clipped; clipping (F3/F4)
is the real fault.

### Escape and dismissal results

Same outcomes in light and dark unless noted (`results.json.escape`):

| Action | Focus start | Result |
|---|---|---|
| Escape in Key panel with focus on `#key-close` | close button inside panel | **Pass**: panel closes (`keyHidden=true`, `keyExpanded=false`), focus returns to `#key-toggle`. |
| Escape in Key panel with focus outside panel | `#network-button` | **Fails**: panel stays open (`keyHidden=false`, `keyExpanded=true`), focus remains on `#network-button`. The panel's Escape handler only runs while focus is inside the panel. |
| Search Escape #1 (popup open) | `#search` | Popup closes (`popHidden=true`, `aria-expanded=false`), value retained (`Union Station`), focus stays in `#search`. |
| Search Escape #2 (value present) | `#search` | Value clears (`searchValue=""`), focus stays in `#search`. |
| Station card Escape | close button inside card (fresh probe); chip after Tab (extra probe) | Card closes (`cardHidden=true`); focus returns to `#search` in both probes (`probes.json.checks.stationEscapeAfterEnter`, `extra.json.checks.stationCardEscapeFromChip`). The main audit's post-focus-walk Escape recorded `focus: body`, but that run pressed Escape after the synthetic Tab walk had reset focus; the dedicated fresh-state probes show the realistic path returns to search. |
| Go search Escape #1 | `#search` | Popup closes (`popHidden=true`), value retained, focus stays `#search`; `go-search` class remains true (`goSearch=true`). |
| Go search Escape #2 | `#search` | Value clears (`searchValue=""`), focus stays `#search`; **`goSearch` remains true** (the folded Go search field stays expanded). Tab away collapses `goSearch=false` and focus moves to the canvas. |
| Load-details dialog Escape | inside modal dialog | **Pass**: dialog closes (`dialogOpen=false`), focus returns to `#credit`. |

Key panel is a disclosure overlay; Escape works from inside but not when focus is on
the mode control. Go search Escape clears text but does not fold the search field back
to its closed state.

### Reduced motion

Two contexts on the live site, `no-preference` and `reduce`. The script wraps
`easeTo`/`jumpTo`/`flyTo` and samples `getZoom()`, `getCenter()` and `isMoving()` each
animation frame. Browser/CSS values and measured motion:

| Probe | `no-preference` | `reduce` |
|---|---|---|
| CSS `#live-status` | transition `opacity 0.22s` | `transitionProperty: none`, duration `0s` |
| CSS `#live-button::before` when pulsing | `animationName: live-pulse`, `2s` infinite | `animationName: none`, duration `0s` |
| CSS `#card.route button.more svg` | transition `transform 0.15s` (expanded transform rotates) | `transitionProperty: none`, duration `0s` |
| CSS `#poster`, `#key`, sketch paths | transition/animation enabled by media rule for no-preference | `@media (prefers-reduced-motion: reduce)` sets `#poster, #key { transition: none }` and sketch `animation: none`; key computed property `none` |
| Zoom-in button (`#in`) | `easeTo({ zoom: 11.5, around:[...], duration: 380 }, { zoomControl: true })`; movingFrames 4, changedFrames 3, last change 548ms | same JS call/options, but **movingFrames 0**; first sampled frame already at zoom 11.5 (one-frame jump, no animation) |
| Whole district (`#whole`) | `easeTo({ zoom: 8.734, center:[...], offset:[0,-8], duration: 380, easing: fn }, { district: true })`; movingFrames 2, changedFrames 1, last change 605ms | same call; **movingFrames 0**, zoom already 8.734 on first frame (one-frame jump) |
| Search station select | `easeTo({ center:[...], zoom: 13, duration: 380 })`; movingFrames 2, changedFrames 1, last change 1335ms (includes suggestion fetch delay) | same call; **movingFrames 0**, single camera jump after selection (no interpolation) |
| Locate button | `easeTo({ center:[...] }, { locate: true })`; movingFrames 2, changedFrames 1, last change 223ms | same call; **movingFrames 0**, already centred on first frame |
| Go entry | no camera `easeTo` was issued in this run; no movement | no camera `easeTo`; no movement |

MapLibre internally checks `prefers-reduced-motion` and forces `duration = 0` for
non-essential camera moves; the live app also uses `duration: 0` for its reduced
`panBy` and disables the CSS transitions/animations listed above (the app still passes
`duration: 380` in its own `easeTo` call sites, but MapLibre squares it to 0). No
animated zoom or crossfade was observed under `reduce`. **No reduced-motion failure
was found.** Unmeasured: physical-device touch/drag inertia and device-level browser
animation controls; the Go entry path exercised here did not issue a camera move.

## Proposed issues (not filed by this job)

These are grouped per real fault. Each has element, rule, theme and mode in the body.
No production code was changed. Estimate lines are agent-time guesses.

### 1. Scrollable search results and alert lists fail axe `scrollable-region-focusable` and are unnamed tab stops

**Element:** `#finder > .pop` (search results popup) and
`#card .route-alerts .card-alerts ul` (route alert list with no link).

**Rule:** axe `scrollable-region-focusable` (serious, WCAG 2.1.1 Keyboard); focus
indicator 2.4.7 / 1.4.11; name/role 4.1.2.

**Theme / mode:** light and dark. `.pop` in Network `search-open` and Go
`go-search-open`; alert `ul` in Network route card (`route-card` and
`route-card-more`, when the live alert has no link).

**Evidence:** `qa/961-a11y/REPORT.md` F1/F2 and Axe results. `.pop` is 366x476 with
scrollHeight 505, contains 8 options with no focusable descendants, has no role,
aria-label or tabindex, is auto-focusable as Tab stop #3, and gets the UA 1px orange
outline at 2.4:1 on white in light. The alert `ul` is 346x253 with scrollHeight 879
over 5 alerts and 0 links, same missing semantics, Tab stop #4, same 2.4:1 light
outline. Axe flagged `.pop` in light/dark `search-open` and `go-search-open` and `ul`
in dark `route-card` and `route-card-more`; light probe confirms the same `ul` once
live alerts load. Captures: `focus-search-pop-light.png`,
`focus-route-alerts-light.png`.

**Suggested done-when:** either remove the unnecessary extra tab stop (combobox arrow
keys already scroll/activate options; alerts list) or give each scrollable region an
explicit focusable, named/role-bearing treatment with the themed focus ring and
keyboard scrolling; axe reports 0 `scrollable-region-focusable` nodes in both themes
and both modes.

Estimate: 30 min of agent time

### 2. Card chip focus rings are clipped by overflow containers

**Element:** `#card.route .head .routes > button.bus[aria-pressed="true"]` (picked
route chip) and `#card .departures ul.next > li > button.chip.rail` (rail chips).

**Rule:** WCAG 2.4.7 Focus Visible, 2.4.11 Focus Not Obscured (Minimum), 1.4.11
Non-text Contrast.

**Theme / mode:** light and dark. Route card (`route-card`, `route-card-more`,
Network) and station card (`station-card` Network, `live-station-card` Live).

**Evidence:** `qa/961-a11y/REPORT.md` F3/F4 and `extra.json`. The route chip's 2px ink
outline with offset 2px is completely clipped by its parent `div.routes`
(`overflow: auto`, exact 38x32 box) in both themes. Rail chips' ink outline offset 2px
is clipped on the left (and partly top) by `ul.next` (`overflow: auto`, no padding)
in both themes; 8 rail-chip stops flagged clipped. Captures:
`focus-route-chip-light.png`, `focus-station-chip-light.png`.

**Suggested done-when:** focus rings remain fully visible around both chip types in
both themes without reducing chip hit size or scrolling behavior; verify by Tab walk
and screenshot in light and dark route/station cards.

Estimate: 20 min of agent time

### 3. Map canvas, credit/footer links, and load-details focus indicators fall back to low-contrast browser outlines or clip; dialog Tab cycle stops on `body`

**Element:** `canvas.maplibregl-canvas`; `#credit > a` (3 links) and
`#credit-details`; `#credit` itself; `#load-details > pre`; `#load-details` Tab
sequence.

**Rule:** WCAG 2.4.7 Focus Visible, 2.4.11 Focus Not Obscured (Minimum), 1.4.11
Non-text Contrast, 2.4.3 Focus Order.

**Theme / mode:** light and dark; canvas all modes (Network/Live/Go and overlays);
footer links/Details/credit all persistent states; load-details dialog both themes
(probe light).

**Evidence:** `qa/961-a11y/REPORT.md` F5–F9 and `results.json` / `extra.json`.
Canvas gets UA `auto 1px rgb(229,151,0)` at 2.16:1 on light ground and its outline is
clipped by `#map` in both themes. Footer links and the Details button get the same
2.16:1 light outline (7.71:1 dark). `#credit`'s own solid 2px ring has passing
contrast (4.9:1 light / 5.86:1 dark) but is clipped on the right because its box ends
at the 390px viewport edge. The dialog log `pre` gets UA 1px orange at 2.23:1 on the
light dialog card. The dialog Tab sequence is Share → Copy → Close → `body` (no
outline, `focusVisible:false`) → `pre` → Share. Captures:
`focus-canvas-light.png`, `focus-canvas-dark.png`,
`focus-credit-link-light.png`, `focus-credit-details-light.png`,
`focus-credit-light.png`, `focus-dialog-pre-light.png`,
`load-details-dialog-light.png`, `load-details-dialog-dark.png`.

**Suggested done-when:** every focusable control in these regions has a themed,
>=3:1 visible indicator fully inside the viewport/container (including canvas, footer
links, Details, credit, dialog log), and Tab through the modal dialog stays inside
the dialog with a visible indicator on every stop (no `body` stop).

Estimate: 35 min of agent time

### 4. Light-theme mode and live indicators are below 3:1 non-text contrast

**Element:** `#network-button`, `#live-button`, `#go-button` pressed-state inset ring
(`box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--ink) 38%, transparent)`);
`#live-button::before` live pressed amber dot; `#card .departures ul.next
time.live::before` live-departure amber dots.

**Rule:** WCAG 1.4.11 Non-text Contrast (3:1).

**Theme / mode:** light only (dark passes all three). Network, Live, Go mode
controls across states; `#live-button::before` in Live mode; departure dots in
station card in Network and Live mode.

**Evidence:** `qa/961-a11y/REPORT.md` Manual contrast table. Mode active ring
2.36:1 on white; live pressed dot `rgb(232,154,0)` on `rgb(222,223,225)` 1.74:1;
live departure dots `rgb(232,154,0)` on white 2.32:1. Captures:
`live-mode-light.png`, `live-station-card-light.png`, `key-open-light.png`.

**Suggested done-when:** light-theme pressed mode rings and amber live dots meet
>=3:1 against their actual adjacent background in every state, with dark unchanged;
verify computed contrast on live site.

Estimate: 30 min of agent time

### 5. Escape does not always dismiss overlays (Key panel outside focus; Go search remains expanded)

**Element:** `#key-panel` / `#key-toggle` Escape handler; Go mode `#search` /
`go-search` state.

**Rule:** keyboard behavior gap related to 2.1.1 Keyboard and 2.4.3 Focus Order
(not an axe finding).

**Theme / mode:** light and dark. Network `key-open` with focus on
`#network-button`; Go `go-search-open`.

**Evidence:** `qa/961-a11y/REPORT.md` Escape table. Key panel closes and returns
focus to `#key-toggle` when focus is on `#key-close`, but with focus on
`#network-button` Escape leaves `keyHidden=false`, `keyExpanded=true`. In Go mode,
Escape #1 closes the popup and keeps the value; Escape #2 clears the value but leaves
`goSearch=true` (field stays expanded), whereas Tab away collapses `goSearch=false`.

**Suggested done-when:** Escape closes the Key panel from any focus location and
returns focus sensibly (to `#key-toggle`), and Escape in Go search follows the same
visible dismiss/collapse contract as normal search (verified with keyboard in both
themes).

Estimate: 25 min of agent time

### 6. Credit footer is an interactive `contentinfo` landmark rather than a button

**Element:** `footer#credit[tabindex="0"][aria-keyshortcuts="Enter"][aria-description="Press Enter for load details"]`
with click/long-press and Enter/Space handlers, wrapping `#credit-details` button
and three links.

**Rule:** WCAG 4.1.2 Name, Role, Value.

**Theme / mode:** light and dark; all modes/states (persistent footer).

**Evidence:** `qa/961-a11y/REPORT.md` accessible-name section,
`results.json.accessibleNames` `credit-footer` snapshots. The accessibility tree
exposes `contentinfo` with the full concatenated credit text and a separate
`Details` button; the footer itself is a Tab stop before its links and Details
button, but has no button role. Its accessible description attempts to explain the
Enter shortcut. (The footer's clipped ring is also in issue 3.)

**Suggested done-when:** the load-details trigger exposes an unambiguous button role
and name (or the footer is removed from the Tab order in favor of the existing
Details button) with no duplicate/confusing focus stop; footer links remain ordinary
links; verify screen-reader tree in both themes.

Estimate: 20 min of agent time

### 7. Credit footer text can fall below 4.5:1 over the light-theme map backdrop

**Element:** `#credit` text (`--note` 10px) over `background: color-mix(in srgb,
var(--ground) 82%, transparent)` on top of the live map.

**Rule:** WCAG 1.4.3 Contrast (Minimum).

**Theme / mode:** light (measured min 4.28:1, 1.3% of footer backdrop pixels below
4.5:1); dark passes (min 5.29:1, 0% below). All modes/states (persistent footer).

**Evidence:** `qa/961-a11y/REPORT.md` credit backdrop table; pixel sampling behind
the footer box (`x=8 y=806 width=382 height=30`): light min 4.28, p05 4.65, median
4.90, 1.3% below 4.5; dark min 5.29, p05 5.70, median 5.86, 0% below. This is not
an axe violation but is a measured contrast risk under dark map features in light
mode.

**Suggested done-when:** the credit text's effective background keeps >=4.5:1 over
the worst map backdrop in light mode (e.g. more opaque ground or stronger text) while
preserving the credit's footprint; verify by backdrop sampling on the live map.

Estimate: 20 min of agent time

## Verification

`npm test` was run once at the end of this work: exit 0, **2092 tests, 2092 pass, 0
fail, 0 cancelled, 0 skipped, 0 todo** (duration about 97 s; log in
`qa/.scratch/961-a11y/npm-test.log`, git-ignored). The live audit itself ran against
the live deployment named at the top of this report; no production code or committed
data was changed.
