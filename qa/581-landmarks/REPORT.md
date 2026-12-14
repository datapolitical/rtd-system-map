# #581 landmark check — real-data captures, 390×844 @2x Chromium

Branch base `a1b81aee` (`mini/160-z16plus`), build code `2e4ee45b` (fresh
`npm run build:data`, meta built 2026-12-14T06:34Z). Page `/`, Live off,
tiles settled (`sheetsReady`, not moving, tiles loaded) before every shot.
Centres are each landmark's own coordinates in `public/data/landmarks.geojson`.

| Place | Tier (opens) | Zoom | Light | Dark |
|---|---|---|---|---|
| Denver International Airport | 1 (15) | 16 | `png/airport-light-z16.png` | `png/airport-dark-z16.png` |
| Elitch Gardens | 3 (16) | 16.6 | `png/elitch-light-z16.6.png` | `png/elitch-dark-z16.6.png` |
| West High School | 3 (16) | 16.6 | `png/westhigh-light-z16.6.png` | `png/westhigh-dark-z16.6.png` |
| Sports Authority Field (held-out) | 3 (16) | 16.6 | `png/sportsauthority-light-z16.6.png` | `png/sportsauthority-dark-z16.6.png` |

## Pixel readings (each PNG read)

- **Denver International Airport z16, light/dark — pass.** Tan/pale-gold italic
  over the terminal roads; halo keeps every glyph intact, no road crosses a
  letter. Smaller and warmer than the "Denver Airport" station name and route
  ink; does not dominate. (Pre-fix `qa/160-z16plus/png/airport-light-z16.png`
  had this name struck through.)
- **Elitch Gardens z16.6, light/dark — pass.** Name over park water/paths,
  no casing through a glyph (the pre-fix strike location). Quiet beside the
  "Elitch Cir" street name.
- **West High School z16.6, light/dark — pass.** Two-line wrap over the blank
  block; neighbouring streets end clear of the text. Minor place-name weight.
- **Sports Authority Field z16.6, light/dark — pass (held-out).** Three-line
  wrap by Mile High Stadium Cir; the rail line passes clear of the text block.
  No strike in either theme.

No console/page errors in any shot (`errors: []` in `manifest.json`); each
shot's rendered-features probe confirms the target landmark drawn in its band
copy (`landmark-1-16` / `landmark-3-16`) with Live off.

## Tests

- Initial `npm test`: **1566 pass / 4 fail / 3 skipped** (1573). Failures:
  `zoomin.test.mjs` #581 (`bus-over-rim-4 paints before landmark-1-7`),
  `drawing-handoff.test.mjs` #466 (paint order from openings 3.5/4),
  `screen-detect.test.mjs` #581 pixel control (`Cannot read properties of
  undefined (reading 'cls')`), `no-map-serialize.test.mjs` (pre-existing
  `qa/160-z16plus/*.mjs` returning `window.sheetsMap`).
- Fixes on this branch: `withLandmarks` now inserts each band copy after the
  band's last line and before its first placed symbol (the deepest band's
  first symbol precedes its bus-over/rail/pick lines, so the previous
  first-symbol rule still left those lines over glyphs), with ids carrying the
  band minzoom so opening-only and full styles agree for `installDrawingLayers`;
  the pixel-control test reads the detector's top-level `cls`; the three
  `qa/160-z16plus` probes return a boolean. Detector behaviour unchanged
  (planted strike still caught as `lost`, clean control passes).
- Final `npm test`: **1570 pass / 0 fail / 3 skipped**.
