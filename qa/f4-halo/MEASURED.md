# F4 bridge-under halo: own-build captures and measured gap

Captures: iPhone-14 Chromium at device scale 3 (1170×1992), `?tiles=loose`,
Empower framing z14 39.742/-105.0215 (Decatur–Federal) and Union z14.8
39.758/-104.996, light and dark.

Own-build: the GitHub job unpacks the *live* production build into `public/`,
so the pre-fix job (1563) captured byte-identical images. These captures were
made after forcing `node scripts/sheets.mjs` (the fixed span margin),
`node scripts/tiles.mjs` and `node scripts/bundle-first.mjs` (the fixed butt cap
in the first-frame bundle the page actually loads) from the branch sources.
`before` is the same build with `public/js/sheets/style.js` and
`scripts/lib/sheets.mjs` reverted to `db7a0b69` and rebuilt.

Method: along the bus street at the crossing, the run of non-ink pixels
(ground + the ground-coloured rail rim) between the bus ink edge and the rail ink
edge, median over 17 columns. Device px, CSS px = device / 3.

## Empower / Decatur–Federal (W line)

| state  | theme | gap above | gap below | rail ink |
|--------|-------|-----------|-----------|----------|
| before | light | 26 px (8.67 CSS) | 25 px (8.33 CSS) | 18 px |
| before | dark  | 26 px (8.67 CSS) | 24 px (8.00 CSS) | 19 px |
| after  | light | 9 px (3.00 CSS)  | 8 px (2.67 CSS)  | 18 px |
| after  | dark  | 9 px (3.00 CSS)  | 8 px (2.67 CSS)  | 19 px |

The rail ink is unchanged; the ground between bus and rail fell from ~8.7 / 8.0
to 3.0 / 2.7 CSS px, at or under the 4 CSS px threshold, i.e. essentially the
rail rim alone.

## Union

Inspected in the pair crops (not a single number: four parallel rail bands).
The ground band between the crossing bus and the corridor visibly tightens in
both themes, in the same direction and roughly the same amount as Empower; the
rail rim still separates the tracks. Pixel diff before/after: 1421 (light),
1418 (dark).
