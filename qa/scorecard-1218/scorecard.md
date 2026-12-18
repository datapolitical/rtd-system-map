# Scorecard - 2026-12-18 - live site

The design review rubric's card (DESIGN.md, "Design review rubric") for the
live deployment, scored from fresh phone captures. No code was changed.

## What was scored

- **Site:** `RTD_SITE_URL` was empty in this job, so the repo's documented
  default live site was used: `https://rtd-system-map.pages.dev`, which
  answers 301 and redirects to **`https://map.chrisfnicholson.com/`**. All
  captures are of the final URL.
- **Build:** `/deploy-manifest.json`: commit `9ee04b04e2cf4fb2664fbead0f9641bc744988ff`,
  branch `main`, `dirty: true`, built `2026-12-18T12:58:18Z`, deployed
  `2026-12-18T13:18:39Z`. This worktree is at `3e04dea3`; the live site is
  scored as deployed, not as this checkout.
- **Device:** Playwright Chromium, iPhone 14 profile (390 x 844 CSS px,
  device scale 3, mobile Safari user agent, touch), light and dark by
  `prefers-color-scheme`. Captured 2026-12-18, 11:04-11:06 MST (Network)
  and the same minutes for Live, with 229-236 Live vehicle features drawn.
- **Script:** `capture.mjs`; settled cameras in `manifest.json`. Each page
  waited for the map's first frame, all tiles, and 2.5 s of quiet; a 10 s
  re-capture of the z12 downtown view was pixel-identical to the 2.5 s one,
  so nothing below is a mid-transition artifact.

The six named views, plus the real opening view as supporting evidence:

| View | Camera | Files |
|---|---|---|
| Opening (bare URL) | z10.25, 39.74593 / -105.00178 | `shots/opening-{light,dark}.png` |
| Regional | z9, 39.74 / -104.99 | `shots/regional-{light,dark}.png` |
| District | z11, 39.745 / -104.995 | `shots/district-{light,dark}.png` |
| Downtown / Union Station | z12, 39.7529 / -105.0002 | `shots/downtown-union-{light,dark}.png` |
| Rail line close-up | z14, 39.7529 / -105.0002 (Union Station throat) | `shots/rail-close-{light,dark}.png` |
| Bus street close-up | z14, 39.7406 / -104.9878 (Civic Center / Broadway-Colfax) | `shots/bus-close-{light,dark}.png` |
| Live | z12, 39.749 / -104.995, `?mode=live` | `shots/live-{light,dark}.png` |

Every PNG was read, and the details were re-read from 2x-6x crops in
`crops/` (cropped from the committed captures, not new captures).

## Compared with the latest card

