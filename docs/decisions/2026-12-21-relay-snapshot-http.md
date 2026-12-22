# 2026-12-21: the relay serves its snapshot over plain HTTP

A page that opens the Live relay's WebSocket sees no vehicles until the
handshake finishes: 1.4 s on a good 5G link, up to 10 s on a bad one, while the
page's own HTTP/2 connection to the same origin is already open.

The relay object now answers `GET /snapshot` with the frame a new socket gets
as its first message, built by the same code (`snapshotFrame`): gzip bytes with
`?gz=1`, JSON without, and `?all=1` for the no-trip vehicles, route guesses and
route table. `seq` and `at` are inside the frame, so a page that has also
received the socket's first message can drop the older one.

It only reads. It starts no polling, and it answers 404 when the stored state
is more than a minute old, so a page never draws minutes-old positions on this
path; it waits for the socket, which refreshes the state as before.

Nothing about the WebSocket route, its messages or this site's pages changes.
The route is reached only through the Durable Object binding (the RTD Live Map
project's Pages Function caches it at the edge for a few seconds); this site
does not expose it. The Worker is deployed by hand (`npm run deploy:live`), not
on merge.

## Later the same day: a request wakes the relay

Polling stops when the last viewer leaves, so a page opened after a quiet minute got a 404, and its socket's
first message held old positions. Now a request that finds the stored state older than one poll starts a
single poll. If the state is over a minute old, the request waits up to 2.5 s for that poll, then falls back
to the 404. With no viewer by the next alarm, polling stops again. At most one poll is started this way per
poll interval, so requests can't make the relay ask RTD more often than a viewer does.

If the last vehicle poll failed the answer is also a 404: the stored positions may be any age, and the socket's
message already carries the `problem` that says so.
