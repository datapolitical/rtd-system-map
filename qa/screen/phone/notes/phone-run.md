# Phone checks: the run (screen suite, `qa/screen/phone/`)

Run 2026-12-12 on the Mac, main at `ba7c4795` plus this branch, against a local copy of the live build. Chromium (Metal GPU) for everything; WebKit for the
smoke views and the control states. Viewport `phone-bars`, 402 x 654 css px at 3x, both themes. Raw run: `qa/.scratch/screen/phone-run/` (ignored); the
sheets below are in `qa/screen/phone/notes/`. Code: `qa/screen/phone/` (drive.mjs, summarise.mjs, pics.mjs, run.sh), tests `test/screen-phone.test.mjs`.

## What did not go to plan (first)

- **12 judged findings per kind is not met for everything.** `clutter` has only 8 findings, `clutter-jump` 3 per theme, `key-mismatch` 6 unique and `select-fit` 13 per theme; I looked at all of those. For
  `flicker` the sheet pictures are too small to see one route number (a phone screen at 130 px wide), so my "real" count for flicker is a check of the record, not of the picture. Judged rates below say which.
- **No kind was calibrated against pins.** There are no known faults for these kinds in `pins.json`; they are notes (except `target-small`, below) until judged.
- **Clutter is a Haar-wavelet version of Rosenholtz, Li and Nakano's (2007) subband entropy**, not the paper's steerable pyramid; the luminance 0.84 / chroma 0.08 weights are from memory. The paper was not opened. Numbers order correctly on made-up pictures (blank 0 < sparse < mid < dense, a test) but are not comparable with published values.
- The in-view list (`#inview`) and the key were not driven by a tap on the map; select-fit was tested through the search only. Live and Go modes were not on (the relay is off in these captures), so their controls were not read.
- `npm test`: see "Tests" at the end. One test of `screen-detect` fails on the base too (`label-covered` levels: the config here still has `lost` at 0.20 and the test expects the stage 4a value 0.50); it is not this job's.

## The page, as found

- **Tappable things.** Controls: search field, clear button, results (`role=option`), Network / Live / Go, locate, zoom out / whole district / zoom in, theme, credit links and "Details", the card's buttons (route chips, "Times through the week", "All departures", close), the stop-group key (a button) and the hidden "List what's in view" button. Handlers were found from the page itself: the protocol's listener list in Chromium (`DOMDebugger.getEventListeners`), element semantics in WebKit. **The map reacts to taps**: `map.on('click')` in `public/js/sheets/main.js` picks the nearest feature within `reach` css px of the finger (`const reach = 9`, read from the file at run time), so a mark, letter disc or bus number is tappable at its drawn box grown by 9 px each side. Rail and bus lines are tappable at their width plus 18 px (not judged: a line is not a point target).
- **A key.** There is no key for line colours, line styles or marks. There is one key, RTD's stop-group table (`#key`), shown only when lettered stops of a group are in view (one group in the build: "15th & 17th St", letters X Y Z). There is also a "List what's in view" button; its list is made from the same rendered-feature query as the drawing, so it cannot disagree and is not compared.
- **A pick-a-route action.** Yes: search for a line or route, tap the result; the page frames the route's box between the search bar and its card.

## Per kind: counts by drawing and theme, judged rate, source

Counts are unique findings (a control seen in many views is one). Drawing is the band id from `window.sheetsZooms`. Raw instance counts are in `phone-summary.json` of the run. Views: 224 (smoke 24 + grid 200, 112 per theme), 10 control states, 30 key views, 58 picks, 168 hand-over pairs, 24 flicker series.

