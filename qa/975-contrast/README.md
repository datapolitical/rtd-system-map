# #975: light-theme contrast of the pressed mode ring, Live dots and credit

Before/after evidence on the local build from base `9b8b652c`, 390x844 CSS px at
DPR 2 in Chromium, both themes. `capture.mjs` opens the page with the supported
`?tiles=loose` switch because the local recut tiles are not the packed archives
stamped in `public/index.html` (same local caveat as `qa/961-retest/REPORT.md`).
Station and map colours are read from the build's `/data/sheets.json` rather
than named in the capture script.

Run on the local server:

```sh
PHASE=before CAPTURE_URL=http://127.0.0.1:8788 node qa/975-contrast/capture.mjs
PHASE=after  CAPTURE_URL=http://127.0.0.1:8788 node qa/975-contrast/capture.mjs
```

The `before` and `after` folders hold full 390x844 frames, crops around the
pressed mode button, Live button, station card and credit footer, hidden-credit
map backdrops, and `results.json` with computed styles and pixel readings.
`before/test.log` is the new regression test failing on the unmodified page.

## Measurements (actual rendered pixels)

| Indicator | Theme | Before | After | Required |
|---|---|---:|---:|---:|
| Pressed Network ring against card (all four sides) | light | 2.98-3.01:1 | 4.65-4.69:1 | 3:1 |
| Pressed Network ring against pressed fill | light | 2.25:1 | 3.52:1 | 3:1 |
| Live button amber dot against pressed fill | light | 1.74:1 | 3.18:1 | 3:1 |
| Live button amber dot against card | light | 2.32:1 | 4.24:1 | 3:1 |
| Card live-departure dots against card (3 instances) | light | 2.32:1 | 4.24:1 | 3:1 |
| Credit over the map backdrop (min / p05 / median) | light | 4.28 / 4.67 / 4.90 | 4.90 / 4.90 / 4.90 | 4.5:1 |
| Credit pixels below 4.5:1 | light | 0.8% | 0% | 0% |

Dark is unchanged by the change: pressed ring 4.26:1 on the card (2.82:1 on the
pressed fill), Live dot 4.57:1 on the pressed fill and 6.90:1 on the card, card
live dots 6.90:1, and credit min 5.35:1 over the map, with identical before/after
computed colours and pixel ratios. The 28 per-theme console errors from the
`letter-*` opacity zoom expressions are pre-existing on this build (also listed
in the #961 audit) and appear equally before and after.

## Change

`public/index.html` defines theme tokens `--press-ring` and `--live-dot`:
light gets a 55% ink pressed ring and a darker same-family amber `#b26a00`
for the live marks; dark keeps the existing 38% ring and `#e89a00` live amber.
The credit sits on the single opaque `--ground` background in both themes
(#974/#971), so map features cannot show through under its text.
`test/light-indicators-contrast.test.mjs` checks the CSS tokens against the
card, pressed fills and painted credit ground in both themes (6 tests; 3
failed before the fix, all 6 pass after).
