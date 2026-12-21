# 2026-12-21: the Live relay is the single source of truth for network state

Chris, 2026-12-20: "the source of truth on what's happening on the network
should be on the relay side; the map should just be a view." On `?all=1` sockets
(Next Ride) the relay now sends known trips from RTD's feeds, inference in the
first snapshot, garage flags, the FreeRide target, delay, `positionUncertain`
and a route table. The map's own socket is unchanged. Contract: DESIGN.md,
"Live data: the relay is the source of truth".

Choices worth recording: the garage footprints are data the repo has to carry
(no feed has them); Loop Extra division names likewise; the delay is computed
against the GTFS index because RTD's TripUpdate carries no delay figures; the
route table carries no colours.

Evidence: `test/relay-derived.test.mjs`, `test/infer-run.test.mjs`.
