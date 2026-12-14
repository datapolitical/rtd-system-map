# #82 stage 3 — readable geometry: merge rounding bounded in metres (sheet 3)

Branch `mac/82-street-graph-stage3` at base `4e37feee` (#516 PR #683 and
#451 PR #504 already on main, built on, not undone). `gh` is blocked in
this job (401), so issue #82's text could not be re-read; this work uses
the issue's named places as recorded in `qa/161-recheck-c/` (ramp circles,
terminals/halls, hooks, the 120's loop at Eastlake/124th) and the one
concrete remainder the same code left open: `qa/issue516-after10/REPORT.md`
documents the sheet-3 rounding cut at tight turns as the next step —
Downing/29th drew 37.8 m off its street, displaced by the ±7 px cell
rounding (`rounded`) before any sweep, and the held-turn variant that fixed
it dropped Champa St's street name at zoom 14 in the built lettering plan.

## Change (`scripts/lib/sheets.mjs`, commit `9ba10214`)

- `rounded(path, radius, maxMove)` gains an optional bound: no point ends
  farther than `maxMove` px from where it started. Default `Infinity`
  keeps every other call site byte-identical (rail, final draw smoothing).
- New `SIZES.busRoundMetres: 6`, applied at the two bus-street cell
  roundings only on the zoom 14–15 drawings (`sheet.zoom` 14–15), following
  #516's `busSweepMetres`/`busCornerMetres` pattern: the drawing's own
  smoothing may move a line at most 6 m from its street on the ground.
  Sheet 4 (zoom 16) already drew the turn within metres and is unchanged,
  verified below (sheet-4 measurement identical before/after).

## Tests (fail without the fix, shown)

- `rounding a tight turn moves no point farther than its bound (#82)` —
  without: bounded rounding moves a point **3.52 px** off its street;
  with: ≤1.5 px.
- `on sheet 3 a tight interior turn is drawn on its street (#82)` —
  without: drawn line strays **3.18 px** off its street; with: <2.5 px
  (2.36 px; later fillet/sweep stages move it a little more).
- Targeted suites: sheets + monaco/chambers/route483 strips +
  street-handover + drawn-streets **166/166 pass**; streets,
  streets-rules, zoom-rail-smooth, pair-split, drawn-packs,
  cross-zoom-geometry **79/79 pass**. The strip/handover fixtures that
  flipped under #516's held-turn variant stay green under the bound.
- Real-data lettering plan on the rebuilt sheets: Champa St pin passes
  ("Champa St continues from 14 to 16", `test/lettering-plan.test.mjs`),
  0 overlapping pairs, 0 unrecorded zoom changes — the name the held
  variant cost survives the bound.

## Measurement (real RTD data, `measure.mjs`, same method as #516)

Downtown bbox, every `routes.geojson` bus vertex vs nearest drawn segment
carrying its route. Control reproduced #516's shipped numbers exactly
(sheet-3 >20 m = 223, Downing 37.6 m) before the fix:

| sheet 3 (zoom 14) | before | after |
|---|---|---|
| points >20 m off their route | 223 | **182** |
| Downing/29th (28/38) max | 37.6 m | **16.4 m** |
| 0/11 at I-25 max | 37.8 m | **17.5 m** |
| FreeRide at Union max | 30.3 m | 30.9 m (unchanged) |

Sheet 4 identical before/after (Downing 11.1 m, >20 m = 78) — the bound is
scoped to zoom 14–15 as intended. FreeRide at Union keeps its #516
remainder (station gathering by design; the sweep bound already shipped).

## Pictures

Phone 390×844, Chromium (`browserName: 'chromium'`), real built data,
light and dark, served by `npm run dev` on the assigned port 8788
(stopped by exact PID after captures). 8 places × 2 themes × before/after
= 32 PNGs in `before/` and `after/` (`capture.mjs`, `manifest.json` in
each): Downing/29th (the measured fault), Champa St downtown (the name
the held variant lost), Federal/Colfax z14+z16, Colfax/I-25 z16, Union
Station z14, Civic Center z16, Eastlake/124th z14 — #82's named places
plus the two #516 remainder places.

Read by eye at full resolution: before/after Downing light and dark (the
38 diagonal's hook at the Downing junction is tighter after; geometry
change is ~21 m ≈ 6 px at zoom 14, so the measurement above is the
primary evidence and the pictures confirm no regression), Champa light
and dark after ("Champa St" present, lists legible), Union light/dark
before and after (hall and packs unchanged). No name lost, nothing
covered, in either theme.

## Unmet / honest scope

- This does not close #82 as a whole. Recheck C (`qa/161-recheck-c/`)
  found the parked classic faults (halls, ramp knots, hooks) fixed on
  the current map; the remaining sheet-3 >20 m points (182) are mostly
  the deliberate simplifications already on main: terminal loops drawn
  at the junction (#82 graph rules), far-centreline divided roads (#81),
  and station gathering. Changing those is a product call, not this fix.
- FreeRide at Union (30.9 m) and the residual fillet/sweep displacement
  at tight turns (fixture 2.36 px after this bound) remain; a tighter
  bound was not shipped because each metre removed at the cell rounding
  is geometry the lettering plan re-settles against, and Champa's name
  is the recorded cost of pushing further (#516 after10).
- `gh` blocked: issue text/Done-when could not be re-read in this job;
  commit is `Refs #82`, not `Fixes #82`.
- Full `npm test` (run once, at the end): 1800 tests, 1795 pass,
  3 skipped, 2 file-level failures (`pmtiles-pack`, `pmtiles-warm`:
  `public/vendor/pmtiles.mjs` missing in this worktree copy, the known
  runner-noise family). After `node scripts/vendor.mjs` both files pass
  10/10; neither touches the sheets drawing code.
