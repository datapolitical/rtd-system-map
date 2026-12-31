# 2026-12-31: the relay serves RTD's TripUpdate feed at a stable address

**Why.** Chris decided "Transitous should use the relay for live times". Transitous (MOTIS) shows only schedule times for
Denver: its list points at `rtd-denver.com/files/gtfs-rt/TripUpdate.pb`, which now redirects twice (308, then 307) to
`open-data.rtd-denver.com/files/gtfs-rt/rtd/TripUpdate.pb`, and its proxy follows one redirect. Its documents ask for a
permanent address, `Last-Modified`/`If-Modified-Since` support, automated downloads allowed, and `trip_id`, `stop_id` and
`stop_sequence` that match the static schedule of the same name (RTD's own GTFS).

**What the feed contains, and why (measured 2026-12-31 20:03 UTC).** RTD's file that day: 678 trips, 19,552 stop times, 38,048
times, 558,781 bytes; every field in it (header 1-3; entity 1, 3; trip 1, 3, 4, 5, 6; trip update 1-4; vehicle 1, 2; stop time
update 1-5; event time) is one the relay's reader decodes, and no event carries a `delay`, only `time`. 167 stop times are
`SKIPPED`, 3 trips `CANCELED`, 252 trips name a vehicle. The relay holds predicted times for none of the rest: its vehicle
state is about 380 vehicles with one next stop each, and a trip's stop times from GraphQL are fetched only on a tap
(15 s cache, 200 trips). A feed built from that state would lose more than 400 trips and nearly all of the 19,552 stop times. So the feed is RTD's file,
byte for byte, as the relay last downloaded it for its own cycles. There is no encoder: re-encoding the decoded copy would
add a place to lose a field (the reader skips what the map does not use) for no gain, since the relay has no better value to
put in. If the relay one day holds a better prediction for every trip, change that here and say so.

**Time.** The header timestamp is RTD's, the time of the data. `Last-Modified` is that time and the `ETag` is
`"<timestamp>-<length>"`. A copy older than five minutes by its own timestamp is a 503 (`Retry-After: 15`), as is no copy at all; the same bytes are never
given a newer time, and no 304 is given for data it would not serve. Only a download that decodes whole and carries a header time is
kept, and only a newer one replaces it. A cut-off file that ends exactly between two entities would decode whole; RTD writes the file as one blob, so a reader sees
all of it or none.

**Load and cost.** No added request to RTD: the relay already reads `TripUpdate.pb` in every cycle (for the delays, route inference and stop sequences; at most every 15 s, so at
least every 30 s with idle polling on); serving reads what it kept. The copy is stored once per new file so it survives the
object being dropped from memory (one storage write of about 0.56 MB per new file, up to about 2,880 a day, `allowUnconfirmed`
so no pushed message waits for it; a copy over 1.5 MB stays in memory). Each feed request is one Pages Function invocation and, on an edge miss, one
Durable Object request (one storage read when the object was dropped from memory): Transitous asks once a minute, so about
1,440 a day of each; an edge copy kept 15 s bounds the Durable Object to four a minute per Cloudflare location
however many others ask, but not the Function. CPU: the Function and the object only pass 0.56 MB through (no decode,
no encode), a few milliseconds each. Duration: an object with no socket open is eligible to hibernate once the request ends,
so a request bills its own run, under 0.1 s at 128 MB: about 10 GB-s a day (about 300 a month against 400,000 included). Over a month: about 43,000
Durable Object requests (the plan includes 1 million), about 86,000 rows written and 43,000 rows read (50 million and 25 billion included). The
relay's existing load is a cycle every 10 to 30 s around the clock (2,880 or more alarms a day, each with its GraphQL and RTD downloads), so this adds
well under 5% to its requests and under 1% to its duration; these figures are estimates from the documented rates, not a
measurement on the deployed Worker. The Function's allowance is the one number the public can move: anyone can request the address,
and each request is a Function invocation (100,000 a day on the free plan); a rate-limit rule on the path is the remedy if that ever happens.

**Checked** (no deploy): `npm run check:trip-feed` drives the relay's own code here, downloading RTD's file as a cycle does and comparing the
answer with RTD's file downloaded at the same moment, read by protobufjs from Google's official `gtfs-realtime.proto` (dev only).
2026-12-31 20:04 UTC: identical bytes, 678 and 678 trips, 19,552 and 19,552 stop times, 0 missing, 0 extra, 38,048 times compared, 0 different
(median, 95th percentile and largest difference 0 s), `Last-Modified` equal to the header time, 304 for the tag.
Tests (`test/relay-trip-feed.test.mjs`): the same decoder reads delays, a canceled trip, a skipped stop, an added trip, a `NO_DATA` stop, a trip with no live
data, a trip crossing Denver's midnight (`start_date` stays the 30th at 11:58 pm on the 31st) and a start time past 24:00, from a file with a field the
relay does not read, and they come out unchanged; old data, no data, 304s, HEAD, a truncated file, an older file, storage failing.

**Rollback.** The route is new and nothing used it: revert the live map's Pages Function, or roll the relay back; no data or setting changes.