| kind | severity | dark / light | by drawing (0, 1, 1.5, 2, 2.5, 3, 3.5, 4) | judged real of 12 | source |
|---|---|---|---|---|---|
| `target-small` fault | fault (standard) | 44 / 42 instances (map station marks and bus numbers; no control) | d0 21, d1 17, d1.5 7, d2 37, d2.5 4 (both themes) | not sampled by eye: see below | WCAG 2.5.8 |
| `target-small` under 44 | note | 20 / 20 controls | not drawing dependent | 12 of 12 true (sizes read from the page) | Apple HIG, 44 pt |
| `ink-thin` | note | 68 / 59 | 0,85,41,1,0,0,0,0 | 0 of 12 (true, marginal, readable) | Ledermann 2022 |
| `gap-thin` | note | 48 / 47 | 4,10,11,14,16,14,12,14 | 3 of 12 | Ledermann 2022 Table 8.1; LN-08, PL-03 |
| `clutter` | note | 4 / 4 | d2 4, d2.5 2, d3.5 2 | 8 of 8 are the densest views (downtown); whether too dense: not known | RCLUT05 |
| `clutter-jump` | note | 3 / 1 | d1 1, d3 3 | see below | DTD16 |
| `flicker` | note | 41 / 41 | n/a | 12 of 12 true in the record; not judged by picture | DTD17, DTD20, DTD23 |
| `key-mismatch` | note | 6 / 6 | d2 6, d2.5 6 (counted per theme as 18 views) | 6 of 6 real (picture checked at d2) | ESRI-MEG, C04 |
| `select-fit` | note | 13 / 13 | n/a | 13 of 13 true by geometry; the small sheet shows the route running up under the pill in the ones I could read (C, E, 116X) | NBS08 pp.135-136 |

Judging notes:

- **target-small.** The page's own controls have no fault: every control is 24 by 24 or larger except the two credit links (13 px tall), which sit in a line of text and take the inline exception (a judgement: the footer's links are set in one line of text with dots between them, not in a sentence; if they are not inline, both fail the 24 px height and have neighbours at 5 and 7 px). 40 controls are under Apple's 44 (Network / Live / Go 38 high, close 36, card chips 28 to 32, result rows 36 to 52 wide enough, "Details" 25, route buttons 32). The map level: **86 marks and bus numbers (both themes; mostly station marks)** have a tap box under 24 on one side (19 to 23.9 px: bars about 5 px thick plus the 18 px reach) with another target within 12 px; 53 of the 86 are within 1.5 px of 24, so they are near misses. By the rule they are faults. I did not look at 12 of them on pictures, so I give no real rate; the sentences are true of the records. This is the one place the severity is a judgement: `target-small` for map marks stays a fault because the standard says so and the page's own 9 px reach is the cause; if Chris wants near misses (within 1 px) demoted, that is a decision, not a measurement.
- **ink-thin.** 127 unique, all `below-good`: the 7 px station dot is 1.16 mm on a 460 ppi phone, under 1.25 mm; none is under 0.7 mm. No rail line is under 0.2 mm (3.75 to 4 px, 0.62 to 0.66 mm). Every sentence is true; none looks too small on the sheet. Bus lines have no measured width in the record, so they are not covered.
- **gap-thin.** 85 `count` (gap under 0.5 mm, 3 px) and 10 `sliver` (under 0.15 mm, 0.9 px). The gap is the dark casing between two bundled rail strokes: it separates the colours on the sheet; 3 of the 12 (sliver ones where two colours nearly merge) are what I would call a fault.
- **clutter.** Mean and spread per drawing below. The spread (about 0.2 to 0.48) is as large as the differences between drawings, so a single number per drawing tells little; sources give no pass mark.
- **flicker.** 82 series events (41 per theme): 4 station-name, the rest route numbers, almost all at zoom 12 to 15 around the 2 / 2.5 hand-over at 13: for example the route number "52" at downtown is shown at 12.2, gone from 12.3 to 12.9, shown at 13. Each is true in the record (placed, not placed while its last place is on screen, placed again within 1.0 zoom). A drawing-wide absence is left out by design. I could not see them on the small pictures; treat the rate as unjudged by eye.
- **key-mismatch.** At drawings 2 and 2.5 (zoom 12 to 14) the "15th & 17th St" key is shown with its three rows (X, Y, Z) but **no lettered stop is drawn at all**; the letters first appear at drawing 3. Real, checked on a capture at zoom 12.5. Routes in the key are all drawn.
- **select-fit.** 0 picks leave the route off the screen. 13 of 29 picks (rail B, C, E, T; bus 116X, 130, 133, 36, 49, 51, 7, 88, 99) have part of the route (12 to 168 sampled points of 163 to 902) under the **Network / Live / Go pill**, the only control involved. The page's own framing allows for the search bar and the card but not that pill. The C line's Union Station end is behind it on the capture. Geometry is the drawing's own (`sheet-N.geojson`, `sheet-N-routes.geojson`) at the zoom the page settled on.

