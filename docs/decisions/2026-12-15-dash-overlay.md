# 2026-12-15: bright dashes on top of the solid line, stitched through junctions (Principles 1, 2, 5)

Chris's decision (2026-12-15 chat, verbatim): 'show the dashes on top of the
other line in a different color so that you can tell there's a regular bus line
there, but you can also tell there's a dashed line on top of it'.

The marked dash (express/airport, frequent steps only) was a thin pale dash
stamped per street segment, so it restarted at every junction and stubbed at
connectors; at the I-25 Express Northglenn/Thornton framing (z~11.75, dark)
and on the Flatiron Flyer it broke up instead of reading as one dashed line
down a solid bus line.

Decision: the solid bus line stays exactly as drawn (its width and ink carry
frequency, Principle 1 — nothing a rider acts on changes), and the dash is
drawn on top of it in a contrasting near-white ink with a ground-coloured
casing dash under it, wider and longer than the old pale dash, in both themes
(Principle 2: readable in light and dark). Frequency gating is unchanged: the
dash appears only where an express or airport bus runs at a frequent step;
where that bus thins out, the solid line remains and the dashes end.

Continuity is fixed in the build, not the style: the dash geometry is stamped
per route (`bus-dash` / `bus-pair-dash` features) by composing that route's
frequent segments through junctions with the same routeLine stitching the
picked-route line uses, stubs dropped. A MapLibre dasharray restarts at each
feature, so per-segment stamping could never run continuous; one stitched
feature per run can. The Key's swatch shows the casing and dash together.
Principle 5: one calm mark, no extra symbols, and the solid line underneath
still reads as one street where crossings meet it.
