# 2026-12-20: the Live relay answers trip-stop requests

Next Ride's public map reads vehicles from this relay and needs a tapped
vehicle's upcoming stops in one round trip. The relay now answers
`{"type":"trip","tripId"}` on the same WebSocket from RTD's GraphQL
`tripTimes`, with a 15-second shared cache, one in-flight call per trip, a
200-trip cap and a per-socket limit (one request per trip per 2 s). GraphQL
vehicle rows also carry the headsign as element 12. Nothing this map draws
changes. Shape and rules: DESIGN.md, "Live data" (Trip stops).

Evidence: `test/live-trip.test.mjs` (parsing and rejection, cache, in-flight
sharing, error replies, key never in output, departure-field fallback).
