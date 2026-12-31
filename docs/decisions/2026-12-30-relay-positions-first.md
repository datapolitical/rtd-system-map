# 2026-12-30: the relay sends GraphQL's positions first

**Measured** (from mini, 2026-12-30, 10 tries): after GraphQL answered, the relay downloaded VehiclePosition.pb (about
47 KB) and then TripUpdate.pb (about 570 KB), one after the other, and only then sent the positions. The two downloads took
a median 0.46 s together and over 1.5 s in 3 of 10 tries. They exist only to fill in each vehicle's next stop (the stop id
from VehiclePosition) and stop sequence (from TripUpdate), which GraphQL's own reply carries only as a stop name.

**What changed.** The two downloads start at the beginning of a vehicle cycle, before the batch wait of
2026-12-30-relay-batch-timing.md, so they normally finish during that wait. A cycle that is not batch-timed starts them as
the cycle starts, with the GraphQL fetch. When GraphQL has answered, each file is used on its own:

1. If this cycle's download has finished, use it.
2. If not, use the decoded copy from an earlier cycle if it is under 45 s old (44.999 s is used, 45 s is not).
3. If there is neither (an object's first cycle, or a copy that has aged out), wait for the download, as before, so a
   first frame still has its next stops. It has its own 10 s timeout. VehiclePosition and TripUpdate now wait together,
   not one after the other.

A download that fails or hangs never delays or drops GraphQL's positions, is never an unhandled rejection, and is never
counted as a GraphQL failure by the source choice or the alert. One file failing or being late leaves the other file's
answer in place: a failed download falls back to the held copy of that file only.

**Downloads start early only when GraphQL is expected to serve** (the key is set, the last cycle's source was GraphQL, and it
is not backed off). A new object, or a cycle after GraphQL failed, starts them once GraphQL has answered, so a failing
GraphQL never costs a download it would not have made before.

**A held copy, this cycle's file, and a new trip.** Rows from a held VehiclePosition copy are cut down before the existing
matching sees them (`onlyUnchangedTrips`, live/src/stop-feeds.mjs): a row stays only if a GraphQL row is on the same trip of
the same route, and the vehicle it names is still on that trip. Route is compared as GraphQL names it (the public feed says
117N where GraphQL says N, through the route table). So a vehicle that has started another trip gets nothing from its old
one, and two trains with the same number on different lines are never confused: no row is matched by vehicle or train number
alone, and since 2026-12-30-relay-train-ids.md each train's row id (`3~tag`) is the same string in both feeds and differs
between trains that share a number, so the id comparisons here stay right.

A download made for this cycle can be older than GraphQL's reply too, because it now starts before the batch wait (up to
about 14 s), and `enrichStopsFromPublic` matches by vehicle id first without looking at the trip. So its rows get a lighter
cut first (`dropRowsOnOtherTrips`): a row is dropped only when GraphQL has a vehicle with the same id on a different trip id.
Only trip ids are compared, never route names, so a missing route table cannot drop a good row. A vehicle GraphQL does not
have, or has on the same trip, passes exactly as before. A vehicle whose row is dropped keeps GraphQL's own stop unless the
file has a row for its new trip. The public fallback (GraphQL failed) is not cut: it has no GraphQL rows to compare with.

