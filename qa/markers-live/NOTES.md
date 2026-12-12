# Bus marker 12 vs 15 after the size fix

Captured from `74c86fc1` using Playwright Chromium with an iPhone 14 viewport, device scale factor 2 and 390 × 844 CSS-pixel PNGs. The live snapshot was recorded at 19:03 MST on December 11, 2026 (02:03 UTC on December 12). The local relay used RTD's public GTFS-realtime feed. All real-map screenshots use the same frozen positions for **355 vehicles, 316 buses and 39 rail vehicles**. These include eight 15L buses, two 120X buses, eight FreeRide buses and two Bound buses. No MetroRide bus was present in this snapshot.

The rotation sheets use the map at z16 near Civic Center. The **INJECTED** banner identifies synthetic points. Each theme and marker combination uses the same grid of five routes (15, FF, 15L, 120X and FreeRide) at 12 bearings from 0° through 330° in 30° steps.

The real-map files are named `<view>-z<zoom>-m<12|15>-<light|dark>.png`. They cover downtown, Colfax, US-36 and the A Line, with the z11 downtown pair in light theme. `capture.mjs` picks the corridor centres from `route-stops.geojson` and reports position counts and rotation coverage in `qa/.scratch/markers-live/report.json`. For a new capture, delete the existing PNGs and run the script with `RERECORD=1` while the two dev servers are running. For a resume, leave the completed PNGs and omit `RERECORD` to reuse the saved snapshot.

## Real vehicle counts by view

Counts are frozen positions inside the script's viewport margins. Markers can overlap or sit under map controls, so the number of separately visible symbols can be lower.

| View | Zoom | Bus | Rail |
| --- | ---: | ---: | ---: |
| Downtown | 11 | 112 | 16 |
| Downtown | 13 | 42 | 7 |
| Downtown | 14 | 24 | 6 |
| Downtown | 15 | 14 | 3 |
| Colfax near Civic Center | 14 | 27 | 0 |
| Colfax near Civic Center | 15 | 6 | 0 |
| US-36 | 13 | 4 | 0 |
| US-36 | 14 | 3 | 0 |
| A Line at Denver Airport | 14 | 4 | 1 |

## Visual findings

All four rotation PNGs rendered all 60 injected markers. I reviewed them alongside both themes and both markers for downtown z14 and z15 and Colfax z15, plus several of the wider views.

### Marker 12, arrow banner

- **15L fits at all 12 tested bearings.** 120X stays upright and visually centred, and all four characters are readable. Its end strokes can still meet the outline on near-sideways banners. At 270° the edge of the X blends into the rim in both themes. The real 120X in downtown z14 and 104L at Denver Airport are readable.
- FreeRide leaves a plain, directional body with no stray text. At z15 the overlapping pair near 16th and Blake looks like a large, uneven shape. The broad white blanks are especially conspicuous in dark theme.
- The arrow gives a clear heading at z14–16. At z11 the dot reads mostly as a small polygon. Closely spaced markers at Colfax and Civic Center still obscure each other's numbers.

### Marker 15, compact round

- **15L and 120X both fit at all 12 tested bearings.** Their text stays upright and visually centred. 120X is snug and the complete X stays legible with no visible clipping in either theme.
- FreeRide stays blank at all bearings. A single body reads as a bus along its line. The paired white discs at 16th and Blake in dark theme look like unexplained dots.
- The regular round body leaves more space between nearby markers and street labels at z14–15. At Colfax z14, overlapping vehicles can still hide digits. The heading tip on regular markers is subtle at z15–16. The z11 teardrops have a more apparent direction.
