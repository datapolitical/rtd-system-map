# Screen checks squared with the decision log (stage 5)

Every finding the screen checks raise was read against `docs/decision-log.md` (all entries, newest first, latest on a
subject wins) and the reasons written in `public/js/sheets/style.js`. Each kind ends in one of three outcomes:

- **modelled**: the decision makes it not a fault. The check now models the decision, with a test that fails on the
  old behaviour (`qa/screen/stage5.test.mjs`).
- **breaks**: the decision exists and the map breaks it. The fault stays and the finding's text cites the decision
  (`qa/screen/decision-kinds.mjs`, `citeDecision`, called when the findings are written).
- **stands**: no entry settles it. Nothing changes. Where an entry bears on it without settling it, it is named.

No level in `config.mjs` changed. No severity was lowered: the three modelled cases stop raising findings because the
check measures what the decision says, not because a level moved. The reconciliation is `decision-kinds.mjs`; a kind
with no row, a row for a kind nothing raises, a kind missing from this file, or an owner item missing from the second
table all fail `stage5.test.mjs`.

An earlier builder's unreviewed draft of this note was checked against the log and rewritten. It cited the 2026-11-06
"bus numbers off the map" entry, which the 2026-11-10 entry reverses, and several entries it called decisions are
descriptions of the build rather than decisions; those rows are corrected below.

## Before and after (rules only, no model calls)

The no-browser families, run on the same data and feed, before (origin/main) and after (this branch):
`node qa/screen/data-checks.mjs --only truth,colour,steady`. Counts are findings as the report counts them
(per drawing, theme and ground). The other families (shape, relations) were run before only and no code of theirs
changed; the browser and phone kinds need the page and were not rerun.

| Case | Kind | Before | After | Decision |
|------|------|--------|-------|----------|
| D line in the feed, not drawn | truth-line (fault) | 1 | 0 | 2026-11-01 one-way line that stops only where other lines stop is not drawn |
| Rail lines under 3:1 (light) | colour-ground, rail line (fault) | 276 | 0 | 2026-11-01 darker same-hue outline; 2026-11-12 pale ones cased in the light |
| Badges under 3:1 (light) | colour-ground, badge (fault) | 276 | 0 | 2026-12-14 the badge rim is the line's own casing (`badgeCasing`, from `railInk`), as its line's is; `notes/colour-ground-triage.md` |
| W and B drawn darker than the feed | truth-colour (note) | 16 | 0 | 2026-11-01 + `railInk` / `LIGHT_SHADE_MOST` |
| Quiet bus classes change colour | steady-style (fault) | 14 | 0 | 2026-11-12 opening sheet hairline; 2026-12-10 overview solid, band from sheet 2 |
| Bus lines under 3:1 | colour-ground, bus (note) | 1216 | 1216 | stays a note; text now cites the decision |

## What each modelled case does

1. **D line** (`truth.mjs`, `positioningOnly`). A feed line with trips in one direction only whose every station is
   served by other lines is skipped as "not on the map". Nothing is named; the line is found from the feed. The old
   fixture's line Y was one-way on another line's stops, so it is now a two-way line (`test/screen-truth.test.mjs`).
2. **Rail contrast** (`lib/steady-style.mjs`, `detect/colour-ground.mjs`). The style's `rail-casing` layer is read for
   each rail line and a line passes if its fill or its casing reaches 3:1, as a station mark passes on fill or halo.
   The earlier draft also let a badge pass on its letter's ink. That is still reverted: an ink colour is not an
   outline. Since 2026-12-14 the badge's own rim is the line's casing (`badgeCasing`, derived from `railInk`), so a
   pale disc is measured on its disc or its rim and passes; `notes/colour-ground-triage.md` lists the 276 keys.
3. **W and B** (`detect/truth-colour.mjs`). The drawn colour is compared with `railInk('light', feed colour).line`, the
   colour the map's own rule gives (darken while the shade shift stays within `LIGHT_SHADE_MOST`, else keep RTD's colour
   and case it), imported from the style code. It is a fault only when the drawn colour differs from that, or is nearer
   another route's rule colour. On the real data every line now sits at distance 0 from the rule colour.
