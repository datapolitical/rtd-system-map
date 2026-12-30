# 2026-12-30: the relay polls when RTD's batch lands

**Measured** (1-second sampling, 4 minutes, about 1:45 pm Denver): RTD's GraphQL changes about 90% of vehicles in one
batch every 10.1 to 11.2 s (average 10.7), not aligned to the clock, two tiles changing together. The relay polled on a
fixed 10 s clock, so a batch waited about 5 s on average and some updates arrived 7 to 12 s old.

**What changed.** With a page connected, GraphQL as the source of the last cycle, and `BATCH_PROBE = "1"`, a cycle does not
start at its alarm. The alarm is set for a lead (1 s, plus whatever arriving late has taught) before the next batch is
due. It then probes ONE tile about once a second, asking only `id label timestamp`, and compares the tile's times with
the stored state. When 50% or more of the tile's vehicles have a new time, the relay fetches everything (16 tiles,
as before) and pushes. One probe is in flight at a time; a probe times out after 3 s.

**Adapting.** The interval is the median of the last 8 gaps between batches that probes saw (gaps outside 8 to 14 s
are ignored; a gap of two intervals counts as two), 10 s until three are known. Nothing is hard-coded to 10.7. If the
first probe already finds the batch the relay was late: it fetches at once and starts 2 s earlier next time (up to 8 s);
a find after more than 4 probes starts it 1 s later again. With no phase yet, or none for 2 minutes, the cycles are
fixed ones and a full fetch that finds a majority of new times starts a guessed phase.

**Falling back.** A hard cap: 14 s after the last batch the full fetch happens anyway. Two failed probes in a row end
the wait and fetch. Three cycles in a row that hit the cap or failed put the relay on the fixed 10 s cadence for 5
minutes, then it tries again. A probe tile with fewer than 8 matched vehicles (overnight) cannot tell a batch from a few
late reports: the cycle fetches at once and the relay stays on the fixed cadence for a minute (the tile is chosen again
from where the vehicles are: the smallest with 30 or more, else the busiest). When GraphQL is not what served the last
cycle, or is backed off, or there is no key, the cadence is the fixed one.

**A fetch that lands mid-update.** The two tiles were seen to change together, so the batch looks atomic. If it is not,
the full fetch finds fewer than half the fleet new. Then one more fetch follows 1.5 s later (once per batch) so the
stragglers are not 10 s late. Each vehicle carries its own report time, so a mixed fetch never shows a wrong position,
only a slightly older one for the stragglers.

**Unchanged.** Idle polling at 30 s (no probes with nobody connected), first frames, the persisted GraphQL back-off,
tick/update/seq (one update per fetch, the same messages), the fallback to the public feed and the Pushover alert
(probes never count as cycles). `BATCH_PROBE = "0"` or removing it: the alarm is exactly 10 s after each cycle, no probe.

**Cost (method of 2026-12-29-relay-always-on.md).** Requests to RTD with a page open: a full fetch is 16 GraphQL tile
requests plus VehiclePosition.pb, and TripUpdate.pb read at most every 15 s, about 17 to 18. Before: one every 10 s
(6 per minute, about 104 requests). After: one per batch (about 5.6 per minute, about 97) plus about two probes per batch
(about 11 small requests per minute, one tile, three fields): about 108 per minute, +4 net, +11 probe requests gross. Duration:
the object waits inside an alarm for about 1 to 2 s more than before per cycle, which is wall-clock time billed at
0.125 GB; at the worst, a page open all hour keeps it running the whole hour, 450 GB-s per hour, about $0.0056 an hour
at $12.50 per million GB-s beyond the 400,000 GB-s a month included, so about $4 a month if a page were open every hour of the
month and nothing hibernated, usually far less. Not measured live: needs a deploy and a watch of the worker's duration.

Not changed: the poll pace with nobody connected, the alert rules, the message format. The Worker is deployed by hand
(`npm run deploy:live`), not on merge.
