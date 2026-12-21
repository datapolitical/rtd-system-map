# 2026-12-21: truth plant pins name their own fault

## Context

The no-browser data check (`qa/screen/data-checks.mjs`) was red on main
(#1078, seen during #1067). A full run on the worktree's data, whose sheets
were built 2026-12-17 (before #1001), showed two kinds of red:

- **d01 and d02 raised.** The downtown direction controls were back with the
  same coordinates as the 2026-12-15 baseline, because those sheets predate
  #1001's bounded bus-street tidies. Rebuilding the sheets from the same data
  with the current code makes downtown clean again: nearest judged windows at
  drawing 1 are half 13%, quarter 15%, and at 1.5 half 6%, quarter 4% (the
  thresholds are 20% and 26%), against 19%/33% and 15%/23% before. This was
  a stale local build, not a regression; the controls are unchanged.
- **d20 missed.** The truth-bus-missing plant empties the finest drawing of
  bus routes, and its pin matched the text "is not in the finest drawing".
  Route 131 is in RTD's feed from 2027-01-03, so the truth check's 14-day
  window sees it while the build's 7-day window does not draw it yet
  (`docs/decisions/2026-12-21-screen-nightly-2478.md`, #437). The clean run
  now has that finding too, so the pin could no longer tell its plant from a
  real fault.

## Decision

A truth plant's findings name the plant in `evidence.plant` when the clean
run does not have them (`markPlant` in `qa/screen/lib/data-score.mjs`, used by
`plantRun`). The truth plant pins d10 to d21 match that mark, as d25 already
does for shape-direction.

The pins keep their family, kind, severity and target text; the match only
gains a condition, so it is narrower, not looser. No detector, threshold or
family changed, and the route 131 finding is still reported (and stays in the
baseline difference) - it just no longer satisfies a plant pin.

## Evidence

- Before (2026-12-17 sheets, full run): 1 missed (d20), 2 raised (d01, d02).
- Rebuilt sheets, same pins (full run): 1 missed (d20), 0 raised.
- Rebuilt sheets, with this change (full run): 0 missed, 0 raised; d20
  matched 120 planted findings and 0 clean ones.

The reports and the downtown picture pairs are in `qa/1078-data-check/`.

## Consequences

- The data check can be green while a real truth-bus fault is open, so a red
  pin means the plant itself was not found.
- The baseline was not refreshed here: this run used the live build's data
  copy with locally rebuilt sheets, not a fresh RTD build.
