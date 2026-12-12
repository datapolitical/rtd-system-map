# Screen checks: stage 2 (views, detectors, collect, plants, score)

Run on 2026-12-11, Mac (Apple M2 Pro), Chromium with the Metal GPU path, build = this branch's base plus `qa/screen/`
(local server, same code and data as the live build). Raw runs are in `qa/.scratch/screen/` (git-ignored). Seed for
the grid sample and the picks: `2026-W50`. What stage 1 proved and its risks: `first-run.md`.

**The judging below is mine.** I built the detectors and then judged their findings by eye, so the false-alarm rates are
not independent. They tell you where I stopped reworking, not what a second pair of eyes would say.

## What was built

- `grid.mjs`: sets `pins`, `smoke`, `grid`, `around`, `picks`, `sweep`; viewport `phone-bars` (402 x 700 at 3x). Content
  areas come from the built sheets (`sheet-<id>.geojson`: rail, bus and station features; labels and stops are not
  content), zooms from the page.
- `capture`/`measure` additions: `hidden`, `overlaps` (+ `merged`), `coveredBy`, control text colour and contrast,
  `map.jpg` (the map alone, for crops), `picked`.
- `detect/*.mjs` (10 kinds), every threshold in `config.mjs` with its reason; `collect.mjs`, `plant.mjs`, `score.mjs`,
  `sheet.mjs` (judging sheets), `sweep-table.mjs`, `fixtures.mjs`, `run.mjs` (`npm run check:screen -- --set grid --theme both`
  runs capture, measure, detect, collect, score).
- Tests: `test/screen-grid.test.mjs`, `screen-detect.test.mjs` (made-up records), `screen-fixture.test.mjs` (saved pin
  records, no browser, no `public/data`). `npm test`: 1155 pass, 0 fail.
- No new dependency.

## Views

| set | views per theme | notes |
| --- | --- | --- |
| `pins` | 14 | pin cameras, `phone` |
| `smoke` | 12 | one per drawing at its middle zoom at the hub (8) + the 4 busiest screens at the top zoom |
| `grid` | 350 | 3 zooms per drawing, 20% overlap, budget 350 (below) |
| `picks` | 60 | 40 stations + 20 routes, typed into the page's own search and tapped; the camera is read after the page has moved |
| `sweep` | 36 (dark only) | drawing 0, zoom 8.75 to 9.99 step 0.25, six pin names |

`picks` calls the page's own code: it types in `#finder`, taps the result, and waits for the page's `easeTo`/route
framing to settle (`settleHere` in `inpage.mjs`). Stations land at the page's street zoom (13): 56 of the 120 picks views
(both themes) are on drawing 2.5; routes land wherever their bounding box fits.

### Grid: views per drawing and share of the content area covered

The lattice step is 80% of the screen, so a "cell" is one screen's worth of content area; "share" is views kept / cells
with rail or bus content, summed over the three zooms. Every cell that holds a rail station is kept first; a seeded
sample fills the rest of the budget (water-filling over the 24 drawing-zoom groups).

| drawing | zooms (bottom, middle, top) | cells | views | share | station cells | station cells kept |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 8.75, 9.375, 9.95 | 23 | 23 | 100% | 11 | 11 |
| 1 | 10, 10.5, 10.95 | 71 | 45 | 63% | 23 | 23 |
| 1.5 | 11, 11.5, 11.95 | 187 | 45 | 24% | 51 | 40 |
| 2 | 12, 12.5, 12.95 | 531 | 45 | 8.5% | 104 | 45 |
| 2.5 | 13, 13.5, 13.95 | 1505 | 48 | 3.2% | 158 | 48 |
| 3 | 14, 14.5, 14.95 | 4151 | 48 | 1.2% | 192 | 48 |
| 3.5 | 15, 15.5, 15.95 | 10273 | 48 | 0.5% | 200 | 48 |
| 4 | 16, 17.5, 18.95 | 49232 | 48 | 0.1% | 204 | 48 |

