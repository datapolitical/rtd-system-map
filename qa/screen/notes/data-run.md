# The no-browser checks together: one full run

`npm run check:screen:data` on 2026-12-12 (America/Denver), on the data built that morning (`public/data`, built 08:19 UTC) and the feed RTD published that day. One core, no browser. Output in `qa/.scratch/screen/data/` (`findings.json`, `summary.json`, `score.json`, `report.md`).

## Run time and memory

Families run one at a time, each in its own process, so the run's peak is the largest family's.

| family | time | peak memory | faults | notes |
|---|--:|--:|--:|--:|
| truth | 3.5 s | 418 MB | 1 | 2 |
| colour | 17.3 s | 950 MB | 34 | 191 |
| shape | 131.4 s | **1951 MB** | 33 | 1671 |
| relations | 327.6 s | 1436 MB | 0 | 625 |
| steady | 9.9 s | 999 MB | 566 | 1240 |
| planted faults (for the pins) | 0.8 s | 197 MB | - | - |
| **whole run** | **490 s (8 min)** | **1.95 GB** (shape) | **634** | **3729** |

Two runs the same day gave 499 s and 490 s and the same findings. The slowest is `relations` (5.5 of the 8 minutes, mostly drawings 3.5 and 4); the largest in memory is `shape` (the finest drawings hold millions of samples).

## Today's counts

By kind (faults / notes): `colour-ground` 552 / 1216 (348 distinct things; see `steady.md`), `colour-close` 34 / 191, `shape-direction` 26 / 0, `shape-off` 7 / 0, `steady-style` 14 / 0, `truth-line` 1 / 0 (line D), `shape-jump` 0 / 851, `shape-loop` 0 / 560, `shape-rail` 0 / 474, `shape-kept` 0 / 304, `shape-join` 0 / 42, `transfer-false` 0 / 56, `relation-crossing` 0 / 7, `relation-position` 0 / 2, `truth-colour` 0 / 16, `truth-drawn` 0 / 2, `feed-doubt` 0 / 8. By severity: 634 faults, 3729 notes. A key is `family|kind|drawing|theme|target`; findings with one key are merged (a count is kept). The baseline (`baseline-data.json`) holds the 634 fault keys. `--against baseline` on the same data: 0 new, 0 gone.

## Data pin score: all found

`pins-data.json`, 9 pins: **8 found, 1 clean, 0 missed, 0 raised where a pin says not here.**

| pin | result |
|---|---|
| d01, d02: downtown off-direction in drawings 1 and 1.5 (within 1.5 km of the downtown centre) | found (1 and 1) |
| d03: no direction fault there in drawings 2, 2.5, 3, 3.5, 4 | clean |
| d04: line D in the feed and not drawn | found |
| d05: express class colour change from drawing 1.5 to 2 | found (4: two classes, two themes) |
| d06: rail lines A, C, G, R under 3:1 against the light ground | found (276 findings) |
| d07: rail E and N too close in colour where they meet | found (8, drawings 0 to 4, both themes) |
| d08 (planted): rail A taken out of drawing 2 | found in the planted run, not in the clean one |
| d09 (planted): rail T given rail B's colour | found in the planted run (distance 0), not in the clean one |

A first run of the scorer missed d07 and d09 because a pin's target pattern (`^E~N$`) was tested against the target and the text together; it is tested against each now (a test pins that). The baseline was written by the first run and is unchanged by the fix (the findings are the same).

## What was not done

- Planted faults in the other families (shape, relations, truth) are in each family's own unit tests, not pins: a plant there needs a changed street or feed file, which is a long run, not a quick one.
- Whether a pin's place for the downtown fault (1.5 km) is the right size: the nearest finding in drawing 2 is 1.8 km away (`shape.md`), so 1.5 km separates them by 0.3 km only.
- The truth family needs the feed: if RTD's site is down the family is `failed` in the summary and nothing else changes.

## On CI

The first run of the "Screen checks (data)" job on pull request 453 (ubuntu-latest, 2026-12-12): **16 minutes in all**. Building `public/data` from RTD's sources took 10 minutes (`node scripts/build-data.mjs`, mostly waiting for ArcGIS), the checks 5 minutes 50 seconds (349 s; shape 95 s at 2.9 GB, relations 233 s, colour 13 s, steady 6 s, truth 2 s), the rest seconds. Result: 8 pins found, 1 clean, 0 missed, 0 raised; 0 new faults and 0 gone against the baseline (the same 634 faults). Because that is over ten minutes, the job now runs only the families whose files the change touches (`qa/screen/data-scope.mjs`): a change to the build, the data, the sheet style, the runner, the pins or the baseline runs all five; a change to one family's own files runs that family and the ones that import it; a change to notes, documents, the browser stages or tests builds and runs nothing. The data build is the larger part, so a run that has anything to check still takes at least ten minutes; it is a pull-request job that reports, not one anyone waits for.

The second run (after the scope step was added; the workflow itself changed, so all five families ran) took 20 minutes 49 seconds: the data build is the part that varies (10 to 15 minutes). Result the same: 8 found, 1 clean, 0 missed, 0 raised, 0 new, 0 gone.