4. **Quiet bus classes** (`detect/steady-style.mjs`, `settledHandoff`; numbers in `lib/steady-config.mjs`
   `style.settled`). A colour change is settled at two handoffs only: the plain quiet step from the opening sheet to the
   next drawing (`busInk`: "the opening sheet draws its quiet step as a faint hairline"), and a frequent step, or a
   quiet express, airport or pair step, from the last overview drawing to sheet 2 (`overview = n < 2`, and the 2026-12-10
   entry). Anywhere else, for rail, or for the plain quiet step across sheet 2, it is a fault as before. A test reads
   `style.js` and fails if either number moves there.

## Every kind, squared

| kind | what it reports | decisions (date) | outcome | change |
|------|-----------------|------------------|---------|--------|
| truth-feed | feed dates, feed version against the built data | none bears on it | stands | none |
| truth-line | a feed line not on the map, or a drawn line with no trips | 2026-11-01 positioning trains | modelled | `positioningOnly` |
| truth-station | map gives a line a station its trips do not serve, or misses one | 2026-11-01 station service comes from GTFS | breaks | text cites it |
| truth-order | station order or ends differ from the feed | none settles it (2026-11-06 shared-track entries are about drawing, not the feed) | stands | none |
| truth-drawn | a drawing drops stations of a line | none settles it | stands | none |
| truth-bus | feed bus route missing from the finest drawing | 2026-12-04 route 83 is two lines, 83L and 83D | stands | none |
| truth-colour | a rail line far from the colour the feed gives | 2026-11-01 outline rule; `railInk` | modelled | compares with the rule colour |
| colour-ground | a line, mark or badge under 3:1 on its ground | 2026-11-01 and 2026-11-12 casing; 2026-11-12 bus steps under rail | modelled | rail measured with its casing; bus text cites |
| colour-close | two lines too near in colour | 2026-11-01 rail keeps its official colours as fills because darkened fills turned two lines the same brown | breaks | text cites |
| feed-doubt | RTD's feed breaks a validator rule at a place | none; about RTD's data | stands | none |
| shape-direction | a bus line off the direction of its streets | 2026-11-15 no route on a street it does not take; 2026-12-06 not moved off the guide | breaks | text cites; see below on 2026-11-06 |
| shape-join | a junction contradiction | 2026-12-06 joins between nearby ends are preserved | stands | none |
| shape-jump | a jump in the drawn line | none | stands | none |
| shape-kept | a kept-corridor claim contradicted by a closer drawing | 2026-11-28 coarse drawings must not contradict closer ones | breaks | text cites |
| shape-loop | a loop claim contradicted | 2026-11-28 same | breaks | text cites |
| shape-off | a bus line off its guide | 2026-11-15; 2026-12-06 | breaks | text cites |
| shape-rail | rail geometry against the feed's shapes | 2026-11-06 reading right before matching the survey: the build may nudge a line a little by rule | stands | none |
| shape-side | a line on the wrong side of shared track | 2026-11-06 each pair of lines keeps its sides | breaks | text cites |
| relation-crossing | rail lines cross where the tracks do not | 2026-11-06 sides; 2026-11-01 order by place | breaks | text cites |
| relation-position | a station off its lines | none settles it | stands | none |
| bundle-flip | a shared bundle's order flips | 2026-11-06 sides | breaks | text cites |
| bundle-join | a bundle joins badly | 2026-11-06 sides bear on it | stands | none |
| bundle-gap | a bundle's lines run closer than the designed gap | 2026-11-06 shared track: each pair of lines keeps its sides | stands | none |
| transfer-false | a transfer claimed that the stops do not make | none | stands | none |
| spacing-off | uneven spacing of a list | none | stands | none |
| steady-presence | a thing present at one drawing, gone at a finer | 2026-11-06 every mark earns its place (thinning at the overview is on purpose; the check judges the rest) | stands | none |
| steady-style | the same line looks different across drawings or themes | 2026-11-12, 2026-12-10 | modelled | `settledHandoff` |
| label-covered | a name covers a line | 2026-11-06 no name covers a line | breaks | text cites |
| label-cut | the screen edge cuts a name | 2026-11-17 names are cropped at the edge when panning (a panned view; picks are views the page chose) | stands | none |
| label-faint | a label under 4.5:1 | 2026-11-06 light-theme labels darkened to 4.5:1 | breaks | text cites |
| label-far | a name too far from its mark | 2026-11-07 names within 1.4 em | breaks | text cites |
| label-overlap | labels overlap | none | stands | none |
| label-jump | a name moves across its mark between neighbouring zooms | 2026-12-09 a name is judged as its whole label | stands | none |
| label-under-control | a label under a control | 2026-12-11 the stop-group key (not names) is clamped clear | stands | none |
| name-missing | a drawn thing with no name | none | stands | none |
| names-uneven | uneven names along a line | 2026-12-09 a name is judged as its whole label | stands | none |
| line-gap | a gap along a line | none | stands | none |
| line-wobble | a wobble along a line | 2026-11-12 a bend smaller than a line is wide is drawn straight | stands | none |
| mark-covered | a mark covered | none | stands | none |
| mark-off-line | a mark off its line | none | stands | none |
| end-detached | a line end away from its station | 2026-11-10 a rail line ends at its end station's mark; 2026-12-04 bus lines carry no end mark | stands | none |
| chrome-covers | a control covers the map | none | stands | none |
| control-unnamed | a control has no name and no text | none | stands | none |
| thumb-reach | a control sits in the top quarter of the screen | none | stands | none |
| trace-wrong | a model answered a journey question wrongly twice (weekly run only) | none | stands | none |
| chrome-faint | a control faint | none | stands | none |
| number-rotated | a route number rotated | 2026-11-10 numbers are shown (reverses 2026-11-06); 2026-12-11 a number drops before it covers a name | stands | none |
| number-sparse | too few numbers on a street | same | stands | none |
| arrival-differs | the same view drawn differently by moving and by following a link | 2026-11-17 panning at a given zoom leaves the drawing static; the first-load picture must match | breaks | text cites |
| clutter-jump | the clutter changes sharply at a drawing's start | none | stands | none |
| gap-thin | a gap between lines under the printed minimum | none | stands | none |
| ink-thin | a line or mark under the printed minimum | none (no entry sets a dot size) | stands | none |
| key-mismatch | the stop-group key shows letters the map has not drawn | 2026-11-25 the key shows whenever a lettered stop is in view; it does not say the letters draw at that zoom | stands | none |
| select-fit | a picked route runs under the page's own controls | 2026-11-15 a picked route is framed whole | breaks | text cites |
| target-small | a control under the target size | 2026-11-17 a 44 px sun/moon button; 2026-12-05 44 px stop hit area | stands | none |

