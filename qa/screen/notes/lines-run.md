# Screen checks stage 3: lines, ends, marks, bus numbers

Run notes. Thresholds and their reasons are in `qa/screen/config.mjs` (`lines`, `marks`, `numbers`).
The job ran long and stopped short. **What is not done is listed first.**

## Not done / caveats

- **The 25-per-kind judging by eye was not done.** `judged-lines.jpg` and `judged-marks-numbers.jpg`
  hold the random findings (with `.json` keys) but no real / not real / by design rates are given.
  The sheets were made from the grid *before* the wobble trigger changed, so the line-wobble tiles are stale.
  Any rates would be my own judging, not the owner's.
- Only three sheets (wobble worst/best, judged-lines, judged-marks-numbers); no fourth arrival sheet.
  `arrival.mjs` can write one (`contact()`).
- **p04 is found on its own view but not on shot-3** (jagged edges, centreline excess under 0.9 px there).
  An absolute-stray trigger found it but also fired on real route bends (W and A bend 2 to 3 px in RTD's data), so it was dropped.
  A width-spread trigger (`width.sd` about 0.45 css px; drawing 0 gives 0.3 to 0.65, finer drawings 0.17 to 0.30) is the next candidate. Not built.
- The grid was not rerun after the trigger change. Finding counts below are from before it; line-wobble (8) will differ.
- No real phone. Badge distances are good to about ±1 css px.

## (a) Pins and ends

p03-N, p03-C, p03-G and p04 are found on their pinned views. On shot-3: p03-N/C/G found, p04 missed.
End gaps to the badge edge at the regional camera (css px): N 19-20, C 19, G 11.7, T 13, E 14.6, R 10.7, W 7.5 (under the 8 px limit, not flagged).
B at the hub is 19.8 but ground is 0.17, so not flagged (hub ends keep their badge away by design).
Across views the gaps are systematic: 10 to 35 px at drawings 0 to 2, 0 to 6 at some top drawings.
The per-end table for every other line end is in each view's `capture.json` / `findings.json` under `qa/.scratch/screen/` (not committed); it was not tabulated here.

## (b) Wobble

Measured per rail line on the traced centreline against the data geometry projected to the screen (excess = trace maxDev minus data maxDev).
Drawing 0 ripple grows toward the top of its band (T: 0 at bottom, 0.96 mid, 1.98 top css px). Finer drawings stay under 0.5, except G at d3 (1.1) and A at d4 (1.5, probably a local blip).
Triggers: turn share >= 0.15 or excess >= 0.9. Sheet: `lines/wobble-worst-best.jpg` (worst ten and best ten). Worst ten are real ripples (T d0 top, E p04, R d0) plus false alarms (A d4 clean curve, W bends); best ten are clean.

## (c) Plants

15 of 15 plants are found by their detector and gone without it (`plantsC`), including the five new ones
(line-shortened, line-kinked, line-piece-removed, mark-covered, mark-off-line) and name-cut, which now crosses the edge.
`plantHit` was tightened to an exact target match; two earlier "found" plants had been hit by a loose substring match.

## (d) Grid (both themes, budget 150 per theme, seed 2026-W50, 300 views; before the wobble trigger change)

| kind | findings | by drawing |
| --- | --- | --- |
| end-detached | 33 | d0 7, d1 5, d1.5 9, d2 5, d3 1, d3.5 1, d4 5 |
| line-wobble | 8 (stale) | |
| line-gap | 3 | d0 2, d1 1 |
| mark-covered | 120 | d0 101 |
| mark-off-line | 2 | d0 |
| number-rotated | 110 | d2 57, d2.5 16, d3 12, d3.5 15, d4 10 |
| number-sparse | 17 | |

end-detached by theme: 31 both, 2 dark only. mark-covered: 73 both, 22 light, 25 dark.
From a first look at the sheets, not a counted judgement: mark-covered holds real covered marks plus likely false alarms (clipped at the edge, under controls);
number-rotated tiles are mostly street names set along steep lines, by design, though 60 to 90 degrees reads poorly.

## Arrival (`--arrive move` vs `link`)

Compared on the smoke set and shot-1..5: 106 differences (smoke), 121 (shots).
- **Marks differ only at drawing 0** (shot-3 54, shot-4 61, smoke-d0-busy 42, smoke-d0-hub 56). Cause: layer order. After a link the station layer sits above `rail-0` (31 vs 21); after a move it sits below (8 vs 58), so station marks are hidden under rail lines at drawing 0. This matches the phone, which got there by pinching and showed no marks. **A map fault, not fixed here.** It also inflates mark-covered at d0.
- Labels differ from stateful placement: shot-1 bus numbers, shot-4 Boulder and Broomfield and airport plane icons, smoke-d0-busy freeway shield, smoke-d2-hub bus numbers, smoke-d3-hub a place name.
- No difference at d1, d1.5, d2.5, d3.5, d4, shot-2, shot-5.

## (e) Stage 2 and tests

Stage 2 score table holds: 17 found, 1 partly (p07), 1 not reproduced of 19 judged (was 12 found), 0 missed, controls 0 raised.
Shots: 14 found, 4 partly, 1 missed (p04), of 19. `npm test`: 1170 pass, 0 fail.

## (f) Fixtures

`qa/screen/fixtures/pins-records.json.gz` regenerated (35 records, with line records).
The fixture test allows p04 to miss on shot-3 only.
