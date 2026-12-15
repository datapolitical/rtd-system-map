# Terminal loops from where RTD's lines end (#78, #82)

- 2026-12-15 (#82 stage 3): A loop on the bus street graph that a bus line
  ends on is a terminal loop even when no stop or station place is near it.
  The line ends come from GTFS (`lineEnds`: the last stop of each trip each
  way, per route) and are passed to the street graph; an interior node of
  the loop within `END_ON` of an end of one of the loop's own routes makes
  the loop a short end to that point, the shorter way round. Before this,
  the rule needed a stop on the loop or a station or Park-n-Ride within
  `PLACE_NEAR` and `PLACE_ON`, so a layover with no stop on the loop was
  drawn as a turn and went, leaving the line short of where its trips end. A terminal is where lines end (#78); nothing about a particular
  terminal is named here, and RTD's ends moving moves the result.
