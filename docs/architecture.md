# Architecture: from RTD's data to the map

This is the short tour of how the repository fits together. The design
reasons are in [DESIGN.md](../DESIGN.md), "Architecture" and "Zero
maintenance"; this page is the map of files and stages for someone about to
change one.

```
RTD public sources                     build on the maintainer's machine
──────────────────                     ────────────────────────────────
ArcGIS layers (the system map) ──┐
GTFS feed (schedule, frequency) ─┼──> scripts/build-data.mjs
basemap/ (committed OpenFreeMap) ┘         │
                                           ├──> scripts/lib/sheets.mjs draws the five sheets
                                           ├──> scripts/sheets.mjs writes public/data/sheet-*.geojson
                                           ├──> scripts/basenames.mjs plans the ground's place names
                                           ├──> scripts/tiles.mjs cuts sheets and ground into public/tiles/
                                           ├──> scripts/live-tiles.mjs writes the relay's tile grid
                                           ├──> scripts/pack-tiles.mjs packs the tiles into PMTiles
                                           └──> scripts/poster-build.mjs records the opening view
                                                    │
                                                    v
                                           public/ (static site) ──> npm run deploy
                                                    │
public/js/sheets/ (plain ES modules)  <─────────────┘
        │
        └──> /live/stream ──> live/ (Cloudflare Durable Object)
                              polls RTD's GTFS-realtime feeds and pushes changes
```

## The stages

1. **Fetch and check.** `scripts/build-data.mjs` discovers RTD's current
   ArcGIS layers and downloads its GTFS feed. It fails without writing when
   the sources disagree, so a bad update never replaces the live site.
2. **Frequency and schedules.** The build measures how often each line comes
   from GTFS, builds each stop's timetable, and writes the summary for other
   times of the week. Nothing about a route, stop or service date is written
   in the code.
3. **Draw the sheets.** `scripts/lib/sheets.mjs` draws the five scales, and
   `scripts/sheets.mjs` writes one GeoJSON sheet per scale plus the route
   lines used for selection. `npm run build:sheets` reruns this stage from the
   data already on disk.
4. **Plan the place names, then cut the tiles.** `scripts/basenames.mjs`
   places the ground's city, town, district and neighbourhood names against
   every drawing, at one centre and side each, and writes
   `public/data/basenames.json`; `scripts/tiles.mjs` turns the sheets, routes
   and the committed basemap into `public/tiles/`, baking that plan into the
   ground's place features on the way. `scripts/pack-tiles.mjs` groups them
   into a few PMTiles archives so a phone downloads small pieces.
5. **Record the opening view.** `scripts/poster-build.mjs` records the just
   built site so the first paint follows the drawing it goes with.
6. **Publish.** `npm run build` runs the publish check against what is on
   disk; `npm run deploy` runs that check again and uploads `public/` to
   Cloudflare Pages. A merge publishes nothing.
7. **Live.** `live/` is one Durable Object. While anyone has Live open it
   polls RTD's realtime feeds and pushes each change over a WebSocket;
   `functions/` connects the site to it. The page computes Live tiers from the
   schedule summary, so the server never does per-visitor work.

## Where to change what

| Change | Start here |
|---|---|
| A drawing rule or label placement | `scripts/lib/sheets.mjs`, then `npm run build:sheets` |
| The interface or a panel | `public/js/sheets/` and `public/js/panel/` |
| Live vehicles, alerts or the relay | `public/js/live*.js`, `live/src/` |
| Fetching or checking RTD's data | `scripts/build-data.mjs`, `scripts/lib/` |
| A browser or data check | `qa/` ([guide](../qa/README.md)) |
| What the map should show | [DESIGN.md](../DESIGN.md) |

## The offline part

The site is served as static files and works offline after one visit. The
service worker and the built data live under `public/`; `public/data/`,
`public/tiles/`, `public/poster/` and `public/vendor/` are built and are not
committed. A fresh checkout has none of them until `npm run build:data`.
