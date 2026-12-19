# 2026-12-19: basemap label contrast and the BUS CONCOURSE hall label (#948)

## Issue

The 2026-12-19 scorecard failed the Legible gate: place words measured
2.45:1 light / 2.82:1 dark (LAKEWOOD), the BUS CONCOURSE hall label 1.97:1
light / 1.45:1 dark, and Auraria, West Colfax, Villa Park and Yale Ave were
under the 4.5:1 target. DESIGN.md's Quality floor requires text to meet
4.5:1 in both themes, each label against what it sits on.

## Decision

Raise the basemap label inks in `PALETTES` so every basemap label clears
4.5:1 against every ground it can sit on (land, water, park, landmark,
freeway, road, street, building, hall) in both themes, while keeping the
existing hierarchy: station names stay strongest, transit route numbers
and city names stay clearer than place words, and place/street words stay
quieter than both.

- Light: `place` `#4a4f59`, `city` `#424751`, `streetName` `#4a4f59`,
  `busStreetName` `#444953`, `hallName` `#333842`, `waterName` `#3d5c73`,
  landmark ink `#6f5218`.
- Dark: `place` `#a0abc0`, `city` `#bcc6d8`, `streetName` `#a0abc0`,
  `busStreetName` `#aab6cf`, `hallName` `#c5cfe0`, `waterName` `#90a4c0`,
  landmark ink `#cdb88c` (unchanged).
- The `hall-name` symbol layer uses `c.hallName` with a `c.ground` text
  halo (1.2 px) instead of borrowing `c.place`; its layout is unchanged.

The minimum nominal contrast across all grounds is 5.78:1 light / 5.66:1
dark for place and street names, 6.56 / 7.60 for city names, 8.27 / 8.33
for the hall label, and 4.96 / 5.14 for water names.

## Evidence

`test/place-label-contrast.test.mjs` checks every label ink against every
ground in both themes, checks the hierarchy, and checks the hall-name layer
ink against the hall fill and all grounds. Before the fix it failed 2 of 3
tests, naming 53 label/ground pairs and 18 hall-name pairs under 4.5:1
(`qa/948-contrast/before/test-fail.txt`); after, all 3 pass
(`qa/948-contrast/after/test-pass.txt`).

Fresh phone captures (Chromium, iPhone 14 profile, 390 x 844 CSS px at DPR
3, light and dark) in `qa/948-contrast/before/` and `after/` measured the
rendered glyph core against its dominant ground: every named label clears
4.5:1 in both themes, e.g. LAKEWOOD 2.92 -> 7.42 light and 3.44 -> 7.99
dark, BUS CONCOURSE 2.28 -> 8.27 light and 2.44 -> 8.33 dark, Auraria
2.92 -> 7.42 / 3.44 -> 7.99, Villa Park 2.92 -> 7.42 / 3.44 -> 7.99,
Yale Ave 4.05 -> 8.15 / 5.04 -> 9.06 (`qa/948-contrast/REPORT.md` and
`measurements.json`). The pictures keep transit lines, badges and station
names dominant over the basemap words.