The newest card in `scorecards.md` is 2026-11-28, "Selected bus line on
Alameda Avenue (#288)": a targeted fix, with no overall visual score, which
ends "Physical iPhone validation of the candidate and an overall visual
score are pending." This card is that overall visual score for the live
site; it neither confirms nor contradicts the Alameda fix, which was not in
these views.

The last full-rubric cards are 2026-11-21 (incomplete baseline, no overall
pass) and 2026-11-08 (old format, total 24 for main and 15 for round two).
The 17 below is not comparable with 24: the old card scored Accurate and
Legible as rows and had no Coherence or Topographicity row.

## Gates

| Gate | Result | Why |
|---|---|---|
| Accurate | Pass, on captured evidence only | No capture shows a false fact: rail letters, colours and station names agree with RTD's own directory in these views. No measured data cross-check was run in this job. |
| Legible | **Fail** | Bus route numbers measure **3.73:1** (light) and **3.88:1** (dark) at z12, under 4.5:1. Method: the darkest glyph pixel against the dominant background pixel in the box around "19, 38, 52" in `shots/downtown-union-{light,dark}.png`, WCAG relative luminance. At z14 the same text layers are drawn at half opacity. |
| Smooth | Unmeasured | This job made no recording and ran no interaction check, so there is no evidence either way. No capture shows a pop-in. |

## Rows

| Row | Score | Reason |
|---|---:|---|
| Useful | 2 | At z12-14 a rider sees where every bus and rail line goes and which streets are busiest, but "how often" is only relative line weight (no number on the map), rail frequency is not drawn at all, and at z9 two rail lines carry no letter. |
| Hierarchy | 2 | Squinted: rail leads, the bus tiers sit under it, stations are white, the basemap is quiet. In Live the vehicle badges outrank and cover the station chips. |
| Association | 1 | The Union Station chip row (A B G N C E W) is a list, not tied to individual lines; it sits on the station name, ghost chips double it, an N chip covers the 48th/Brighton name. |
| Calm | 1 | Every name and rail letter is drawn twice nearby at 40-60% opacity at z11/z12 (and Union Station's chips are still doubled at z14), and Live piles FR/52/38/6/43 badges on one another. |
| Across zooms | 1 | Two drawings' labels render together at z11/z12 (`name-2` and `name-1.5` both at z12), and at z14 the text layers sit at half opacity with the chips still doubled, so names shift and double between scales and text is palest at the sheet anchors. |
| Phone | 2 | Nothing essential is permanently behind a control, but top chrome covers station names at the top edge, and chrome plus the two-line credit takes over 200 of 844 px. |
| Drawn on purpose | 2 | Rail packs are even and branches clean; at RidgeGate the T end sign sits on the line and the E/R signs overlap, and Union Station's platform pills are big blank bars across the pack. |
| Coherence | 2 | The shape reads clearly at every view: a radial rail network on a bus grid, with one downtown hub. |
| Topographicity | 2 | Streets, water and neighbourhoods orient the rider at z11 and in; at z9 the metro is schematic and the only city name on screen is LAKEWOOD (DENVER is not drawn). |
| Gorgeous | 2 | Dark mode is striking and the rail drawing is handsome; the doubled text and the badge piles keep it from poster quality. |

**Total: 17 / 30.** Verdict: **fails the test** - the Legible gate fails and
Association, Calm and Across zooms are below 2. Lowest rows, the next work:
Association, Calm, Across zooms (all 1), then the Legible gate.

## Measurements kept

- **Label crossfade.** `text-opacity` at z12 is
  `["interpolate",["linear"],["zoom"],11.5,0,12.5,1,13.5,0]` for the
  `name-2` / `letter-2` / `letter-chip-2` / `bus-number-2` layers and
  `10.5,0, 11.5,1, 12.5,0` for `name-1.5` and its siblings: both are
  non-zero at z12 (0.4 and 0.6). `queryRenderedFeatures` at one point
  returned features from both `name-2` and `name-1.5`.
- **Contrast.** 3.73:1 light, 3.88:1 dark for the z12 bus numbers (above).
  Union Station's name measured 8.65:1 light and 10.33:1 dark; the credit
  line 4.99:1 light and 5.90:1 dark.
- **Bus layer visibility.** Hiding the bus layers and diffing the capture
  changed 6.3% of pixels at z9 and about 9-10% at z12/z14 in each theme, so
  the bus network is drawn at every view; its blue is the design's bus hue,
  not a missing layer.

## The 10 most visible problems, ranked

1. **Ghost-doubled names and line letters.** Place: Union Station, and
   "41st / Foxx" beside "41st /". Zoom: 12 and 14. Theme: both.
   Picture: `crops/union-ghosts-light.png`,
   `crops/fortyfirst-ghost-light.png`,
   `crops/union-chip-row-z14-light.png`. Breaks: 5 Calm ("nothing repeated
   nearby") and 4 Association; rubric row Across zooms.
2. **Live badge pile at Union Station.** Place: Union Station. Zoom: 12,
   Live. Theme: both. Picture: `shots/live-light.png`,
   `crops/live-pile-light.png`, `crops/live-pile-dark.png`. Several FR
   badges, "52" and "38" over the A and B chips, "6"/"43"/"83L" overlapping. Breaks:
   5 Calm and 4 Association (and 2 for readability).
3. **Bus route numbers are too faint to read.** Place: downtown streets
   (Broadway and Colfax). Zoom: 12. Theme: both. Picture:
   `crops/bus-numbers-z12-light.png`, `crops/bus-numbers-z12-dark.png`.
   Measured 3.73:1 and 3.88:1. Breaks: 2 Quality floor (text 4.5:1) and 3
   (which routes run where).
4. **The Union Station chip row is untied and collides.** Place: Union
   Station. Zoom: 11, 12, 14. Theme: both. Picture:
   `crops/union-chip-row-z14-light.png`, `crops/union-ghosts-light.png`.
   Seven chips in a row under the name, two of them purple (N and E), with
   ghosts behind. Breaks: 4 Association and 5 Calm.
5. **A line chip covers a station name.** Place: 48th Ave / Brighton Blvd
   at Nat'l Western Ctr. Zoom: 11. Theme: light (same layout in dark).
   Picture: `crops/brighton-name-n-chip-z11-light.png`. The N chip sits on
   "Brighton Blvd". Breaks: 4 Association, and 2 readability.
6. **End signs collide at RidgeGate.** Place: RidgeGate Parkway / Lincoln.
   Zoom: 9. Theme: both. Picture:
   `crops/ridgegate-end-signs-light.png`. T is centred on the line and its
   station tick, and the E and R circles overlap each other. Breaks: 6 It
   looks designed (and the sign rules: lines ending together share one
   sign).
7. **Two rail lines carry no letter at the regional view.** Place: north end
   of N, west end of W. Zoom: 9. Theme: both. Picture:
   `crops/n-line-north-end-light.png`, `crops/w-line-west-end-light.png`
   (the dark captures show the same). Below 9.75 every line should have a
   letter at its end; A, B, C, G, E, R and T do, N and W do not. Breaks: 4
   (a line that can't be named) and 3.
8. **A station name runs under the top chrome.** Place: 48th Ave /
   Brighton Blvd, top edge. Zoom: 12. Theme: light. Picture:
   `crops/name-under-chrome-z12-light.png`. The search bar and mode pill cut
   the first line. Breaks: 2 Phones first / Layout (keepout).
9. **The route-number list is a rotated wall of digits on the line.**
   Place: Broadway at z12. Zoom: 12. Theme: both. Picture:
   `crops/number-stack-z12-light.png`, `crops/number-stack-z12-dark.png`.
   "0, 0L, 3L, 6, 83D, 83L, 116X, CV, EV, PD" runs vertically on top of the
   bus lines. Breaks: 4 Association, 5 Calm and 2 readability.
10. **Phone chrome leaves a narrow map window.** Place: every view. Zoom:
    all. Theme: both. Picture: `shots/downtown-union-light.png`,
    `shots/opening-light.png`. Search bar and mode pill at the top,
    zoom/Key/theme controls and a two-line credit at the bottom: over 200 of
    844 px. Breaks: 2 Phones first.

## Limits

- One reviewer (me), no second opinion, and no physical iPhone: Chromium
  emulates the phone.
- The Smooth gate, motion and load speed were not measured here.
- Live is a snapshot at 11:05 MST; the badge pile is the worst moment in
  that snapshot, and clusters change minute by minute.
- The site was scored as deployed (`9ee04b04`, dirty), which may differ
  from this checkout (`3e04dea3`).
