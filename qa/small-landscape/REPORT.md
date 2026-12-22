# #1164: small phones and landscape

The map is shared to phones of every size; this checks the small and sideways
cases (390x844 stays the baseline, as the issue asks).

## What was checked

- **Build:** `main` at `169e60b84` (`before/`), and the same tree with this
  branch's layout fixes (`after/`). Served locally by `npm run dev` (8788), with
  the Live relay beside it (`npm run dev:live`, 8789) and real RTD data.
- **Sizes:** 320x568 (small phone), 360x740 (common Android), 844x390 (phone
  landscape); 390x844 also captured as the baseline.
- **Themes:** light and dark.
- **States:** opening view, whole district, a station card open, search open,
  the Key open, Live, Go.
- **Engine:** Chromium, headless, software GL, device pixel ratio 1.
- **Method:** one page per size and theme (`capture.mjs`). After each state it
  measures the box of every control (`#finder .bar`, `#finder .pop`,
  `#mode-control`, `#live-status`, `#go-line`, `#steps`, `#locate-wrap`,
  `#locate-status`, `#locate-tip`, `#key-toggle`, `#key-panel`, `#theme-toggle`,
  `#credit`, `#card`, `#go-strip`, `#inview`, `#key`), lists the intersecting
  pairs, anything off-screen, anything whose text overflows its fixed box, and
  each card's content height against its visible height. Then it takes the
  picture. `measure-<size>-<theme>.json` holds the numbers.

Captures: `before/<size>-<theme>-<state>.png` and the same under `after/`
(56 per side, including the baseline). The fix for the in-view list was
measured by a separate probe, since that list is not one of the seven states
(its numbers are in the finding).

Go was entered through the relay. Location permission was denied in the capture
browser, which is why Go shows its status pill; the Go list is off in this
build (`go-view.js`), so Go is the map, the mode switch, locate and the one-line
status.

## Findings

| # | Where | What was wrong | Before | After |
|---|---|---|---|---|
| 1 | 320x568, every state, both themes | The Key pill overlapped the locate button | locate 152..196, Key 180.6..256 (15.4 x 44 px) | Key 212..256: 16 px clear |
| 2 | 844x390, Key open | The mode control painted over the Key panel's first line | panel [12, 57.8, 448, 252.2], modes [12, 66, 201.5, 50] | panel x 384..832, right of the modes |
| 3 | 844x390 and 320x568, card open | A tall card covered the search bar and the modes | 844x390: [12, 10, 402, 296]; 320x568: [12, 62.1, 296, 409.9] | every card top is y 124 or more (mode bottom 116 + 8), and it scrolls: 844x390 [12, 130, 402, 176] |
| 4 | 844x390, search open | The result list's bottom corner sat under the zoom and locate buttons | list bottom 319.6, row top 318 (1.6 px) | list bottom 310: 8 px above the row |
| 5 | Go, every size | The locate status pill covered the locate button it belongs to | 44 px of the 44 px button at 320x568 and 390x844; 31.5 at 844x390 | 8 px above the button (status bottom = row bottom + 52, as outside Go) |
| 6 | Go, every size | The line meant for screen readers kept a 16 px pill of clipped text | [12, 70, 420, 16] holding 34 px of a nowrap sentence, overflow hidden | 1x1, clipped out of sight, still read out |
| 7 | In view list, every size | The list card overlapped the mode control | top 80 at 320x568 and 390x844, 92 at 844x390 | top 124 at all three, and it scrolls (1782 px of places in 348) |

**Cards taller than the screen without scroll:** none. Every captured card and
the Key panel scroll (`overflow-y: auto`): at 844x390 the Key holds 1350 px of
content in 252, and a station card 1327 in 176.

**Text that wraps badly:** only finding 6. The credit's two or three lines at
phone widths are by design (#1062), and "Live, just ..." in the 320 px mode pill
is the deliberate ellipsis rule (`.live-text`), not a wrap.

**Not findings** (recorded but expected):

- The search dropdown covers the mode control while it is open (tagged
  `dropdown: true` in the measurements). That is what a dropdown does, and it
  closes on a pick, a clear or Escape.
- The mode control changes width with its words ("Live, just now" against
  "Live, just ..."), but it never leaves its row.
- Nothing is off-screen in any state. The only 1x1 elements are `#inview` and,
  after finding 6's fix, the screen-reader Go line, by design.

## The fixes

`public/index.html`:

1. `#key-toggle`'s word is a `<span class="key-text">`, hidden by
   `@media (max-width: 350px)`. The pill keeps its icon and its aria-label, and
   the row fits 320 with 8 to 16 px gaps. From 351 px up nothing changes.
2. `@media (min-width: 640px) and (max-height: 480px)` puts the Key panel on the
   right, above the Key button. `#key-panel` also gets `z-index: 1`, so on a
   narrow short screen, where there is no room to the right, it still paints
   above the mode control rather than under it.
3. `#card` has `max-height: calc(100dvh - <row bottom> - var(--under) - 58px -
   24px)`: 58 px under the mode control's top (50 px pill + 8), less the card's
   own 24 px padding. The narrow-phone rule uses the raised row's bottom. Every
   card, including `#card.list`, scrolls inside it.
4. `#finder .pop`'s max height also stops 150 px above the viewport bottom (162
   on narrow phones), so the list ends above the bottom row.
