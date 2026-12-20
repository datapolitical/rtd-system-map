# 2026-12-20: Live relay sends no-trip vehicles on request, direction names, and RTD's occupancy names

Next Ride (roadmap step 2a) needs deadheading buses and each vehicle's
direction. The relay now sends vehicles with no trip to sockets opened with
`?all=1` only (trip null in the row); this map's socket is unchanged. A row
carries GraphQL's `directionName` as element 13. Occupancy was read through
the GTFS-RT spec's names (Empty, ManySeatsAvailable, ...), which RTD's GraphQL
does not send, so every vehicle's occupancy came out null; it now uses RTD's
names (Quiet, MildlyFull, ...), taken from rtd-departures `src/lib.mjs`, which
checked them against RTD's schema. No recorded GraphQL reply was available on
mini to re-check them; the first live reply after deploy is the check. Row
fields and rules: DESIGN.md, "Live data".

Evidence: `test/live-graphql.test.mjs` (injected fetch: no-trip rows,
direction, every occupancy name, snapshot and delta for `all` sockets, and
that ordinary sockets' messages are unchanged).
