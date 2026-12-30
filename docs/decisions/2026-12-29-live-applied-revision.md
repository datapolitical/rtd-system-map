# 2026-12-29 — Let a fleet viewer report its last applied revision

A successful WebSocket send tells the relay what it handed to the socket.
A client can still fail while decoding or applying that change. Missing a
removal can leave a vehicle on the map after it has gone. An unchanged
heartbeat can leave it there.

Keep one shared fleet. A viewer can now opt in with an acknowledgement or
a request to compare its state. Store the sent and applied revisions and
small delivery flags on the socket attachment so they survive hibernation.
A new connection always starts from a complete snapshot. Restricting the
comparison to one socket avoids trusting a cached number from another
connection or another fleet variant.

An acknowledgement can cross a broadcast. Only an explicit comparison
requests immediate repair for a mismatched number. Allow one outstanding
revision and time for its acknowledgement. If the next change was held,
send the newest fleet when the acknowledgement arrives. If the viewer
stops answering, allow one full replacement and then close the socket.
Check the timeout on ordinary polls, including ticks. No new timers,
per-viewer fleets, delta history or RTD fetches are needed.

During a repair the viewer is pending, just as on first open. Recheck the
stored revision after preparing the frame. Share concurrent encoding for
the same fleet revision, poll time, vehicle selection and compression mode.
The snapshot preserves the original vehicle times. A successful repair
says nothing about how recently RTD supplied a position.

The opt-in messages are documented in [Live data](../../DESIGN.md#live-data-rtds-gtfs-realtime-feeds).
The worker tests in `test/relay-revisions.test.mjs` simulate dropped changes,
a poll during gzip, a slow reader, a fresh object and a push-only peer.
Client rollout and phone measurements are separate work.
