# Screen checks: first run (capture and measure)

Run on 2026-12-11, Mac (Apple M2 Pro), build `50e83a6d` (this branch is that commit plus `qa/screen/`),
dark theme, phone 402 x 874 at 3x, 14 views from `pins.json` (set `pins`), 482 labels.
Local server (`npm run dev`, same code and data as the live site) and the live site gave identical
numbers for every label. Raw runs are in `qa/.scratch/screen/{c1,c2,w1,live}/` (git-ignored); the
crops below are small copies.

## What was built

`grid.mjs`, `capture.mjs` (+ `inpage.mjs`), `pixels.mjs`, `measure.mjs`, `run.mjs`, `compare.mjs`,
`pins.json`, `npm run check:screen`, tests `test/screen-*.test.mjs` (17 + 5 tests, no browser). No new
dependency. `npm test`: 1130 pass, 0 fail.

How it differs from the design text, and why:

- **More passes.** Besides A, B, C the capture takes `T` (label text transparent, icons kept), `K`
  (labels alone on black in their own colours) and `I` (icons alone on black). A against B cannot tell
  dark text from the ground behind it: the first version measured a dark rail letter on its disc as half
  "covered" because the disc is hidden in B. `T` + `K` give, per glyph pixel, what the label would look like
  over what is behind it; a glyph pixel is *covered* when A is not that, or when A is no different from what
  is behind (a dark bus line over dark text is as lost as a white one: pin crop below, the C chip). `B`
  and `I` are kept for stray-ink detection and for marks. Paint properties only; `setStyle`, `visibility`
  and layout are never touched. Cost: about 3.4 s per view for capture, 1.3 s for measure.
- **`covered` is letter-level.** A letter (one connected piece of glyph) with 12% or more of its pixels
  painted over is lost whole, and counts 1.5 times its pixels (the reader has to guess it). The raw pixel share
  is kept as `coveredPx`. Reason: "Denver Airport" has one letter, the `n`, cut by a bus line. Its pixel share
  is 0.074, so the rule "a visibly struck-through name must measure 0.10 or more" would have failed;
  the measure was changed, not the threshold. The factor 1.5 is a judgment: with 1.0 the name is 0.086,
  with 2.0 other names saturate at 1.0. To be calibrated on pins and controls in the detector stage.
- **`faint`** is the share of landed pixels with contrast under 3:1 against the median of the ring 1 to 3
  device px around the glyph. **`ink` = (1 - covered) x (1 - faint)**, not `1 - covered - faint`, because `faint`
  is defined on the landed pixels only (the sum would count a pixel twice).
- Labels are the connected pieces of the C glyph mask (dilated 10 device px to join letters and lines), not
  one flat colour per label: one colour per label class. A piece is matched to a rendered feature
  (`queryRenderedFeatures`) by its build box (names) or by its anchor; some basemap labels (Longmont) stay
  unmatched (`text: null`). Their numbers are still real.
- Line `width` is `null` in `record.json` (MapLibre has no API for the width at a zoom; the style JSON is saved
  per run and theme so the detector stage can evaluate the expression with the style-spec package).
- Views for the design's other sets (`smoke`, `grid`, `around`), the `phone-bars` height and light theme were
  not built or run. Chromium runs with `--use-angle=metal` (real GPU); `--software` gives SwiftShader.

## Acceptance

### a. Pin 1: the eight names, dark (`covered` letter-level, `coveredPx`, `faint`, `ink`)

Zoom 8.9, centre 39.80, -104.97 (all eight on one screen):

| name | covered | coveredPx | faint | ink |
|---|---|---|---|---|
| Denver Airport | 0.129 | 0.074 | 0 | 0.871 |
| Eastlake / 124th Ave | 0.695 | 0.208 | 0 | 0.305 |
| Wheat Ridge / Ward Road | 0.214 | 0.059 | 0 | 0.786 |
| Jefferson CO Govt-Golden | 0.659 | 0.167 | 0 | 0.341 |
| Union Stn | 1 | 0.335 | 0 | 0 |
| Littleton / Mineral | 0 | 0.001 | 0 | 1 |
| RidgeGate Parkway | 0.715 | 0.243 | 0 | 0.285 |
| Lincoln | 0.863 | 0.138 | 0 | 0.137 |

![the eight names at 8.9](pin1-names-8.9.jpg)

At 9.7 no phone screen holds all eight (the span is wider than the screen), so there are three views
(`p01-9.7-ne`, `-w`, `-s`; centres 39.82,-104.85 / 39.77,-105.10 / 39.56,-104.95):

