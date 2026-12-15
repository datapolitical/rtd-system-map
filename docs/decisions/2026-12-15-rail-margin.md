# 2026-12-15: no extra margin where a bus passes under rail

Chris (2026-12-15, verbatim): 'You screwed something up by putting a margin
around rail lines that have busses running under them'.

Diagnosis on the two reported framings (Empower Field / Decatur-Federal dark;
Union Station / A / N corridor dark): the margin is the `bridge-under` halo in
`public/js/sheets/style.js` — a ground-colour line at the bus street's width
plus 5, drawn over each build `bridge` span (a bus street crossing under rail)
under the rail, so 2.5px of ground showed on each side of the bus street along
the rail, on top of the rail rim's own gap. The rail ink, its casing, and the
bus/pair offsets were not the source.

Fix: the halo drops to the bus street's own rim (+1.6, as `bus-rim`). The rail
rim (the `GAP` per sheet) still separates the tracks and cuts the crossing bus
cleanly, so the pass-under stays legible (Principle 1: nothing a rider acts on
changes — same crossings, same order; Principle 5: one calm mark, no extra
margin; Principle 6: the crossing reads as designed, not padded). No bus, rail
or dash geometry changes; PR #812's dash casing is untouched.