Drawings 0 and 1 are covered whole or nearly; from drawing 1.5 on the budget is the limit, and from drawing 2 up the
station cells alone exceed what each zoom may take, so even they are a seeded sample (45 of 104 at drawing 2). Coverage
accumulates across weeks only through the seed; there is no memory of earlier weeks yet.

### The sweep: drawing 0, `covered` / `coveredPx` of each pinned name by zoom (dark)

| name | 8.75 | 9 | 9.25 | 9.5 | 9.75 | 9.99 |
| --- | --- | --- | --- | --- | --- | --- |
| Denver Airport | 0.39/0.10 | 0.31/0.09 | 0 | 0 | 0 | 0 |
| Eastlake / 124th Ave | 0.78/0.20 | 0.80/0.29 | 0.24/0.09 | 0.12/0.02 | 0 | 0 |
| Lincoln | 0.88/0.13 | 0.58/0.08 | 0.58/0.11 | 0.33/0.08 | 0.18/0.02 | 0 |
| Littleton / Mineral | 0.11/0.02 | 0 | 0 | 0 | 0 | 0 |
| RidgeGate Parkway | 0.45/0.13 | 0.73/0.21 | 0.41/0.13 | 0.85/0.28 | 0.01/0.01 | 0.66/0.07 |
| Wheat Ridge / Ward Road | 0.20/0.07 | 0.08/0.04 | 0.14/0.04 | 0 | 0 | 0 |