## Control table (every control, size and spacing, the standard's verdict)

States read: idle, search open, a station's card, a rail line's card, the in-view list; both themes; Chromium and WebKit gave the same boxes. "Nearest" is the gap to the nearest other target in each state. `covered` means not judged in that state (under the open list or off the visible screen).

| selector | name | size (css px) | nearest (px) | verdict | 44 by 44 |
|---|---|---|---|---|---|
| #search | Search routes, stations an | 336 x 44 | 13, 0 | ok | yes |
| #key | 15th & 17th St: which rout | 171.5 x 78 | 15 | ok/covered | yes |
| #inview | List what's in view | 1 x 1 |  | covered | no |
| #network-button | Network | 80.2 x 38 | 2 | ok/covered | no |
| #live-button | Live | 67.9 x 38 | 2 | ok/covered | no |
| #go-button | Go | 43.5 x 38 | 2 | ok/covered | no |
| #locate-toggle | Show my location | 44 x 44 | 8, 0 | ok | yes |
| #out | Zoom out | 44 x 44 | 0 | ok | yes |
| #whole | Show whole district | 44 x 44 | 0 | ok | yes |
| #in | Zoom in | 44 x 44 | 0 | ok | yes |
| #theme-toggle | Dark mode | 44 x 44 | 47, 9.4, 12 | ok | yes |
| a | OpenStreetMap | 70.6 x 13 | 5 | inline | no |
| a | OpenFreeMap | 62.5 x 13 | 7 | inline | no |
| #credit-details | Details | 38.8 x 25 | 7 | ok | no |
| button.rail | A Line | 32 x 32 | 36.5 | covered/ok | no |
| button.rail | B Line | 32 x 32 |  | covered | no |
| button.rail | C Line | 32 x 32 |  | covered | no |
| button.rail | E Line | 32 x 32 |  | covered | no |
| button.rail | G Line | 32 x 32 |  | covered | no |
| button.rail | N Line | 32 x 32 |  | covered | no |
| button.rail | W Line | 32 x 32 |  | covered | no |
| button.close | Close | 36 x 36 | 17.7, 41.5, 123.7 | ok | no |
| button.more | Times through the week | 378 x 32 | 0 | ok | no |
| button.clear | Clear search | 44 x 44 | 0 | ok | yes |
| button.chip | E Line | 28 x 28 | 0 | ok | no |
| button.chip | C Line | 28 x 28 | 4 | ok | no |
| button.all-departures | All departures and lines | 356 x 44 | 0 | ok | yes |

Result rows (`#so-N`, 378 x 52) and the in-view list rows (362 x 36) touch each other (0 px) and are all 24 or larger.

### The map's tappable features (box grown by the page's 9 px reach), both themes, 224 views

| class | seen | ok (24 and over) | saved by spacing | fault | smallest side: min / mean / max |
|---|---|---|---|---|---|
| map:letter-chip | 146 | 146 | 0 | 0 | 30.3 / 31.99 / 35.7 |
| map:station | 891 | 816 | 37 | 38 | 22.7 / 27.74 / 57.3 |
| map:bus-number | 556 | 408 | 143 | 5 | 19.3 / 27.4 / 89.7 |
| map:bus-stack | 22 | 20 | 0 | 2 | 22.3 / 37.85 / 86.7 |
| map:stop-direction | 16 | 16 | 0 | 0 | 27 / 27.89 / 28.3 |

## Clutter by drawing (subband entropy in bits; mean / spread over the drawing's views)

