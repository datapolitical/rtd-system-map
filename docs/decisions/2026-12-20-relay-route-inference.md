# 2026-12-20: route inference moves into the Live relay

Next Ride's page cannot carry the 9 MB trip index, so the guess for buses RTD
sends without a trip (and for Loop Extra buses, whose route and trip no feed
describes) is made in the relay and sent as three extra columns on `?all=1`
rows. The matcher is a port of rtd-departures `src/trip-inference.mjs`, same
rules and thresholds. The index is built from this repo's own GTFS download
and bundled into the relay (1.5 MB gzipped, loaded on first use). It runs
after the cycle is sent, under a 4 s cap, only while an `all` socket is open;
the map's own page sees nothing different. The route id written is the one
the realtime feeds use, derived from `routes.txt` (a short name that ends its
route id), not a list. Shape and rules: DESIGN.md, "Live data".

Evidence: `test/trip-inference.test.mjs` (ported cases), `test/infer-run.test.mjs`
(Loop Extra, no-trip, stale TripUpdate, index off, wire columns, builder).
