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
- **Route numbers tiny and clipped at right edge**: "19, 120..." is cut off by the right screen edge; "19, 38, 52" at left and "6, 15, 15L, 16" at right are ~8 px tiny text, and another rotated stack sits on the street at right ("3, 14, 16"...). Measured "19, 38, 52" 5.68:1 light / 7.53:1 dark (passes AA), but the size and the edge clipping make them hard to use. Place: downtown streets. Zoom 12. Theme: both (v05-dark-hub.png, v06-light-hub.png). Breaks Principle 2 (everything can be read; rubric Useful).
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
- **"19, 120..." route list clipped at the right edge**: the route numbers at the upper-right are cut off by the screen edge. Place: right edge (Chestnut/20th). Zoom 16. Theme: both (v09-dark-hub.png, v10-light-hub.png). Breaks Principle 2 (a word that can't be read).
- **FreeRide repeated twice along the same line**: the label appears as "15, FreeRide" and again as "FreeRide" along the same blue line, plus "15, FreeRide" stacked vertically at left. Place: 16th Street / FreeRide. Zoom 16. Theme: both (v09-dark-hub.png, v10-light-hub.png). Breaks Principle 5 (nothing repeated nearby).
- **Sharp-cornered blue FreeRide loop**: the thick blue line makes a hard right-angle/mitered turn at 15th/16th with a doubled casing, unlike the calmer curves elsewhere. Place: 15th/FreeRide bend. Zoom 16. Theme: both (v09-dark-hub.png, v10-light-hub.png). Breaks Principle 6 (Drawn on purpose: clean branches/corners).
- **A clipped street word at the left edge**: "ny St" (Wynkoop St) shows half off-screen at left. Place: left edge. Zoom 16. Theme: both (v09-dark-hub.png, v10-light-hub.png). Breaks Principle 2.

### v10-light-hub.png — z16, light
Same camera and drawing in light: pale slab with faint "BUS CONCOURSE", same chips, same FreeRide lines.

- All v09 findings apply (blank slab with low-contrast label, C/E/W chip pile, clipped route list at right edge, repeated FreeRide labels, hard right-angle loop, clipped "ny St") (v10-light-hub.png). Breaks Principles 2, 4, 5, 6.
- **Bottom chrome covers a street label**: "Market" is cut by the bottom control bar at bottom-centre (control row sits on the map). Place: bottom edge, Market St. Zoom 16. Theme: both (v10-light-hub.png, v09-dark-hub.png). Breaks Principle 2 (Phone: nothing a rider needs is under buttons).

## Views 11–20 — shared station, terminal, first seeded samples

(to fill)

## Views 21–30 — seeded samples (1)

(to fill)

## Views 31–40 — seeded samples (2)

(to fill)

## Gates

(to fill)

## Rubric scores

(to fill)

## Top problems, ranked

(to fill)

## Explicit questions

(to fill)
