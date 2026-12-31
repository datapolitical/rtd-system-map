# 2026-12-30: rtdnerd.com's copy of the vehicles as the first backup

**Turned off the same day** (`RTDNERD_BACKUP = "0"`): 2026-12-30-relay-names-in-fallback.md says why. What follows is how it
works when it is on.

**The order.** GraphQL, then rtdnerd.com's copy (`https://rtdnerd.com/headsign/v1/agencies/rtd-nextride/vehicles`, JSON,
no key, refreshed about every 10 s), then RTD's public 30 s VehiclePosition.pb. rtdnerd's owner approved this use on
2026-12-30 (Chris), so `RTDNERD_BACKUP = "1"` in `live/wrangler.toml`; `"0"` or removing the line is the old behaviour.

**When it is asked.** Only in a cycle where GraphQL failed or is backed off (never with no key, never while GraphQL
works), at most one request per 10 s (a sooner call is answered from the last reply, or not at all), 5 s timeout, no user
agent of ours (the runtime's own).

**When it is used.** Only if the reply's `as_of` is no more than 25 s old (rtdnerd may itself lose GraphQL), is not in the
future, and it holds vehicles. Otherwise, or on any error, the public feed serves as today and a line says why
(`live vehicles: rtdnerd not used (stale 40s)`).

**Same markers.** The rows are made by `vehiclesFromTiles`, the function the GraphQL path uses: the vehicle id is the
label (else the vehicle id), vehicles on the same label collapse to one (A, B and N trains share labels 1, 2, 3; which of them
wins can differ from GraphQL's pick, because that depends on GraphQL's own order), vehicles with no trip go to the no-trip
list, occupancy names are turned into the same numbers. rtdnerd's route ids are GTFS ids (`117N`, `BOND`) where GraphQL
uses short names (`N`, `BOUND`), so they are mapped through the relay's route table (id to upper-cased short name); an id
the table does not know is kept as it is. Stop sequence is filled from TripUpdate as on the GraphQL path. Headsign and
direction name (GraphQL only) are empty.

**The alert.** The cycle is recorded as a public-feed fallback cycle exactly as before, so the Pushover alert still fires
after 24 of 30 (its text still says "public feed"). The log says `source=rtdnerd`.

**Batch timing** is off while this source serves (it needs GraphQL).

**Not shown.** That a fetch from a Cloudflare Worker to rtdnerd.com is accepted: Python's urllib is refused there with a
403, curl and Node's fetch are accepted from mini. The client is not disguised. If it is refused the relay logs
`rtdnerd not used (HTTP 403)` and the public feed serves, which is today's behaviour.