| drawing | views per theme | dark | light |
|---|---|---|---|
| 0 | 14 | 0.713 / 0.415 | 0.697 / 0.396 |
| 1 | 14 | 0.824 / 0.415 | 0.808 / 0.396 |
| 1.5 | 14 | 0.877 / 0.476 | 0.872 / 0.461 |
| 2 | 14 | 0.717 / 0.366 | 0.719 / 0.355 |
| 2.5 | 13 | 0.606 / 0.335 | 0.608 / 0.329 |
| 3 | 13 | 0.908 / 0.292 | 0.838 / 0.278 |
| 3.5 | 14 | 0.564 / 0.202 | 0.532 / 0.181 |
| 4 | 16 | 0.593 / 0.205 | 0.574 / 0.196 |

Dark and light agree to within 0.07. Hand-overs with the largest jumps (dark; same place, 0.05 below and above the drawing's start; the spread is the arriving drawing's):

| drawing | place | below | above | change | spread |
|---|---|---|---|---|---|
| 1 | station 25th St / Welton Station | 1.284 | 1.69 | 0.406 | 0.398 |
| 1 | downtown | 1.258 | 1.623 | 0.365 | 0.398 |
| 1 | station Yale Station | 1.316 | 1.664 | 0.348 | 0.398 |
| 3 | station 25th St / Welton Station | 0.714 | 1.032 | 0.318 | 0.282 |
| 3 | station Westminster Station | 0.281 | 0.598 | 0.317 | 0.282 |
| 1 | pin p09-styles | 1.308 | 1.595 | 0.287 | 0.398 |
| 3 | station Olde Town Arvada Station | 0.416 | 0.698 | 0.282 | 0.282 |
| 1 | pin p05-9.7 | 1.3 | 1.578 | 0.278 | 0.398 |

Hand-overs over their drawing's spread: d1 at one place (+0.406 against 0.398), d3 at two (+0.318, +0.317 against 0.282), all dark, one light. The d0 to d1 pair is the largest in every place (about +0.3 to +0.4): the arriving drawing adds names, line shields and the rail letters at once. Picture pair for the three largest: `clutter-jumps.jpg` (left below the start, right above; three rows).

## Flicker

Per place (12 places: downtown, 5 pin places, 6 seeded stations), zoom 8.2 to 16.6 in steps of 0.1, both themes. Full list: `phone-findings.json` of the run (kept out of the repo). Counts per place (dark): p01 downtown 17, p07 8, p11 5, p12 4, p09 4, p02 1, p03 1, p05 1; p04, p06, p08, p10 none. Most-repeated: bus numbers "52", "38", "FF", "FreeRide" (downtown, several times), "PD" (p09, three times); names "Empower Field at Mile High" (gone 13.4 and 13.5) and "41st / Fox" (gone 12.8, 12.9). Sheet of six: `judge-flicker.jpg` (shown / gone / shown).

## WebKit against Chromium

The control boxes, the rail widths (3.75 to 4 px), the station mark boxes and a clutter number (1.554 in both) were the same on the 24 smoke views. The one difference is how handlers are found: Chromium lists listeners, WebKit has no such call, so there elements are chosen by tag, role and tabindex; the set of targets was the same. Counts in WebKit are of the 24 smoke views only (target-small 51, ink-thin 40, gap-thin 67), so they are not compared with the 224-view totals.

## Side problems seen (not fixed)

- The locate button overlaps the lower left of an open card (it covers "Times through the week" text on the C line card).
- `label-covered` test above.

## Tests

`node --test test/screen-phone.test.mjs`: 17 tests (each kind found on a planted case, silent on a clean one; clutter order blank < sparse < dense; places seeded). `node --test test/screen-*.test.mjs`: see the report.

## To re-run

`URL=http://127.0.0.1:$PORT OUT=qa/.scratch/screen/phone-run sh qa/screen/phone/run.sh` (about 45 minutes), then `node qa/screen/phone/summarise.mjs $OUT` and `pics.mjs`.
