# #948: basemap place words and the BUS CONCOURSE label contrast

Target: DESIGN.md Quality floor, **Text meets 4.5:1 in both themes, each
label against what it sits on** (land, road, water, park, shield; the same
4.5:1 threshold as the rubric's Legible gate). All measurements below use
that 4.5:1 target.

## What changed

`public/js/sheets/style.js` (`PALETTES.light` / `PALETTES.dark`) raises the
basemap label inks so each clears 4.5:1 against every ground it can sit on
in both themes, keeping station names and transit route numbers clearest
and place words quieter than cities and transit. `hall-name` now uses its
own `hallName` ink plus a `c.ground` text halo instead of borrowing
`c.place`. `public/js/sheets/zoomin.js` darkens the light landmark ink
(`LANDMARK_INK.light` `#7a5a1c` -> `#6f5218`; dark unchanged). The generated
first-frame bundle `public/js/sheets/first.js` was rebuilt with
`node scripts/bundle-first.mjs`.

Nominal palette contrast (worst ground in each theme, `test/place-label-contrast.test.mjs`):

| Label ink | Light ink / min | Dark ink / min |
|---|---|---|
| place word | `#4a4f59` / 5.78:1 (hall) | `#a0abc0` / 5.66:1 (hall) |
| city | `#424751` / 6.56:1 (hall) | `#bcc6d8` / 7.60:1 (hall) |
| street name | `#4a4f59` / 5.78:1 (hall) | `#a0abc0` / 5.66:1 (hall) |
| bus street name | `#444953` / 6.35:1 (hall) | `#aab6cf` / 6.42:1 (hall) |
| water name | `#3d5c73` / 4.96:1 (hall) | `#90a4c0` / 5.14:1 (hall) |
| landmark | `#6f5218` / 5.10:1 (hall) | `#cdb88c` / 6.75:1 (hall) |
| hall name | `#333842` / 8.27:1 (hall) | `#c5cfe0` / 8.33:1 (hall) |

Station names retain 12.00:1 light / 11.98:1 dark at minimum and route
numbers 6.71:1 / 8.61:1 at minimum; the hierarchy test also confirms they
stay above city and place inks.

## Regression test

`test/place-label-contrast.test.mjs` (3 tests):

- before: `node --test test/place-label-contrast.test.mjs` failed 2 of 3,
  53 label/ground pairs under 4.5:1 and 18 hall-name pairs under 4.5:1
  (`before/test-fail.txt`);
- after: all 3 pass (`after/test-pass.txt`): every label against all nine
  grounds in both themes, the hierarchy (stations > numbers > cities >
  place/street/bus words), and the live `hall-name` layer's ink against the
  hall fill and all grounds.
- full `npm test` on the finished branch: 2093 tests, 2093 pass, 0 fail
  (exit 0).

## Fresh captures and pixel measurement

Script: `qa/948-contrast/capture.mjs`. Chromium with the Playwright iPhone 14
profile (390 x 844 CSS screen -> 390 x 664 CSS viewport at DPR 3, 1170 x 1992
PNG), light and dark by `prefers-color-scheme`, against the local branch
build (`wrangler pages dev public` on 127.0.0.1:8788). Real RTD data only;
every capture ran the transit guard and recorded 41-2794 rendered transit
features and 0 page errors (`before/manifest.json`, `after/manifest.json`).
The "before" captures were taken with the three production files reverted to
`HEAD` (`style.js`, `zoomin.js`, `first.js`) at the same cameras; "after"
captures were taken with the fix restored.

11 views x 2 themes per phase: opening, regional (z8.75), z10, downtown
(z12), auraria (z14), west-colfax (z14), villa-park (z13), yale (z14),
bus-close (z14), hall (z16, BUS CONCOURSE), street-level (z16).

`qa/948-contrast/measure.mjs` reads the PNGs directly. For each named label
it uses a tight box around the rendered words, takes the dominant pixel in
that box as the background, and takes the strongest glyph pixel on the
background-to-ink blend line as the glyph core (the scorecard's
darkest-glyph-against-dominant-background method; WCAG relative luminance
via `qa/screen/lib/colour.mjs`). Full results are in `measurements.json`.

| Label | Type | Theme | Before | After | Target | Result |
|---|---|---|---:|---:|---:|---|
| LAKEWOOD | place word (town) | light | 2.92:1 | 7.42:1 | 4.5:1 | PASS |
| LAKEWOOD | place word (town) | dark | 3.44:1 | 7.99:1 | 4.5:1 | PASS |
| WHEAT RIDGE | place word (town) | light | 2.92:1 | 7.42:1 | 4.5:1 | PASS |
| WHEAT RIDGE | place word (town) | dark | 3.44:1 | 7.99:1 | 4.5:1 | PASS |
| Auraria | place word (neighbourhood) | light | 2.92:1 | 7.42:1 | 4.5:1 | PASS |
| Auraria | place word (neighbourhood) | dark | 3.44:1 | 7.99:1 | 4.5:1 | PASS |
| West Colfax | place word (neighbourhood) | light | 2.92:1 | 7.42:1 | 4.5:1 | PASS |
| West Colfax | place word (neighbourhood) | dark | 3.44:1 | 7.99:1 | 4.5:1 | PASS |
| West Colfax (z13) | place word (neighbourhood) | light | 2.92:1 | 7.42:1 | 4.5:1 | PASS |
| West Colfax (z13) | place word (neighbourhood) | dark | 3.44:1 | 7.99:1 | 4.5:1 | PASS |
| Villa Park | place word (neighbourhood) | light | 2.92:1 | 7.42:1 | 4.5:1 | PASS |
| Villa Park | place word (neighbourhood) | dark | 3.44:1 | 7.99:1 | 4.5:1 | PASS |
| Yale Ave | bus street name | light | 4.05:1 | 8.15:1 | 4.5:1 | PASS |
| Yale Ave | bus street name | dark | 5.04:1 | 9.06:1 | 4.5:1 | PASS |
| Umatilla St | street name | light | 3.00:1 | 7.42:1 | 4.5:1 | PASS |
| Umatilla St | street name | dark | 3.26:1 | 7.99:1 | 4.5:1 | PASS |
| W Colfax Ave | bus street name | light | 4.05:1 | 8.15:1 | 4.5:1 | PASS |
| W Colfax Ave | bus street name | dark | 5.04:1 | 9.06:1 | 4.5:1 | PASS |
| BUS CONCOURSE | hall label | light | 2.28:1 | 8.27:1 | 4.5:1 | PASS |
| BUS CONCOURSE | hall label | dark | 2.44:1 | 8.33:1 | 4.5:1 | PASS |

The issue's scorecard numbers (LAKEWOOD 2.45/2.82, BUS CONCOURSE 1.97/1.45,
Yale Ave 2.90) are lower than the core-pixel before values here because
they sampled antialiased glyph pixels; both methods put every listed label
well under 4.5:1 before and well above it after. Glyph cores on the 1170 x
1992 captures reach full coverage, so the core ratios match the nominal
palette ratios above.

## Pictures and transit dominance

After captures were read in full by the reviewer in both themes: opening,
regional, z10, downtown, auraria, west-colfax, villa-park, yale, hall and
bus-close/street-level. Place words (LAKEWOOD, Auraria, West Colfax,
Villa Park) and street names (Umatilla St, Yale Ave, W Colfax Ave) are
readable in both themes, and BUS CONCOURSE is legible on the hall fill with
its halo. In every picture the transit layer still leads: bright rail/bus
lines, route badges and white station names remain stronger than the
quieter basemap words (e.g. West Colfax/Villa Park under the teal W line and
Knox/Perry chips; Yale Ave under the green R line; BUS CONCOURSE inside the
hall under Union Station's chips). The hierarchy test keeps transit route
numbers and station names above every place/street ink.

## Limits

- Chromium with software GL (SwiftShader), not a physical phone; contrast
  was measured on the rendered PNGs, not with a colorimeter.
- Rendered-text measurement is sampled at the named captures; the palette
  test is the exhaustive all-labels/all-grounds check.
- The 1.2 px hall-name halo is antialiased and visible in the captures, but
  the pass threshold uses the glyph core against the hall fill and all
  grounds, where the ink itself already clears 4.5:1.
