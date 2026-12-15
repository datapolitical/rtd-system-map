# A short piece through a station junction keeps its street's width (#82)

- 2026-12-15 (#82 stage 3): Within 250 m of a station or Park-n-Ride, a
  street piece under `CLASS_MIN` (200 m) that shares a route and an endpoint
  with a neighbour one class stronger takes that neighbour's class
  (`scripts/lib/streets.mjs`, `smoothClasses`). The `CLASS_MIN` chain stops
  at a junction where more than two streets meet — a station's junction — so
  without this the width stepped down at exactly the place riders transfer.
  Only `cls` changes, upward by one step toward a measured neighbour, so no
  loose end is added, no route is drawn in more pieces, and a long street
  keeps the frequency measured on it. The places are RTD's stations and
  facilities as built; nothing about the network is named in code.
