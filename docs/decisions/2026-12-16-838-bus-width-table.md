# 2026-12-16: regenerate the bus width table from the current style

The "Bus routes" width table in DESIGN.md was the archived Classic map's
(its `#F4F5F6` land and `#1D3044`/`#2A3D52`/`#3F5266`/`#78848F` inks match
`qa/classic/js/palette.js`, and its widths match neither the current
`BUS_WIDTH` nor `RAIL`). Issue #838 left two ways out: label it as the
Classic map, or regenerate it from the current constants. Regenerated it,
because the table sits in the current map's design record and readers will
take it as describing what ships.

The zoom columns now follow the continuous drawing's fractional sheet ids
(style.js `sample`, sheets.mjs `sheetAt`): z9 is 0.2 (a fifth of the way
from sheet 0 at 8.75 to sheet 1 at 10), z11 is 1.5, z13 is 2.5 and z16 is
4. The issue's own c15 figure at z9 (2.14) was sheet 0's anchor value, not
what the map draws there (2.23); the corrected mapping is written in the
table's caption so the numbers can be re-derived. Inks are named by their
`busInk` step rather than a hex, because the hue comes from RTD's rail
colours at runtime and the tones are OKLCh in `PALETTES.busTone`; the
nearby basemap-tint line now cites `PALETTES.light` in
`public/js/sheets/style.js` instead of the deleted `public/js/palette.js`.
