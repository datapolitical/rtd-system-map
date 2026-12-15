# A part-time excursion is drawn along the all-day line it shares (#82)

- 2026-12-15 (#82 stage 3): A part-time bus route that leaves an all-day line
  it has been following and comes back to the same line within `SNAP_MAX`
  (300 m) is drawn along that line between the two points, so its dashed or
  dotted line shares the solid line instead of wandering beside it
  (`scripts/lib/parttime.mjs`, `snapPartTime`). A point within `SNAP` (12 m)
  of the line is on it. Longer departures are lines of their own and stay as
  drawn. Nothing about RTD's network is named: the all-day line is whichever
  built route the part-time one has been following. This is the rule the
  earlier build had before the street graph; the graph stage did not carry
  it over. It only moves part-time geometry onto an existing line, so a
  route's part ends stay where they were and no loose end is added.
