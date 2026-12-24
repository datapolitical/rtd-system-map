# RTD system map

<p align="center">
  <img src="docs/screenshot-light.jpg" width="300" alt="The map on a phone: Denver's rail lines and bus routes around Union Station, light theme">
  &nbsp;
  <img src="docs/screenshot-dark.jpg" width="300" alt="The same view in the dark theme">
</p>

A map of every RTD bus and train line in the Denver region that shows how
often each one comes, not just where it goes. It is built for phones and keeps
working offline after one visit.

**Open it: [map.chrisfnicholson.com](https://map.chrisfnicholson.com)**

To tell people about it, use the [sharing kit](docs/sharing.md): a
one-paragraph description, phone screenshots in light and dark, and a short
post.

This is unofficial. It is built only from RTD's public data and is not
affiliated with RTD.

Corrections are welcome by email at
[map@chrisfnicholson.com](mailto:map@chrisfnicholson.com): tell us the line or
stop and what is wrong, with a screenshot if you can.

## Development

To report a problem or send a change, start with
[CONTRIBUTING.md](CONTRIBUTING.md).

The front page zooms continuously through built drawings, from the whole
district to individual stops. The earlier Classic application is preserved
on the [`classic-archive` branch](https://github.com/datapolitical/rtd-system-map/tree/classic-archive).
Old `/classic/` links redirect to the current map. The development guide
covers the [branches and the longer checks](docs/development.md), and
[docs/architecture.md](docs/architecture.md) shows how the pieces fit
together.

**How it's built: [the design specification](DESIGN.md)**, also [in the
wiki](https://github.com/datapolitical/rtd-system-map/wiki), one page per
section. Every part of the map follows it: what it shows, how it looks and
behaves, and how it's checked.

### Run it

You need Node 22 (`.nvmrc` pins it for nvm/fnm users). Wrangler and
Playwright come with `npm install`.

```sh
npm install                      # also copies MapLibre and the font into public/vendor/
npx playwright install chromium  # the browser the checks use
npm test                         # unit tests, plain Node, no browser
npm run build:data               # downloads RTD's public data into public/data/ (built here, not in git)
npm run dev                      # serves the site at http://127.0.0.1:8788
npm run dev:live                 # the Live relay, on 8789; the site finds it on its own
npm run check                    # current sheet map: health, interactions and old-link redirects
npm run check:sheets             # the longer sheet-map regression checks
```

The maintainer builds and deploys; a contributor opens a pull request and
does not deploy. [CONTRIBUTING.md](CONTRIBUTING.md) covers the first-change
path and the checks a pull request must pass.

For parallel worktrees, set `PORT` and `LIVE_PORT` in both terminals, for example
`PORT=8790 LIVE_PORT=8791 npm run dev` and
`PORT=8790 LIVE_PORT=8791 npm run dev:live`. QA/check commands use `PORT` too;
explicit URL arguments and `CHECK_URL` take precedence. The defaults remain
8788/8789. Each worktree has its own Wrangler discovery registry, shared by
its page server and Live relay, so Live still connects automatically. Inspector
ports are assigned automatically. Stop both servers when finished.

`npm run check` needs `npm run dev` running and Playwright's Chromium
(`npx playwright install chromium`). The current map's checks need no Live relay.
`CHECK_URL` selects a preview instead. See [the checks guide](qa/checks/README.md).

### Design

[DESIGN.md](DESIGN.md) is the source of truth for the objective, audience,
data, map design, interface and milestones. Search it for the part you are
changing; read [the principles](docs/principles.md#principles) first. When a
decision changes, update the document it belongs to — the principles, the
specification (DESIGN.md), the decision log or the measurements
([docs/measurements.md](docs/measurements.md)) — and add a file in
[docs/decisions/](docs/decisions/) (one per change). Nothing about RTD's network is written into the code;
the build derives it from RTD's data.

### Layout

- `public/`: the static site (plain ES modules in `js/`, no framework).
  `public/data/` and `public/poster/` are built with `npm run build:data` and
  deployed with `npm run deploy`; they are not committed, and neither is
  `public/vendor/`. A fresh checkout has none of them until it is built.
- `scripts/`: the build, which fetches, checks and writes the data.
- `live/`: the Live relay, a Cloudflare Durable Object that polls RTD's
  realtime feeds and pushes changes to every open page.
- `refresh/`: the hourly check, run by a timer on our machine
  (`refresh/systemd/`), that sends a phone alert when RTD's data has changed.
  It rebuilds nothing.
- `functions/`: Pages Functions that connect the site to the relay.
- `test/`: unit tests, run with `npm test`.
- `qa/`: the browser and data checks. [qa/README.md](qa/README.md) says which
  folders are current-map checks, which are historical, and which are the
  maintainer's agent tooling.

### Automation (maintainer setup)

These are for the maintainer's own workflow; a contributor does not need them.

- `.github/workflows/agent.yml`, `.github/daily/`, `.claude/agents/` and
  `opencode.json` run scheduled agent work.
- `review/` is the phone review page, and `status/` is the live status page.
  Their data and settings stay outside git.
- `refresh/` sends the maintainer a phone alert when RTD's data changes.
- The maintainer runs `npm run build` (the publish check) and then
  `npm run deploy`; an outside contributor never needs either.
- The `needs Chris` label asks the maintainer for a decision;
  `made by:` records which model did the work.

Every change still follows the rules in [CONTRIBUTING.md](CONTRIBUTING.md),
whatever tool made it.

## Data

- Lines, stations, Park-n-Rides, bus stops and FlexRide zones come from the
  public ArcGIS layers behind RTD's own system map. They are found from RTD's
  published map on every build.
- Frequency, schedules and rail shapes come from RTD's public GTFS feed,
  `google_transit.zip`.
- Live positions come from RTD's public GTFS-realtime feeds, which need no
  key.
- Street addresses use Photon, an OpenStreetMap geocoder. The basemap is
  OpenFreeMap's vector tiles of the district, kept in `basemap/` and served
  by the site.

All of these are public and need no key. Check each provider's terms before
reusing their data.

## How frequency is measured

The map's main number is how often a line comes at midday on a typical
weekday, 9am to 3pm. For each route and direction, the build takes the
typical (median) gap between departures in that window at one place on the
route, and the less frequent direction sets the line's tier: every 15
minutes or better, every 30, or less often. Bus routes are measured stretch
by stretch, so a route that comes every 15 minutes downtown and a few times
a day at its far end is drawn both ways. The typical weekday comes from
RTD's own calendar, skipping holidays and one-off changes. DESIGN.md,
"Frequency and schedules", has the details.

This is a rider's measure, not RTD's service standard, and the two answer
different questions:

- RTD's [Transit Service Policies & Standards](https://cdn.rtd-denver.com/image/upload/v1707247621/service-standards-7-2016_rg0fun.pdf)
  (revised July 2016, the latest version we found) sets *minimum*
  frequencies by type of service and time of day, measured by corridor (all
  routes sharing a segment). Its weekday midday is the same 9am to 3pm. It
  doesn't label any service "frequent": rail and BRT must come at least
  every 15 minutes from 6am to 6pm on weekdays, and local buses at least
  every 30 minutes at rush hours and every 30 or 60 at midday, depending on
  ridership. The map's tier breaks (15, 30, 60 minutes) fall on the
  clock-face frequencies RTD schedules to (section 2.3.4).
- DRCOG's Metro Vision plan counts a stop as high-frequency when it has 96
  or more departures on a typical weekday, an average of one every 15
  minutes across the whole day
  ([data brief](https://drcog.org/sites/default/files/acc/RPD-FL-DATABRIEFFREQUENCY-EN-ACC-24-06-14-V1.pdf)).

So the map can differ from both in two ways:

- **Each route is counted on its own.** Two routes every 30 minutes on the
  same street are drawn as two 30-minute lines, not one 15-minute corridor.
  Whether to combine them is an open question in DESIGN.md.
- **It shows midday.** A route every 15 minutes at noon is drawn as frequent
  even if it comes every 30 minutes in the evening. Its panel also shows
  weekday rush-hour frequency in RTD's own peak periods (6 to 9am and 3 to
  6pm), weekday evening frequency (7 to 10pm), Saturday and Sunday service,
  and the first and last weekday trips.

## Licence

The code is under the [Apache License 2.0](LICENSE), copyright 2026 Chris
Nicholson (see [NOTICE](NOTICE)). The licence covers this repository's code
and docs. It does not cover RTD's data, which the build downloads and never
commits, or RTD's name and marks, which belong to RTD. The QA baseline
screenshots in `qa/checks/` show RTD's data on OpenFreeMap's basemap
(© OpenMapTiles, © OpenStreetMap contributors). `basemap/` holds
OpenStreetMap data from OpenFreeMap's tiles, under OpenStreetMap's Open
Database License (© OpenMapTiles, © OpenStreetMap contributors).

This project is unofficial and not affiliated with RTD.

Changes you send are taken under the same licence (section 5 of the Apache
License).
