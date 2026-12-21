# #1047: relay trip requests right after a deploy

## What was run

From this worktree, both dev servers on the job's ports:

```
PORT=8792 LIVE_PORT=8793 npm run dev
PORT=8792 LIVE_PORT=8793 npm run dev:live -- --var RTD_GRAPHQL_API_KEY:test-key
```

A WebSocket to `ws://127.0.0.1:8792/live/stream` (the Pages function forwards to
the Live Durable Object) sent `{"type":"trip","tripId":"..."}` as its first
message, with no earlier connection and no waiting. `live/src/trip-inference.json`
was a stub for the server build only (it is git-ignored and was removed after).

## Cold start

- The first snapshot arrived 13 ms after open (the object's stored/GTFS-RT state).
- The trip reply arrived at 124-318 ms, `{"type":"trip","tripId":"...","error":"unavailable"}`.
- The relay log for it: `live trip: failed detail=HTTP 403 backoff=5min`.

So on a cold object the trip request is not gated on the first GTFS-RT fetch:
it went to RTD's GraphQL with the key present and came back with RTD's answer.
With the (deliberately invalid) test key RTD answers 403, which is a key
problem and starts the back-off. Without a key the reply is immediate
`unavailable` (`no-key`), which waiting cannot change.

## Tests

`test/live-trip.test.mjs` on the old code: 11 pass, 2 fail (the no-key log and
the transient-reply retry). On the fixed code, with
`test/relay-trip-cold.test.mjs`: 14 pass, 0 fail.

The retry test: the full query and the base-field fallback both get a bad reply
once, then RTD answers stops. Old code: one `unavailable`, one RTD attempt pair,
and the next trip is blocked by the back-off. Fixed code: the first request
retries, returns stops, and the next trip still asks RTD.

## What is not shown

Production logs from the deploy were not readable in this job (GitHub and
Wrangler auth are blocked), so the incident's exact trigger is not proven. The
cold object and first GTFS-RT fetch are ruled out; a transient GraphQL failure
followed by the silent 5-minute back-off fits the two `unavailable` replies,
and both the retry and the logging above now cover it.
