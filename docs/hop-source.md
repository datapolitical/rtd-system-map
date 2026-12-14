# City of Boulder HOP: source found, not yet drawn (#353)

The HOP is not in RTD's GTFS (#347). The City of Boulder runs it, funded
with RTD and CU Boulder, operated by Via Mobility Services. This note
records the public source that carries its routes and stops — verified
again on 2026-12-14 — what the build now does with it, and what is still
Chris's to decide in #347. Nothing here is drawn on the map yet.

## The current source: Via's Passio GTFS

- **URL:** `https://passio3.com/viaboulder/passioTransit/gtfs/google_transit.zip`
  (HTTPS, no key or login; served with an `ETag`, no
  `Last-Modified`, so a build fetches it whole and compares
  `feed_version`/`feed_end_date` rather than making a conditional request).
- **Publisher:** Passio Technologies (`feed_info.txt`); agency "Via
  Mobility Services", <https://viacolorado.org>, `info@ViaColorado.org`,
  303-447-2848, `America/Denver`.
- **Catalogue:** Mobility Database source 2395, provider "Via Mobility",
  `is_official: True`, `authentication_type: 0`:
  <https://github.com/MobilityData/mobility-database-catalogs/blob/main/catalogs/sources/gtfs/schedule/us-colorado-via-mobility-gtfs-2395.json>
  Its `direct_download` is the URL above.
- **Format:** GTFS static zip — `agency`, `calendar`, `calendar_dates`,
  `feed_info`, `routes`, `shapes`, `stop_times`, `stops`, `trips`.
  About 215 KB on 2026-12-14.
- **Cadence:** a rolling window about a month long. On 2026-12-14:
  `feed_version` 20260917, valid 2026-12-13 to 2027-01-13 (the
  2026-12-10 check saw 2026-12-09 to 2027-01-09). The calendar inside
  runs to 2027-12-31; the file is regenerated often, so an expired
  window means a stale copy, not ended service.
- **Terms:** none found. `feed_info` carries no `feed_license`, neither
  the city nor Via publishes terms for the feed, and Mobility Database
  lists none. Permission to reuse it is unconfirmed — see "Who to ask".
- **Officialness:** Mobility Database marks it official, but no link to
  it was found on <https://bouldercolorado.gov/services/hop-bus>,
  viacolorado.org or passio3.com/viaboulder. The city's page points to
  an ArcGIS transit-map experience instead. So the evidence it is the
  official feed is the catalogue listing, not the city's own page.

### What it holds (2026-12-14)

Nine Via routes. The two the HOP asks for:

| Route | Short name | Feed colour | Trips | Stops | Shape points |
|---|---|---|---|---|---|
| HOP Clockwise | HOPCW (6097) | `CE5504` | 144 | 29 | 537 (one shape) |
| HOP Counterclockwise | HOPCCW (6098) | `4E0963` | 161 | 31 | 538 (one shape) |

The other seven (Eldo Shuttle, Gold Hill Climb, Lyons Flyer, Mountain
Rides, Nederland, Park to Park, Shelter) are Via services outside
Boulder proper. Weekday midday the feed runs each HOP direction every
12 minutes (30 departures 9:00–15:00), matching the city's stated
12-minute weekday frequency — a useful cross-check that this feed is
the live one. Its stops include "Junction Place & Pearl Street SB",
"Junction Place & Pearl Street NB" and "Pearl Street & Junction Place",
the Boulder Junction serving the route gained on 2025-09-02 (#347).

Prototype plots of both shapes in their feed colours, over the RTD
routes the current build draws in Boulder, are in
`qa/353-hop/hop-prototype-light.png` and `hop-prototype-dark.png`
(numbers read from the pictures: the two directions share most of the
loop and part ways downtown and in the south).

## Sources checked and set aside

- **Trillium/CDOT "Colorado GTFS" index** lists a Via file
  (`data.trilliumtransit.com/gtfs/viamobilityservices-co-us/…zip`) that
  does contain HOP Clockwise/Counter Clockwise under agency "City of
  Boulder" — but its `Last-Modified` is 2024-06-24, its window ended
  2025-03-01, and it has no Junction Place stops. Stale; not a source
  to build from.
- **CU Boulder's feed** (Trillium-hosted, current to 2027) has no HOP.
- **The city's ArcGIS "City of Boulder Transit Map"** is a human-viewed
  map experience, not a stable machine-readable layer a build can
  download unattended.
- **Transitland** returned 401 (API) / 403 (web) in the 2026-12-10
  check, and its public registry has no Via/Boulder County entry.

## What the build does now

`npm run build:data` downloads the Passio feed alongside RTD's GTFS
(`BOULDER_HOP_GTFS_URL` / `BOULDER_HOP_GTFS_ZIP` override the address
and cache, mirroring `RTD_GTFS_ZIP`), summarises it from the feed
itself (`scripts/lib/hop.mjs`: agency, publisher, window and whether
that window covers today, and the routes whose short name starts with
HOP, with each route's trips, stops, shape points and feed colour),
and records it in `public/data/meta.json` as `sources.hop` with
`drawn: false`. The feed itself is never committed (DESIGN.md,
"Zero maintenance"); the summary is rebuilt from the feed every run,
so Via's changes flow through with no code change. A feed that cannot
be read is reported loudly and recorded as nothing — it never fails
the RTD build. HOP routes are selected by the feed's own names, not a
hand-copied route list (`test/hop.test.mjs`).

## Who to ask

Before anything is drawn or shipped, reuse terms and the official URL
should be confirmed with:

- **City of Boulder** — the HOP page's contact is Via Mobility
  Services (`hdispatch@viacolorado.org`, 303-447-8282;
  <https://bouldercolorado.gov/services/hop-bus>).
- **Via Mobility Services** — the feed agency's own address
  (`info@ViaColorado.org`, 303-447-2848).

Ask: (1) is the Passio URL the official feed, and may a public map
redraw its shapes and stops with attribution? (2) under what licence?
(3) whom should the map credit — the City, Via, or both?

## Still to decide (#347, Chris)

1. Is a non-RTD service in scope at all? DESIGN.md's "Data" says the
   network comes from RTD (plus OpenStreetMap); drawing the HOP
   changes that sentence.
2. If drawn, it must read as a City of Boulder service, not RTD's —
   a visibly different kind from RTD's lines, using the same street
   graph, with nothing about the route hardcoded.
3. The name shown: the feed's agency is Via Mobility Services; the
   stale feed named the City of Boulder; riders know it as "the HOP".
4. Scope: only the HOP, or the other Via routes in the same feed too?

Until those are answered, the map shows RTD's Boulder routes only
(`qa/353-hop/site-boulder-light.png` / `-dark.png`, 390×844 at zoom 12:
204, 205, 208, AB, BOUND, FF, JUMP, SKIP — no HOP loop).
