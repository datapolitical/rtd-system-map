# Terminals found from where lines end (#78, #82 stage 3)

A bus terminal is where buses lay over: where RTD's lines end (Principle 1,
"Nothing a rider acts on is wrong" — the drawing may be tidied, a fact may
not; the fact here is which places are terminals). The candidate set is now
derived from GTFS line ends (`lineEnds`): a facility within 120 m of which
at least three distinct bus lines end (`terminalCandidates` in
`scripts/lib/footprints.mjs`, threshold `TERMINAL_MIN_LINES = 3`). It is no
longer the facility class (`BUS`/`STN`) nor the old first-pass dangling-end
count, so the set moves with RTD's service, not with the drawing (#78).
If GTFS yields no ends at all, the build falls back to the `BUS`/`STN` set
so a feed failure cannot silently undraw every hall. At a rail station
only a bus hall or bus platforms may be drawn, as before.
