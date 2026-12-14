# City of Boulder HOP: drawn from Via's feed (#353, #347)

The HOP is not in RTD's GTFS (#347). The City of Boulder runs it, funded
with RTD and CU Boulder, operated by Via Mobility Services. This note
records the public source that carries its routes and stops — verified
again on 2026-12-14 — what the build now does with it, and the licence
question that stays open. Chris decided on 2026-12-14 to draw the HOP
now, marked as the City of Boulder's service operated by Via.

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
and cache, mirroring `RTD_GTFS_ZIP`), records it in `public/data/meta.json`
as `sources.hop`, and draws the HOP (both directions as one line) through
the same pipeline as RTD's routes: per-feed representative days,
frequency tiers, street drawing (the two lane-offset shapes merge onto
the street centreline as one loop), stops, directory/cards/search and
departure tables, via the general parser in
`scripts/lib/extra-feeds.mjs` (decision:
`docs/decisions/2026-12-14-extra-feeds.md`). The HOP is credited to the
City of Boulder, operated by Via Mobility Services, in its card, the Key
and the footer. The feed itself is never committed (DESIGN.md, "Zero
maintenance"); a feed that cannot be read is reported loudly and the
RTD build still completes without it. The feed's terms of use remain
unconfirmed — see "Who to ask"; Chris decided to show the HOP now, so
the open licence question does not block the drawing.

## Who to ask

Reuse terms and the official URL
should still be confirmed with:

- **City of Boulder** — the HOP page's contact is Via Mobility
  Services (`hdispatch@viacolorado.org`, 303-447-8282;
  <https://bouldercolorado.gov/services/hop-bus>).
- **Via Mobility Services** — the feed agency's own address
  (`info@ViaColorado.org`, 303-447-2848).

Ask: (1) is the Passio URL the official feed, and may a public map
redraw its shapes and stops with attribution? (2) under what licence?
(3) whom should the map credit — the City, Via, or both?

## Decided (#347, Chris, 2026-12-14)

Show the HOP only, built through a general extra-feed parser so other
routes (e.g. CU Boulder's) can be switched on later with no new code.
It reads as a City of Boulder service operated by Via, not RTD's.
The remaining open item is the feed's licence (above).