**Names are learned from the whole file.** 2026-12-30-relay-names-in-fallback.md has the relay learn what GraphQL calls the
public feed's routes and directions from the trips both feeds name. That learning is given the whole VehiclePosition file the
cycle used (this cycle's download, or the held copy) before either cut above, and joins by trip itself, so a cut never costs a
name (a held row of 101E would be cut while no name is known yet, and the name is learned from it all the same). It sees the
GraphQL rows as GraphQL gave them, with their own route names. If it throws, the stops and sequences still go in and the
positions still go out. `sameRoute` uses the relay's `routeNameOf`, which asks the learned names first and then the route table.

`enrichStopsFromPublic`, `enrichSequenceFromTripUpdates` and `vehiclesFromTiles` are unchanged. A held TripUpdate copy needs
no cut: its sequences are looked up by trip and stop, and a stop's place in a trip does not move.

**One download of each file at a time.** A cycle that begins while a download is still running takes that one over; it never
starts a second beside it. Only the newest decoded copy is kept, never the bytes: the VehiclePosition rows (a few hundred
short rows) and the TripUpdate feed object, which is the one the object already kept for the delays and route inference
(the shared `tripUpdateFeed()` cache, read at most every 15 s, now also what the stop sequences use).

**The backup paths.** The rtdnerd copy (RTDNERD_BACKUP, now "0" in wrangler.toml, so off) used to wait for `tripUpdateFeed()` for
its stop sequences; when it is on it uses the same rule, starting the TripUpdate download beside its own request, using a copy
under 45 s old without waiting, and waiting only when there is none, and its rows are filled in with GraphQL's names as before.
The public fallback (GraphQL failed, no backup) used to download VehiclePosition.pb itself; when the cycle's download began no
more than 5 s earlier it now takes that one, so a failing GraphQL does not add a download, and its rows are at most 5 s older
than a download made at that moment would be. Reused or fresh, the rows get GraphQL's names filled in (`fillNames`); the reused
rows are copied first, so the held copy is never changed by it. After a longer batch wait it
downloads again, as it always did, so in that one cycle a failing GraphQL does cost one extra VehiclePosition download.

**Downloads per cycle (estimated from the code, not measured live).** VehiclePosition: one per cycle, as before.
TripUpdate: before, one direct download per cycle for the sequences plus one every other cycle through the shared cache
for the delays, about 1.5 per cycle at a 10.7 s cadence; now the sequences share that cache, so about 0.5 per cycle. A
sequence can come from a TripUpdate copy up to 15 s older than before; a trip that began in that time shows no sequence for
one more cycle.

**What a rider sees.** Positions reach phones earlier by the time the downloads took, about 0.46 s on a typical cycle and
more than 1.5 s on about 3 cycles in 10 (estimated from the measurement above; the effect on the worker's duration needs a
deploy and a look at the logs). The next stop of a vehicle can be up to one cycle older where a held copy is used; a
changed next stop goes out with the next normal update. No new message to phones.

**A second VehiclePosition download after the batch wait (added the same night).** Measured on the live relay over 20 minutes
after the change was deployed: 11 of 113 updates carried RTD's previous VehiclePosition.pb. All 11 reached the phone within
3 s of the new file appearing; every update 4 s or more after a new file carried the newest one, and none mixed the two. The
cause: the cycle's first download starts before the batch wait, the wait lasts a second to several seconds, and a file
published during it was missed until the next update about 10 s later. Before the change the download started after the wait.

So when the wait has ended and before the full GraphQL fetch, the cycle downloads VehiclePosition.pb once more, alongside
GraphQL. When GraphQL answers it uses the newest copy of the cycle that has finished: the second download if it is in, else the
first, else the existing rules (a held copy under 45 s old, else wait). It never waits for the second when the first is in, so
positions go out no later than before (from the start of the full fetch to the phone: 0.49 s median, 0.59 s at p90). The
first copy used because the second is not in still counts as the cycle's own, so it goes through `dropRowsOnOtherTrips`, not
`onlyUnchangedTrips`. A second download that fails changes nothing; one that finishes late becomes the held copy, as any
download does. Names are learned once per cycle, from the whole file that was used.

The second download is skipped when the first began under 300 ms ago (no real wait happened), when the first is still running
(one download in flight per file), when no wait ran (the fixed cadence, or a wait that returned at once), and when GraphQL was
not expected to serve (no download began at the start of the cycle). TripUpdate.pb (570 KB) is not downloaded twice: a trip's
stop keeps its sequence. The public fallback takes the cycle's newest download (the second if there is one), within the same
5 s; if the second failed and the first is good and began within 5 s, it takes the first. Cost: one more VehiclePosition
download (about 47 KB) in each batch-timed cycle, so about two per cycle instead of one while the relay is batch-timed.

**Unchanged.** Batch timing, idle polling, first-frame rules, the GraphQL back-off, seq, tick and delta messages, the
public-feed fallback's rules, and the alert bookkeeping. The Worker is deployed by hand (`npm run deploy:live`), not on merge.
