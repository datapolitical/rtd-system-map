# 2026-12-15: a route number is not said twice within a screen

Lettering audit F6 (MED, Principles 4 and 5): at street zooms (14–16) downtown,
route-number strings ran along every street and the same numbers repeated four
to six times per screen ("0, 15, 15L, 38, 52, 83L" and neighbours), so the map
read as crowded rather than calm.

DESIGN.md already says "Route numbers are said once, not every block": along
one street, a run's list is labelled no closer than the sheet's spacing. The
gap was across streets: a one-way pair, or two parallel streets a block apart,
each claimed a label for the same routes, and each long run repeated its list
at the spacing until the next block said it again.

Fix (scripts/lib/sheets.mjs, `labelRuns` option `repeats`, passed only for route
lists from `drawSheet`): a list is left off where every route it names is
already named by a list within `SIZES.nameScreen` (390 px, a phone's screen
across) of it. Labels are weighed as they are set, so the first to claim a
number keeps it; a list that adds even one route not named nearby still sets.
This is a drop rule, not a nudge (Principle 4), and it keeps one of each number
nearby rather than thinning the whole area (Principle 5). Street names and
station names are not affected.
