# #1127: label contrast for station names, route numbers and place names

Target: DESIGN.md, "Quality floor", **Text meets 4.5:1 in both themes, each
label against what it sits on** (the Legible gate). Issue #1127 names three
label families: station names, route numbers and place names, against what is
drawn behind them.

The issue's own body was not readable from this job (GitHub access is blocked
here), so this change takes the title as its scope and checks each family
against both kinds of background the map draws behind text:

- **a basemap ground** (land, water, park, landmark, freeway, road, street,
  building, hall), behind text that carries a ground-coloured halo;
- **a line's own disc**, behind the route letter or number set in it, with no
  halo between the ink and the fill.

## What changed

`public/js/sheets/style.js` and `scripts/lib/sheets.mjs`: `inkOn` now picks
near-black (`#10151d`) or white by WCAG contrast, whichever reads better
(DESIGN.md, "Rail line colors": "Each bullet's letter is white or ink,
whichever has more contrast"). It used a fixed gamma-brightness threshold
(0.45) instead, which is not that rule: the dark theme lifts RTD's line
colours to stand off the dark land, and a lifted colour just under the
threshold took white at 3.39:1 where the dark ink gives 5.40:1.

`public/js/sheets/first.js` was rebundled (`node scripts/bundle-first.mjs`),
since the opening drawing draws its chips from the first-frame bundle.

## The three families

| Family | Background it is drawn on | Result |
|---|---|---|
| station name (`c.name`) | every ground, with a ground halo | 12.00:1 or better, both themes |
| route number (`c.number`) | every ground, with a ground halo | 6.71:1 or better, both themes |
| place name (`c.place`) | every ground, with a ground halo | 5.66:1 or better, both themes |
| route letter/number in a disc | the disc's drawn fill, no halo between | 5.36:1 light / 5.39:1 dark at worst (was 3.39:1 dark) |

The halo is checked to be the ground ink and at least 1 px wide in every
branch (`test/label-contrast.test.mjs`), so the ground contrast above is what
stands behind the glyph even where a line runs under the label.

## Regression test

`test/label-contrast.test.mjs` (4 tests):

- before: 1 of 4 failed, `dark #B71318: #ffffff on the drawn disc #fb4b43 is
  3.39:1` (`before/test-fail.txt`);
- after: all 4 pass (`after/test-pass.txt`): disc letters against the drawn
  discs for the documented range of RTD line colours in both themes; the
  better ink chosen and the build and renderer agreeing; the three families
  against every ground; and the halo colour and width behind each family.

## Rendered evidence

`before/t-line-dark.png` and `after/t-line-dark.png` are the same camera on
the T line (zoom 9.7, 39.56 / -104.95, dark theme, Chromium, phone viewport at
DPR 3) on the local build with real RTD data, captured by the screen suite's
own `captureView`/`measureView` (402 x 874 CSS px). `T-chip.png` in each folder
is a 10x crop of the T chip. The screen measure of that chip went from
`faint 0.282, ink 0.718` to `faint 0.141, ink 0.859`.

Pixel reading of the crop (`measurements.json`): the disc is `#fb4b43`; the
letter's core pixels were `#ffffff` (3.39:1) and are `#10151d` (5.40:1).

## Limits

- This checks the ink/mark pairs the style draws. It does not re-judge labels
  at partial opacity (a route pick fades what is off it, a drawing-edge
  crossfade blends two drawings): those are deliberate de-emphasis states,
  and a rider can still clear the pick to read them.
- The halo reasoning covers a line under a label; a label drawn over another
  label is the `label-overlap` fault, not a contrast one.
