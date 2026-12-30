# 2026-12-30: trains that share a number each keep their own row

**The fault.** `vehiclesFromTiles` kept one vehicle per label, so when two trains on different lines carried the same number
(A, B and N run 1, 2, 3; G and R run 21 to 25) only one reached the page. Confirmed live 2:23 pm: 113G 21, 22, 23, 25 and
113B 2 were missing from /live/snapshot while RTD reported them.

**The id.** A row's id (column 0) is the fleet number, as before, for every vehicle except a train. A train is a vehicle whose
own vehicle id is its label behind a prefix (`20261230_113G_113G_21` for label `21`); its row id is `21~` and five base-36
characters of an FNV-1a hash of that vehicle id (`trainRowId` in public/js/realtime.js). Why this: GraphQL (`id`), rtdnerd.com
(`vehicle_id`) and the public feed (`vehicle.id`) all carry that vehicle id and the label, so the id is the same from every source
(checked live 2026-12-30: the same 51 train ids from GraphQL and rtdnerd, and the public feed's 53); it does not depend on a
trip or route table, so it is the same between trips (a train with no trip is a no-trip row with the same id), when another
train with its number comes or goes, and when a trip ends; it is short, so an old page that prints the id still shows the number
first. Buses (vehicle id equal to the label, or not ending in the label) keep the id they had, so nothing about a bus moves. `plainNumber(id)` is the part
before `~`: what a rider sees. A train that changes lines gets a new vehicle id and so a new row id; the date in the vehicle id
could move it at the service-day change (not observed).

**Where the id is used (all traced).**
- Made in: `vehiclesFromTiles` (GraphQL, and rtdnerd.com through it, `nerd.mjs`) and `vehiclesFrom` (the public feed, used by the relay's fallback and by
  `enrichStopsFromPublic`). Dedupe by id: the `seen` set (a vehicle on two tiles' edge is still kept once, the same train has the same id), and the no-trip dedupe
  (`noTripIds`, and a no-trip row is dropped when the same id has a trip).
- `uncertain` and `notripUncertain`: lists of the same ids. `deltaMessage`/`applyMessage` (realtime.js) key the page's rows by id, so two trains no longer overwrite each other;
  seq, tick, `gone` and revisions.mjs carry no ids of their own.
- `enrichStopsFromPublic` matches by id first: before, a train's GraphQL id (`21`) never matched the public feed's long id and the
  fallback by route and trip failed on route names (G against 113G), so trains got no stop; now they match exactly their own row. `enrichSequenceFromTripUpdates` matches by trip and stop: no id.
- `delayFor` (derived.mjs) compared TripUpdate's fleet label with the row id: now with `plainNumber(id)`.
- Route inference (infer-run.mjs, inference.mjs): keyed by the row id; for a train it now holds the unique id, so two same-number trains no longer share a history. Its label for TripUpdate matching is the id, so a train's
  id no longer matches a TripUpdate label (it matched the wrong line's train before). Trains with a trip are not inferred.
- FreeRide tracker, garage flags: keyed by id, buses only.
- `trip.mjs`: keyed by trip id; nothing. `batch.mjs` `compareProbe` and `nerd.mjs` (#1263): compare by the same row id.
- Clients: this repo's map uses the id only as a key (live-state.js); nothing shows it. rtd-live-map shows `Vehicle <id>` on the tap card and sets `label: id` (relay.mjs `vehicleFromRow`);
  it marks vehicles by trip id first (`vehicleKey`), then id; no search or saved link uses a fleet number. Its change (show `plainNumber`) is its own PR. The departures board and the other pages found under ~/code do not read this relay.

**Already-open and installed pages.** The row shape and column count are unchanged. An old page treats the id as an opaque key, so
nothing breaks; its tap card reads `Vehicle 21~0k3ax` for a train until it reloads. Deploy order: this relay change first (trains
appear that were missing, ids change once for trains already shown: one marker rebuild, since pages key markers by trip id there is none), then the
rtd-live-map change. Either order breaks nothing. To undo: `wrangler rollback` to the previous relay version; pages need no change.

**Not changed.** Bus ids, the columns, the message format, `?all=1` extras, the alert rules.