5. `html.go #locate-status` is anchored at the row's bottom + 52 px, like the
   non-Go rule, at both row heights.
6. `#go-line.sr` gets the screen-reader-only recipe over the line's own pill
   styles.

`test/phone-chrome.test.mjs` has one test per fix (5 new, 1 reworded); each
fails on the old page and passes on the new one.

## The 390x844 baseline

`node qa/small-landscape/compare.mjs` compares every measured box before and
after. Outside Go, no box moves: the only differences are sizes that follow
content between runs (the card's height from its departures, a mode button's
width from its words), with the card's bottom edge at 748 in both.

In Go, two boxes change on the baseline too - `#locate-status` rises 44 px and
`#go-line` becomes 1x1 - because findings 5 and 6 were wrong at 390x844 as well.
The in-view list (finding 7) also changes there: its visible height goes from
668 to 624, still scrollable, because it now keeps the same top limit as the
other cards.

## Limits

- Chromium only, headless, software GL, device pixel ratio 1; not a physical
  phone and not WebKit. The job's own visual-check rule names 390x844, not these
  sizes; the issue names these sizes.
- Safe-area insets (notch, home indicator) are 0 in these captures. The rules
  keep `env(safe-area-inset-*)` terms, but the inset arithmetic itself was not
  measured on a device.
- No rotation or resize in the middle of a session; each page opens at its size.
- Live and Go are a moment in time (about 1:30 am in Denver during the run), so
  the vehicles and the empty Go list are what the feed had then, not a fixture.
- The in-view list (finding 7) came from a separate probe, not the seven-state
  matrix.
- Pictures read by eye: about twenty of the 112, covering every state at least
  once (opening, whole district, search, card, Key, Live, Go) across the sizes
  and both themes. All 112 were measured by script for overlaps, off-screen
  boxes, clipped text and scroll.

## Rechecked on the merged build (2026-12-22)

`main` moved while this branch was open (#1110 changed the desktop and tablet
layout in `public/index.html`). The branch was merged with `origin/main`
(`2d1b91628`), and the whole matrix was captured again on the merged build in
one GitHub Actions command job, with the real Live relay: 4 sizes x 2 themes x 7
states.

- **Every one of the 56 after captures was looked at** (not a sample). Each
  page asserts that transit is actually drawn before it saves the picture:
  1832 to 2803 rendered features from the per-sheet sources.
- **No control overlaps** in any state, except the search dropdown over the
  mode control while it is open (the expected dropdown, as before).
- **Nothing clipped** except `#credit` (its lines by design, #1062) and
  `#inview` (1x1 by design).
- **390x844 baseline:** outside Go, no box moves except for content that
  changes between runs (the mode button's width from its words, the card's
  height from its departures) and a 0.6 px change to the Key pill's width from
  wrapping its word in a span. In Go the changes are the two fixes above
  (finding 5's status and finding 6's screen-reader line), which were wrong at
  this size too.
- **One new overlap was found and fixed in this pass:** on 844x390 Go, the
  locate status pill painted over the Go status line. `--go-lift` stood at 150
  px even when the Go list was not up, lifting the locate controls into the top
  status stack. It now defaults to 0 and `go-view.js` sets it to the list's own
  height when the list is shown (`test/phone-chrome.test.mjs` covers it).

The full `npm test` suite passed in that job (2364 pass, 0 fail) once
`scripts/vendor.mjs` had run: the job's `npm ci --ignore-scripts` skips the
project's postinstall, so `public/vendor` otherwise keeps the older live copy
and the first-frame bundle check compares against it.

## Reproducing

```sh
npm run dev          # 8788; add `npm run dev:live` for Live and Go
node qa/small-landscape/capture.mjs after http://127.0.0.1:8788
node qa/small-landscape/compare.mjs
```

For `before/`, run `capture.mjs before` on `169e60b84` (or the parent of this
branch's fix commit).