It is worst in the bottom half of the band (8.75 to 9.25), not at the top, in this browser: the lines are widest
relative to the names where the drawing is smallest. RidgeGate Parkway is the exception: it is covered at 9.5 and 9.99
too (it sits on a bus line's path). Two of the eight pin names ("Union Stn", "Jefferson CO Govt-Golden") are not in the
table: the sweep finds a station by matching the pin's text to `stations.geojson`, and those two texts are the map's
short forms, so no view was made. Not fixed. The real-iPhone report that 9.7 looked worse is again not reproduced.

## a. Score on `pins.json` (saved records of the `pins` set, both themes; table is from `qa/.scratch/score-final.txt`)

Three pins were added (`p11-yale` label-far, `p12-live-switch` and `p13-zoom-buttons`, both `judgment`). Views: Yale shares
the pin 7 camera (zoom 11.1, centre 39.69, -104.96); the two judgment pins use the 11.1 camera at 39.745, -104.99, where the
mode switch and the zoom buttons are both on screen.

| pin | kind | result | targets |
| --- | --- | --- | --- |
| p01-8.9 | label-covered | found | all 7 reproduced names (Littleton / Mineral is clean here, `notReproduced`) |
| p01-9.7-ne | label-covered | found | Union Stn (Denver Airport and Eastlake are clean here) |
| p01-9.7-w | label-covered | found | Jefferson, Union Stn (Wheat Ridge is clean here) |
| p01-9.7-s | label-covered | not reproduced | Littleton, RidgeGate, Lincoln measure clean or under 0.05 here |
| p02 | label-far | found | Denver Airport (97 px from its mark, view usual gap 24) |
| p03-N, -G, -C | end-detached | not this stage | |
| p04 | line-wobble | not this stage | |
| p05-cc | label-under-control | found | Westminster, Englewood (Commerce City / 72nd Ave is not under the pill, see below) |
| p05-eng | label-under-control | found | Englewood |
| p05-wm | label-under-control | found | Commerce City / 72nd Ave, Westminster |
| p05-9.7 | label-under-control | found | Lincoln, RidgeGate Parkway |
| p05-osage | label-under-control | found | 10th / Osage |
| p06-12.85 | label-cut | found | Ball Arena / Elitch Gardens, Empower Field |
| p06-11.9 | label-cut | found | the same two |
| p07 | names-uneven | found (partly) | Evans, Colorado, Yale found; Alameda not |
| p08-NE, -GC | colour-close | not this stage | |
| p09-styles, p09-grid | judgment | not this stage | |
| p10-control | truth-rail (not-a-fault) | not this stage | |
| p11-yale | label-far | found | Yale |
| p12-live-switch, p13-zoom-buttons | judgment | not this stage | |

13 pins this stage can judge: 12 found, 1 partly, 0 missed; 1 not reproduced here; 11 are other stages' kinds.
Controls: 479 labels that read clean (ink 0.95+, nothing over, under or cut) raise no `label-covered` or `label-faint`.
The brief's "60 labels stage 1 judged clean" were picked by hand from a run whose list was not saved, so I used the same
rule over the saved pin records (479 labels, both themes) instead. The `not-a-fault` pin (p10) is a `truth-rail` pin
and cannot be judged here.

What I settled on, and where the pins forced it:

- `p01-9.7-*` and `Littleton / Mineral` at 8.9 are marked `notReproduced` in `pins.json` (with the reason): their names
  measure clean or under 0.05 of their pixels in this browser. Lowering `struck` to catch them (Lincoln 0.020, RidgeGate 0.047) would
  flag every incidental touch. I decided this, not Chris; if "found" must include those, they need a real-iPhone capture.
- `p05-cc` "Commerce City / 72nd Ave": it sits inside the *box* of the mode switch (the box is 378 wide, the pill about
  260) but in the transparent space beside it and reads (`hidden` 0). It is cut by the right edge (`label-cut` finds it).
  I marked that target `notReproduced` for `label-under-control`, with this reason.
- `names-uneven` on p07: what Chris saw is two sizes of station name on one line (Evans, Colorado, Yale, Alameda drawn
  at full size, Louisiana / Pearl, University of Denver, Ball Arena at about half size) and unnamed neighbours. The
  detector's tiers are: 2 full-size name (cap height 6 css px or more per line), 1 small name, 0 none; a station is uneven
  when a neighbour of equal or higher rank (end, hub, number of lines) within 200 px on the same line is at a lower tier.
  That finds Evans, Colorado and Yale. It does not find Alameda: its equal-rank neighbours are further than 200 px at
  this zoom. The brief said "outranked by an unnamed neighbour"; I widened it to "equal or higher rank, smaller or not
  named", because the picture shows small names, not only missing ones.
- `label-covered` levels (`config.mjs`): `struck` is `coveredPx` 0.05 or more; `lost` is `coveredPx` 0.20 or more with
  the letter-level `covered` 0.5 or more; names of 8 letters or fewer ("Union Stn", "Lincoln") need `coveredPx` 0.40 for
  `lost`. On pin 1: Denver Airport 0.074 and Wheat Ridge 0.059 are struck; Eastlake 0.208 and RidgeGate 0.243 are lost;
  Jefferson 0.167 and Lincoln 0.138 are struck; Union Stn 0.335 is struck (the letter rule alone says 1.0 lost, and a
  person reads it). The 0.40 for short names is fitted to that one name: it is a judgment, not a measurement.
- `label-far`: Yale pins a name 17 px from its mark where the usual gap is 11. The rule is the name's distance to its mark
  over 16 px, more than 1.25 times the median gap of the names in the same view, and diagonal (the smaller of the
  horizontal and vertical gaps 8 px or more); or nearer another station's mark than its own. Yale is 17.2 px, 1.6 times the view's
  usual gap, slip 9. Of the 1596 name-with-mark instances in the grid run, 255 (16%) are flagged; 542 (34%) are over 16 px
  by distance alone. See the false-alarm table: this kind is the weakest.

## b. Plants (pin 7 camera, `phone-bars`, dark; each in a fresh page; `qa/.scratch/screen/r-plants`)

| plant | kind | found | gone in the clean view |
| --- | --- | --- | --- |
| a bright line across a clean name | label-covered | yes | yes |
| a name moved 60 px off its mark | label-far | yes | yes |
| a control enlarged over a name | label-under-control | yes | yes |
| a name pushed across the screen edge | label-cut | yes | yes |
| a name's colour set to the ground | label-faint | yes | yes |
| two names made to overlap | label-overlap | yes | yes |
| a name removed | name-missing | yes | yes |
| the best-ranked station's name removed | names-uneven | yes | yes |
| a control's text dimmed | chrome-faint | yes | yes |
| a control enlarged over the middle | chrome-covers | yes | yes |

10 of 10 found by the right kind and absent from the clean view of the same camera. Getting there found four faults in the
detectors, not in the map: the first run found 6 of 10. (1) the line plant was dropped by my own `minCause` rule because
the plant's layer was not a `sheet-*` source and the capture did not draw it in the record: now it is; (2) the
"moved" name was one the clean view already flagged (`goneWithout` was false): the plant now takes a different name;
(3) the overlap plant put the second name at the first one's anchor, not its text: it now uses the build box; (4) the
`chrome-covers` clean view already flagged the viewport's 21%: the plant is matched by the control it enlarged.
Limits: the `label-covered` plant is judged on one name; plants do not test the detectors' thresholds on near misses.

## c. The grid run (both themes, `phone-bars`)

700 views, 0 errors, 57.7 minutes wall time on one Chromium page per theme (about 5 s a view: 3 s capture, 2 s measure and
crops), plus 42 s to detect and collect. 7120 labels measured; 132 (1.9%) unstable and left out. Picks: 120 views, 13
minutes; smoke 24 views, 2 minutes; sweep 36 views, 3 minutes; plants 11 views, 1 minute.

After collect (one finding per fault; same label in overlapping views, neighbouring zooms or both themes is one): 845
findings, 225 faults and 620 notes.

| kind | 0 | 1 | 1.5 | 2 | 2.5 | 3 | 3.5 | 4 | total | dark only | light only | both |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| label-covered | 28 | 4 | 7 | 1 | 1 | 0 | 1 | 0 | 42 | 4 | 3 | 35 |
| label-faint | 2 | 0 | 0 | 12 | 0 | 91 | 0 | 1 | 106 | 0 | 14 | 92 |
| label-under-control | 15 | 57 | 54 | 87 | 65 | 64 | 46 | 54 | 442 | 78 | 2 | 362 |
| label-cut (notes) | 6 | 29 | 34 | 26 | 17 | 12 | 8 | 6 | 138 | 0 | 0 | 138 |
| label-far | 5 | 7 | 10 | 13 | 8 | 8 | 13 | 8 | 72 | 0 | 0 | 72 |
| label-overlap | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 1 |
| name-missing | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 3 |
| names-uneven | 1 | 9 | 8 | 6 | 0 | 0 | 0 | 0 | 24 | 0 | 0 | 24 |
| chrome-faint | 1 | 1 | 1 | 2 | 1 | 1 | 1 | 1 | 9 | 0 | 7 | 2 |
| chrome-covers | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 8 | 0 | 0 | 8 |

(The drawing is the page's drawing on screen. Faults vs notes: names under controls, covered and faint network text are
faults; basemap classes (place, freeway), non-name text under a control, label-far unless nearer another station,
cut names on views we chose, names-uneven and chrome-covers are notes.) `label-cut` on views we chose is a count per
drawing, not a list: 6, 29, 34, 26, 17, 12, 8, 6 for drawings 0 to 4 as above.
`label-faint` at drawing 3 (91) is nearly all small dark-theme street names.

Picks (the page chose the camera): of 60 dark-theme picks, 16 of 40 station picks and 16 of 20 route picks have a network
name cut by a screen edge (49 `label-cut` faults, merged across themes); none of the cut names is the picked station's
own as far as the finding text shows (the pick text was not yet kept in the record when this run was captured; it is now).
Route picks frame the route's bounding box with 16 px padding, so the names at the route's ends are cut.

## d. False alarms (25 drawn at random, judged by eye; sheets in `notes/judged/`)

Each sheet is the rider's picture around the finding's box (red), numbered. "Real" means a person would agree the
screen has the fault; "by design" means the map is meant to look like that; "not real" means the detector was wrong.
Sheets were drawn from the merged grid findings with a seeded sample (`sheet.mjs`, seed `judge*-W50`).
A kind under 80% real got reworked and was re-sampled with a new seed; the last sample is the one committed.

| kind | findings | judged | real | by design | not real | real rate | what changed |
| --- | --- | --- | --- | --- | --- | --- | --- |
| label-covered | 42 | 25 | 23 | 0 | 2 | 92% | round 1: 15 of 25 real (60%): hidden shield, chips and street names under controls (7 not real), text set on its own line (3 by design). Reworked: skip when the label is mostly under a control (`hiddenSkip`, `underSkip`); skip text set on lines (freeway, street-name, bus-number...); require a cause: a line or label that explains 30% of the covered pixels (`minCause`) |
| label-faint | 106 | 25 | 20 | 4 | 1 | 80% | round 1: 8 of 25 (32%); round 3 (after under-control skips): 40%. Reworked: skip text on its own disc (chips); muted place names are one finding per class (grey by design); street names count only when tiny (smaller box side 9 css px or less); skip labels mostly under a control. 80% is the line, not above it |
| label-under-control | 442 | 25 | 25 | 0 | 0 | 100% | none; 2/3 are decoration (bus numbers, shields) hidden under a translucent pill: they are notes, only names are faults |
| label-cut | 138 | 25 | 22 | 0 | 3 | 88% | none; on views we chose these are notes, counted |
| label-far | 72 | 25 | 10 | 0 | 15 | 40% | round 1 (absolute 16 px): 5 of 25 real. Then diagonal-only, then relative to the view's usual gap: 10 of 25. **Not reworkable to 80% while still finding the Yale pin**; the kind is a note unless nearer another station's mark |
| name-missing | 3 | 3 | 3 | 0 | 0 | 100% | round 1 (21 findings): about 6 real. Reworked: marks need to be 70 px in from the side edges and 24 from top and bottom, 40 px from a control, and an unattributed name piece within 60 px counts as the name. All three left are end stations at the regional drawing |
| label-overlap | 1 | 1 | 1 | 0 | 0 | 100% | "Garrison" and "Federal Ctr" at drawing 1, merged pieces |
| names-uneven | 24 | 24 | (see below) | | | | |
| chrome-faint | 9 | 9 | 9 | 0 | 0 | 100% | round 1: 9 of 17 (8 were the Live hint, clipped out of its control while Live is off). Reworked: ignore text outside its control's box or at opacity 0. The seven attribution links are 4.0 to 4.4:1, just under AA over busy lines; the key's heading is 3.0:1 |
| chrome-covers | 8 | 8 | 8 | 0 | 0 | 100% | true of every view: the controls' boxes cover 21 to 25% of `phone-bars`; boxes overstate (the mode switch box is wider than its pill). A note |

`names-uneven`: the 24 findings are a statement about sizes the page drew ("Evans is full-size, Louisiana / Pearl next to
it on the same line is half size"). I judged them by reading the finding text and checking the E-line case on its crop
(`top10/08-names-uneven.jpg`), not 24 crops: the numbers are true of the screen; whether they are a fault is a taste
question and the finding is a note.

Sheets in `notes/judged/`: `label-covered`, `label-faint`, `label-far`, `label-under-control`, `label-cut`, `chrome-faint`
(six, each under 150 KB). The sheets of the other kinds, and the earlier rounds, are in `qa/.scratch/` only.

## e. Determinism

Two fresh captures of the `pins` set in both themes (28 views each) gave the same 138 finding keys, in the same order.
The grid itself was captured once (58 minutes); its keys are reproducible from the saved seed and the records, not
re-captured. Stage 1's per-label `ink` difference between two runs was 0.

## f. `npm test`

1155 tests, 1155 pass, 0 fail.

## g. Saved records

`qa/screen/fixtures/pins-records.json.gz`: the `pins` set, both themes, 28 records plus the build's plan and station tables
the name detectors read, 73 KB compressed (line geometry, strays and the full feature lists are trimmed).
`test/screen-fixture.test.mjs` runs detect and score on it with no browser and no `public/data`: every
label-covered, label-under-control, label-cut and label-far pin is found or marked not reproduced, and the clean labels raise
nothing. Regenerate with `node qa/screen/fixtures.mjs save RUN_DIR`.

## h. By design in my view, what I could not settle, and the ten findings that matter most

### By design (not reported, or reported as notes)

- Muted grey place names and freeway shields are the basemap's style: one `label-faint` finding per class.
- Street names, freeway shields and bus numbers sit on their lines: the line behind them is not "covered".
- Wide-spaced place names with a line through a letter gap (DENVER, AURORA, THORNTON) are real but low: notes.
- Names stand beside a thick trunk at the width the drawing sets; that gap grows with zoom, so `label-far` only flags a name
  against its own view.
- A name cut by the edge of a view we chose is a note; only the page's own picks make it a fault.
- Labels under a translucent control that are decorations (bus numbers, shields, letter chips) are notes.

### What I could not settle

- `label-far` at 40% real. The Yale pin is a name 17 px from its mark in a view where the usual gap is 11; names beside
  thick trunks sit 20 to 30 px from the mark centre and are by design. A rule that separates them needs the line's drawn
  width at that zoom (stage 1 left `width` null), which would also tell "beside the trunk" from "floating".
- Whether `label-faint` and `label-covered` should look at bus numbers and street names at all: they are 1 to 4 px glyphs, and
  `coveredBy` cannot say whether a covered pixel is under another thing or the text just is not distinct from its ground
  (a faint pixel and a pixel under an opaque line both equal the ground).
- The real-iPhone 9.7 report (not reproduced) and everything on a real device.
- `names-uneven` size tiers come from box height per line, which depends on the text (a name with no capitals would be
  misread); the build's own font size is not in the record.
- `chrome-covers` and the two judgment pins need a person's call on what share of a phone the chrome may take.
- A `label-covered` finding whose covering pixels `coveredBy` cannot place on a line (the "other" share) is trusted if 30%
  is placed; a line the capture does not read (drawn by another style layer) would be missed.
- The sweep misses two of the eight pin names (see above); grid coverage of drawings 2 to 4 is 8.5% to 0.1% of the content area.
- Chromium only, one GPU, one machine.

### The ten findings that matter most to a rider (crops in `notes/top10/`)

1. Station names lost or struck by bus lines at the regional zoom (drawing 0, 8.9): "RidgeGate Parkway", "Eastlake / 124th Ave",
   "Jefferson", "Lincoln", "Wheat Ridge", "Denver Airport"; worst in the bottom half of the band (sweep). `01-label-covered.jpg`
2. Station names under the search bar at the page's own framing: 82 network names across the grid are more than 10% hidden
   by a control; the standard 11.1 view hides "Westminster" completely. `02-label-under-control.jpg` (Colfax, light),
   `04-label-under-control.jpg` (Westminster, pin view)
3. After a search the page leaves a network name cut by the screen edge in 32 of 60 views (16 of 40 stations, 16 of 20 routes).
   `03-label-cut.jpg` (route pick, Denver Airport cut at the right edge)
4. Two names drawn on top of each other: "Garrison" and "Federal Ctr" at drawing 1. `05-label-overlap.jpg`
5. Yale's name floats away from its tick on the 11.1 view. `06-label-far.jpg`
6. End stations with no name at the regional zoom: Alameda, Peoria and Westminster show a mark and no name at drawings 0.
   `07-name-missing.jpg` (Alameda)
7. Two sizes of station name on one line (E line, drawing 1.5): Evans, Colorado, Yale, I-25 / Broadway full size,
   Louisiana / Pearl, University of Denver, Ball Arena small. `08-names-uneven.jpg`
8. The "Key" panel's heading is 3.0:1 grey on light. `09-chrome-faint.jpg`
9. Small dark-theme street names (4 to 9 px, 91 at drawing 3) are too faint to read. `10-label-faint.jpg`
10. The attribution links are 4.0 to 4.4:1 over lines and the controls' boxes cover 21 to 25% of the `phone-bars` screen (no
    crop in `top10/`; `crops/chrome-faint_*#credit.png` and `chrome-covers_*` are in the run folder).

## Side problems noticed (not fixed)

- Several names in `sheets.json`/pins use short forms the station list does not ("Union Stn"): the sweep cannot find them.
- The attribution line, the mode switch and the search bar overlap the same band of the map at every viewport; the live
  hint under the mode switch is clipped out of its control while Live is off but still in the DOM.
- At zoom 8.9 and under the page frames the whole district, bus lines are wider than station names are tall (stage 1).
