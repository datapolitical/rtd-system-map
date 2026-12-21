# #1110: desktop and tablet sizes

The map at 1280, 1920, 1024 and 820 widths (and 390x844 as a phone control),
light and dark, in its opening, whole-district, Key, search and card views.
Each picture is here with the chrome's boxes measured from the page. No broken
layout was found at these widths: no control overlaps another, none leaves the
screen, and the whole-district frame fits and is centred as the page's own fit
asks. The three things below that are worth a look are recorded with the
pictures and numbers; none was changed.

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

## Not changed

Recorded for a decision, not fixed:

1. **The opening view is the same on a phone and on a 1920 desktop.**
   `DESIGN.md` ("Opening state", item 4) still says wider screens open on the
   whole network beside the open Key, at about zoom 9.4. The comparison is in
   the captures: `1920x1080-opening-light.png` is at 10.25 and
   `1920x1080-whole-light.png` at 9.41 - the whole-network view is the smaller
   of the two, so following that sentence would make the desktop map smaller,
   not larger. Changing the desktop opening is a product choice.
2. **The south end sits on the bottom edge** at 1920x1080 and 1280x800
   (RidgeGate Parkway's name and station letter are half cut). That is the
   ordinary edge of a map centred a little south of the hub, not a name
   clipped by a control; the whole-district view shows the frame whole.
3. **With the Key panel open**, the whole-district frame is partly behind it at
   1024 and 820 (the panel's right edge is at 460; the frame's left edge is at
   353 and 143). The fit reserves only the search bar and the sheet buttons
   (`fit.js`, `roomFrom`), and the panel is a dismissible overlay - on a phone
   it covers most of the map - so this is by design rather than a fault.

## Checks

- `npm test`: 2292 tests, 2287 pass, 1 fail, 4 skipped. The failure is
  `test/load-speed.test.mjs` "the first-frame bundle is fresh...": the committed
  `public/js/sheets/first.js` does not match a fresh bundle of the sources with
  this checkout's esbuild. It is not caused by this work (no source file is
  modified here) and it reproduces in a clean export of the same commit.
