# Screen checks: the same map at every zoom and in both themes

Branch `mini/screen-steady`. Five new kinds for the no-browser screen suite (`qa/screen/steady.mjs`). **All judging below is mine** (the worker's), made against the data or the style, not by the program. Sources are the survey in `notes/map-evaluation.md` (fault and gap numbers there), named beside each rule in `lib/steady-config.mjs`. Run: `node qa/screen/steady.mjs` (no browser, one core).

## Where it stands

| Kind | Rule in one line | Findings (real data) | Judged real | Severity now |
| --- | --- | --- | --- | --- |
| `steady-presence` | a thing drawn, gone at a finer drawing, back at a finer one (`gap`); drawn then gone for good (`dropped`, `dropped-at-finest`); drawn in one theme only (`theme`) | 0 | nothing to judge; a plant on the real data was found 5 of 5 | note (capped) |
| `steady-style` | the same line a different colour at the next drawing in one theme (CIEDE2000 3 or more); a width order that flips (`order`); the widest class changing (`widest`); two lines of one frequency series standing out in the opposite order in the two themes (`theme`) | 14 (all `colour`) | 12 of 12 | fault |
| `colour-ground` | line, station mark, badge or stop dot under 3:1 against a ground, per theme | 1768 (348 distinct thing/ground/theme) | 12 of 12 | fault for rail lines, marks, badges, stop dots; note for bus lines |
| `truth-colour` | a rail line drawn 5 or more (CIEDE2000) from the feed's route colour (light theme); a fault if nearer another route's feed colour | 16 (2 lines x 8 drawings) | 2 of 2 are real differences | note (by definition; the fault arm found 0) |
| `feed-doubt` | the feed breaks a published validator rule (stop over 100 m from its shape; stops under 2 m apart; too fast between stops; short name over 12 characters) | 10 | 8 of 8 distinct, all by the rule | note (always) |

"Real" for a kind is what the brief asks: the finding shows something that is so, checked against the data or the style. It is not "a defect the owner must fix": see "What I could not tell" below.

Control (drawing 4, the finest, run first): `steady-presence` 0, `steady-style` 0, `truth-colour` 2 (the same two lines as everywhere), `colour-ground` 135 notes and 72 faults (light), 105 notes (dark). The last two are not quiet because they test fixed style colours, not a rendering that varies: the same pair fails at every drawing, so the drawing-4 count is the drawing-0 count plus what drawing 4 adds (buildings, hall). `feed-doubt` has no drawing.

## How "the same thing" is matched (`lib/steady-things.mjs`)

| thing | identity | present at a drawing when |
| --- | --- | --- |
| bus route | its name in the `routes` list of a `bus` feature | any bus feature lists it. A merged corridor line lists all its routes, so a route drawn inside a corridor line counts. |
| rail line | the `route` of a `rail` feature | any rail feature has it |
| station mark | the `id` of a `station` feature | a station feature with that id exists |
| station name | the station id in the plan key `station-name:<id>:<n>` | the lettering plan (`public/data/lettering-plan.json`) gives that name a stop on that sheet. Whether it survives collision on a real screen is the browser stages' job. |
| route number | a route name set as a label | a `bus-label` or `bus-stack` carries it: read from the label's `routes` list when it has one, else from its text; only names some drawn bus line lists count. A rail line's `letter` feature counts too. |

First version matched numbers by label text and raised one finding: "83" drawn at drawing 1, missing at 1.5, 2 and 3.5. It was a false alarm of the kind the earlier jobs found: the `bus-label` "83" carries `routes: "83D, 83L"` (one label for two routes; no route is called 83). Matching through the list, and ignoring a text no line names, removed it. A `bus-stack` carries only text, so it can be matched only by name; this is a limit.

## Triage (the judging is mine)

**steady-presence.** No gap, no drop and no theme difference on the real data: the build keeps every route (109), rail line (9), station mark (67), station name (67) and route number (118) from the first drawing that has it to the last. A detector that reports nothing is not proof, so I planted five faults on the real data (rail A removed from drawing 2, station 89 from 1.5, route 15 from the lists of drawing 3, and one station's name from 2.5 and 3): it found 5 of 5 (`gap route:15 @3`, `gap rail:A @2`, `gap station:89 @1.5`, `gap name:1 @2.5`, `gap name:1 @3`). Ten worst cases: there are none.

**steady-style.** 14 findings, all `colour`, 7 lines in each theme: 12 picked (seeded), 12 real. The classes `bus-c30` and `bus-c60` change colour from drawing 1 to 1.5 (CIEDE2000 8.2 light, 7.7 dark), and the express, airport and pair classes (`bus-c30-express`, `bus-c60-express`, `bus-c30-airport`, `bus-c60-airport`, `bus-pair-c60`) from 1.5 to 2 (14.6 to 20.9). In the light theme the express class goes from rgb(154,96,119) to rgb(187,145,160): paler as the rider zooms in; in the dark theme from (181,129,148) to (117,82,95): darker, so weaker in both. The just-noticeable difference is about 2.3. `order` and `widest` found nothing on the real data (planted tests find them).
The first reading of the theme rule, lightness order of two lines, raised 811 findings on 227 distinct pairs (of 12 looked at, 0 real): every one is the dark theme's inverted palette, where a frequent line is darker than the ground in one theme and lighter in the other and stands out as much. Two rail lines have no order that means anything. The rule now compares how much a line stands out (WCAG contrast against the land) and only between bus classes of one series (`bus-c5` against `bus-c60`, not against `bus-c15-express`); it raises 0.

**colour-ground.** 1768 findings, 348 distinct (theme, thing, ground), 12 picked, 12 real. The ratio is WCAG's, on the colour composited at its opacity over the ground; 2.999 does not pass. A station mark and a stop dot have a fill and an outline and pass against a ground if either reaches 3:1; none fails. Of the 348 distinct pairs 319 also fail against the land, which is what rail lines and frequent bus lines have next to them (their rim is the land colour, `rail-rim` and `bus-rim` in `style.js`). The 12 picks are 10 bus lines, 1 rail line (A against the river, 1.54:1), 1 badge (G against water, 1.39:1). Pick 7 fails only against the street (2.97:1; 3.24:1 against the land): an infrequent bus line has no rim, so it sits on the street's own colour, and it counts. Bus lines (all the infrequent classes `c30` and `c60`, between 1.4 and 2.5:1) are a note: they are drawn faint on purpose, and the check cannot say it is a defect. Rail lines and badges under 3:1 (A, C, G, R in the light theme, a fault): the full list is below. Later: the 276 light-theme badge faults were confirmed and repaired by the badge casing (2026-12-14); `notes/colour-ground-triage.md` lists all 276 keys and the regenerated baseline. A limit: with no ground geometry offline, every line is tested against every ground colour, including ones it may rarely cross (a bus line on a bridge over water); 319 of 348 also fail on the land, so the list does not depend on that.

**truth-colour.** Two lines, both in the light theme at every drawing: `W` drawn 14.1 and `B` 13.1 (CIEDE2000) from the feed colour (W drawn rgb(0,118,131), feed 009DAA; B rgb(42,122,0), feed 4E9D2D). The other seven rail lines are exactly the feed colour (0). Both differences are real. I did not find the reason; they are darker than the feed colour, and against the land (#f5f3ef) the feed colours are 2.96:1 (W) and 3.06:1 (B) while the drawn ones are 4.84:1 and 4.88:1, which fits a darkening to read on the light ground, but that is my reading, not something the data says. Nothing falls between 0 and 13, which is what sets the threshold: 5, about twice the just-noticeable 2.3. No line is nearer another route's feed colour than its own, so the fault arm raised 0.

**feed-doubt.** 10 items (8 distinct): 4 `stops-too-close`, 4 `stop-far-from-shape` (two of them the same stop on two shapes), 2 `fast-travel`. Checked against the feed's own files: the four stop pairs have identical or 0.2 to 1.4 m apart coordinates (stops 10101 and 33647 are both at the same point); `fast-travel` 26132 to 17315 is 161 m in 1 s in 116 trips (a time resolution of one minute at both stops), 7: 23700 to 35280 is 495 m in 9 s. All 8 are real by the rule. They are written to `qa/.scratch/screen/steady/feed-doubt.json` with a place, and `feedDoubtNear(items, [lon, lat], m)` lets another check say "the feed is doubtful here"; the runner marks a finding that carries a place (`evidence.place`) with the rules found within 150 m. None of the five kinds' findings carries a place yet, so no finding was marked on this run.

## Rules written from the validator's definitions (not run)

Read from https://gtfs-validator.mobilitydata.org/rules.html on 2026-12-12. Speed limits by route type (km/h): 0 100, 1 150, 2 500, 3 150, 4 80, 5 30, 6 50, 7 50, 11 150, 12 150, unknown 200. Differences from the validator that I know of: it skips some stop pairs (stops of one station) that I do not; its second check for stops over 10 km apart (`fast_travel_between_far_stops`) is not done; stop pairs with no time at one end, or a zero time, are skipped.

## Run time

The whole run (`node qa/screen/steady.mjs`, both themes, all eight drawings, the lettering plan, the feed download of about 21 MB and its 86 MB of stop times) takes 9 to 10 s on one core, peak about 560 MB. `npm test` (all 1243 tests, 17 of them new, in `test/screen-steady.test.mjs`) takes about 82 s.

## What I could not tell

- Whether the colour changes of `steady-style` and the faint infrequent bus lines of `colour-ground` are decisions or defects: both are real by the rule; the rule has no way to know intent. The first is a line that gets weaker as the rider zooms in, which I would call a defect; the second is the style's way of showing frequency and may be right.
- Whether the first 14 `colour` findings are all one decision: they are two (the 1 to 1.5 step for `c30` and `c60`, and the 1.5 to 2 step for the express, airport and pair classes), in two themes.
- Whether the label text a `bus-stack` shows matches the routes under it.

## Tables on the real data

### Findings by drawing and theme (note/fault)

**steady-presence** (0 findings)

none

**steady-style** (14 findings)

| theme | 0 | 1 | 1.5 | 2 | 2.5 | 3 | 3.5 | 4 |
|---|---|---|---|---|---|---|---|---|
| light | · | · | 0/2 | 0/5 | · | · | · | · |
| dark | · | · | 0/2 | 0/5 | · | · | · | · |

**colour-ground** (1768 findings)

| theme | 0 | 1 | 1.5 | 2 | 2.5 | 3 | 3.5 | 4 |
|---|---|---|---|---|---|---|---|---|
| light | 18/72 | 18/72 | 18/72 | 126/72 | 112/64 | 120/64 | 120/64 | 135/72 |
| dark | 18/0 | 18/0 | 18/0 | 106/0 | 92/0 | 96/0 | 96/0 | 105/0 |

**truth-colour** (16 findings)

| theme | 0 | 1 | 1.5 | 2 | 2.5 | 3 | 3.5 | 4 |
|---|---|---|---|---|---|---|---|---|
| light | 2/0 | 2/0 | 2/0 | 2/0 | 2/0 | 2/0 | 2/0 | 2/0 |

**feed-doubt** (10 findings)

{'stops-too-close': 4, 'stop-far-from-shape': 4, 'fast-travel': 2} 

### Every line, mark and badge colour under 3:1 against a ground (ratio, lowest over the drawings)

**light theme**

| what | id | ratio against (ground colour) |
|---|---|---|
| badge | badge-A | buildings #ebe8e2 1.68; hall #dcd8cf 1.45; land #f5f3ef 1.86; landmark #ece4d2 1.63; park #e7ecdf 1.71; river #d3e1ec 1.54; street #e0dcd4 1.50; street #e9e6e0 1.65; street #ebe8e3 1.68; water #d3e1ec 1.54 |
| badge | badge-C | buildings #ebe8e2 1.88; hall #dcd8cf 1.62; land #f5f3ef 2.08; landmark #ece4d2 1.82; park #e7ecdf 1.91; river #d3e1ec 1.73; street #e0dcd4 1.68; street #e9e6e0 1.85; street #ebe8e3 1.88; water #d3e1ec 1.73 |
| badge | badge-G | buildings #ebe8e2 1.52; hall #dcd8cf 1.31; land #f5f3ef 1.68; landmark #ece4d2 1.47; park #e7ecdf 1.54; river #d3e1ec 1.39; street #e0dcd4 1.36; street #e9e6e0 1.49; street #ebe8e3 1.52; water #d3e1ec 1.39 |
| badge | badge-R | buildings #ebe8e2 1.32; hall #dcd8cf 1.14; land #f5f3ef 1.46; landmark #ece4d2 1.28; park #e7ecdf 1.35; river #d3e1ec 1.21; street #e0dcd4 1.18; street #e9e6e0 1.30; street #ebe8e3 1.33; water #d3e1ec 1.21 |
| bus line | bus-c30 | buildings #ebe8e2 2.18; hall #dcd8cf 1.36; land #f5f3ef 1.75; landmark #ece4d2 1.53; park #e7ecdf 1.61; river #d3e1ec 1.45; street #e0dcd4 1.41; street #e9e6e0 1.55; street #ebe8e3 1.58; water #d3e1ec 1.45 |
| bus line | bus-c30-airport | buildings #ebe8e2 2.10; hall #dcd8cf 1.80; land #f5f3ef 2.31; landmark #ece4d2 2.03; park #e7ecdf 2.13; river #d3e1ec 1.92; street #e0dcd4 1.88; street #e9e6e0 2.06; street #ebe8e3 2.10; water #d3e1ec 1.92 |
| bus line | bus-c30-express | buildings #ebe8e2 2.24; hall #dcd8cf 1.93; land #f5f3ef 2.47; landmark #ece4d2 2.16; park #e7ecdf 2.28; river #d3e1ec 2.05; street #e0dcd4 2.00; street #e9e6e0 2.20; street #ebe8e3 2.24; water #d3e1ec 2.05 |
| bus line | bus-c60 | buildings #ebe8e2 2.18; hall #dcd8cf 1.36; land #f5f3ef 1.75; landmark #ece4d2 1.53; park #e7ecdf 1.61; river #d3e1ec 1.45; street #e0dcd4 1.41; street #e9e6e0 1.55; street #ebe8e3 1.58; water #d3e1ec 1.45 |
| bus line | bus-c60-airport | buildings #ebe8e2 2.10; hall #dcd8cf 1.80; land #f5f3ef 2.31; landmark #ece4d2 2.03; park #e7ecdf 2.13; river #d3e1ec 1.92; street #e0dcd4 1.88; street #e9e6e0 2.06; street #ebe8e3 2.10; water #d3e1ec 1.92 |
| bus line | bus-c60-airport-tier-limited | buildings #ebe8e2 2.10; hall #dcd8cf 1.80; land #f5f3ef 2.31; landmark #ece4d2 2.03; park #e7ecdf 2.13; river #d3e1ec 1.92; street #e0dcd4 1.88; street #e9e6e0 2.06; street #ebe8e3 2.10; water #d3e1ec 1.92 |
| bus line | bus-c60-airport-tier-none | buildings #ebe8e2 2.10; hall #dcd8cf 1.80; land #f5f3ef 2.31; landmark #ece4d2 2.03; park #e7ecdf 2.13; river #d3e1ec 1.92; street #e9e6e0 2.06; street #ebe8e3 2.10; water #d3e1ec 1.92 |
| bus line | bus-c60-airport-tier-peak | buildings #ebe8e2 2.10; hall #dcd8cf 1.80; land #f5f3ef 2.31; landmark #ece4d2 2.03; park #e7ecdf 2.13; river #d3e1ec 1.92; street #e0dcd4 1.88; street #e9e6e0 2.06; street #ebe8e3 2.10; water #d3e1ec 1.92 |
| bus line | bus-c60-express | buildings #ebe8e2 2.24; hall #dcd8cf 1.93; land #f5f3ef 2.47; landmark #ece4d2 2.16; park #e7ecdf 2.28; river #d3e1ec 2.05; street #e0dcd4 2.00; street #e9e6e0 2.20; street #ebe8e3 2.24; water #d3e1ec 2.05 |
| bus line | bus-c60-express-tier-limited | buildings #ebe8e2 2.24; hall #dcd8cf 1.93; land #f5f3ef 2.47; landmark #ece4d2 2.16; park #e7ecdf 2.28; river #d3e1ec 2.05; street #e0dcd4 2.00; street #e9e6e0 2.20; street #ebe8e3 2.24; water #d3e1ec 2.05 |
| bus line | bus-c60-express-tier-peak | buildings #ebe8e2 2.24; hall #dcd8cf 1.93; land #f5f3ef 2.47; landmark #ece4d2 2.16; park #e7ecdf 2.28; river #d3e1ec 2.05; street #e0dcd4 2.00; street #e9e6e0 2.20; street #ebe8e3 2.24; water #d3e1ec 2.05 |
| bus line | bus-c60-tier-limited | buildings #ebe8e2 2.18; hall #dcd8cf 1.88; land #f5f3ef 2.41; landmark #ece4d2 2.11; park #e7ecdf 2.22; river #d3e1ec 2.00; street #e0dcd4 1.95; street #e9e6e0 2.14; street #ebe8e3 2.19; water #d3e1ec 2.00 |
| bus line | bus-c60-tier-none | buildings #ebe8e2 2.18; hall #dcd8cf 1.88; land #f5f3ef 2.41; landmark #ece4d2 2.11; park #e7ecdf 2.22; river #d3e1ec 2.00; street #e0dcd4 1.95; street #e9e6e0 2.14; street #ebe8e3 2.19; water #d3e1ec 2.00 |
| bus line | bus-c60-tier-peak | buildings #ebe8e2 2.18; hall #dcd8cf 1.88; land #f5f3ef 2.41; landmark #ece4d2 2.11; park #e7ecdf 2.22; river #d3e1ec 2.00; street #e0dcd4 1.95; street #e9e6e0 2.14; street #ebe8e3 2.19; water #d3e1ec 2.00 |
| bus line | bus-pair-c60 | buildings #ebe8e2 2.10; hall #dcd8cf 1.80; land #f5f3ef 2.31; landmark #ece4d2 2.03; park #e7ecdf 2.13; river #d3e1ec 1.92; street #e0dcd4 1.88; street #e9e6e0 2.06; street #ebe8e3 2.10; water #d3e1ec 1.92 |
| rail line | A | buildings #ebe8e2 1.68; hall #dcd8cf 1.45; land #f5f3ef 1.86; landmark #ece4d2 1.63; park #e7ecdf 1.71; river #d3e1ec 1.54; street #e0dcd4 1.50; street #e9e6e0 1.65; street #ebe8e3 1.68; water #d3e1ec 1.54 |
| rail line | C | buildings #ebe8e2 1.88; hall #dcd8cf 1.62; land #f5f3ef 2.08; landmark #ece4d2 1.82; park #e7ecdf 1.91; river #d3e1ec 1.73; street #e0dcd4 1.68; street #e9e6e0 1.85; street #ebe8e3 1.88; water #d3e1ec 1.73 |
| rail line | G | buildings #ebe8e2 1.52; hall #dcd8cf 1.31; land #f5f3ef 1.68; landmark #ece4d2 1.47; park #e7ecdf 1.54; river #d3e1ec 1.39; street #e0dcd4 1.36; street #e9e6e0 1.49; street #ebe8e3 1.52; water #d3e1ec 1.39 |
| rail line | R | buildings #ebe8e2 1.32; hall #dcd8cf 1.14; land #f5f3ef 1.46; landmark #ece4d2 1.28; park #e7ecdf 1.35; river #d3e1ec 1.21; street #e0dcd4 1.18; street #e9e6e0 1.30; street #ebe8e3 1.33; water #d3e1ec 1.21 |

**dark theme**

| what | id | ratio against (ground colour) |
|---|---|---|
| bus line | bus-c30 | buildings #121924 2.68; hall #243147 1.41; land #0e141d 1.99; landmark #1d1724 1.88; park #101a1c 1.91; river #15202f 1.77; street #131a25 1.88; street #151d2a 1.82; street #1b2535 1.66; water #15202f 1.77 |
| bus line | bus-c30-airport | hall #243147 2.29; river #15202f 2.88; street #151d2a 2.97; street #1b2535 2.70; water #15202f 2.88 |
| bus line | bus-c30-express | buildings #121924 2.63; hall #243147 1.95; land #0e141d 2.75; landmark #1d1724 2.61; park #101a1c 2.64; river #15202f 2.45; street #131a25 2.60; street #151d2a 2.52; street #1b2535 2.30; water #15202f 2.45 |
| bus line | bus-c60 | buildings #121924 2.68; hall #243147 1.41; land #0e141d 1.99; landmark #1d1724 1.88; park #101a1c 1.91; river #15202f 1.77; street #131a25 1.88; street #151d2a 1.82; street #1b2535 1.66; water #15202f 1.77 |
| bus line | bus-c60-airport | hall #243147 2.29; river #15202f 2.88; street #151d2a 2.97; street #1b2535 2.70; water #15202f 2.88 |
| bus line | bus-c60-airport-tier-limited | hall #243147 2.29; river #15202f 2.88; street #151d2a 2.97; street #1b2535 2.70; water #15202f 2.88 |
| bus line | bus-c60-airport-tier-none | hall #243147 2.29; river #15202f 2.88; street #151d2a 2.97; water #15202f 2.88 |
| bus line | bus-c60-airport-tier-peak | hall #243147 2.29; river #15202f 2.88; street #151d2a 2.97; street #1b2535 2.70; water #15202f 2.88 |
| bus line | bus-c60-express | buildings #121924 2.63; hall #243147 1.95; land #0e141d 2.75; landmark #1d1724 2.61; park #101a1c 2.64; river #15202f 2.45; street #131a25 2.60; street #151d2a 2.52; street #1b2535 2.30; water #15202f 2.45 |
| bus line | bus-c60-express-tier-limited | buildings #121924 2.63; hall #243147 1.95; land #0e141d 2.75; landmark #1d1724 2.61; park #101a1c 2.64; river #15202f 2.45; street #131a25 2.60; street #151d2a 2.52; street #1b2535 2.30; water #15202f 2.45 |
| bus line | bus-c60-express-tier-peak | buildings #121924 2.63; hall #243147 1.95; land #0e141d 2.75; landmark #1d1724 2.61; park #101a1c 2.64; river #15202f 2.45; street #131a25 2.60; street #151d2a 2.52; street #1b2535 2.30; water #15202f 2.45 |
| bus line | bus-c60-tier-limited | buildings #121924 2.68; hall #243147 1.99; land #0e141d 2.81; landmark #1d1724 2.66; park #101a1c 2.69; river #15202f 2.49; street #131a25 2.65; street #151d2a 2.57; street #1b2535 2.34; water #15202f 2.49 |
| bus line | bus-c60-tier-none | buildings #121924 2.68; hall #243147 1.99; land #0e141d 2.81; landmark #1d1724 2.66; park #101a1c 2.69; river #15202f 2.49; street #131a25 2.65; street #151d2a 2.57; street #1b2535 2.34; water #15202f 2.49 |
| bus line | bus-c60-tier-peak | buildings #121924 2.68; hall #243147 1.99; land #0e141d 2.81; landmark #1d1724 2.66; park #101a1c 2.69; river #15202f 2.49; street #131a25 2.65; street #151d2a 2.57; street #1b2535 2.34; water #15202f 2.49 |
| bus line | bus-pair-c60 | hall #243147 2.29; river #15202f 2.88; street #151d2a 2.97; street #1b2535 2.70; water #15202f 2.88 |

