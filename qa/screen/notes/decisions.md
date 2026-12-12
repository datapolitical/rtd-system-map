# Screen checks squared with the decision log (stage 5)

Stage 5 models the owner's settled decisions in the checks, so a deliberate
design choice no longer reports as a fault. Sources: `docs/decision-log.md`
(the log), the comments in `public/js/sheets/style.js` (`railInk`,
`LIGHT_SHADE_MOST`, rail-casing layers), `public/js/live-now.js`, and the
palette in `public/js/sheets/style.js` (`PALETTES`). No decision below names
an RTD line's colour or geometry; the checks derive everything from the feed,
the style code, and the built data.

Latest decision on a subject wins; an earlier one it reverses does not count.

## What changed (with before/after rerun counts, no model calls)

| # | Finding | Decision (date, few words) | Outcome | Before → after |
|---|---------|----------------------------|---------|----------------|
| 1 | `truth-line`: line in feed but not drawn (the D line) | 2026-11-01: "a rail line that runs one way only and stops only where other lines stop is not drawn or listed"; positioning trains | Not a fault. `qa/screen/truth.mjs` `positioningOnly()`: one pattern whose every station is served by other lines is skipped, with a test that fails on the old behaviour (`qa/screen/stage5.test.mjs`) | 1 fault (line D, 70 trip-days, single pattern) → 0 |
| 2 | `colour-ground`: rail A, C, G, R and badges under 3:1 in light theme, fill only | 2026-11-01 (twice): rail keeps official colours as fills with a darker same-hue outline/casing instead of darkened fills; station marks already pass if fill or halo reaches 3:1 | Not a fault as reported. `qa/screen/lib/steady-style.mjs` exposes each rail line's drawn `casing`; `colour-ground` passes a rail line if fill *or* casing reaches 3:1, and a badge if disc, ink, or casing does. Tests fail on fill-only measuring | rail/badge pairs under 3:1 on real light-theme data: 552 → 0 |
| 3 | `truth-colour`: W and B drawn darker than the feed colour | 2026-11-01 + `style.js` ink rule (`railInk`, `LIGHT_SHADE_MOST`): darken in-shade while the shade shift stays small, else keep RTD's colour and case it | Not a fault as reported. `truth-colour` compares the drawn colour against the ink rule's `line` colour for the feed colour (via `railInk('light', …)`), not the raw feed colour; nearer-other is judged between rule colours. Test pins drawn-equals-rule-colour as clean | 2 notes (two rail lines drawn darker than the raw feed colour) → 0 findings (9 lines judged, all deltaE 0 from the rule colour) |

## Every kind, squared

`decision` is empty where no log entry bears on the kind: the fault stands as is.
`change` is the code or text change, or "none".

