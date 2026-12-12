# Bus marker 12 (arrow banner) vs 15 (compact round), real map

Base d15c9ce1. Captured 2026-12-11 ~18:10-18:40 MST (evening, weekday) with Playwright Chromium, 390x844 CSS px,
`scale: 'css'` (PNGs are 390x844). REAL positions from the relay, recorded once and frozen: 485 vehicles
(437 bus, 48 rail), the same set in every shot. Counts in view at z14: downtown 33 buses / 4 rail, Colfax view see below,
US-36 (Sheridan) 4 buses / 0 rail, A Line at Denver Airport station 4 buses / 2 trains. Evening service, so the US-36 and
airport views are thin (US-36: FF, 53, 92 only). View centres come from route-stops.geojson at run time
(Civic Center + Union Station; the Colfax stop with the most frozen buses in view; the `US 36 &` stop with most; the airport rail stations).
The map's own "stop group" key box (15TH & 17TH ST) sits top-left in several shots: it is the page's #key overlay, not a marker.

## A bug in the commit, fixed here (separate commit, public/js/live-markers.js)
As committed, `?marker=12|15` drew NO bus numbers/bodies at z12+: MapLibre rejected the layers
(`layers.live-buses-N.layout.text-size: Only one zoom-based "step" or "interpolate" subexpression may be used`),
because `text-size` nested two zoom interpolations in a `case`. Only the z<12 dots drew. Fixed by one top-level zoom
interpolate with `case` at its stops (same sizes). test/live-markers.test.mjs still passes (3/3). The first captures,
taken before the fix, showed no buses and were thrown away.

## Files
`<view>-z<zoom>-m<12|15>-<light|dark>.png`: downtown z13/14/15, colfax z14/15, us36 z13/14, aline z14, downtown z11 (light only),
`rotation-m<12|15>-<light|dark>.png` (INJECTED points, red banner says so). `capture.mjs` makes all of them
(resumable; skips existing PNGs; reuses `qa/.scratch/markers-live/real-snapshot.json`).

## Findings

Number size: measured on the PNG, a two-digit number at z15 is about 7 px cap height (digit "15" in a 17 px-wide body),
z16 about 7.5 px; 3-character numbers (120X, 15L) use the smaller size, ~6 px cap. On a phone that is small but legible for 1-2 digits.

### Marker 12 (arrow banner)
- Legible: "15", "FF", "20", "52" read cleanly on the dark body (light theme) and on the white body (dark theme) at z14-z16.
- On body: 1-2 character numbers stay upright and centred at every angle (rotation sheet: 0-330 all good).
  3-character numbers ("120X", "15L", "83L") are as wide as the body: at 60/240/330 degrees the ends of "120X" touch or cross the
  outline (rotation-m12-light 240 and 330). Word routes ("FreeRide", "MetroRide", "ART" in the real data) are far wider than the body:
  they show as "eeRi", "troR" spilling off the body (downtown-z15-m12-*, colfax-z14-m12-dark). That is the ugliest thing here.
- Heading reads well: the home-plate point is distinct, and on a straight street the point follows the street.
  At z11-z12 the small banner dot is a black hexagon whose heading is hard to see (downtown-z11-m12-light).
- Names: bodies are 18x20 px and sit on streets; they cover small street labels where clustered (downtown-z15, FreeRide pairs on Blake/16th)
  and hide street names at Civic Center in the dark view. Station names are not covered in any shot (Union Station, Denver Airport clear).
- Clusters (Civic Center, Colfax/Broadway at z14) pile up into a blob of overlapping hexagons; numbers there are unreadable.
- Light/dark: dark body with light text on light map, white body on dark map; both read at a glance. Heavy but clear.

### Marker 15 (compact round)
- Legible: "15", "FF", "20" read as well as in 12 (slightly bigger text relative to the body); round 17 px body is smaller than the banner,
  so it clutters less and covers less (compare downtown-z15-m15-light with -m12-light).
- On body: fine for 1-2 characters at every angle. 3-character numbers are CUT: "120X" shows as "20X", and "FreeRide" as "eeRe"
  (rotation-m15-light 240 and 330; downtown-z15-m15-*). The text is the same light colour as the map ground, so overflow outside the
  round body is invisible. That is a real defect for 3-char routes (120X, 15L, 83L, 16L), more severe than in 12.
- Heading: the tip is small (reach 1.3 px beyond r 8.5): at z15 it shows as a nub; direction is readable on the 0/90/180/270 sheet
  but weak on a busy street. At z11-z14 the dots (teardrops) show heading clearly (downtown-z11-m15-light) - better than 12 there.
- Names: smaller bodies cover less; no station or place name hidden.
- Light/dark: same as 12; the white dot with dark text on dark map pops well.

### Rail (unchanged)
Pin-with-pointer trains sit above the buses and are not hidden by either bus marker. Bus markers beside trains at Union Station and the
airport (AL, AB, AT near Denver Airport) stay distinct.

### Overall
- Both are readable at a glance for 1-2 character routes at z14+. Neither handles 3-character or word routes well:
  12 overflows the outline, 15 clips the text. If one is picked, widen the body for >2 chars (pill) and cap/shrink words
  (route short names like FreeRide/MetroRide are long strings from the data).
- 12 shows heading better at z15-z16; 15 is cleaner and covers less but its heading nub is weak at z15+.
- z11: 12 = black hexagons (no direction), 15 = teardrops (direction readable). 15 is clearly better there.
- Ugliest: 12's word routes spilling off hexagons and hexagon blobs at Civic Center; 15's clipped "20X".
- Not checked: real devices; only Chromium at dpr 2 captured with css scale (390 px wide PNGs).