| name (view) | covered | coveredPx | faint | ink |
|---|---|---|---|---|
| Denver Airport (ne) | 0 | 0 | 0 | 1 |
| Eastlake / 124th Ave (ne) | 0 | 0 | 0 | 1 |
| Union Stn (ne) | 0.976 | 0.206 | 0 | 0.024 |
| Wheat Ridge / Ward Road (w) | 0 | 0 | 0 | 1 |
| Jefferson CO Govt-Golden (w) | 0.291 | 0.103 | 0 | 0.709 |
| Union Stn (w) | 0.852 | 0.201 | 0 | 0.148 |
| Littleton / Mineral (s) | 0 | 0 | 0 | 1 |
| RidgeGate Parkway (s) | 0.101 | 0.047 | 0 | 0.899 |
| Lincoln (s) | 0.230 | 0.020 | 0 | 0.770 |

Every name the brief reports struck through at 8.75 is struck through here at 8.9, except Littleton /
Mineral (seen on a real iPhone), which is clean in headless Chromium and in desktop WebKit. At 9.7 the
desktop browsers look **better** than at 8.9 (more names clean); the real iPhone looked worse. Not
reproduced; see "unproven". Basemap names at 8.9 (low severity; texts as the page reports them): Broomfield
0.271, Thornton 0.816, Denver 1 (ink 0), Aurora 1, Lakewood 0.469, Parker 0.762, one unmatched 0.257.

### b. Clean labels with `ink` of 0.95 or more

I made crop sheets of labels with `ink` of 0.95 or more (every class, several zooms) and looked at each crop
at 3x: `clean-names.jpg` (21 labels) and `clean-other.jpg` (39 labels). All 60 read cleanly. Names (all `ink` 1): Littleton /
Mineral (z8.9, two at z9.7), Denver Airport (z9.7), Union Station (z11.1, z11.9, z12, z12.85), I-25 /
Broadway, Colorado, Perry, Louisiana / Pearl, Englewood, Alameda (z11.1, 11.9, 12), 10th / Osage (z12.85),
Evans, Oxford-City of Sheridan; the place name DENVER (z12.85, lines pass behind it, it reads); bus
numbers (8, 38, 28, 12, 52, 11, "38, 43", "1, 10, 23"), the stack "FF, RX", the FF express shield; rail
letters and chips T, N, B, A, W, C, E, G, R at z8.9 to z12.85 (ink 0.958 to 1).

![clean names](clean-names.jpg) ![clean other](clean-other.jpg)

The check the other way round, `low-ink.jpg`: 31 labels with ink under 0.95. Most are visibly damaged
(lines through Eastlake, RidgeGate, Union Stn, Lincoln, DENVER, AURORA, the B chips, the I-70 shield).
Freeway shields such as "I-76" measure 0.35 to 0.45 because their grey text is under 3:1 against the ground
by design: a `faint` finding, not covered. Caveat: the candidates were picked by the measure and then
judged by eye, so this shows that what scores high is clean, and what scores low is mostly damaged, not
that nothing clean scores low.

![low ink](low-ink.jpg)

### c. Stable labels

476 of 482 labels (98.8%) are `stable`, in every run (Chromium x2, WebKit, live). Unstable (6):

- bus numbers "7", "9", "1" at z12 (p08-GC): fewer than 12 glyph pixels, too small to judge (rule in `measure.mjs`);
- "60th / Sheridan-Arvada Gold Strike" (p08-GC) and "Empower Field at Mile High" (p05-osage): a 1 to 2 px sliver of
  ink at the very left screen edge, next to a name cut by that edge, that neither C nor I explains;
- a basemap name under the search bar (p05-eng): a 2 px sliver of stray ink at the bar's edge.

No stray ink anywhere else: C (placement with changed paint) agrees with A for all other labels.

### d. Pins 5 and 6 (`under`, `cut`)

