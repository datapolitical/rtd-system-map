# 2026-12-18: terminal-shape self-crossing detector (#891)

The recall diagnosis (`qa/recall-diag-offstreet-slot/REPORT.md`, PR #937)
measured the Classic/recall `terminal-shape` plant caught 0 of 1 on the
current map: no check read terminal polygons, and `SHAPE_CONFIG` recorded
`terminal-outline-self-crossing` as accepted-unmeasured.

`qa/drawn/shapes.mjs` now checks each drawn `terminals` outer ring for a
proper crossing between two edges that do not share a corner
(`self-crossing`, severity 2). A bow-tie ring reads as two overlapping
buildings, so a bay or entrance looks to be where it is not (Principle 1).
Only terminal polygons are judged; simpler rings and touching corners are
quiet.

Evidence: unit tests in `test/drawn-shapes.test.mjs` (planted bow-tie caught,
two simple rings clean); `npm run check:recall` before and after on main
(quoted in the PR) catches the plant without lowering the score, and
`baseline.json` is unchanged because the score does not fall. The
accepted-unmeasured note for the terminal outline is removed.
