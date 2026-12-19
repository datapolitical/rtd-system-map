# 2026-12-18: slot detector for part-time lines off their full-time line (#891)

The recall diagnosis (`qa/recall-diag-offstreet-slot/REPORT.md`, PR #937)
measured the Classic/recall `slot` plant caught 0 of 5 by the default scan and
1 of 5 when the checks were pointed at it. No detector emitted `slot`: the one
catch was `off-street` firing incidentally on the displaced part-time line.

RTD draws peak and limited service as a dashed line apart from the all-day bus
lines. When a dashed piece leaves its route's all-day line and comes back, it
draws a street no all-day bus runs on, beside a different street the route does
use: a rider following it waits on the wrong corner (Principle 2).

`qa/drawn/shapes.mjs` now compares each drawn part-time bus line
(`bus-part-time`, `bus-limited`) with its own route's full-time line: the
drawn all-day streets that carry the route, plus the build's non-part-time bus
route features of that route. It reports `slot` (severity 2) at the arc-length
middle of a run of at least 2 vertices farther than 25 m from that line, only
when a vertex within half that distance lies within 2 vertices before and
after the run: a departure that returns, not a line that simply runs far away.
Twenty-five metres sits under the plant's 30 m move and above the data's own
disagreement. It is judged at z17 only, the deepest drawing, where the dashed
and solid lines are finest; judging z16 as well caught the same plants and
doubled the clean findings.

Evidence: unit tests in `test/drawn-shapes.test.mjs` (bounded departure caught;
aligned, under-threshold, non-returning and other-route controls quiet; a
full-time route feature counted but a part-time tier not; z16 quiet).
`npm run check:recall` before (main, 18d54e1ec) and after (this branch,
e17893eb5): `slot` 0/5 to 4/5 in the default scan and 1/5 to 4/5 targeted;
planted faults 35/53 to 40/53 default and 41/53 to 45/53 targeted; 31 clean
`slot` findings on the unplanted build (under 50); nothing worse than
`baseline.json`. The fifth plant is a peak-only route in the mountains with no
full-time counterpart within kilometres, so a rule that compares part-time to
full-time cannot catch it. `baseline.json` records the rise.
