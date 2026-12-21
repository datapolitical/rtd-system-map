# 2026-12-19: the bus street graph's tidies are bounded on the ground (#927)

At drawings 1 (zoom 10.9) and 1.5 (11.9) the downtown Denver bus grid was
drawn at angles the diagonal streets do not have, with forks and junctions
that are not there (issue #927; the three pinned groups are the only real ones
of 35, per the 2026-12-18 adjudication). The tidies in `busStreets`
(`scripts/lib/sheets.mjs`) are pixel sizes tuned on the close drawings. On the
wide ones they came to most of a downtown block: a diagonal street was folded
into one a block away, corners that are not there were welded, and the
smoothing window was about a kilometre wide.

`busFoldMetres` (60), `busSnapMetres` (40), `busWeldMetres` (30) and
`busRoundRadiusMetres` (30) now bound the fold distance, the weld snap, the
long weld (which past the tight bound needs a shared route) and the rounding
radius on the ground, as `busPullMetres` and `busRoundMetres` already were
(#516). They apply only where RTD's route guides are drawn: the
whole-district drawing is a schematic overview where a downtown block is two
pixels, and without a guide the older looser strip behavior stays (the tests
pin it). The fold and weld stay above the widest divided road (24 m), so its
carriageways still draw as one line.

Rider consequence: the downtown grid is drawn along the streets a rider's bus
actually uses, instead of showing streets and connections that are not there
(Principle 1).

Evidence: `qa/927-captures/{before,after}/` are phone-viewport captures at the
three pinned places, light and dark, each asserted to have drawn transit.
`qa/927-evidence/shape-fix/summary.json` against the same check on main:
drawing 1's shape-direction findings 10 to 6 and shape-jump 9 to 3, drawing
1.5's shape-direction 3 to 1 and shape-join 8 to 4. `npm test` passes (full
suite, `qa/927-evidence/npm-test.log`). `npm run check:recall` exits 0 with
"nothing worse than baseline.json".