| pin view | name | under (share of its box) | cut | ink |
|---|---|---|---|---|
| p05-cc 11.1 | Westminster | live-controls 1.00 | - | 1 |
| p05-cc 11.1 | Commerce City / 72nd Ave | live-controls 0.714 | right | 1 |
| p05-cc 11.1 | Englewood | steps 0.305 | - | 1 |
| p05-wm 11.1 | Westminster | finder (search bar) 1.00 | - | 1 |
| p05-wm 11.1 | Commerce City / 72nd Ave | finder 0.536 | right | 1 |
| p05-eng 11.1 | Englewood | credit (attribution) 0.935 | - | 1 |
| p05-9.7 | Lincoln | credit 0.361 | - | 0.801 |
| p05-9.7 | RidgeGate Parkway | credit 0.588 | bottom | 0.906 |
| p05-osage 12.85 | 10th / Osage | credit 0.68, steps 0.148 | - | 1 |
| p06-12.85 | Ball Arena / Elitch Gardens | - | left | 1 |
| p06-12.85 | Empower Field at Mile High | - | left | 1 |
| p06-11.9 | Ball Arena / Elitch Gardens | - | left | 0.939 |
| p06-11.9 | Empower Field at Mile High | - | left | 0.939 |

The cameras are mine (the brief's were approximate): at 11.1 the three controls cannot all be met in one
view, so there are three cameras (lat 39.745, 39.727, 39.758). `ink` stays 1 under a control: `under` is the
number for that, `ink` is about what is drawn over the text on the map, not what the page puts over the map
(controls are hidden in A). `cut` also uses the build box (more than 4 css px past the edge) because a
clipped name can start 1 px inside the edge. "Commerce City / 72nd Ave" is cut on the right in every 11.1 view.

### e. Chromium and WebKit (pin set, 14 views, 482 labels)

| | Chromium 140 | WebKit 26.0 |
|---|---|---|
| GL renderer string | ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version) | Apple GPU |
| capture seconds per view | 3.35 (3.41 second run) | 3.18 |
| largest per-label difference in `ink` | 0 (all 482 labels match, none unmatched) | |

The label passes (B, C, K) are bit-identical between the two engines; A differs in about 1,500 of 3.2 million
pixels (line edges) and `I` in about 4,000. Desktop WebKit on a Mac uses the same GPU through the same
MapLibre path, so this proves the harness runs in both, not that the map looks the same on an iPhone.

### f. Same engine twice

Chromium, two full runs: largest per-label difference in `ink` is 0 (482 of 482 labels matched).
Required: 0.02 or less.

### g. `npm test`

1130 tests, 1130 pass, 0 fail.

## Pins written

`pins.json`: all ten brief pins as 22 entries (pin 1 split by view, pin 3 by line, pin 5 by control, pin 6
by zoom). The camera of each entry is an exact one, settled by measurement above. Pins 2, 3, 4, 7, 8, 9, 10
have views but are not measured by this job (kinds `label-far`, `end-detached`, `line-wobble`, `names-uneven`,
`colour-close`, `judgment`, `truth-rail`). For pin 2 the record already has what `label-far` needs:
"Denver Airport" is 97 css px from its own station mark at 8.9 and 15 px from another station's.

## Unproven

- That a real iPhone looks as these captures do. The reported 9.7 problem did not reproduce in desktop
  Chromium or WebKit. The next step is a real-device capture with the same views, or the device farm in `qa/devicefarm`.
- Light theme, `phone-bars`, and every set but `pins`.
- The 1.5 factor and the 12% letter threshold are first guesses, fitted to one name.
- `stable` can only catch placement differences between the passes that leave stray ink; two labels
  swapping places would pass.
- Marks (`marks[].ink`) are measured from `I` with a brightness threshold; a nearly black icon would not be seen.
- Line polylines are recorded, widths are not (see above).

## Map faults seen while building (not fixed; not in scope)

- At zoom 8.9 (above the 8.75 the drawing was built for) bus and street linework is stretched across station
  names: the pinned fault itself. Union Stn, Eastlake, Jefferson, RidgeGate and Lincoln lose most letters.
- The street grid also runs through the basemap names DENVER and AURORA, which come out at ink 0.
- "Commerce City / 72nd Ave" is clipped by the right edge at 11.1 for any camera that keeps it under the controls.

## Risks for the detector stage

1. Controls over text are not in the pixels (A hides them): `label-under-control` has to use `under`
   (box overlap), and a label under a translucent control may still be readable.
2. Dark text on a dark line scores as covered, by design (no contrast with what is behind); a detector should
   say "covered" for it, but an `ink` of 0 for a tiny chip is not the same rider harm as a lost name.
3. Letter-level `covered` is lumpy on short names (one hit letter in "Lincoln" is 0.14 of its pixels,
   the name is 0.86). Calibrate on the pins before setting 0.10.
4. A label's piece can merge with a neighbour of the same class (touching names): check `px` and `box` before
   trusting `text`.
5. Text attribution is partial for basemap labels; keys use position, not text, for those.
6. Everything here is one GPU. Differences between devices will show up only when real-device captures exist.