Two judgement calls. **shape-direction:** 2026-11-06 lets the build nudge a line "a little", by rule; the check's
15 degrees over 20-26% of a window is more than a little, so the fault stays with 2026-11-15. **label-cut:** 2026-11-17 is
about panning, so a cut on a view the page chose is left as a fault.

## Owner's list, squared

| # | Reported | Kind | Outcome and decision |
|---|----------|------|----------------------|
| 1 | downtown at wrong angles in drawings 1 and 1.5 | shape-direction | breaks: 2026-11-15 no route on a street it does not take; 2026-12-06 not moved off its guide. Stays (26 faults) |
| 2 | station marks under rail lines at drawing 0 after moving, above after a link | arrival-differs | breaks: 2026-11-17 panning leaves the drawing static, and the first-load picture must match. Stays |
| 3 | express class paler at drawing 2 than at 1.5 | steady-style | modelled: 2026-12-10 the overview draws a frequent street solid and the band returns from sheet 2; `style.js` takes quiet express and airport steps to the mid ink at the overview. 0 now |
| 4 | c30, c60, airport and pair classes change colour | steady-style | modelled: the same two entries plus 2026-11-12 (opening sheet's quiet step a hairline). 14 faults to 0 |
| 5 | rail A, C, G, R and badges under 3:1 in the light theme | colour-ground | rail lines modelled (casing, 276 to 0). Badges stand: no decision gives a badge a casing, none is drawn, 276 stay |
| 6 | infrequent bus lines 1.4-2.5:1 | colour-ground | stands as a note: 2026-11-12 sets the steps below rail on purpose and the log names a quiet step of 2.27:1; no entry sets a 3:1 floor for buses. Text cites it |
| 7 | W and B colours differ from the feed | truth-colour | modelled: the ink rule. 16 notes to 0 |
| 8 | feed: 4 stop pairs under 2 m, 4 stops over 100 m from the shape, 2 too-fast pairs | feed-doubt | stands: about RTD's data, no entry |
| 9 | D line in the feed, not drawn | truth-line | modelled: 2026-11-01. 1 fault to 0 |
| 10 | 13 of 29 searched routes partly under the Network/Live/Go pill | select-fit | breaks: 2026-11-15 a picked route is framed whole. The 2026-11-28 room-for-controls entry is for the whole-district fit only. Stays |
| 11 | X/Y/Z stop key shown at drawings 2-2.5, letters first at 3 | key-mismatch | stands: 2026-11-25 shows the key whenever a lettered stop is in view and says nothing of when letters draw |
| 12 | 41 flickering route numbers per theme, zoom 12-15 | (phone: flicker) | stands: 2026-11-10 wants numbers; 2026-12-11 lets a number drop before it covers a name, so some absence is by decision, but not a drop that returns within a zoom |
| 13 | 40 controls under 44 pt | target-small | stands as a note: 44 px is decided for the sun/moon button and stop hit areas only |
| 14 | station dot 1.16 mm against 1.25 mm | ink-thin | stands: no entry sets a dot size |
| 15 | no key for line colours and styles | (phone inventory) | stands, and the decisions exist: 2026-11-01 the key opens on demand, 2026-11-05 "Buses", "Trains", "On the map", 2026-11-07 it draws the map's own marks; none reversed. They were written for the continuous map that 2026-11-21 moved to the archive, so whether the sheets inherit them is for the owner |
| 16 | Garrison and Federal Ctr names read as one name | look audit | stands: 2026-12-09 judges a name as its whole label and 2026-11-10 Principle 4 (every label belongs to one thing). No kind raises it |
| 17 | largest clutter jump at drawing 0 to 1 | clutter-jump | stands: 2026-11-06 thins station names until zoom 11 on purpose, which is a jump where marks arrive; a note |

## Map faults that remain (worst first, by the existing severity)

Rules rerun on the build of 2026-12-12 (no-browser families; shape and relations before only, unchanged).

1. **Lines too near in colour** (34 faults, colour-close: E~N, C~G, A~W, and E against some bus classes): breaks the
   purpose of 2026-11-01, which kept official colours as fills so that two lines are not the same colour.
2. **Bus lines off their streets' direction** (26 faults, shape-direction, downtown at drawings 1 and 1.5): breaks
   2026-11-15 and 2026-12-06.
3. **Bus lines off their guide** (7 faults, shape-off): breaks 2026-11-15 and 2026-12-06.
4. **A map that differs by how you arrive** (arrival-differs, browser): breaks 2026-11-17.
5. **Picked routes under the page's own pill** (select-fit, 13 of 29): breaks 2026-11-15.
6. **Notes that stand**: route numbers flickering at zoom 12-15, controls under 44 pt, the stop-group key ahead of its
   letters, station dot 1.16 mm, no line key, two station names reading as one, the clutter jump at drawing 0 to 1,
   RTD's own feed doubts.

Not rerun in this job (browser needed, none on this machine): arrival, label, mark, number, chrome, phone kinds. Their
rows above are from reading the code and the log, and their counts are from the earlier stage notes.
