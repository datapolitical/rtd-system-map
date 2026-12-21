# 2026-12-20: a bus bridge is drawn only where the route's guide runs (#955)

The design-review scorecard (2026-12-19) listed a hard right-angle FreeRide
loop with a doubled casing at Union Station (z16). The loop is real: FreeRide
runs round a block there, and RTD's route guide goes round it too. What was
wrong was the drawing: `busStreets` bridges a short break between two loose
ends that share a route, and one side of the loop was bridged straight across
to the other, cutting the loop short. The drawn side ran up to 30.8 px (28 m)
off its own guide, and the two sides of the loop were drawn as a narrow lens
with their casings on top of each other.

A bridge (and the walk that leads a loose end to a nearby street of its
routes) is now drawn only where the guide of a shared route runs along it,
within 2.5 px, the same distance the drawing uses elsewhere to say a line is
off its source guide (`noded`'s `astray`, DESIGN.md "A short break ... is
bridged"). Routes with no guide are not judged. Where the guide goes round,
the bus goes round, and the loop keeps its width.

The other scorecard places at z14 (I-25/Broadway, Eastlake, Nine Mile,
University of Denver, Belleview, Federal Center, Perry) were checked against
their guides: their jogs, hooks and U-loops are the streets' real shapes, the
drawn line stays within 3.5 px of its guide (the AT airport line up to 10 px
at Belleview, unchanged by this fix), and they are recorded rather than
redrawn. The pictures and measurements are in `qa/955-boxes/`.

Measured on the sheet-4 drawing at Union Station: the FreeRide loop side's
worst distance from its guide fell from 30.8 px to 6.9 px (mean 8.3 to 2.5),
and no other named place got worse.