| kind | what it reports | decision (date) | outcome | change |
|------|-----------------|-----------------|---------|--------|
| truth-feed | feed dates exclude today; built data names no feed; published feed differs | 2026-11-01 zero maintenance (hourly rebuild; failed check keeps last good) | No decision bears on the report itself; stays | none |
| truth-line | feed line missing from map, or map line with no feed trips | 2026-11-01 positioning-line rule (see #1) | Positioning lines not faults; the rest stays | `positioningOnly()` in `truth.mjs` |
| truth-station | map gives a line a station its trips don't serve, or misses one they serve | 2026-11-01 station service comes from GTFS (unserved stations draw gray) | The map breaking this is the strongest fault class; stays | none (finding text already describes the mismatch) |
| truth-order | feed station order/ends disagree with the map | 2026-11-06 reading-right and shared-track ordering rules | Stays; a break cites the ordering entries | none |
| truth-drawn | a drawing drops stations of a line | 2026-11-06 overview/naming rules (coarser drawings thin stations on purpose); finest or end-station drops are faults by rule | Stays as designed (fault only at finest or for ends) | none |
| truth-bus | feed bus route missing from finest drawing, or drawn route with no feed trips | 2026-12-04 route 83 split into 83L/83D (two lines, each drawn); 2026-11-05 family rule | Stays | none |
| truth-colour | rail line far from its colour | ink rule (see #3) | Compared against the rule colour; stays otherwise | `detect/truth-colour.mjs` |
| colour-ground | line/mark/badge under 3:1 on a ground | 2026-11-01 rail fill + darker same-hue casing; halo/outline part of the mark; 2026-11-27 landmark tint near land lightness; infrequent bus classes deliberately faint (note, not fault) | Rail/badge measured on casing/ink as drawn; bus-note severity is the settled choice | `steady-style.mjs` casing; `detect/colour-ground.mjs` |
| colour-close | two rail lines too close in colour | 2026-11-01 rail keeps official hues; darkened fills rejected (G and C went the same brown) | Stays | none |
| feed-doubt | feed breaks a validator rule at a place | always a note by definition | Stays | none |
| shape-direction | line heads the wrong way | 2026-11-06 clean-drawing rules | Stays | none |
| shape-join | junction contradiction | 2026-12-06 route 11/135/483 junction rules | Stays | none |
| shape-jump | clutter jump between drawings | no decision | Stays | none |
| shape-kept | kept-corridor claim contradicted | 2026-11-28 zoomed-out drawings must not contradict closer ones | Breaks that decision when it fires; stays | none |
| shape-loop | loop claim contradicted | 2026-11-28 same as above | Stays | none |
| shape-off | line off its guide | street/rail geometry rules (2026-11-06 rail-from-shapes; 2026-12-06 bus streets) | Stays | none |
| shape-rail | rail geometry fault | 2026-11-06 rail drawn from GTFS shapes, cleaned by rule | Stays | none |
| shape-side | wrong side of shared track | 2026-11-06 shared-track ordering (B/G swap at Union Station) | Breaks that decision when it fires; stays | none |
| relation-crossing | lines cross where they shouldn't | 2026-11-06 shared-track ordering (E/R at Lincoln) | Stays | none |
| relation-position | station/name mispositioned vs lines | 2026-12-03 Southmoor turn-into-station rule; capsule-across-lines (2026-11-28) | Stays | none |
| steady-presence | thing present then gone at a finer drawing | 2026-11-01 name-what-can-be-read-as-named; per-zoom naming rules | Stays (capped as note until judged 70% real) | none |
| steady-style | class colour/width order flips across drawings | 2026-11-05 one look for 31+ min; bus tier order | Stays | none |
| label-covered | name covers a line | 2026-11-06 "no name covers a line" principle | Breaks that decision when it fires; stays | none |
| label-cut | label cut at tile/screen edge | 2026-11-17 panning leaves the drawing static; names keep built positions | Stays | none |
| label-faint | label under contrast | 2026-11-06 light-theme labels darkened to 4.5:1 | Breaks that decision when it fires; stays | none |
| label-far | label too far from its mark | station names within ~2 em of mark (2026-11-06) | Stays | none |
| label-overlap | labels overlap | 2026-11-06 line-end letters arranged clear of each other | Stays | none |
| label-under-control | label under a control | 2026-12-11 stop-group key clamped inside the map | Stays | none |
| name-missing | drawn thing unnamed | 2026-11-01 name-what-can-be-read-as-named | Stays | none |
| names-uneven | uneven naming across lines | 2026-11-06 fork letter + one letter per line per screen | Stays | none |
| spacing-off | list spacing off | 2026-11-05 shared-street labels (≤3 routes, ≤16 chars) | Stays | none |
| transfer-false | false transfer / shared-stop claim | 2026-11-05 stops carry `lines` + heading | Stays | none |
| line-gap / line-wobble | gap/wobble along a line | 2026-11-06 lines eased between slots; rounded over 60 m | Stays | none |
| mark-covered / mark-off-line | mark covered or off its line | capsule-across-lines (2026-11-28) | Stays | none |
| number-rotated / number-sparse | route number rotated or missing | 2026-11-06 bus numbers off the map at every zoom (pills in panels only) | Numbers on the map are not expected; stays | none |
| bundle-flip / bundle-join | bundle order flip/join fault | shared-track slot rules (2026-11-06) | Stays | none |
| chrome-covers / chrome-faint | control covers map / faint control | 2026-11-17 44 px sun/moon control; 2026-12-11 key clamping | Stays | none |
| end-detached | line end detached from station | 2026-12-04 routes led to their last stop; 2026-12-03 turn-into-station rule | Stays | none |

## Owner's list, squared

| # | Report | Decision / outcome |
|---|--------|--------------------|
| 1 | downtown drawn at wrong angles in drawings 1 and 1.5 | No log entry settles downtown angles; stays as reported |
| 2 | station marks under rail lines at drawing 0 after moving the map | 2026-11-17 panning leaves the drawing static (names keep built positions); marks under lines at the overview is the known accepted cost of "no name covers a line" only for names — marks have no such decision; stays |
| 3 | express bus class paler at drawing 2 than at 1.5 | 2026-11-01 V2 "buses in ink" + tier looks; no decision sets cross-drawing express strength; stays |
| 4 | c30/c60/airport/pair classes change colour between drawings | 2026-11-05 one look for 31+ min; otherwise stays |
| 5 | rail A, C, G, R and badges under 3:1 in light theme | Settled: casing is the contrast mechanism (change #2); no longer raised |
| 6 | infrequent bus lines 1.4–2.5:1 | Settled note by design (faint on purpose); stays a note |
| 7 | W and B drawn colours differ from feed | Settled: the ink rule gives those colours (change #3); no longer raised |
| 8 | feed: 4 stop pairs under 2 m, 4 stops over 100 m from shape, 2 too-fast pairs | `feed-doubt`, always a note about RTD's data; stays |
| 9 | D line in feed but not drawn | Settled: positioning trains are not drawn (change #1); no longer raised |
| 10 | 13 of 29 searched routes partly under the Network/Live/Go pill | 2026-12-11 Go opening (modes Network/Live/Go); no decision covers framing under the pill; stays |
| 11 | X/Y/Z stop key shown at drawings 2–2.5 where those letters first appear at 3 | 2026-12-04 stop-group key/pick-a-line work; no decision sets the key's first drawing; stays |
| 12 | 41 flickering route numbers per theme (zoom 12–15) | 2026-11-06 bus numbers off the map — if numbers flicker where none should be drawn, the map breaks that decision; stays (strongest class) |
| 13 | 40 controls under 44 pt | 2026-11-17 44 px control rule; breaking it is a fault against that decision; stays |
| 14 | station dot 1.16 mm against 1.25 mm | No decision sets a dot size; stays |
| 15 | no key for line colours and styles | 2026-11-01 key opens on demand ("weekday middays lives in the key"); a missing key breaks that decision; stays |
| 16 | Garrison and Federal Ctr names read as one name | "No name covers a line" / spacing rules; stays |
| 17 | largest clutter jump at drawing 0 to 1 | 2026-11-06 overview rules (only 6+-route stations named until zoom 11); a jump there is where thinning is wanted; stays as note-grade |

## Map faults that remain after this (worst first)

From the reruns on the current build (truth run of the day; steady
colour-ground/truth-colour on the light theme; `drawings` = sheets 0–4):

1. (note-grade, feed newer than build) `truth-feed`: the map was built from
   the RTD feed of 2026-12-03, RTD publishes one of 2026-12-11 — a rebuild on
   the new schedule is due. No decision broken; the hourly check owns this.
2. (note-grade, by rule) `truth-drawn` drawing 0: 11 stations across 6 lines
   without a station feature; drawing 1: 2 stations across 3 lines, none of
   them ends. Coarser drawings thin stations on purpose (2026-11-06); neither
   is the finest and no ends drop, so both stay notes.
3. All `truth-line`, `colour-ground` rail/badge, and `truth-colour` findings
   from the three known cases are gone (table above). The rest of the suite
   (shape, relations, steady presence/style, labels, controls) was not rerun
   here; its current findings stand unchanged — none of them was modelled
   away, and any fault among them that breaks a cited decision is a strong
   fault (rows above say which).
