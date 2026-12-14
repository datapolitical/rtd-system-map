# #685 nightly leftovers (from 2026-12-14) — verdicts and fixes

Base: `1657c51` (#683 report) plus the #579 pointing-name merge already on
`main`. Checked on the local build (real RTD data in `public/data`), Chromium,
390x844 at DPR 3, light and dark, with qa/screen's own capture/measure/detect
(driver adds a `phone390` viewport entry; viewports otherwise untouched).
Cameras: district `8.9/39.8/-104.97` (pin p01-8.9), RidgeGate
`9.3583/39.79534/-105.01159` (screenshot shot-3), held-out
`9.7/39.82/-104.85` (pin p01-9.7-ne). Pictures read by eye in this folder
(`before/`, `after/`, `crops/`); numbers in `measurements.json`.

**Result: every #685 finding is resolved.** Rider pictures at the three
cameras are byte-identical before and after (md5s in the run log): three of
the four groups were detector false alarms against settled design, and the
fourth (Denver label-cut) was already fixed on `main` by #579, with one
small residual bug fixed here. No line, station or vehicle moved; the only
map-code change is that a pointing name's edge box now grows with its
lettering (it can only drop whole slightly earlier, never move).

## Verdicts

### Denver Airport label-cut at the right edge (RidgeGate camera) — already fixed, one residual bug fixed

Not reproduced. At the RidgeGate camera the pointing name's point projects
past the right edge (x≈416 on a 390 phone), `edgeLabels` (#579, whole or
nothing) drops name, arrow and letters together, and the rider pictures
(both themes) show no cut word at the right edge; the detector raises no
Denver cut there before or after. Residual bug found while checking: the
edge box ignored `letteringScale` (the #445 correction was applied to
`coveredLabels` only), so near a band's top a pointing name could show a
sliver cut while its unscaled box still fitted. `edgeLabels` now takes the
same scale `coveredLabels` takes (`public/js/sheets/keepout.js`,
`main.js` passes the scale it already computes). Test:
`test/keepout.test.mjs` "a pointing name clear at its drawing size but past
the edge once its lettering has grown is dropped (#685)" — failed before
(edgeLabels ignored scale), passes after. No visible change at the named
cameras (already dropped whole there).

### Denver Airport label-far (RidgeGate camera; pin p02 at district) — detector false alarm

At the RidgeGate camera the name is dropped whole (above), so there is no
far name on screen. At the district camera the detector fired nearer-other
(own 97.5 px, other 14.9 px, usual gap 24.5 px) both themes. The rider
pictures show why that is not a fault: this is the #579 pointing far-end
name — "Denver Airport" with its arrow pointing along the A Line toward the
end and the A badge under the arrow (`crops/*-district-denver-*.png`, dark
and light; held-out camera shows the same whole on screen). Ownership is
tied by the arrow, which is the design. The detector could never see the
arrow: `measure.mjs` attached icon components by their feature anchor only,
and a held pointer arrow is drawn at anchor+`px`, so no pointer mark was
ever recognised (before: 0 pointer marks in every record; after: 1 at
district and held-out, both themes, still 0 at RidgeGate where the name is
dropped). Fixed in `qa/screen/measure.mjs` (candidates, as labels already
used) and `qa/screen/detect/label-far.mjs` (a pointer within `leaderPx` of
the box settles the distance). Pin `p02` is reclassified `not-a-fault` with
this evidence; on the same saved records it scored `found` with the old
code and `clean` with the new.

### RidgeGate Parkway label-far — detector false alarm

At the RidgeGate camera the rider picture shows no RidgeGate name at all:
it sits under the Key control and is dropped by filter (the glyphs that
appear in the labels-alone pass are a capture-stage artefact; in the rider
picture the trunk runs off the bottom under Key with no name). At the
district camera the detector fired nearer-other (own 24.1 px, other —
Lincoln's bar — 13.1 px, usual gap 24.5 px) both themes. Rider pixels
(`crops/*-district-ridgegate-*.png`): "RidgeGate Parkway" stands east of
the trunk at the usual trunk width with E/R badges directly below it, and
"Lincoln" west of the trunk with its T badge — each name's ownership is
clear at a glance (Principle 4 satisfied). The nearer-other branch bypassed
the usual-gap test the far branch already had (notes/detect-run.md: names
beside a thick trunk sit 20–30 px by design). Fixed in
`qa/screen/detect/label-far.mjs`: nearer-other counts only when the name is
also past the view's usual gap × `far.relative` (unchanged fallback when
too few names judge the usual gap). Yale (pin p11, 17 px vs usual 12 px,
slip 9) is still found; the name-far plant (moved 60 px) is still found and
gone without (identical before/after on the same plant records).

### Alameda / Peoria names-uneven at district — detector false alarm (settled design)

Before: district fired on C/E/T (Lincoln, RidgeGate, Littleton/Mineral
named over Alameda, shown none) and A (Denver Airport over Peoria, none),
both themes — the #683 report's settled outcome restated: drawing 0 names
the hub and each line's far end only (#152/#158); Alameda (T's near end)
and Peoria (R's near end) are first named on sheet 1. Rider pictures show
their marks and line letters at the district, names arriving one zoom step
in. Fixed in `qa/screen/detect/names-uneven.mjs`, mirroring name-missing's
plan rule (#550): a neighbour with no name that the lettering plan does not
name in this drawing is a settled no-name, not outranked. A neighbour drawn
small, or named by the plan here but left unnamed on screen, still flags.
Pin p07 (drawing 1.5) is unchanged on identical saved records: `found
(partly)` before and after with the same targets; the higher-rank-removed
plant is still found (its pre-existing `goneWithout=false` is identical
before and after).

## Counts (qa/screen, 390x844, both themes, three cameras)

Relevant kinds before → after (`measurements.json`): label-far district
4→0 per theme, RidgeGate camera 1→0 per theme; names-uneven district
3→0 per theme, RidgeGate camera 1→0 per theme; label-cut unchanged
(8 unattributed/station own-name notes, none of them Denver — see below).
Pointer marks recognised: 0 before, 1 per district/held-out record after.

## Left as settled design / out of scope (unchanged, recorded so they are not re-filed)

- Jefferson CO Govt-Golden cut by the left edge at the RidgeGate camera
  (rider shows "fferson CO / ovt-Golden"): a station's own name keeps its
  built place at the boundary (#579 decision in DESIGN.md); on a camera we
  chose it is a note, and panning brings it whole. Not a #685 finding.
- Unattributed glyph pieces cut at the right/bottom edge (RidgeGate and
  Lincoln pieces under the Key control at the RidgeGate camera; bottom
  pieces at the held-out camera): in the rider picture those names are
  dropped whole by the control filter; pieces surface only in later
  paint-only passes after the controls are hidden. A capture-timing
  artefact, flagged here because the detector still reports them as
  unattributed cuts. Not Denver Airport, not a rider-visible cut.

## Checks run

- Failing-first tests: `test/keepout.test.mjs` (edge scale) and
  `test/screen-detect.test.mjs` (label-far leader + usual-gap,
  names-uneven plan) — 3 failed before the fix, pass after (commit
  `def1e2cb` records the red step).
- `npm run check:recall` after the detector changes: nothing worse than
  `baseline.json` (known pairs 18/34, planted 29/53 default / 36/53
  targeted, stability 5/5 kinds caught, 5/5 clean controls) — score
  unchanged, baseline not rewritten.
- Pins on identical saved records, old vs new code: p02 found→clean
  (intended reclassification), p11 Yale found both, p07 partly both with
  identical targets.
- Plants on identical saved records, old vs new: identical results
  (name-far found/goneWithout, higher-rank-removed found,
  control-over-name pre-existing false in both).
- Pictures: `before/` and `after/` (district, RidgeGate, held-out ×
  light/dark, 390x844 Chromium) and `crops/` (Denver arrow, RidgeGate
  badges, Jefferson edge; both themes) — all read by eye. Before/after
  rider PNGs are byte-identical at these cameras (detector-side fix;
  label-cut scale change has no visible effect here).
- `npm test` (final): 1799 tests, 1793 pass, 3 skipped, 3 fail — the
  front-page sketch test and the two pmtiles-pack/warm files, all three
  reproduced on the base commit in this worktree before these changes
  (sketch `--t` values differ by one against the copied live data;
  `public/vendor/pmtiles.mjs` is absent here). The runs before the
  fixture/operate follow-ups showed 1791 pass / 5 fail; the two extra
  failures were this change's own p02 pin reclassification
  (`test/screen-fixture.test.mjs`, now status-aware with a #685 comment:
  the saved records predate pointer recognition) and the stale generated
  `qa/operate/COVERAGE.md` fingerprint (regenerated with
  `npm run check:operate -- --write`, one line).
