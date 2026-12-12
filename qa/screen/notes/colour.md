# Colour distance between lines (KD-05)

Made by `node qa/screen/detect/colour-close.mjs --table` (the whole table, every drawing, both themes, closest first; about 25 s, no browser). This file is that table cut down to what fits on a page, plus the threshold the coordinator is asked to review.

## How the numbers are made

- **Lines.** The page's own style (`public/js/sheets/style.js`, `sheetStyle`) builds in Node (plain JavaScript, no DOM), so no saved style file is needed. `qa/screen/lib/style-lines.mjs` evaluates its `line-color`, `line-width` and `line-opacity` expressions with `@maplibre/maplibre-gl-style-spec` (the library the map runs) at the middle of each drawing's zoom range, against one sample feature of each distinct class in `public/data/sheet-<id>.geojson`. A class is a rail route, or a bus street class with its express / airport / part-time variant. The ink is the top-most ink layer that draws the feature (a frequent bus street's spine over its band).
- **Distance.** CIEDE2000 of each colour composited over the theme's ground, in normal vision and after Machado, Oliveira and Fernandes (2009) simulation (severity 1.0, in linear RGB) for protan, deutan and tritan.
- **Meets.** From the drawing's geometry: two classes meet when any of their segments touch, cross or run within 12 screen pixels (centre line to centre line) at the middle of the drawing's zoom range (512-pixel tiles). A close pair that meets is a `fault`; one that never meets in that drawing is a `note`.
- **Not measured.** The light theme's rail casing (a darker edge on the lighter lines), the dashes drawn over express and airport streets, the picked-route states (a picked route is drawn in one pick colour), line widths, and every bus class that shares an ink with another (bus~bus pairs are tabled, and not flagged by default, below).
- Pair names are the two class ids in sorted order, so N and E is `E~N`; rail classes are RTD's own route letters, read from the data.

## Proposed thresholds (for the coordinator to review)

`CONFIG.thresholds` in `qa/screen/detect/colour-close.mjs`: **normal vision under 16, and each of protan, deutan and tritan under 6** (CIEDE2000). A pair is flagged when any one view is under its number.

**Severity (coordinator's decision).** Each finding carries a `level`: `normal` when the pair is under the normal-vision number, `cvd` when only a colour-vision view is under its number. A `normal` pair that meets in the drawing is a `fault`. A pair that never meets is a `note`. A `cvd` pair is a `note` whether or not it meets, because the line letters carry the difference there. In the tables below the last columns give level and severity.

What they flag, from the tables below (both themes, rail-involving pairs; bus~bus pairs are left out unless `includeBusBus`):

- **E/N:** flagged in both themes (dark 10.2, light 14.5, both meet in drawings 0 to 2): by normal vision.
- **E/bus:** flagged in both themes by normal vision (dark: E and the airport indigo 13.7 and the plain frequent-street blue 15.7; light: E and the airport indigo 14.9). In the light theme that pair never meets (the airport buses and E are never within 12 px); in the dark theme E and the blue streets do meet in every drawing.
- **C/G:** flagged in both themes (14.3 in both, meet in drawings 0 to 2): by normal vision.
- **N/bus:** **not** flagged by normal vision at any sensible number: N and the periwinkle inks are 23.6 apart in the dark theme (rank 22 of 126) and 18.1 in the light theme (rank 6). They are flagged only by the colour-vision views (deutan 5.5 dark; protan 2.9 light), and the airport indigo never meets N in any drawing, so it is a `note`.

**There is no clean single threshold.** The two tiers are the closest to clean:

- *Normal vision under 16* is clean for E/N, E/bus and C/G, but it also flags A/W (sky blue and teal, 15.1 dark, meets in drawings 0 to 2). The margin is thin: the dark E/bus pair with the plain frequent-street blue is 15.7 and the next pair, A/bus, is 16.2. Whether A/W is something "a person would call clearly different" is a judgement the coordinator should make; the numbers do not settle it.
- *A colour-vision view under 6* is the only way to catch N/bus, and it also flags pairs that are clearly different to ordinary sight: dark B/C 4.4 (protan), W against the rose express ink 5.8 (protan), B/T 5.8 (deutan); light B/W 5.9 (tritan), W against the express ink 3.4, B/T 1.1 (deutan). Those are real problems for riders with colour-vision deficiency and the finding's text says whose eyes. They are not what the critic saw. Raising the colour-vision number to catch more, or lowering it to drop those, drops or adds N/bus along with them, so the choice is the coordinator's.
- G/R (never meets) is flagged by colour-vision only (deutan 2.0), as a `note`.

If the coordinator wants only what a person with ordinary sight sees, set the three colour-vision numbers to 0: that keeps E/N, E/bus and C/G and drops N/bus.


## Dark theme (ground #0e141d)

Distinct rail pairs and rail~bus-ink pairs (each pair at its closest drawing; classes with one ink are one row), 126 rows, sorted by normal-vision distance. Rank is in this list.

### Where the four pairs sit

| pair | rank | normal | protan | deutan | tritan | meets |
|---|--:|--:|--:|--:|--:|---|
| E~N (N from E): E~N | 1 | 10.2 | 4.2 | 2.3 | 16.9 | yes, drawings 0, 1, 1.5, 2 |
| E~bus (E from the bus lines): E~bus ink #8f98df | 2 | 13.7 | 8.5 | 5.8 | 28.6 | yes, drawings 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| N~bus (N from the bus lines): N~bus ink #8f98df | 22 | 23.6 | 12.6 | 5.5 | 37.4 | never |
| C~G (G from C): C~G | 3 | 14.3 | 8.1 | 5.3 | 7.8 | yes, drawings 0, 1, 1.5, 2 |

The E~bus and N~bus rows take the closest bus ink in the blue-violet range (Lab b under -8, the periwinkle family); the rose express ink is not one. The closest such ink to E is #8f98df (bus-c15-airport, bus-c30-airport, bus-c60-airport and 1 more). By simulation N~bus is closest at 5.5 (#8f98df, bus-c15-airport, bus-c30-airport).

### The next ten closest (after those four)

| rank | pair | normal | protan | deutan | tritan | meets | closest in drawing | colours |
|--:|---|--:|--:|--:|--:|---|---|---|
| 4 | A~W | 15.1 | 13.5 | 13.3 | 11.3 | meets in 0, 1, 1.5, 2 | 0 | #57c1e9 / #009daa |
| 5 | E~bus ink #7d92be | 15.7 | 10.4 | 7.9 | 29.8 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #a673e3 / #7d92be |
| 6 | A~bus ink #90aae1 | 16.2 | 4.7 | 2.2 | 10.7 | meets in 0, 1, 1.5, 2, 2.5 | 0 | #57c1e9 / #90aae1 |
| 7 | E~bus ink #585eb5 | 17.7 | 12.7 | 15.9 | 34.3 | meets in 2, 2.5 | 2 | #a673e3 / #585eb5 |
| 8 | E~bus ink #a4afff | 18.0 | 14.2 | 11.8 | 32.0 | never meets | 2 | #a673e3 / #a4afff |
| 9 | E~bus ink #90aae1 | 19.1 | 13.4 | 10.2 | 33.5 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #a673e3 / #90aae1 |
| 10 | A~bus ink #7d92be | 19.6 | 11.7 | 9.9 | 16.2 | meets in 0, 1, 1.5, 2.5 | 0 | #57c1e9 / #7d92be |
| 11 | A~bus ink #a4afff | 20.2 | 6.0 | 3.5 | 12.9 | never meets | 2 | #57c1e9 / #a4afff |
| 12 | E~bus ink #b58194 | 21.1 | 19.7 | 23.5 | 13.5 | meets in 0, 1 | 0 | #a673e3 / #b58194 |
| 13 | W~bus ink #7d92be | 21.5 | 6.9 | 4.0 | 10.7 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #009daa / #7d92be |

### Closest rail~rail and rail~bus pairs, top 30 by normal vision

| rank | pair | normal | protan | deutan | tritan | meets | closest in drawing | colours |
|--:|---|--:|--:|--:|--:|---|---|---|
| 1 | E~N | 10.2 | 4.2 | 2.3 | 16.9 | meets in 0, 1, 1.5, 2 | 0 | #a673e3 / #d84af3 |
| 2 | E~bus ink #8f98df | 13.7 | 8.5 | 5.8 | 28.6 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #a673e3 / #8f98df |
| 3 | C~G | 14.3 | 8.1 | 5.3 | 7.8 | meets in 0, 1, 1.5, 2 | 0 | #f79239 / #f6b221 |
| 4 | A~W | 15.1 | 13.5 | 13.3 | 11.3 | meets in 0, 1, 1.5, 2 | 0 | #57c1e9 / #009daa |
| 5 | E~bus ink #7d92be | 15.7 | 10.4 | 7.9 | 29.8 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #a673e3 / #7d92be |
| 6 | A~bus ink #90aae1 | 16.2 | 4.7 | 2.2 | 10.7 | meets in 0, 1, 1.5, 2, 2.5 | 0 | #57c1e9 / #90aae1 |
| 7 | E~bus ink #585eb5 | 17.7 | 12.7 | 15.9 | 34.3 | meets in 2, 2.5 | 2 | #a673e3 / #585eb5 |
| 8 | E~bus ink #a4afff | 18.0 | 14.2 | 11.8 | 32.0 | never meets | 2 | #a673e3 / #a4afff |
| 9 | E~bus ink #90aae1 | 19.1 | 13.4 | 10.2 | 33.5 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #a673e3 / #90aae1 |
| 10 | A~bus ink #7d92be | 19.6 | 11.7 | 9.9 | 16.2 | meets in 0, 1, 1.5, 2.5 | 0 | #57c1e9 / #7d92be |
| 11 | A~bus ink #a4afff | 20.2 | 6.0 | 3.5 | 12.9 | never meets | 2 | #57c1e9 / #a4afff |
| 12 | E~bus ink #b58194 | 21.1 | 19.7 | 23.5 | 13.5 | meets in 0, 1 | 0 | #a673e3 / #b58194 |
| 13 | W~bus ink #7d92be | 21.5 | 6.9 | 4.0 | 10.7 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #009daa / #7d92be |
| 14 | A~bus ink #8f98df | 21.9 | 9.5 | 6.3 | 15.6 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #57c1e9 / #8f98df |
| 15 | G~R | 22.5 | 6.0 | 2.0 | 24.5 | never meets | 0 | #f6b221 / #c4d600 |
| 16 | E~bus ink #d695ad | 22.5 | 20.1 | 25.4 | 17.4 | meets in 0, 1, 1.5, 2 | 0 | #a673e3 / #d695ad |
| 17 | N~bus ink #b58194 | 23.0 | 22.4 | 24.5 | 11.0 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #d84af3 / #b58194 |
| 18 | T~bus ink #b58194 | 23.2 | 26.0 | 23.6 | 19.0 | never meets | 0 | #fb4b43 / #b58194 |
| 19 | W~bus ink #90aae1 | 23.5 | 11.7 | 11.3 | 11.7 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #009daa / #90aae1 |
| 20 | N~bus ink #d695ad | 23.5 | 23.7 | 25.8 | 12.4 | meets in 0, 1, 1.5, 2, 3 | 0 | #d84af3 / #d695ad |
| 21 | C~T | 23.5 | 17.8 | 8.6 | 14.3 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #f79239 / #fb4b43 |
| 22 | N~bus ink #8f98df | 23.6 | 12.6 | 5.5 | 37.4 | never meets | 0 | #d84af3 / #8f98df |
| 23 | B~R | 23.7 | 17.8 | 21.3 | 29.1 | never meets | 0 | #4e9d2d / #c4d600 |
| 24 | E~bus ink #3c4760 | 23.9 | 21.8 | 22.4 | 31.9 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 1.5 | #a673e3 / #3c4760 |
| 25 | E~bus ink #505d7a | 23.9 | 21.8 | 22.4 | 31.9 | meets in 2, 2.5, 3, 3.5, 4 | 2 | #a673e3 / #505d7a |
| 26 | T~bus ink #d695ad | 24.3 | 30.4 | 24.1 | 20.8 | never meets | 0 | #fb4b43 / #d695ad |
| 27 | N~bus ink #585eb5 | 24.9 | 10.8 | 18.0 | 45.6 | never meets | 2 | #d84af3 / #585eb5 |
| 28 | N~bus ink #a4afff | 26.5 | 17.9 | 10.3 | 41.4 | never meets | 2 | #d84af3 / #a4afff |
| 29 | N~bus ink #7d92be | 26.6 | 14.2 | 9.1 | 37.0 | never meets | 0 | #d84af3 / #7d92be |
| 30 | W~bus ink #8f98df | 27.0 | 12.2 | 9.8 | 13.5 | never meets | 0 | #009daa / #8f98df |

### Closest under colour-vision simulation (top 12 by the lowest of protan, deutan, tritan)

| rank | pair | normal | protan | deutan | tritan | meets | closest in drawing | colours |
|--:|---|--:|--:|--:|--:|---|---|---|
| 15 | G~R | 22.5 | 6.0 | 2.0 | 24.5 | never meets | 0 | #f6b221 / #c4d600 |
| 6 | A~bus ink #90aae1 | 16.2 | 4.7 | 2.2 | 10.7 | meets in 0, 1, 1.5, 2, 2.5 | 0 | #57c1e9 / #90aae1 |
| 1 | E~N | 10.2 | 4.2 | 2.3 | 16.9 | meets in 0, 1, 1.5, 2 | 0 | #a673e3 / #d84af3 |
| 11 | A~bus ink #a4afff | 20.2 | 6.0 | 3.5 | 12.9 | never meets | 2 | #57c1e9 / #a4afff |
| 13 | W~bus ink #7d92be | 21.5 | 6.9 | 4.0 | 10.7 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #009daa / #7d92be |
| 73 | B~C | 46.6 | 4.4 | 14.3 | 54.8 | meets in 0, 1, 1.5, 2 | 0 | #4e9d2d / #f79239 |
| 96 | W~bus ink #d695ad | 53.1 | 4.6 | 18.0 | 59.0 | meets in 0, 1, 1.5, 2 | 0 | #009daa / #d695ad |
| 3 | C~G | 14.3 | 8.1 | 5.3 | 7.8 | meets in 0, 1, 1.5, 2 | 0 | #f79239 / #f6b221 |
| 22 | N~bus ink #8f98df | 23.6 | 12.6 | 5.5 | 37.4 | never meets | 0 | #d84af3 / #8f98df |
| 121 | B~T | 67.2 | 14.4 | 5.8 | 62.4 | never meets | 0 | #4e9d2d / #fb4b43 |
| 89 | W~bus ink #b58194 | 51.2 | 5.8 | 14.5 | 56.8 | meets in 0, 1 | 0 | #009daa / #b58194 |
| 2 | E~bus ink #8f98df | 13.7 | 8.5 | 5.8 | 28.6 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #a673e3 / #8f98df |

### Bus~bus pairs

313 bus~bus pairs; 42 of them have the same ink (distance under 0.5): 9 distinct inks shared by two or more classes. That is by design (a street's frequency shows in its width, a part-time street's in its dashes), so the detector skips bus~bus pairs unless `includeBusBus` is set. Closest pairs with different inks: bus-c10-airport~bus-c3 (5.0, meets); bus-c15~bus-c15-airport (5.6, meets); bus-c10~bus-c15-airport (5.9, meets); bus-c10-airport~bus-c15-airport (7.0, meets); bus-c10~bus-c15 (7.8, meets).

### What the proposed thresholds flag in this theme

With normal < 16 and each of protan, deutan, tritan < 6: 14 of 126 rows (5 faults, 9 notes).

| rank | pair | normal | protan | deutan | tritan | meets | closest in drawing | colours | level | severity |
|--:|---|--:|--:|--:|--:|---|---|---|---|---|
| 1 | E~N | 10.2 | 4.2 | 2.3 | 16.9 | meets in 0, 1, 1.5, 2 | 0 | #a673e3 / #d84af3 | normal | fault |
| 2 | E~bus ink #8f98df | 13.7 | 8.5 | 5.8 | 28.6 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #a673e3 / #8f98df | normal | fault |
| 3 | C~G | 14.3 | 8.1 | 5.3 | 7.8 | meets in 0, 1, 1.5, 2 | 0 | #f79239 / #f6b221 | normal | fault |
| 4 | A~W | 15.1 | 13.5 | 13.3 | 11.3 | meets in 0, 1, 1.5, 2 | 0 | #57c1e9 / #009daa | normal | fault |
| 5 | E~bus ink #7d92be | 15.7 | 10.4 | 7.9 | 29.8 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #a673e3 / #7d92be | normal | fault |
| 6 | A~bus ink #90aae1 | 16.2 | 4.7 | 2.2 | 10.7 | meets in 0, 1, 1.5, 2, 2.5 | 0 | #57c1e9 / #90aae1 | cvd | note |
| 11 | A~bus ink #a4afff | 20.2 | 6.0 | 3.5 | 12.9 | never meets | 2 | #57c1e9 / #a4afff | cvd | note |
| 13 | W~bus ink #7d92be | 21.5 | 6.9 | 4.0 | 10.7 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #009daa / #7d92be | cvd | note |
| 15 | G~R | 22.5 | 6.0 | 2.0 | 24.5 | never meets | 0 | #f6b221 / #c4d600 | cvd | note |
| 22 | N~bus ink #8f98df | 23.6 | 12.6 | 5.5 | 37.4 | never meets | 0 | #d84af3 / #8f98df | cvd | note |
| 73 | B~C | 46.6 | 4.4 | 14.3 | 54.8 | meets in 0, 1, 1.5, 2 | 0 | #4e9d2d / #f79239 | cvd | note |
| 89 | W~bus ink #b58194 | 51.2 | 5.8 | 14.5 | 56.8 | meets in 0, 1 | 0 | #009daa / #b58194 | cvd | note |
| 96 | W~bus ink #d695ad | 53.1 | 4.6 | 18.0 | 59.0 | meets in 0, 1, 1.5, 2 | 0 | #009daa / #d695ad | cvd | note |
| 121 | B~T | 67.2 | 14.4 | 5.8 | 62.4 | never meets | 0 | #4e9d2d / #fb4b43 | cvd | note |

Flagged only because of a colour-vision view (normal vision ≥ 30, so a person with ordinary sight would call them clearly different): B~C (normal 46.6, lowest simulated 4.4); W~bus ink #b58194 (normal 51.2, lowest simulated 5.8); W~bus ink #d695ad (normal 53.1, lowest simulated 4.6); B~T (normal 67.2, lowest simulated 5.8).

### Per drawing, rail~rail E~N and C~G

| drawing | zoom | E~N normal | C~G normal | E~N meets | C~G meets |
|--|--:|--:|--:|---|---|
| 0 | 9.38 | 10.2 | 14.3 | yes | yes |
| 1 | 10.50 | 10.2 | 14.3 | yes | yes |
| 1.5 | 11.50 | 10.2 | 14.3 | yes | yes |
| 2 | 12.50 | 10.2 | 14.3 | yes | yes |
| 2.5 | 13.50 | 10.2 | 14.3 | no | no |
| 3 | 14.50 | 10.2 | 14.3 | no | no |
| 3.5 | 15.50 | 10.2 | 14.3 | no | no |
| 4 | 16.30 | 10.2 | 14.3 | no | no |

## Light theme (ground #f5f3ef)

Distinct rail pairs and rail~bus-ink pairs (each pair at its closest drawing; classes with one ink are one row), 126 rows, sorted by normal-vision distance. Rank is in this list.

### Where the four pairs sit

| pair | rank | normal | protan | deutan | tritan | meets |
|---|--:|--:|--:|--:|--:|---|
| E~N (N from E): E~N | 2 | 14.5 | 10.3 | 13.7 | 19.7 | yes, drawings 0, 1, 1.5, 2 |
| E~bus (E from the bus lines): E~bus ink #5054af | 3 | 14.9 | 12.4 | 9.8 | 32.9 | never |
| N~bus (N from the bus lines): N~bus ink #5054af | 6 | 18.1 | 2.9 | 4.4 | 43.0 | never |
| C~G (G from C): C~G | 1 | 14.3 | 8.1 | 5.3 | 7.8 | yes, drawings 0, 1, 1.5, 2 |

The E~bus and N~bus rows take the closest bus ink in the blue-violet range (Lab b under -8, the periwinkle family); the rose express ink is not one. The closest such ink to E is #5054af (bus-c10-airport). By simulation N~bus is closest at 2.9 (#5054af, bus-c10-airport).

### The next ten closest (after those four)

| rank | pair | normal | protan | deutan | tritan | meets | closest in drawing | colours |
|--:|---|--:|--:|--:|--:|---|---|---|
| 4 | A~bus ink #acbbd8 | 16.8 | 4.8 | 7.6 | 15.2 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #57c1e9 / #acbbd8 |
| 5 | A~bus ink #8d9fc1 | 17.5 | 8.6 | 7.6 | 15.3 | never meets | 2 | #57c1e9 / #8d9fc1 |
| 7 | E~bus ink #405990 | 18.6 | 10.9 | 8.3 | 34.5 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #552683 / #405990 |
| 8 | N~bus ink #83425d | 19.4 | 18.4 | 23.0 | 9.4 | meets in 0, 1, 1.5, 2, 3 | 0 | #9f26b5 / #83425d |
| 9 | W~bus ink #5d74a4 | 20.3 | 9.0 | 7.2 | 7.6 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #007683 / #5d74a4 |
| 10 | E~bus ink #83425d | 20.3 | 16.1 | 23.9 | 18.4 | meets in 0, 1, 1.5, 2 | 0 | #552683 / #83425d |
| 11 | N~bus ink #9a6077 | 20.7 | 19.5 | 23.0 | 9.8 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #9f26b5 / #9a6077 |
| 12 | A~bus ink #6a72c0 | 21.6 | 11.1 | 8.1 | 13.4 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 2 | #57c1e9 / #6a72c0 |
| 13 | A~bus ink #9099ff | 21.6 | 11.1 | 8.1 | 13.4 | meets in 2 | 2 | #57c1e9 / #9099ff |
| 14 | W~bus ink #405990 | 22.1 | 12.5 | 9.2 | 9.6 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #007683 / #405990 |

### Closest rail~rail and rail~bus pairs, top 30 by normal vision

| rank | pair | normal | protan | deutan | tritan | meets | closest in drawing | colours |
|--:|---|--:|--:|--:|--:|---|---|---|
| 1 | C~G | 14.3 | 8.1 | 5.3 | 7.8 | meets in 0, 1, 1.5, 2 | 0 | #f79239 / #f6b221 |
| 2 | E~N | 14.5 | 10.3 | 13.7 | 19.7 | meets in 0, 1, 1.5, 2 | 0 | #552683 / #9f26b5 |
| 3 | E~bus ink #5054af | 14.9 | 12.4 | 9.8 | 32.9 | never meets | 2 | #552683 / #5054af |
| 4 | A~bus ink #acbbd8 | 16.8 | 4.8 | 7.6 | 15.2 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #57c1e9 / #acbbd8 |
| 5 | A~bus ink #8d9fc1 | 17.5 | 8.6 | 7.6 | 15.3 | never meets | 2 | #57c1e9 / #8d9fc1 |
| 6 | N~bus ink #5054af | 18.1 | 2.9 | 4.4 | 43.0 | never meets | 2 | #9f26b5 / #5054af |
| 7 | E~bus ink #405990 | 18.6 | 10.9 | 8.3 | 34.5 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #552683 / #405990 |
| 8 | N~bus ink #83425d | 19.4 | 18.4 | 23.0 | 9.4 | meets in 0, 1, 1.5, 2, 3 | 0 | #9f26b5 / #83425d |
| 9 | W~bus ink #5d74a4 | 20.3 | 9.0 | 7.2 | 7.6 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #007683 / #5d74a4 |
| 10 | E~bus ink #83425d | 20.3 | 16.1 | 23.9 | 18.4 | meets in 0, 1, 1.5, 2 | 0 | #552683 / #83425d |
| 11 | N~bus ink #9a6077 | 20.7 | 19.5 | 23.0 | 9.8 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #9f26b5 / #9a6077 |
| 12 | A~bus ink #6a72c0 | 21.6 | 11.1 | 8.1 | 13.4 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 2 | #57c1e9 / #6a72c0 |
| 13 | A~bus ink #9099ff | 21.6 | 11.1 | 8.1 | 13.4 | meets in 2 | 2 | #57c1e9 / #9099ff |
| 14 | W~bus ink #405990 | 22.1 | 12.5 | 9.2 | 9.6 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #007683 / #405990 |
| 15 | N~bus ink #6a72c0 | 22.2 | 12.9 | 6.1 | 40.5 | never meets | 0 | #9f26b5 / #6a72c0 |
| 16 | G~R | 22.5 | 6.0 | 2.0 | 24.5 | never meets | 0 | #f6b221 / #c4d600 |
| 17 | T~bus ink #83425d | 22.6 | 27.2 | 23.5 | 17.9 | never meets | 0 | #b71318 / #83425d |
| 18 | E~bus ink #6a72c0 | 24.0 | 22.0 | 19.5 | 36.0 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #552683 / #6a72c0 |
| 19 | T~bus ink #9a6077 | 24.3 | 29.2 | 24.1 | 19.3 | never meets | 0 | #b71318 / #9a6077 |
| 20 | N~bus ink #405990 | 24.8 | 6.4 | 6.7 | 44.1 | meets in 1, 1.5, 2, 2.5 | 0 | #9f26b5 / #405990 |
| 21 | W~bus ink #6a72c0 | 25.1 | 14.2 | 11.9 | 11.4 | never meets | 0 | #007683 / #6a72c0 |
| 22 | E~bus ink #5d74a4 | 25.2 | 20.7 | 18.2 | 36.4 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #552683 / #5d74a4 |
| 23 | E~bus ink #9a6077 | 25.9 | 22.1 | 28.9 | 22.9 | meets in 0, 1 | 0 | #552683 / #9a6077 |
| 24 | N~bus ink #5d74a4 | 26.2 | 13.4 | 6.9 | 40.5 | never meets | 0 | #9f26b5 / #5d74a4 |
| 25 | W~bus ink #5054af | 26.3 | 16.3 | 12.7 | 11.9 | never meets | 2 | #007683 / #5054af |
| 26 | W~bus ink #acbbd8 | 26.5 | 17.7 | 20.5 | 20.1 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 1.5 | #007683 / #acbbd8 |
| 27 | W~bus ink #8d9fc1 | 26.5 | 17.7 | 20.5 | 20.1 | meets in 2, 2.5, 3, 3.5, 4 | 2 | #007683 / #8d9fc1 |
| 28 | A~W | 26.5 | 26.0 | 26.6 | 24.9 | meets in 0, 1, 1.5, 2 | 0 | #57c1e9 / #007683 |
| 29 | A~bus ink #5d74a4 | 27.1 | 22.2 | 20.8 | 24.2 | meets in 0, 1, 1.5, 2.5 | 0 | #57c1e9 / #5d74a4 |
| 30 | C~bus ink #9a6077 | 31.1 | 30.7 | 26.7 | 13.7 | meets in 0, 1 | 2 | #f79239 / #9a6077 |

### Closest under colour-vision simulation (top 12 by the lowest of protan, deutan, tritan)

| rank | pair | normal | protan | deutan | tritan | meets | closest in drawing | colours |
|--:|---|--:|--:|--:|--:|---|---|---|
| 111 | B~T | 64.6 | 16.6 | 1.1 | 57.0 | never meets | 0 | #2a7a00 / #b71318 |
| 16 | G~R | 22.5 | 6.0 | 2.0 | 24.5 | never meets | 0 | #f6b221 / #c4d600 |
| 6 | N~bus ink #5054af | 18.1 | 2.9 | 4.4 | 43.0 | never meets | 2 | #9f26b5 / #5054af |
| 69 | W~bus ink #9a6077 | 47.1 | 3.4 | 13.8 | 52.6 | meets in 0, 1 | 0 | #007683 / #9a6077 |
| 4 | A~bus ink #acbbd8 | 16.8 | 4.8 | 7.6 | 15.2 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #57c1e9 / #acbbd8 |
| 1 | C~G | 14.3 | 8.1 | 5.3 | 7.8 | meets in 0, 1, 1.5, 2 | 0 | #f79239 / #f6b221 |
| 37 | B~W | 34.1 | 35.4 | 38.0 | 5.9 | meets in 0, 1, 1.5, 2 | 0 | #2a7a00 / #007683 |
| 15 | N~bus ink #6a72c0 | 22.2 | 12.9 | 6.1 | 40.5 | never meets | 0 | #9f26b5 / #6a72c0 |
| 20 | N~bus ink #405990 | 24.8 | 6.4 | 6.7 | 44.1 | meets in 1, 1.5, 2, 2.5 | 0 | #9f26b5 / #405990 |
| 24 | N~bus ink #5d74a4 | 26.2 | 13.4 | 6.9 | 40.5 | never meets | 0 | #9f26b5 / #5d74a4 |
| 9 | W~bus ink #5d74a4 | 20.3 | 9.0 | 7.2 | 7.6 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #007683 / #5d74a4 |
| 44 | C~R | 36.4 | 13.9 | 7.2 | 29.4 | never meets | 0 | #f79239 / #c4d600 |

### Bus~bus pairs

313 bus~bus pairs; 42 of them have the same ink (distance under 0.5): 9 distinct inks shared by two or more classes. That is by design (a street's frequency shows in its width, a part-time street's in its dashes), so the detector skips bus~bus pairs unless `includeBusBus` is set. Closest pairs with different inks: bus-c15~bus-c15-airport (5.3, meets); bus-c10-airport~bus-c3 (6.6, meets); bus-c15-airport~bus-c30 (8.7, meets); bus-c30-airport~bus-c60-tier-limited (8.7, meets); bus-c10~bus-c15 (9.9, meets).

### What the proposed thresholds flag in this theme

With normal < 16 and each of protan, deutan, tritan < 6: 9 of 126 rows (2 faults, 7 notes).

| rank | pair | normal | protan | deutan | tritan | meets | closest in drawing | colours | level | severity |
|--:|---|--:|--:|--:|--:|---|---|---|---|---|
| 1 | C~G | 14.3 | 8.1 | 5.3 | 7.8 | meets in 0, 1, 1.5, 2 | 0 | #f79239 / #f6b221 | normal | fault |
| 2 | E~N | 14.5 | 10.3 | 13.7 | 19.7 | meets in 0, 1, 1.5, 2 | 0 | #552683 / #9f26b5 | normal | fault |
| 3 | E~bus ink #5054af | 14.9 | 12.4 | 9.8 | 32.9 | never meets | 2 | #552683 / #5054af | normal | note |
| 4 | A~bus ink #acbbd8 | 16.8 | 4.8 | 7.6 | 15.2 | meets in 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 | 0 | #57c1e9 / #acbbd8 | cvd | note |
| 6 | N~bus ink #5054af | 18.1 | 2.9 | 4.4 | 43.0 | never meets | 2 | #9f26b5 / #5054af | cvd | note |
| 16 | G~R | 22.5 | 6.0 | 2.0 | 24.5 | never meets | 0 | #f6b221 / #c4d600 | cvd | note |
| 37 | B~W | 34.1 | 35.4 | 38.0 | 5.9 | meets in 0, 1, 1.5, 2 | 0 | #2a7a00 / #007683 | cvd | note |
| 69 | W~bus ink #9a6077 | 47.1 | 3.4 | 13.8 | 52.6 | meets in 0, 1 | 0 | #007683 / #9a6077 | cvd | note |
| 111 | B~T | 64.6 | 16.6 | 1.1 | 57.0 | never meets | 0 | #2a7a00 / #b71318 | cvd | note |

Flagged only because of a colour-vision view (normal vision ≥ 30, so a person with ordinary sight would call them clearly different): B~W (normal 34.1, lowest simulated 5.9); W~bus ink #9a6077 (normal 47.1, lowest simulated 3.4); B~T (normal 64.6, lowest simulated 1.1).

### Per drawing, rail~rail E~N and C~G

| drawing | zoom | E~N normal | C~G normal | E~N meets | C~G meets |
|--|--:|--:|--:|---|---|
| 0 | 9.38 | 14.5 | 14.3 | yes | yes |
| 1 | 10.50 | 14.5 | 14.3 | yes | yes |
| 1.5 | 11.50 | 14.5 | 14.3 | yes | yes |
| 2 | 12.50 | 14.5 | 14.3 | yes | yes |
| 2.5 | 13.50 | 14.5 | 14.3 | no | no |
| 3 | 14.50 | 14.5 | 14.3 | no | no |
| 3.5 | 15.50 | 14.5 | 14.3 | no | no |
| 4 | 16.30 | 14.5 | 14.3 | no | no |
