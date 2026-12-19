# Design-review scorecard — 2026-12-19 — live map

Written from captures already taken in `views/` (40 PNGs, 390×844, phone,
light and dark, live map after #935/#944/#932/#938, build `a732fdbe32916ccce1ae8e591a9cca5c78eded9f`).
No capture, build or server was run for this report. Rubric: DESIGN.md,
"Design review rubric" (gates Accurate / Legible / Smooth; ten rows;
pass = all gates pass, no row below 2, Gorgeous ≥ 2). Principles are the six
in `docs/principles.md` (1 accuracy, 2 use and read, 3 frequency obvious,
4 label belongs to one thing, 5 calm, 6 looks designed).

## Views 1–10 — hub, scales 8.75 / 10 / 12 / 14 / 16, dark and light

All ten are the hub camera (39.754289 / -105.001789), the same five scales in
both themes. Captures are 390×844 CSS px, 1x, Chromium software rendering;
place names, "zoom" and theme are the settled camera.

### v01-dark-hub.png — z8.75, dark
Whole-district network (drawing 0): thin rail lines with coloured letter chips and white station dots, a faint blue bus grid, two city words (LAKEWOOD and a clipped "PARKER"), top search bar and Network/Live/Go pills, bottom zoom/Key/theme controls and a two-line credit.

- **City names**: DENVER and AURORA are not drawn at this zoom; only LAKEWOOD (very faint) and PARKER (clipped, see below) are on screen. Place: whole district. Zoom 8.75. Theme: both (v01-dark-hub.png, v02-light-hub.png). Breaks Principle 2 (readability/contrast) and 6 (sense of place; rubric Topographicity).
- **LAKEWOOD is too faint to read**: grey uppercase on near-black, measured 2.82:1 from capture pixels (2.45:1 in v02 light). Place: Lakewood. Zoom 8.75. Theme: both (v01-dark-hub.png, v02-light-hub.png). Breaks Principle 2 (contrast holds in light and dark; Legible gate).
- **PARKER clipped and covered**: the city word at the right edge is cut to "ARKER", and the purple E line chip sits on top of its P. Place: Parker / RidgeGate. Zoom 8.75. Theme: both (v01-dark-hub.png, v02-light-hub.png). Breaks Principle 4 (a word must belong to one thing at a glance) and 5 (Calm).
- **A clipped basemap word at the left edge**: only "ER" (grey, half off-screen) shows at the upper-left edge. Place: left edge west of Denver. Zoom 8.75. Theme: both (v01-dark-hub.png, v02-light-hub.png). Breaks Principle 2 (a word that can't be read).
- **Bead-like station dots**: every station on all lines is a white dot at z8.75, giving strings of beads along the southern E/H/R/T corridor and the A/W lines. Place: network-wide, worst south corridor. Zoom 8.75. Theme: both (v01-dark-hub.png, v02-light-hub.png). Breaks Principle 5 (Every mark earns its place) and 6 (rubric Drawn on purpose: no beads).
- **Bus grid nearly disappears in dark**: the same bus streets that show as a clear grey-blue grid in v02-light-hub.png are barely visible thin blue threads on black in v01-dark-hub.png. Place: metro grid. Zoom 8.75. Theme: dark (v01-dark-hub.png vs v02-light-hub.png). Breaks Principle 2 (contrast holds in both themes).

### v02-light-hub.png — z8.75, light
Same camera and drawing in light: pale basemap, rail colours strong, bus grid visible, same two city words, same controls.

- **City names** and **PARKER covered by the E chip** and **clipped "ER" at left** as listed under v01 also apply here (v02-light-hub.png). Breaks Principles 2, 4, 5, 6.
- **Two-line credit sits under the controls**: the small grey credit runs two lines at the bottom of the 390×844 screen; measured 4.90:1 light (5.88:1 dark) so it passes contrast, but it takes map height at the bottom of the phone. Place: bottom chrome. Zoom 8.75. Theme: both (v02-light-hub.png, v01-dark-hub.png). Breaks Principle 2 (Phones first; rubric Phone) mildly.

### v03-dark-hub.png — z10, dark
Network at scale 10 (drawing 1): Union Station hub with a seven-chip row, station names (Westminster, Eastlake/124th Ave, Union Station, Garrison, Lamar, Perry, Alameda, I-25/Broadway, Evans, Englewood, Southmoor, Littleton/Downtown, Arapahoe at Village Ctr, Littleton/Mineral), faint city labels THORNTON / WHEAT RIDGE / LAKEWOOD.

- **Union Station's untied chip row**: seven chips of mixed shape and size (squares A/B/N, bigger rounded-square G, circles C/E/W) sit in one row under the name over the hub lines, not tied to the individual lines. Place: Union Station. Zoom 10. Theme: both (v03-dark-hub.png, v04-light-hub.png). Breaks Principle 4 (Association: every label tied to one thing) and 5 (Calm).
- **Line letters repeated nearby on the same line**: N twice, B twice, G twice, E twice, T twice, and A twice across the view. Place: along the N, B/G, A, E/T lines. Zoom 10. Theme: both (v03-dark-hub.png, v04-light-hub.png). Breaks Principle 5 (nothing repeated nearby) and 4.
- **City labels too faint and incomplete**: THORNTON and WHEAT RIDGE are faint spaced capitals (WHEAT RIDGE stacked "WHEAT / RIDGE"), LAKEWOOD measured 1.76:1 in dark; DENVER and AURORA absent. Place: metro. Zoom 10. Theme: both (v03-dark-hub.png, v04-light-hub.png). Breaks Principle 2 (contrast/readability) and 6 (Topographicity).
- **Crowded names at the bottom edge**: "Littleton / Downtown" and "Arapahoe at Village Ctr" nearly touch on two different baselines. Place: Littleton / Arapahoe. Zoom 10. Theme: both (v03-dark-hub.png, v04-light-hub.png). Breaks Principle 5 (Calm).
- **"Lamar" sits on a dashed line**: the name is drawn across a dashed boundary/street line, its halo cutting the dash. Place: Lamar station. Zoom 10. Theme: both (v03-dark-hub.png, v04-light-hub.png). Breaks Principle 4 (label ownership/placement).

### v04-light-hub.png — z10, light
Same camera and drawing in light: station names dark grey on pale map, pale-blue bus grid, same chip row and duplicates.

- All v03 findings (chip row, repeated letters, faint/absent city names, crowded Littleton/Arapahoe labels, Lamar on the dashed line) are visible here too (v04-light-hub.png). Breaks Principles 2, 4, 5, 6.
- **Union Station name sits on the rail bundle**: the name is placed just above the chip row over the converging lines, with the chips partly covering the hub itself. Place: Union Station. Zoom 10. Theme: both (v04-light-hub.png, v03-dark-hub.png). Breaks Principle 4 and 5.

### v05-dark-hub.png — z12, dark
Network at scale 12 (drawing 2): 48th Ave/Brighton Blvd, 41st/Fox, 38th/Blake, Union Station, Auraria West Campus, Decatur-Federal, Empower Field at Mile High, 10th/Osage; thick blue bus grid downtown; small grey route-number lists at left and right; bottom chrome.

- **Station name missing: Ball Arena**: Ball Arena (at about the left-centre, between Auraria West and Decatur-Federal) is inside this frame but has no name label at z12, while Auraria West Campus, Empower Field and Decatur-Federal are labelled. Place: Ball Arena / Elitch Gardens. Zoom 12. Theme: both (v05-dark-hub.png, v06-light-hub.png). Breaks Principle 2 (everything can be read; a rider can't name the station without a tap).
- **Bead-like white platform pills on the rail pack**: the white capsule bars at each station (one per stop, several in a string) draw more attention than the lines and read as stitches. Place: E/C/W/A pack south-west of Union Station. Zoom 12. Theme: both (v05-dark-hub.png, v06-light-hub.png). Breaks Principle 5 (Calm) and 6 (no beads).
- **Route numbers tiny, one vertical digit wall, and one clipped at the right edge**: "1, 12…" is cut off by the right screen edge; "19, 38, 52" at left and "6, 15, 15L, 16" at right are ~8 px text; at right-centre a long rotated vertical list ("3L, 6, 83, 116X, CV, EV, PD") runs down a street on the lines. Measured "19, 38, 52" 5.68:1 light / 7.53:1 dark (passes AA), but the size, the rotation and the edge clipping make them hard to use. Place: downtown streets. Zoom 12. Theme: both (v05-dark-hub.png, v06-light-hub.png). Breaks Principle 2 (everything can be read; rubric Useful), 4 and 5.
- **Line letters repeated nearby**: B twice on the same green line, E twice and C twice on the south-west pack (and a line-end chip clipped at the bottom). Place: B line north; E/C pack south-west. Zoom 12. Theme: both (v05-dark-hub.png, v06-light-hub.png). Breaks Principle 5 (nothing repeated nearby).
- **Union Station chip row still untied**: the A B G N C E W row is still there at z12 beside the name, over the hub. Place: Union Station. Zoom 12. Theme: both (v05-dark-hub.png, v06-light-hub.png). Breaks Principle 4 and 5.
- **"48th Ave / Brighton Blvd Nat'l Western Ctr" hugs the top-right corner** right under the chrome and close to the right edge; readable at z12. Place: 48th/Brighton. Zoom 12. Theme: both (v05-dark-hub.png, v06-light-hub.png). Minor Principle 2 (Phone/edge clearance).

### v06-light-hub.png — z12, light
Same camera and drawing in light: white pills with dark outline on the orange/teal/purple pack, blue bus grid strong, route-number lists grey.

- All v05 findings apply (Ball Arena name missing, bead pills, tiny/clipped route numbers, repeated B/E/C letters, untied Union Station chip row) (v06-light-hub.png). Breaks Principles 2, 4, 5, 6.
- **The blue bus grid outranks the rail lines in the centre-right**: downtown bus streets are thick dark-blue lines forming a dense grid heavier than the rail pack's thin outer lines. Place: downtown/LoDo. Zoom 12. Theme: both (v06-light-hub.png, v05-dark-hub.png). Breaks Principle 3 (Hierarchy: rail first, then frequent buses; rubric Hierarchy).

### v07-dark-hub.png — z14, dark
Scale 14 (drawing 3), the same hub camera near Union Station / Auraria: rail pack running south-west and north-east, a large grey pill over the Union Station throat, diagonal blue downtown street grid, rotated tiny route numbers, place words Riverfront / Auraria / Theatre District, no station names, top and bottom chrome.

- **No station names at all at z14**: Union Station, Auraria West and every station in this frame have no name label; only neighbourhood words appear. Place: Union Station / Auraria. Zoom 14. Theme: both (v07-dark-hub.png, v08-light-hub.png). Breaks Principle 2 (everything can be read; Useful) and 4 (Association) — a rider cannot name the station at this zoom.
- **Rotated, stacked route-number lists on the streets**: "15, 19" on 16th St, "1, 20, 23", "0, 15, 15L, 38, 52, 83L" (three stacked lines at 45°), "6, 43", all ~8 px and rotated to the street angle, some reading across each other's streets. Place: downtown streets. Zoom 14. Theme: both (v07-dark-hub.png, v08-light-hub.png). Breaks Principle 4 (Association: which list belongs to which street is hard to tell), 5 (Calm) and 2 (readability).
- **Oversized blank grey platform pill and crossing white pill**: a long dark-grey capsule lies across the rails at Union Station with a white capsule crossing it, forming a large blank X/knot bigger than any station. Place: Union Station throat. Zoom 14. Theme: both (v07-dark-hub.png, v08-light-hub.png). Breaks Principle 6 (Drawn on purpose: no blank bars/knots) and 5.
- **Line letter G repeated twice on the same bundle** (and A/B/G/N bundle letter chips crowd the top-right, with N clipped by the right edge). Place: B/G/A/N bundle north-east of Union Station. Zoom 14. Theme: both (v07-dark-hub.png, v08-light-hub.png). Breaks Principle 5 and 4.
- **A green chip is clipped by the top edge behind the search bar** at top-centre (only its bottom edge shows). Place: top edge, B/G bundle. Zoom 14. Theme: both (v07-dark-hub.png, v08-light-hub.png). Breaks Principle 2 (Phone/keepout).
- **Place words letter-spaced and faint**: Riverfront, Auraria, Theatre District are pale spaced capitals on dark. Place: centre. Zoom 14. Theme: both (v07-dark-hub.png, v08-light-hub.png). Breaks Principle 2 (contrast).
- **Tiny rotated street labels**: 16th St, Wewatta St, 20th St, Elitch Cir, Platte St are ~7 px grey text barely readable at this zoom. Place: downtown streets. Zoom 14. Theme: both (v07-dark-hub.png, v08-light-hub.png). Breaks Principle 2 (readability).

### v08-light-hub.png — z14, light
Same camera and drawing in light: rail pack bright over pale map, same big grey/white pills at centre, same rotated route numbers, no station names.

- All v07 findings apply (no station names, rotated stacked route numbers, big grey/white pills, repeated G, clipped top chip, faint place words, tiny street labels) (v08-light-hub.png). Breaks Principles 2, 4, 5, 6.
- **"16th Street" street label is smaller than the nearby route numbers and crosses a dashed mark**: it breaks into dashed fragments beside the blue 16th St line. Place: 16th Street. Zoom 14. Theme: both (v08-light-hub.png, v07-dark-hub.png). Minor Principle 2/4.

### v09-dark-hub.png — z16, dark
Scale 16 (drawing 4): Union Station bus concourse slab ("BUS CONCOURSE" letterspaced on a large grey bar) dominating the centre, the Union Station name at left with C/E/W chips over the lines, 16th Street blue FreeRide lines, small rotated street and route labels, bottom chrome.

- **Huge blank BUS CONCOURSE slab fills the centre**: a large grey rectangle with letter-spaced grey "BUS CONCOURSE" label (measured 1.45:1 in dark, 1.97:1 light on the slab) occupies the middle of the screen and swallows the rail lines at its right end; a white staple-like platform bar sits at the slab edge. Place: Union Station bus concourse. Zoom 16. Theme: both (v09-dark-hub.png, v10-light-hub.png). Breaks Principle 2 (contrast: label unreadable; Legible gate) and 5 (Calm: an empty slab outranks the lines) and 6.
- **C/E/W chips pile over the lines and each other**: three circles sit side by side over the orange/purple/teal bundle at the left edge, E and W touching and W sitting on the FreeRide line bend, with a white station pill behind them. Place: Union Station west throat. Zoom 16. Theme: both (v09-dark-hub.png, v10-light-hub.png). Breaks Principle 4 (Association) and 5 (Calm).
- **"19, 120X…" route list clipped at the right edge**: the route numbers at the upper-right are cut off by the screen edge. Place: right edge (Chestnut/20th). Zoom 16. Theme: both (v09-dark-hub.png, v10-light-hub.png). Breaks Principle 2 (a word that can't be read).
- **FreeRide repeated twice along the same line**: the label appears as "15, FreeRide" and again as "FreeRide" along the same blue line, plus "15, FreeRide" stacked vertically at left. Place: 16th Street / FreeRide. Zoom 16. Theme: both (v09-dark-hub.png, v10-light-hub.png). Breaks Principle 5 (nothing repeated nearby).
- **Sharp-cornered blue FreeRide loop**: the thick blue line makes a hard right-angle/mitered turn at 15th/16th with a doubled casing, unlike the calmer curves elsewhere. Place: 15th/FreeRide bend. Zoom 16. Theme: both (v09-dark-hub.png, v10-light-hub.png). Breaks Principle 6 (Drawn on purpose: clean branches/corners).
- **A clipped street word at the left edge**: "ny St" (Wynkoop St) shows half off-screen at left. Place: left edge. Zoom 16. Theme: both (v09-dark-hub.png, v10-light-hub.png). Breaks Principle 2.

### v10-light-hub.png — z16, light
Same camera and drawing in light: pale slab with faint "BUS CONCOURSE", same chips, same FreeRide lines.

- All v09 findings apply (blank slab with low-contrast label, C/E/W chip pile, clipped route list at right edge, repeated FreeRide labels, hard right-angle loop, clipped "ny St") (v10-light-hub.png). Breaks Principles 2, 4, 5, 6.
- **Bottom chrome covers a street label**: "Market" is cut by the bottom control bar at bottom-centre (control row sits on the map). Place: bottom edge, Market St. Zoom 16. Theme: both (v10-light-hub.png, v09-dark-hub.png). Breaks Principle 2 (Phone: nothing a rider needs is under buttons).

## Views 11–20 — shared station, terminal, first seeded samples

All at scale 14 (drawing 3): the busiest non-hub station (v11/v12), a line end (v13/v14), and the first three seeded served stations (v15–v20), each in dark and light at the same camera.

### v11-dark-shared.png — z14, dark
Busiest non-hub station camera (39.708681 / -104.993167): Alameda and I-25/Broadway names with C E T chip rows, orange C / purple E / red T rail pack diagonal, vertical blue bus streets (S Broadway, S Cherokee, S Lincoln, S Grant, S Delaware), rotated street and route-number labels, top and bottom chrome.

- **Line letters repeated along the same lines**: E, C and T chips each appear three times within the view (for example E at three points on the purple line, C three times on orange, T three times on red). Place: Alameda–I-25/Broadway corridor. Zoom 14. Theme: both (v11-dark-shared.png, v12-light-shared.png). Breaks Principle 5 (nothing repeated nearby) and 4.
- **Rotated route numbers and street names are tiny and low-contrast**: "52, ART" vertical on S Cherokee St, "0, 0L, 3, PD" rotated 90°, "11" and "Amtrak" rotated, "S Platte River Dr" etc. are 6–8 px grey; in dark many are barely visible; "52, ART" measured about 1.1:1 from capture pixels (region sampling, orientation-dependent). Place: Cherokee/Lincoln/Broadway streets. Zoom 14. Theme: both (v11-dark-shared.png, v12-light-shared.png). Breaks Principle 2 (Legible gate; everything can be read).
- **Rail pack runs behind the top pills**: the C/E lines pass under the Network/Live/Go pill at the top-left. Place: top-left edge. Zoom 14. Theme: both (v11-dark-shared.png, v12-light-shared.png). Breaks Principle 2 (Phone/keepout).
- **Square blue bus jog at I-25/Broadway**: a thick blue bus line makes a right-angle box/jog east of Broadway beside the dashed blue line, reading as a stray loop/zigzag. Place: east of I-25/Broadway. Zoom 14. Theme: both (v11-dark-shared.png, v12-light-shared.png). Breaks Principle 6 (Drawn on purpose: clean branches/line paths straight and calm).

### v12-light-shared.png — z14, light
Same camera in light: same names and chip rows, blue streets strong, rail pack red/orange/purple on pale map.

- All v11 findings apply (repeated E/C/T letters, tiny rotated route/street text, rail pack behind the top pills, square blue bus jog) (v12-light-shared.png). Breaks Principles 2, 4, 5, 6.
- **Station chip rows repeat the line letters directly beside the lines**: at Alameda and I-25/Broadway the C E T row sits below the name while the same three chips sit on the lines within ~40 px, doubling the letter marks. Place: Alameda, I-25/Broadway. Zoom 14. Theme: both (v12-light-shared.png, v11-dark-shared.png). Breaks Principle 5 (nothing repeated nearby).

### v13-dark-terminal.png — z14, dark
Line-end camera (39.923304 / -104.962311): the magenta N line ending at Eastlake / 124th Ave (white dot, name centred above), a blue bus line with a small hook west of the station and "120th Ave 120" along the bottom, two N chips, sparse dark basemap, top/bottom chrome.

- **N letter chip repeated twice on the same line** (once just below the station, once halfway down the view). Place: Eastlake / 124th Ave, N line. Zoom 14. Theme: both (v13-dark-terminal.png, v14-light-terminal.png). Breaks Principle 5 and 4.
- **"120th Ave 120" runs the street name and route number together** in one tiny rotated string; the route number is not separable from the street name. Place: 120th Ave at bottom. Zoom 14. Theme: both (v13-dark-terminal.png, v14-light-terminal.png). Breaks Principle 4 (Association) and 2 (size).
- **Small rectangular hook/kink in the blue bus line west of the station**: the blue line makes a hard squared hook (stub/jog) beside the N line. Place: west of Eastlake station. Zoom 14. Theme: both (v13-dark-terminal.png, v14-light-terminal.png). Breaks Principle 6 (no stubs/jogs).
- **The route-120 bus line and its label nearly vanish in dark**: thin dim blue line and grey "120" on near-black; street labels (Leyden St, York St) are ~6 px rotated grey. Place: terminal view. Zoom 14. Theme: dark (v13-dark-terminal.png; readable in v14-light-terminal.png). Breaks Principle 2 (contrast holds in dark).
- **Lines run under the bottom chrome**: the N line leaves the bottom edge beneath the Key/theme controls and credit. Place: bottom edge. Zoom 14. Theme: both (v13-dark-terminal.png, v14-light-terminal.png). Breaks Principle 2 (Phone).

### v14-light-terminal.png — z14, light
Same camera in light: N line magenta on pale basemap, Eastlake / 124th Ave name, same blue hook and "120th Ave 120", very empty pale blocks.

- All v13 findings apply (repeated N chip, fused "120th Ave 120", bus-line hook, bottom-chrome overlap) (v14-light-terminal.png). Breaks Principles 2, 4, 5, 6.
- **Mostly empty view**: large pale blank blocks around a single line; no place name (no city/neighbourhood label) to orient by, and only tiny rotated street names. Place: Eastlake / 124th Ave. Zoom 14. Theme: both (v14-light-terminal.png, v13-dark-terminal.png). Breaks Principle 6 (Topographicity/balance) mildly.

### v15-dark-sample.png — z14, dark
Seeded station 59 camera (39.741672 / -105.010795): Ball Arena / Elitch Gardens, Auraria West Campus, 10th / Osage names each with a C E W or C E chip row, C/E/W rail pack curving south-west, W line branching left, faint "Auraria" place word, clipped route lists at left/right edges, bottom chrome.

- **Station chip rows and repeated line letters double up**: the C E W chip row appears under Ball Arena and Auraria West, C E under 10th/Osage, and the same W, C, E chips are repeated 3–5 times on the lines themselves within the view. Place: Ball Arena–10th/Osage corridor. Zoom 14. Theme: both (v15-dark-sample.png, v16-light-sample.png). Breaks Principle 5 (nothing repeated nearby).
- **Station name missing: Empower Field at Mile High**: the white station pill between Ball Arena and Auraria West Campus (Empower Field at Mile High, inside this frame) has no name label, while Ball Arena and Auraria West are labelled. Place: Empower Field at Mile High. Zoom 14. Theme: both (v15-dark-sample.png, v16-light-sample.png). Breaks Principle 2 (everything can be read; a rider can't name the station without a tap).
- **Route-number lists clipped at the left and right edges**: ", 20, 23" is cut off at the left edge (leading number missing) and "6, P…" is cut at the right edge. Place: left edge at ~y455 and right edge at ~y276. Zoom 14. Theme: both (v15-dark-sample.png, v16-light-sample.png). Breaks Principle 2 (a word that can't be read) and 4 (Association: which street owns a cut-off list).
- **Place name "La Alma–Lincoln Park" clipped by the right edge** (stacked "La A… / Lin… / P…"), and "Auraria" place word is low-contrast (measured 2.61:1 dark, 2.37:1 light). Place: right edge / centre. Zoom 14. Theme: both (v15-dark-sample.png, v16-light-sample.png). Breaks Principle 2 (Legible gate) and 6 (Topographicity).
- **Tiny boxed "16" route number and dashed blue line**: the "16" in a tiny box beside Auraria West and the faint dashed blue line along the rail are barely legible, especially in dark. Place: Auraria West Campus east side. Zoom 14. Theme: both (v15-dark-sample.png, v16-light-sample.png). Breaks Principle 2.
- **Rotated street labels very small and faint in dark**: "South Platte River", "Auraria Pkwy", "Tremont Pl", "N Huron St" etc. are 6–7 px grey on near-black. Place: whole view. Zoom 14. Theme: dark (v15-dark-sample.png). Breaks Principle 2.

### v16-light-sample.png — z14, light
Same camera in light: Ball Arena / Elitch Gardens, Auraria West Campus, 10th / Osage, orange/purple/teal pack on pale background, same clipped edge labels.

- All v15 findings apply (repeated chips, clipped ", 20, 23" and "6, P…", clipped "La Alma–Lincoln Park", low-contrast "Auraria" 2.37:1, tiny boxed "16") (v16-light-sample.png). Breaks Principles 2, 4, 5, 6.
- **Two white platform pills at Ball Arena sit at odd angles to the pack**, with the station chip row floating over the curve between them. Place: Ball Arena. Zoom 14. Theme: both (v16-light-sample.png, v15-dark-sample.png). Minor Principle 6/4.

### v17-dark-sample.png — z14, dark
Seeded station 126 camera (39.668664 / -104.927074): the red T and purple E lines running diagonally, "Yale" station name with an E T chip row, a white station pill on the lines, "Yale Ave 46" along a blue road, "University Hills" place word cut at the left edge, "PD" rotated tiny at right, E and T letters repeated 3–5 times along the lines, mostly empty dark basemap.

- **Clipped labels at the left edge**: "University Hills" loses its leading U (shows "niversity Hills") and the street label shows "le Ave 46" (Yale Ave cut). Place: left edge, Yale Ave / University Hills. Zoom 14. Theme: both (v17-dark-sample.png, v18-light-sample.png). Breaks Principle 2 (a word that can't be read).
- **Line letters repeated along the lines**: E appears three times and T four to five times within the view on the same two lines. Place: E/T corridor. Zoom 14. Theme: both (v17-dark-sample.png, v18-light-sample.png). Breaks Principle 5.
- **Tiny rotated "PD" and dashed blue line beside the rail**: a thin dashed blue line runs the whole diagonal beside the E/T lines with a 6 px "PD" label; it is low-contrast and its meaning is unclear. Place: right side along rail. Zoom 14. Theme: both (v17-dark-sample.png, v18-light-sample.png). Breaks Principle 2 and 4.
- **Rail lines leave under the bottom chrome** and the top-left corners of the lines are cut under the Network pill. Place: top-left / bottom edge. Zoom 14. Theme: both (v17-dark-sample.png, v18-light-sample.png). Breaks Principle 2 (Phone).
- **Mostly empty view**: large blank areas either side of the two diagonal lines, no street grid weight, Gorgeous sparse. Place: Yale. Zoom 14. Theme: both (v17-dark-sample.png, v18-light-sample.png). Breaks Principle 6 (balance/Coherence) mildly.

### v18-light-sample.png — z14, light
Same camera in light: red/purple diagonal lines on very pale map, Yale name and E T chips, same edge-clipped words.

- All v17 findings apply (clipped "niversity Hills" and "le Ave 46", repeated E/T letters, tiny "PD" and dashed line, lines under chrome, sparse view) (v18-light-sample.png). Breaks Principles 2, 4, 5, 6.
- **"Yale Ave" street text is faint**: measured 2.90:1 light (pale grey on pale map). Place: Yale Ave. Zoom 14. Theme: light (v18-light-sample.png). Breaks Principle 2 (Legible gate).

### v19-dark-sample.png — z14, dark
Seeded station 32 camera (39.657589 / -104.845125): the yellow-green R line ending at Nine Mile with a white dot, R chips twice (one clipped at the left edge), a blue bus line hooking into the station with dashed pieces, rotated "121, 130" on S Peoria St, "133, 13..." clipped at the right edge, top and bottom chrome, half the view empty dark.

- **R chip clipped by the left edge**: the R letter chip halfway down the left edge is cut in half by the screen edge. Place: left edge on the R line. Zoom 14. Theme: both (v19-dark-sample.png, v20-light-sample.png). Breaks Principle 2 (a mark that can't be read) and 4.
- **Route list clipped at the right edge**: "133, 135" runs to the right edge with the last digit cut. Place: right edge at Nine Mile. Zoom 14. Theme: both (v19-dark-sample.png, v20-light-sample.png). Breaks Principle 2.
- **Broken-looking blue hook with dashed gaps at Nine Mile**: the blue bus line makes a small rectangular hook west of the station with dashed pieces and gaps at the corners; it reads as a glitch/stub rather than a clean route end. Place: west of Nine Mile station. Zoom 14. Theme: both (v19-dark-sample.png, v20-light-sample.png). Breaks Principle 6 (no stubs/knots/wobble) and 4.
- **"Nine Mile" name sits on the bus/rail junction**: the station name overlaps the blue line bending away from the station and the white dot sits below the text with no line chips. Place: Nine Mile. Zoom 14. Theme: both (v19-dark-sample.png, v20-light-sample.png). Breaks Principle 4 (Association) mildly.
- **Tiny rotated route and street text**: "121, 130" vertical on S Peoria St, "E Cornell Ave", "S Dahlia St", "S Peoria St" are 6–7 px and dim in dark. Place: upper-left quadrant. Zoom 14. Theme: both (v19-dark-sample.png, v20-light-sample.png). Breaks Principle 2.
- **Lower half is empty** (a dark lake/blank area) next to the busy upper half; no place label to identify where the terminal is. Place: Nine Mile. Zoom 14. Theme: both (v19-dark-sample.png, v20-light-sample.png). Breaks Principle 6 (balance/Topographicity) and 5 (crowded next to empty).

### v20-light-sample.png — z14, light
Same camera in light: yellow-green R line on pale map, Nine Mile name, same blue hook and clipped R/route text, large pale lower half.

- All v19 findings apply (R chip clipped at left edge, "133, 135" clipped at right edge, broken dashed blue hook, Nine Mile name on the junction, tiny rotated text, empty lower half) (v20-light-sample.png). Breaks Principles 2, 4, 5, 6.
- **Dashed blue lines cross at the station** (one to the right along "133…", one to the left hook) and are almost invisible against the pale background. Place: Nine Mile. Zoom 14. Theme: both (v20-light-sample.png, v19-dark-sample.png). Breaks Principle 2 and 5.

## Views 21–30 — seeded samples (1)

All at scale 14 (drawing 3), seeded served stations, dark and light per camera.

### v21-dark-sample.png — z14, dark
Seeded station 129 camera (39.685239 / -104.964701): Univ of Denver station name with an E T chip row, purple E / red T pack diagonal, a white station pill, a dashed blue line parallel with a tiny "PD", the route-11 blue line making a big square step at the top, street labels (S Franklin St, S High St, E Asbury Ave, Evans Ave, S University Blvd 24, E Buchtel Blvd), two E and two T line letters, top and bottom chrome.

- **Line letters repeated along the lines**: E three times and T twice across the view, two of them close together near the station. Place: Univ of Denver corridor. Zoom 14. Theme: both (v21-dark-sample.png, v22-light-sample.png). Breaks Principle 5.
- **Route-11 blue line makes a large square step** across the top-left quarter (right along one street, 90° up, right again) with the tiny "11" dropped at the corner. Place: top-left, route 11. Zoom 14. Theme: both (v21-dark-sample.png, v22-light-sample.png). Breaks Principle 6 (line paths straight and calm, no jogs) and 4 (the number sits in the corner of the step, not clearly on one street).
- **Tiny rotated "PD" and dashed blue line**: "PD" is 6 px grey and the dashed line is faint, especially in dark. Place: along the E/T pack. Zoom 14. Theme: both (v21-dark-sample.png, v22-light-sample.png). Breaks Principle 2.
- **Tiny low-contrast street labels**: S Franklin St, S High St, E Asbury Ave, S University Blvd 24 etc. are 6 px grey and very dim in dark. Place: whole view. Zoom 14. Theme: both (v21-dark-sample.png, v22-light-sample.png). Breaks Principle 2.
- **Lines run under the top pills and bottom chrome**: the E/T pack enters under the Network/Live/Go pills at left and the route 11 line is cut at the top edge. Place: edges. Zoom 14. Theme: both (v21-dark-sample.png, v22-light-sample.png). Breaks Principle 2 (Phone).

### v22-light-sample.png — z14, light
Same camera in light: Univ of Denver name and E T chips, pale-blue route 11 step, same edge-to-edge blue lines.

- All v21 findings apply (repeated E/T letters, square route-11 step, tiny "PD"/dashed line, tiny street labels, lines under chrome) (v22-light-sample.png). Breaks Principles 2, 4, 5, 6.
- **Two blue lines form a large empty rectangle** (E Asbury to Evans, S University Blvd to right) with no route numbers on two sides, leaving the station name islanded among bare boxes. Place: centre-right. Zoom 14. Theme: both (v22-light-sample.png, v21-dark-sample.png). Breaks Principle 6 (balance) mildly.

### v23-dark-sample.png — z14, dark
Seeded station 34 camera (39.798988 / -105.080247): Olde Town Arvada station on the gold G line (white dot, name above-left), G chips twice (one at the left edge), blue bus routes forming boxes south of the station with a rotated stack "28, 52, 72, 76, 100", street labels, top and bottom chrome.

- **Rotated stacked route-number list is a wall of small digits**: "28, 52, 72, 76, 100" is set on three diagonal lines at ~45° beside a bus line at 6–7 px, hard to tell which line owns it. Place: south-east of Olde Town Arvada. Zoom 14. Theme: both (v23-dark-sample.png, v24-light-sample.png). Breaks Principle 4 (Association), 5 (Calm) and 2 (readability).
- **G chip clipped/touching the left edge** (half the amber chip sits on the screen border) and **street name clipped**: "ndview Ave" (Grandview Ave) loses its start, and a vertical street label at the left edge is cut. Place: left edge. Zoom 14. Theme: both (v23-dark-sample.png, v24-light-sample.png). Breaks Principle 2.
- **Boxy bus loop around the station** with sharp 90° corners and a small stub on the south-west corner reads as a rectangle rather than a clean route. Place: south of station. Zoom 14. Theme: both (v23-dark-sample.png, v24-light-sample.png). Breaks Principle 6.
- **Blue bus lines very faint in dark**: the G line is strong but the bus network is barely visible thin blue threads on black. Place: whole view. Zoom 14. Theme: dark (v23-dark-sample.png). Breaks Principle 2 (contrast in dark).
- **Station name has no line letter chip directly tied to it** apart from two G chips far away on the line; "Olde Town Arvada" is clear, but the G chip at the right and left are 140–185 px from the station dot. Place: Olde Town Arvada. Zoom 14. Theme: both (v23-dark-sample.png, v24-light-sample.png). Minor Principle 4.

### v24-light-sample.png — z14, light
Same camera in light: gold G line strong on pale map, Olde Town Arvada name, same diagonal number stack and clipped left-edge labels.

- All v23 findings apply (stacked rotated route numbers, clipped left edge chip/street names, boxy bus loop, distant G chips) (v24-light-sample.png). Breaks Principles 2, 4, 5, 6.
- **"Olde Town Arvada" name has no chip row** while other z14 samples show one (Univ of Denver, Belleview, Yale); the station where only G stops has no line letters under the name. Place: Olde Town Arvada. Zoom 14. Theme: both (v24-light-sample.png, v23-dark-sample.png). Minor Principle 4 / Across zooms.

### v25-dark-sample.png — z14, dark
Seeded station 125 camera (39.62771 / -104.904511): Belleview station on the red T / purple E / yellow-green R bundle, with station chip row E R T below the name, R line looping east with four R chips (the last partly behind the theme button), large blue bus loops with a sharp box below the station, tiny "73" and rotated "AT PD", street labels, top and bottom chrome.

- **The T line chip covers the station name "Belleview"**: the red T chip sits directly on the word (over "ew"), so the name reads "Belle…e" and can't be read cleanly. Place: Belleview station. Zoom 14. Theme: both (v25-dark-sample.png, v26-light-sample.png). Breaks Principle 4 (label ownership) and 2 (Legible gate).
- **The station chip row sits on top of the R line**: the E R T row below the name overlaps the yellow R line passing beside the station. Place: Belleview station. Zoom 14. Theme: both (v25-dark-sample.png, v26-light-sample.png). Breaks Principle 4 and 5.
- **R letter repeated four times in one view** (including one chip partly hidden behind the theme button at the bottom-right). Place: Belleview loops. Zoom 14. Theme: both (v25-dark-sample.png, v26-light-sample.png). Breaks Principle 5 (nothing repeated nearby).
- **Big rectangular blue bus loop below the station** with straight 90° corners forms a large empty box around several blocks. Place: south-west of Belleview. Zoom 14. Theme: both (v25-dark-sample.png, v26-light-sample.png). Breaks Principle 6 (balance, line paths calm).
- **"AT PD" and "73" are tiny rotated fragments**: "AT PD" vertical at 6 px beside the rail, "73" dropped on a street; unreadable in dark. Place: Belleview. Zoom 14. Theme: both (v25-dark-sample.png, v26-light-sample.png). Breaks Principle 2 and 4.
- **Tiny street labels** (S Quebec St, Quincy Ave, E Union Ave, S Monaco St, S Ulster St) nearly invisible in dark. Place: whole view. Zoom 14. Theme: both (v25-dark-sample.png, v26-light-sample.png). Breaks Principle 2.

### v26-light-sample.png — z14, light
Same camera in light: Belleview name with the T chip on it, bright yellow R loop, same boxy blue loop and stacked E R T row on the line.

- All v25 findings apply (T chip covers Belleview, chip row on R line, four R chips with the last behind the theme button, boxy bus loop, tiny "AT PD"/"73", tiny street labels) (v26-light-sample.png). Breaks Principles 2, 4, 5, 6.
- **Station name is centred left of the lines while the white platform pill sits 30 px up-right**, with the name partly hidden behind the chip; the dot is not visible under the T chip. Place: Belleview. Zoom 14. Theme: both (v26-light-sample.png, v25-dark-sample.png). Breaks Principle 2/4.

### v27-dark-sample.png — z14, dark
Seeded station 233 camera (39.673385 / -104.826907): the yellow-green R line running north–south with four R chips, Iliff station dot and name, a blue bus line beside it, place word "Chad…" cut at the right edge, street labels (E Jewell Ave, E Evans Ave, S Monaco Way), mostly empty dark blocks.

- **Place name cut at the right edge**: only "Chad…" shows, the rest is off-screen. Place: right edge at Iliff. Zoom 14. Theme: both (v27-dark-sample.png, v28-light-sample.png). Breaks Principle 2.
- **R letter repeated four times on the same line** (including two within 200 px). Place: R line through Iliff. Zoom 14. Theme: both (v27-dark-sample.png, v28-light-sample.png). Breaks Principle 5.
- **Station dot touches the station name**: the white dot sits at the I of "Iliff", so the name starts on the mark. Place: Iliff station. Zoom 14. Theme: both (v27-dark-sample.png, v28-light-sample.png). Breaks Principle 4 (Association).
- **Tiny low-contrast street labels** (E Jewell Ave, E Evans Ave, S Monaco Way, S Hudson St, S Xenia St) at 6–7 px grey, dim in dark. Place: whole view. Zoom 14. Theme: both (v27-dark-sample.png, v28-light-sample.png). Breaks Principle 2.
- **Mostly empty view** with the line only slightly curving and no place name in view (cut off). Place: Iliff. Zoom 14. Theme: both (v27-dark-sample.png, v28-light-sample.png). Breaks Principle 6 (Topographicity/balance) mildly.

### v28-light-sample.png — z14, light
Same camera in light: bright yellow-green R line, Iliff name beside dot, clipped "Chad…" at right edge, pale empty blocks.

- All v27 findings apply (clipped "Chad…", four R chips, dot touching "Iliff", tiny street labels, sparse view) (v28-light-sample.png). Breaks Principles 2, 4, 5, 6.
- **The R line leaves the bottom-left under the bottom chrome**, and a thin blue line runs the entire right edge with no label. Place: edges. Zoom 14. Theme: both (v28-light-sample.png, v27-dark-sample.png). Breaks Principle 2.

### v29-dark-sample.png — z14, dark
Seeded station 182 camera (39.71993 / -105.12896): the teal W line looping around Federal Ctr station (dot + name), W chips four times including two flanking the station dot, large blue bus rectangle framing the lower half, a dull maroon Federal Center block in the middle, dashed blue boundary lines crossing, place words West Colfax / Villa Park, street labels, top and bottom chrome.

- **W letter repeats three times on the W loop in one view**, and one W chip sits ~15 px from the Federal Ctr station dot on the loop. Place: Federal Ctr / W loop. Zoom 14. Theme: both (v29-dark-sample.png, v30-light-sample.png). Breaks Principle 5.
- **Place words very faint**: "West Colfax" and "Villa Park" letter-spaced grey on dark (measured ~2.5–2.65:1) and on pale in light (~2.2:1). Place: centre. Zoom 14. Theme: both (v29-dark-sample.png, v30-light-sample.png). Breaks Principle 2 (Legible gate).
- **Large empty blue bus rectangle frames the middle/lower half** (straight 90° corners) and the maroon Federal Center block sits blank with no label inside. Place: centre/south. Zoom 14. Theme: both (v29-dark-sample.png, v30-light-sample.png). Breaks Principle 6 (balance) and 5 (crowded next to empty).
- **Dashed blue boundary lines cross the W loop** in a big X at the top half with no explanation, passing straight through the rail line. Place: upper half. Zoom 14. Theme: both (v29-dark-sample.png, v30-light-sample.png). Breaks Principle 5 (Calm) mildly.
- **Tiny rotated street labels and the "9" / "16" route numbers** are 6 px and dim, "16" pushed right of "W Colfax Ave" at the street edge. Place: whole view. Zoom 14. Theme: dark (v29-dark-sample.png; faint in v30 too). Breaks Principle 2.

### v30-light-sample.png — z14, light
Same camera in light: teal W loop around Federal Ctr, two W chips at the dot, pale blue bus rectangle, tan Federal Center block, faint place words.

- All v29 findings apply (three W chips on the loop, faint West Colfax/Villa Park, empty bus rectangle/blank Federal Center block, crossing dashed lines, tiny route numbers) (v30-light-sample.png). Breaks Principles 2, 5, 6.

## Views 31–40 — seeded samples (2)

All at scale 14 (drawing 3), seeded served stations, dark and light per camera.

### v31-dark-sample.png — z14, dark
Seeded station 177 camera (39.73472 / -105.039901): the teal W line running straight across through Perry (dot + name), W chips at left and right, "W Colfax Ave 16", "West Colfax" and "Villa Park" place words, a blue line with a narrow U-shaped loop under route "9", a clipped route list "CV, EV" at bottom-left, dashed blue boundary lines top and bottom, street labels, top and bottom chrome.

- **Faint letter-spaced place words**: "West Colfax" and "Villa Park" measured 2.65:1 and 2.53:1 in dark (2.25:1 and 2.20:1 in light). Place: centre. Zoom 14. Theme: both (v31-dark-sample.png, v32-light-sample.png). Breaks Principle 2 (Legible gate; contrast light and dark).
- **Route list "CV, EV" clipped by the left edge** at the bottom-left (only the tail shows). Place: bottom-left edge. Zoom 14. Theme: both (v31-dark-sample.png, v32-light-sample.png). Breaks Principle 2.
- **Clipped street words at the sides**: "W 20…" at the right edge top and "…h Ave" at the left edge. Place: edges. Zoom 14. Theme: both (v31-dark-sample.png, v32-light-sample.png). Breaks Principle 2.
- **Narrow U-shaped blue loop hanging from the 10th Ave line** with the tiny "9" dropped beside it; reads as a stub/hook. Place: left-centre under W 10th Ave. Zoom 14. Theme: both (v31-dark-sample.png, v32-light-sample.png). Breaks Principle 6 (no stubs/knots) and 4.
- **Blue street/bus lines nearly invisible in dark**: the thin blue lines and street labels almost vanish on near-black, leaving only the W line and text. Place: whole view. Zoom 14. Theme: dark (v31-dark-sample.png). Breaks Principle 2.
- **Empty view with no place-name weight**: the pale/dark blocks around the single horizontal W line carry no district frame beyond the two faint words. Place: Perry / Villa Park. Zoom 14. Theme: both (v31-dark-sample.png, v32-light-sample.png). Breaks Principle 6 (Coherence/balance) mildly.

### v32-light-sample.png — z14, light
Same camera in light: teal W line and Perry name on pale grid, same faint place words, same U-loop and clipped edge words.

- All v31 findings apply (faint West Colfax/Villa Park, clipped "CV, EV", clipped edge street words, U-shaped 9 loop, empty view) (v32-light-sample.png). Breaks Principles 2, 4, 6.
- **W chips sit far from the station dot (~84 px right, ~150 px left) and the name sits below the dot with no chip row**, matching other z14 samples (Univ of Denver has one); the station's nearest line mark is the far W chip. Place: Perry. Zoom 14. Theme: both (v32-light-sample.png, v31-dark-sample.png). Minor Principle 4 / Across zooms.

### v33-dark-sample.png — z14, dark
Seeded station 180 camera (39.736539 / -105.099480): the teal W line horizontal through Garrison (dot + name below, one W chip to the left), "W Colfax Ave 16" horizontal, "Garrison St" rotated tiny, dashed blue lines top and bottom, "d Ave" clipped at left edge, "W 20…" clipped at right top, almost all else dark empty blocks.

- **Clipped street words at both edges**: "…h Ave" at the left edge and "W 20…" at the right edge. Place: left/right edges. Zoom 14. Theme: both (v33-dark-sample.png, v34-light-sample.png). Breaks Principle 2.
- **View almost entirely blank and unlabelled**: besides "Garrison" and "W Colfax Ave 16" there are no place or street labels of weight; in dark the basemap grid is near-black. Place: Garrison. Zoom 14. Theme: both (v33-dark-sample.png, v34-light-sample.png). Breaks Principle 6 (Topographicity/Coherence) and 2 (dark).
- **Tiny low-contrast "Garrison St" rotated** label and "16" route number packed at the end of "W Colfax Ave". Place: centre. Zoom 14. Theme: both (v33-dark-sample.png, v34-light-sample.png). Breaks Principle 2.
- **W chip is 46 px left of the station dot**, not adjacent; the station name sits below the dot. Place: Garrison. Zoom 14. Theme: both (v33-dark-sample.png, v34-light-sample.png). Minor Principle 4.

### v34-light-sample.png — z14, light
Same camera in light: teal W line on pale grid, Garrison name, same edge-clipped words, "W Colfax Ave 16".

- All v33 findings apply (clipped "…h Ave"/"W 20…", nearly blank unlabelled view, tiny "Garrison St"/16, detached W chip) (v34-light-sample.png). Breaks Principles 2, 4, 6.
- **No place names at all**: no city/neighbourhood word (Denver/Lakewood boundary is not labelled) so the rider cannot tell which municipality the station is in. Place: Garrison. Zoom 14. Theme: both (v34-light-sample.png, v33-dark-sample.png). Breaks Principle 6 (Topographicity).

### v35-dark-sample.png — z14, dark
Seeded station 184 camera (39.726729 / -105.201847): the teal W line ending at Jefferson CO Government-Golden (white dot, two-line name to the left, W chip 65 px right), street labels along the curving roads (Jefferson County Pkwy twice, Johnson Rd, W 10th Ave, W 6th Ave, W Colfax Ave twice, Heritage Rd, Rooney Rd), faint blue lines right, blank pale/dark blocks, top and bottom chrome.

- **"Illinois St" vertical label sits right against the right edge** (only a few pixels from the screen border, 6 px grey). Place: right edge. Zoom 14. Theme: both (v35-dark-sample.png, v36-light-sample.png). Breaks Principle 2.
- **Station name far left of the dot with no line chip attached**: "Jefferson CO / Government-Golden" sits ~10 px left of the dot while its W chip is 65 px to the right after the line bends. Place: Jefferson CO Government-Golden. Zoom 14. Theme: both (v35-dark-sample.png, v36-light-sample.png). Minor Principle 4.
- **Very faint blue bus route lines and tiny labels in dark**: the blue lines at right and the 6 px rotated road labels almost disappear. Place: whole view. Zoom 14. Theme: dark (v35-dark-sample.png). Breaks Principle 2.
- **Station name has no visible "terminal" sign**: the end of the W line is just a small white dot with no end marker, while the name is set off to the left. Place: W line west end. Zoom 14. Theme: both (v35-dark-sample.png, v36-light-sample.png). Minor Principle 4 / 6.
- **Sparse blank view with no place name ("Golden" appears only inside the station name)** and the lower-left half empty. Place: west Golden. Zoom 14. Theme: both (v35-dark-sample.png, v36-light-sample.png). Breaks Principle 6 (balance/Topographicity) mildly.

### v36-light-sample.png — z14, light
Same camera in light: teal W line to the terminal dot, name left, W chip right, road labels, pale findings.

- All v35 findings apply ("Illinois St" against the right edge, name far left of the W chip, faint blue lines, no terminal marker, sparse view) (v36-light-sample.png). Breaks Principles 2, 4, 6.
- **Street grid very pale**: the local street network at lower-left is nearly white on white; orienting by side streets is hard despite the road labels. Place: lower half. Zoom 14. Theme: light (v36-light-sample.png). Breaks Principle 6 (Topographicity).

### v37-dark-sample.png — z14, dark
Seeded station 121 camera (39.545363 / -104.869547): the red T / purple E / yellow-green R pack vertical through Lincoln (name + E R T chip row to the left of the white platform pill), Sky Ridge name and E R chips squeezed at the bottom between the controls, R chips five times and E chips three times, a top R chip clipped by the top edge/search bar, a thin blue bus line looping at left, dashed blue boundary arc at top right, street labels (Park Meadows Dr, Jamaica St, W Quincy Ave etc.), top and bottom chrome.

- **Sky Ridge label differs between themes**: "Sky Ridge" with its E R chip row is visible at the bottom of v37-dark-sample.png (squeezed between the locate and Key buttons) but is completely absent from v38-light-sample.png at the same camera. Place: Sky Ridge station at bottom edge. Zoom 14. Theme: present dark, missing light (v37-dark-sample.png vs v38-light-sample.png). Breaks Principle 2 (nothing should appear in one theme only; Legible gate) and 4.
- **Sky Ridge name and chips crowd the bottom controls**: the name and its E R chips sit in the ~55 px gap between the zoom/locate pill and the Key button, with the station dot below the screen edge. Place: bottom edge. Zoom 14. Theme: dark (v37-dark-sample.png; absent in v38-light-sample.png). Breaks Principle 2 (Phone: nothing a rider needs is under the buttons).
- **R letter repeated five times and E three times in one view**; E and R chips sit right on the lines. Place: Lincoln / Sky Ridge corridor. Zoom 14. Theme: both (v37-dark-sample.png, v38-light-sample.png). Breaks Principle 5.
- **Top R chip clipped by the top edge and search bar** at the top-centre. Place: top edge on R line. Zoom 14. Theme: both (v37-dark-sample.png, v38-light-sample.png). Breaks Principle 2.
- **Station name detached from the white platform pill**: "Lincoln" and its E R T chip row are placed left of the lines about 35 px from the pill on the lines. Place: Lincoln. Zoom 14. Theme: both (v37-dark-sample.png, v38-light-sample.png). Breaks Principle 4.
- **Blue bus line loop and "AT" label**: the thin blue line at left makes a wide triangular bow with the two-letter "AT" rotated 6 px labels repeated at top and bottom; unclear and dim. Place: left side. Zoom 14. Theme: both (v37-dark-sample.png, v38-light-sample.png). Breaks Principle 2 and 4.
- **Tiny rotated street labels** ("Park Meadows Dr", "Jamaica St", W Quincy Ave) are 6 px and faint in dark. Place: whole view. Zoom 14. Theme: both (v37-dark-sample.png, v38-light-sample.png). Breaks Principle 2.
- **Rail lines run under the bottom chrome** (below the credit line) and the dashed blue arc at top-right passes behind the Go pill. Place: edges. Zoom 14. Theme: both (v37-dark-sample.png, v38-light-sample.png). Breaks Principle 2 (Phone).

### v38-light-sample.png — z14, light
Same camera in light: red/purple/lime pack on pale map, Lincoln name and E R T chips left of the lines, five R chips, no Sky Ridge label at the bottom, top R chip clipped.

- All v37 findings apply except Sky Ridge visibility (repeated R/E letters, top R chip clipped, Lincoln name detached from pill, blue bus bow with tiny "AT", tiny street labels, lines under bottom chrome) (v38-light-sample.png). Breaks Principles 2, 4, 5.
- **Sky Ridge name and its E R chips are missing in light** at the same camera where v37-dark-sample.png shows them at the bottom (see first v37 finding). Place: bottom edge. Zoom 14. Theme: light (v38-light-sample.png). Breaks Principle 2 (consistent across themes) and 4.
- **The "E Lincoln Ave" label** at right is ~6 px grey on pale (barely legible). Place: right side. Zoom 14. Theme: light (v38-light-sample.png). Breaks Principle 2.

### v39-dark-sample.png — z14, dark
Seeded station 237 camera (39.806814 / -104.784012): the sky-blue A line vertical through 61st / Pena (dot + name right), A chips twice on the line, two thin blue bus lines at left with vertical "AT" labels twice, street labels N Picadilly Way / E 60th Ave / E 56th Ave tiny, mostly empty dark blocks, dashed blue arc at bottom-right, top and bottom chrome.

- **Two thin blue bus lines run behind the Network/Live/Go pill** at the top and carry only tiny rotated "AT" labels repeated twice (6 px grey, barely readable, especially dark). Place: left-centre. Zoom 14. Theme: both (v39-dark-sample.png, v40-light-sample.png). Breaks Principle 2 and 4 (the "AT" label meaning/side is unclear).
- **A line runs under the top search bar and behind the locate button at the bottom**: the sky-blue A line disappears behind chrome at both ends. Place: top and bottom centre. Zoom 14. Theme: both (v39-dark-sample.png, v40-light-sample.png). Breaks Principle 2 (Phone).
- **Tiny rotated/6 px street labels** (N Picadilly Way, E 60th Ave, E 56th Ave) dim in dark. Place: right half. Zoom 14. Theme: both (v39-dark-sample.png, v40-light-sample.png). Breaks Principle 2.
- **View two-thirds empty** with no place name (no Denver/Aurora/Airport label) and the A line flanked by two bare blue lines; the station's setting (airport area) is not conveyed. Place: 61st / Pena. Zoom 14. Theme: both (v39-dark-sample.png, v40-light-sample.png). Breaks Principle 6 (Topographicity/Coherence).

### v40-light-sample.png — z14, light
Same camera in light: sky-blue A line through 61st / Pena on very pale empty blocks, same tiny labels, two blue lines at left, dashed arc at bottom-right.

- All v39 findings apply (two blue lines behind the pill with tiny "AT", A line behind search bar/locate button, tiny street labels, empty view) (v40-light-sample.png). Breaks Principles 2, 4, 6.
- **"61st / Pena" name and dot** are clear and legible, but the A chips repeat twice on the line within the view (minor Calm). Place: 61st / Pena. Zoom 14. Theme: both (v40-light-sample.png, v39-dark-sample.png). Breaks Principle 5 mildly.

## Gates

| Gate | Result | Why |
|---|---|---|
| Accurate | **Pass, on captured evidence only** | No capture shows a false fact: line colours, letters and station names that are drawn agree with each other in these views (no ghosts/doubles: names are single and settled, as #944/#935/#932/#938 intend). No data cross-check or measured accuracy check was run in this job; every statement below is from pixels in `views/`. |
| Legible | **Fail** | Measured from capture pixels (darkest/lightest glyph pixel against dominant local background, WCAG relative luminance): place words **2.20–2.82:1** (LAKEWOOD 2.45 light / 2.82 dark; West Colfax 2.25/2.65; Villa Park 2.20/2.53; Auraria 2.37/2.61; THORNTON/WHEAT RIDGE faint), "BUS CONCOURSE" 1.97 light / 1.45 dark, "Yale Ave" 2.90 light — all under 4.5:1. In addition many words are clipped or unreadable in a capture (PARKER, "…h Ave", "W 20…", ", 20, 23", "6, P…", "niversity Hills", "le Ave 46", "133, 135", "CV, EV", "Chad…", "La Alma–Lincoln Park", "120th Ave 120", "AT"). Bus route numbers themselves now **pass** (e.g. "19, 38, 52" 5.68:1 light / 7.53:1 dark; "6, 15, 15L, 16" 7.94:1 dark), so the 2026-12-18 bus-number contrast failure is fixed; the gate still fails on place words, the concourse label, and unreadable clipped words. |
| Smooth | **Unmeasured** | No recording, no interaction check and no server or capture were run in this job. All 40 captures are settled (`timedOut: false`); nothing here is mid-motion evidence. |

## Rubric scores

Scored from the 40 phone captures only; worst view counts.

| Row | Score | Reason |
|---|---:|---|
| Useful | 2 | Names and route numbers are now single and settled (no ghost-doubled labels as in the previous card), and route numbers at z12 are legible without a tap. Gaps: no station name is drawn at the hub at z14 (v07/v08), Ball Arena is unlabelled at z12 (v05/v06), Empower Field is unlabelled at z14 (v15/v16), Sky Ridge exists only in dark (v37 vs v38), and no DENVER/AURORA city names at the widest zooms. |
| Hierarchy | 2 | Squinting, rail leads in most views (strong coloured packs, quiet basemap in pins). Exceptions: the thick dark-blue bus grid is heavier than the rail pack in the centre of v05/v06 at z12, and the huge grey BUS CONCOURSE slab plus oversized blank platform pills outrank the rails at z14/z16 (v07–v10). |
| Association | 1 | Labels collide or detach: the red T chip covers "Belleview" (v25/v26), the Union Station A B G N C E W row is untied to lines at z10–z16 and mixes circles/squares/sizes (v03–v08, v09/v10), station chip rows sit under names while the same chips sit on the lines, clipped route lists belong to no street (", 20, 23", "6, P…", "CV, EV", "133, 135"), "120th Ave 120" and "AT" are ambiguous. |
| Calm | 1 | Letters repeated nearby on one line (E/C/T 3× at v11/v12; E 3× at v21/v22; R 4× at v25/v26 and R 5× at v37/v38; W 3× at v29/v30; N/B/G/E/T/A duplicated at v03/v04 and v05/v06), chip rows doubling on-line chips, diagonal stacks of 6–8 px route numbers, huge blank slab next to dense packs, and empty half-views next to clusters (v19/v20, v33–v40). |
| Across zooms | 1 | Station naming jumps: Union Station is labelled at z10 and z12, not at z14 (v07/v08), and only a single "Union Station" label at z16; station names vanish across the whole z14 hub; city names show only at z8.75/z10 (and faintly) and not at z12/z14; Sky Ridge appears in v37 dark but not v38 light at the same camera; line-letter repetition pattern changes at every step. |
| Phone | 2 | The chrome leaves a usable map window, and nothing needed is permanently behind a card; but Sky Ridge's name and chips are squeezed between the bottom locate and Key buttons and the station dot is off-screen (v37), "Market" is cut by the bottom controls (v10), and lines/chips are cut or covered at top and bottom edges in v13/v14, v25/v26, v37/v38, v39/v40. |
| Drawn on purpose | 1 | Rail packs are even, parallel and calm with clean branches and flush ends, but the worst views show: a huge blank grey slab and crossed blank white/grey pills (v07–v10), beads of white station dots/pills (v01/v02, v05/v06), a squared blue hook at Eastlake (v13/v14), a broken dashed blue hook at Nine Mile (v19/v20), a square route-11 step (v21/v22), a U-shaped blue loop stub at Perry (v31/v32), and a hard mitred FreeRide bend (v09/v10). |
| Coherence | 2 | The overall shape reads: a radial rail network over a bus grid with one downtown hub, legible at z8.75–z12. Weaknesses: the hub at z14/z16 is obscured by slab/pills, and several z14 sample views are a single line with no place frame. |
| Topographicity | 2 | Streets, rivers, highways and curves are faithful enough to orient by in light, and neighbourhood words appear at z14. Drag on the score: no DENVER or AURORA at z8.75–z10 (only faint LAKEWOOD and clipped PARKER), place words at 2.2–2.8:1, dark basemap barely visible in sample views, and clipped edge street words. |
| Gorgeous | 1 | The dark rail palette is handsome and the packs are clean, but judged by the worst view (Belleview with the T chip on the station name, the blank BUS CONCOURSE slab at z16, clipped words at screen edges in most views, diagonal stacks of tiny digits, empty v33/v34/v39/v40) it still looks careless; it would not hold up beside the Denver poster yet. |

**Total: 15 / 30.** Verdict: **fails the test** — the Legible gate fails, Smooth is unmeasured, and Association, Calm, Across zooms, Drawn on purpose and Gorgeous are below 2. Next work (lowest rows first): Association, Calm, Across zooms, Drawn on purpose, Gorgeous, then the Legible gate (place-word contrast and clipped text).

## Top problems, ranked (merged across views)

1. **Words and labels clipped by the screen edges.** Files: v01/v02 (PARKER cut, clipped "ER"), v15/v16 (", 20, 23" and "6, P…", "La Alma–Lincoln Park" stacked and cut), v17/v18 ("niversity Hills", "le Ave 46"), v19/v20 ("133, 135", left R chip cut in half), v23/v24 ("ndview Ave", left G chip, vertical word), v27/v28 ("Chad…"), v31/v32 ("CV, EV", "W 20…", "…h Ave"), v33/v34 ("W 20…", "…h Ave"), v05/v06 ("1, 12…" at right edge), v09/v10 ("19, 120X…" at right edge). Place: screen edges throughout. Zoom: 8.75, 12, 14, 16. Theme: both. Breaks Principle 2 (readability; Legible gate) and 4 (a cut-off list can't be tied to its street).
2. **Station names missing, covered, or theme-inconsistent.** Files: v07/v08 (no station name at all at the z14 hub — Union Station, Auraria West, Empower Field, Ball Arena all unlabeled in frame), v05/v06 (Ball Arena unlabeled at z12 while Auraria West/Empower/48th are labeled), v15/v16 (Empower Field unlabeled at z14 while Ball Arena/Auraria West are labeled), v25/v26 (the red T chip covers "Belleview"), v37 vs v38 (Sky Ridge name/chips present in dark, absent in light), v19/v20 ("Nine Mile" name on the junction). Zoom: 12, 14, 16. Theme: both / light-vs-dark mismatch. Breaks Principle 2 (readability, Useful) and 4 (Association); rubric Useful/Across zooms.
3. **Place words and the concourse label fail contrast (Legible gate).** Files: v01/v02 (LAKEWOOD 2.45 light / 2.82 dark), v03/v04 (LAKEWOOD 1.76 dark; THORNTON/WHEAT RIDGE faint), v09/v10 (BUS CONCOURSE 1.97 light / 1.45 dark), v15/v16 (Auraria 2.37/2.61), v29/v30 and v31/v32 (West Colfax 2.25–2.65, Villa Park 2.20–2.53), v18 (Yale Ave 2.90). Zoom: 8.75–16. Theme: both. Breaks Principle 2 (contrast in light and dark) and rubric Legible gate/Topographicity.
4. **City names missing at the widest zooms.** Files: v01/v02 (z8.75: no DENVER or AURORA; only faint LAKEWOOD and clipped PARKER; clipped "ER" at left), v03/v04 (z10: only faint THORNTON/WHEAT RIDGE/LAKEWOOD, no DENVER/AURORA). Zoom: 8.75, 10. Theme: both. Breaks Principle 6 (a sense of place; Topographicity) and 2 (readability).
5. **Union Station's untied seven-chip row at z10–z12 and the C/E/W pile at z16.** Files: v03/v04 (A B G N C E W row, mixed shapes/sizes, over the hub), v05/v06 (row still present), v09/v10 (C, E, W circles piled over the orange/purple/teal pack with a white pill behind, W on the FreeRide bend). Zoom: 10, 12, 16. Theme: both. Breaks Principle 4 (Association) and 5 (Calm).
6. **Line letters repeated on the same lines within one view.** Files: v03/v04 (N, B, G, E, T, A twice), v05/v06 (B, E, C twice), v11/v12 (E, C, T three times), v13/v14 (N twice), v15/v16 (W, C, E 3–5 times), v17/v18 (E 3×, T 4–5×), v21/v22 (E 3×, T 2×), v23/v24 (G twice far from station), v25/v26 (R 4×), v27/v28 (R 4×), v29/v30 (W 3×), v37/v38 (R 5×, E 3×). Zoom: 10–14. Theme: both. Breaks Principle 5 (nothing repeated nearby) and 4.
7. **Route-number lists are tiny, rotated and stacked at z14–z16 downtown.** Files: v07/v08 ("15, 19" on 16th St; "1, 20, 23"; "0, 15, 15L, 38, 52, 83L" stacked three lines at 45°; "6, 43"), v09/v10 ("15, FreeRide" and "FreeRide" repeated; clipped "19, 120X…"), v23/v24 ("28, 52, 72, 76, 100" diagonal stack), v25/v26 ("AT PD", "73"). Also z12: the vertical wall "3L, 6, 83, 116X, CV, EV, PD" and clipped "1, 12…" in v05/v06, and "52, ART"/"0, 0L, 3, PD" in v11/v12. Zoom: 12–16. Theme: both. Breaks Principle 2 (readability), 4 (Association) and 5 (Calm). Note crowding is worst at the z14 hub (v07/v08) and the z14 samples, less at z12.
8. **Huge blank BUS CONCOURSE slab and oversized blank platform pills at the hub.** Files: v09/v10 (large grey "BUS CONCOURSE" rectangle covering the centre, rail lines ending at its edge, white staple bar), v07/v08 (long dark-grey capsule crossed by a white capsule at the Union Station throat), v05/v06 (string of white station pills as beads). Zoom: 12, 14, 16. Theme: both. Breaks Principle 6 (Drawn on purpose: no blank bars/knots) and 5 (Calm, hierarchy).
9. **Tiny 6–7 px rotated street and route text, and near-invisible basemap/bus lines in dark.** Files: v11/v12 (S Cherokee St, "52, ART", "0, 0L, 3, PD", "11", "Amtrak"), v13/v14 (Leyden St, York St, "120th Ave 120"), v15/v16 (South Platte River, Auraria Pkwy, Tremont Pl), v17/v18 ("PD", dashed line), v19/v20 ("121, 130", E Cornell Ave, S Dahlia St, S Peoria St), v21/v22 (S Franklin St, S High St, E Asbury Ave, S University Blvd 24), v23/v24 (boxed "16", 28/52/72/76/100 stack), v25/v26 (S Quebec St, Quincy Ave, S Monaco St, S Ulster St), v27/v28 ("Park Meadows Dr", "Jamaica St"), v29/v30 (street stack, "9", "16"), v31–v34 ("W Colfax Ave 16", "Garrison St"), v35/v36 ("Illinois St", Heritage Rd, Rooney Rd), v37/v38 ("Park Meadows Dr", "Jamaica St", "E Lincoln Ave"), v39/v40 (N Picadilly Way, E 60th Ave, E 56th Ave, "AT"). Zoom: 14. Theme: both; dark basemap and bus lines nearly vanish in v13, v21, v23, v27, v31, v33, v35, v39. Breaks Principle 2.
10. **Map lines and labels cut by or covered by the phone chrome.** Files: v10 ("Market" behind bottom controls), v14 (N line under Key/theme controls and credit), v25/v26 (R chip partly behind the theme button; a faint E chip shows behind the credit), v37 (Sky Ridge name and chips squeezed between locate and Key; station dot off-screen; top R chip clipped by search bar), v38 (top R chip clipped), v39/v40 (A line under the search bar and behind the locate button; two blue lines behind the Network/Live/Go pill), v11/v12 (rail pack behind the top pill), v05/v06 (lines under bottom chrome). Zoom: 12–16. Theme: both. Breaks Principle 2 (Phone: nothing a rider needs is under the buttons).
11. **Boxy bus jogs/hooks and a hard mitre that look accidental.** Files: v09/v10 (hard right-angle FreeRide loop with doubled casing), v11/v12 (square blue box/jog east of I-25/Broadway), v13/v14 (small squared hook west of Eastlake), v19/v20 (broken dashed blue hook with gaps west of Nine Mile), v21/v22 (large square route-11 step), v31/v32 (narrow U-shaped loop hanging under 10th Ave with "9"), v29/v30 and v25/v26 (large empty rectangular blue loops). Zoom: 14, 16. Theme: both. Breaks Principle 6 (Drawn on purpose: no stubs, jogs, knots, wobble).
12. **In dark the place words are just as faint as in light and the bus grid nearly disappears.** Files: v01 vs v02, v03/v04, v13/v14, v21/v22, v23/v24, v27/v28, v31/v32, v33/v34, v35/v36, v39/v40. Zoom: 8.75–14. Theme: dark. Breaks Principle 2 (contrast holds in both themes).

## Explicit questions

- **City names missing at the widest zooms — YES.** In v01-dark-hub.png and v02-light-hub.png (z8.75) there is no DENVER and no AURORA; the only city words are LAKEWOOD (faint, measured 2.45:1 light / 2.82:1 dark) and PARKER (clipped by the right edge, with its P covered by the purple E line chip), plus a clipped "ER" at the left edge. In v03-dark-hub.png and v04-light-hub.png (z10) there is no DENVER or AURORA either; only faint THORNTON, WHEAT RIDGE and LAKEWOOD.
- **Route numbers crowding at z14–16 downtown — YES, at z14 (hub) especially, and partly at z16; less at z12.** In v07-dark-hub.png and v08-light-hub.png (z14) the downtown grid carries rotated tiny lists: "15, 19" on 16th St, "1, 20, 23", "0, 15, 15L, 38, 52, 83L" stacked across three diagonal lines (about 8 px), and "6, 43", several of them crossing other streets' blue lines. In v09-dark-hub.png and v10-light-hub.png (z16) "19, 120X…" is clipped at the right edge and "FreeRide" is repeated along the line. At z12 (v05/v06) the number lists are fewer and do not overlap each other ("19, 38, 52" left, "6, 15, 15L, 16" right, "1, 12…" clipped at the right edge) except one long vertical wall "3L, 6, 83, 116X, CV, EV, PD" running down a street at right-centre; they pass contrast (5.68:1 light / 7.53:1 dark), though they are only ~8 px. Also crowded in v23/v24 ("28, 52, 72, 76, 100" diagonal stack).
- **Station names missing (48th/Brighton, Empower Field, Ball Arena, Auraria West) — partly YES, and YES at the z14 hub.**
  - 48th Ave / Brighton Blvd Nat'l Western Ctr: **present** in v05-dark-hub.png and v06-light-hub.png (z12, top-right). It is **out of frame** in v07/v08 (its latitude is just north of the z14 hub view's top edge); no other view covers it, so it is not missing where in frame.
  - Empower Field at Mile High: **present** in v05/v06 (z12, left edge). **Missing** in v15-dark-sample.png / v16-light-sample.png (z14): the station's white pill sits between Ball Arena and Auraria West on the line but has no name label. **Missing** in v07/v08 (z14 hub: no station names at all; station is in frame, unlabeled).
  - Ball Arena / Elitch Gardens: **missing** in v05-dark-hub.png / v06-light-hub.png (z12): the station is inside the frame near the left-centre rail junction, but only Auraria West Campus, Empower Field, Decatur-Federal, 10th/Osage, 48th/Brighton, 41st/Fox, 38th/Blake and Union Station are labeled. **Present** in v15/v16 (z14 sample). **Missing** in v07/v08 (z14 hub, in frame, unlabeled).
  - Auraria West Campus: **present** in v05/v06 (z12, right of the pack) and in v15/v16 (z14 sample). **Missing** in v07/v08 (z14 hub: no station names at all; the station is in frame, unlabeled).
  - In addition, **Union Station** itself has no name label in v07/v08 (z14 hub) although its name appears at z10 (v03/v04), z12 (v05/v06) and z16 (v09/v10), and **Sky Ridge** is missing in v38 light while present in v37 dark.

## Limits of this job

No capture, build or server was run; no code was changed; nothing outside `qa/scorecard-1219/REPORT.md` was modified (all crops used for reading were made in `/tmp/opencode` from the committed `views/` PNGs). Contrast numbers are pixel measurements on the PNGs (dominant background vs text pixels, WCAG formula), not a DOM style audit. Smooth and any real-device/hover/keyboard behaviour are unmeasured here.
