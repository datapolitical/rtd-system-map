# #1110: desktop and tablet sizes

The map at 1280, 1920, 1024 and 820 widths (and 390x844 as a phone control),
light and dark, in its opening, whole-district, Key, search and card views.
Each picture is here with the chrome's boxes measured from the page. No control
overlaps another and none leaves the screen at these widths. Three borderline
things were worth a look; the first run recorded them, and they are now fixed
and re-captured (see "Fixed" below and `captures-after/`).

## Captures

`captures/` holds 26 PNGs and `manifest.json`: for every shot its width,
height, theme, view, zoom, the boxes of the chrome (search bar, mode control,
zoom steps, locate, theme and Key buttons, Key panel, card, credit) and every
pair of those boxes that overlaps.

- Opening, light and dark, at all five widths (10 shots).
- Whole district, Key open, search list ("union") and a Union Station card,
  light, at the four desktop and tablet widths (16 shots).

Regenerate with `node qa/1110-widths/capture.mjs [outDir]`. It serves `public/`
itself (byte ranges for PMTiles, the build's stamp for `index.html`), runs
headless Chromium with software GL, blocks service workers, waits for the
drawing, the idle map and all its tiles, and refuses a picture with no transit
features on screen. `public/data` must be the built RTD data.

## Measured

From `manifest.json` (all 26 shots):

- **No overlaps**: 0 pairs of chrome boxes overlap at any width, in any view
  (the closest pairs are 8 px apart: Key panel foot and zoom steps, Key and
  theme buttons, zoom steps and locate).
- **Nothing past the screen**: every measured box is wholly inside the viewport
  at every width.
- **Credit**: one line, 496x17, at 1920, 1280, 1024 and 820. At 390 it is two
  lines (382x30) and the bottom row is lifted above it (`index.html`, the
  520 px rule: steps top 760, credit top 806).
- **Search bar**: 380 px wide from 768 px up (the one width breakpoint).
- **Opening zoom**: 10.25 at every width (the opening sheet's zoom + 0.25).
- **Whole district**: 9.41 at 1920, 8.89 at 1280, 8.81 at 1024, 9.56 at 820,
  from the page's own fit (`public/js/sheets/fit.js`). Projected at each width,
  the district frame has 719 / 472 / 353 / 143 px clear at each side, 72 px
  above (the search bar's 56 px plus the 16 px pad) and 16 px below (the pad
  above the buttons): it fits and is centred in the free band.

Read as pictures: the opening at every width in both themes, and the whole,
Key, search and card views at 1920, 1280 and 820.

## Fixed

The three borderline items above are now fixed and re-captured in
`captures-after/` (same script, same views, plus a `whole-key` view). The
opening zoom in the after run is 10.08 / 9.55 / 9.47 / 10.23 at 1920 / 1280 /
1024 / 820 and still 10.25 at 390.

1. **The opening is now fitted to the screen.** On a wide screen it zooms out
   only as far as needed to keep the network's southern end above the bottom
   controls (`openingZoomFor`, `public/js/sheets/fit.js`), so RidgeGate
   Parkway is whole with margin at 1920 and 1280 instead of half cut. The
   phone is unchanged: the fitting starts at 768 px. It is not the whole
   network at 9.4 - the reason and the trade-off are in
   `docs/decisions/2026-12-22-1110-opening-widths.md`, and `DESIGN.md`
   "Opening state" item 4 now says what the map does.
2. **The whole-district frame accounts for the open Key panel.** `roomFrom`
   gives the panel's right edge as the frame's left inset, so the frame is
   fitted to its right, never behind it: the after `whole-key` shots at 1024
   and 820 show the network clear of the panel (820 zooms to 8.72 to make
   room). Closed, the panel costs nothing. `captures-before-key-panel/` holds
   the same view before the fix (old fit) for comparison.
3. **The phone opening does not change.** The 390x844 captures are the same
   framing and zoom (10.25) before and after; the after files differ from the
   before ones only in bytes, from the different runner and render, not
   layout.

## Checks

- `npm test` on GitHub after the change: 2294 tests, 2293 pass, 0 fail, 1
  skipped. The first-frame bundle test is one of them and passes after
  `node scripts/bundle-first.mjs` was run for the source change.
- Side check (job 2577): the Mac saw `test/load-speed.test.mjs` "first-frame
  bundle is fresh" fail on the unchanged evidence commit while CI passed on
  main. On this branch the same test fails only when the source change has not
  been rebundled; after rebundling it passes on GitHub. The Mac-only failure
  did not reproduce here and is not chased further.
