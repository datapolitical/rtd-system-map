# #697 — the D line absent from the map: finding

Verdict: **working as designed; no production change.** In the current
GTFS feed the D line is not running as a line. What RTD publishes under
route `101D` is five early-morning one-way pull-out trips a day on the
C Line's track, and the build's generic "positioning" rule — documented
in DESIGN.md ("Trains that aren't a line", decision 2026-11-01) —
correctly keeps them off the map, out of the directory and off station
line lists, while still showing the individual boardable trains in
station departures. A real D (two-way, or serving a station no other
line serves, such as 18th & California) flows through automatically
with no code change; both branches are pinned by `test/stations.test.mjs`.

## Evidence from RTD's data (feed `Sep26-37484-25-26-20261211-135420`, sha256 `f10f761a…`, the feed the live build used)

- `routes.txt`: `101D`, short name `D`, long name "18th&California
  Station to Mineral Station", type 0 (light rail), color `008348`.
- `trips.txt`: **20 trips total** — 5 each on services MT, FR, SA, SU
  (all ending 2027-01-02; the next period's services from 2027-01-03
  have **zero** 101D trips). **All 20 are `direction_id` 1**, all
  headsign "D-Line Mineral", all one shape (`1341612`).
- `stop_times.txt`: each trip is 4 stops — Englewood (04:11–05:55
  departures) → Oxford – City of Sheridan → Littleton / Downtown →
  Littleton / Mineral Ave. Boarding allowed (`pickup_type` 0) at the
  first three. No trip serves 18th & California; the downtown-loop
  stations have no rail trips at all in this feed (DESIGN.md,
  "Station service").
- Block analysis: every D trip is the **first trip of a C Line block**
  (e.g. block `101 11`: D 04:11 Englewood→Mineral, then C all day).
  These are trains getting into position for their first runs.
- RTD's ArcGIS routes layer does carry a `D` feature named
  "18th&California Station to Mineral Station" — but its geometry is
  the same 345-point Englewood→Mineral stub segment as GTFS shape
  `1341612`. Even RTD's map layer draws no D service downtown.

## Where the build decides (all data-driven, no D-specific code)

1. `scripts/build-data.mjs:183` matches the ArcGIS `D` to GTFS `101D`
   (`matchGtfs`), so D enters the build normally.
2. `scripts/lib/stations.mjs:79-83` flags a rail line positioning when
   all its trips run one direction and it stops only where another
   line also stops. Reproduced against the real feed:
   `stationService(...).positioning` → `['D']`; Littleton / Downtown
   lines → `['C']`.
3. `scripts/build-data.mjs:315` drops positioning rail features from
   the drawing; the directory and station cards are built from the
   drawn routes (`scripts/lib/directory.mjs`), so D is absent there,
   and `meta.json` records `positioningOnly: ['D']`.
4. Departures (`scripts/lib/departures.mjs`) keep the trips: at
   Englewood they are the first five southbound trains of the day
   (04:11–05:55; first C southbound 05:40), so removing them would
   state a false "next departure". Live vehicles for undrawn routes
   are already suppressed (`routeOf` in `public/js/realtime.js`).

## Pictures (Chromium, 390×844, real built data; read by eye)

- `legend-light.png` / `legend-dark.png` — network view: letters
  A B C E G N R T W, no D; Union Station chip row likewise.
- `key-light.png` — Key panel.
- `search-d-light.png` / `search-d-dark.png` — search "D Line":
  A Line, CV, 83D, 59 and stops; no D route (correct: none runs).
- `station-littleton-light.png` / `-dark.png` — Littleton / Downtown
  card, Mon 10:07am: C chips only, C departures. Matches Run 3.
- `station-englewood-early-light.png` / `-dark.png` — Englewood card,
  Mon 4:05am: C rows plus the boardable D stubs
  ("D · Mineral 4:11am, 4:41am", plain chip — the train is real,
  the line is not drawn).
- `tap-d-chip-light.png` / `-dark.png` — tapping the D chip filters
  departures to D (works; no dead control).

There are no separate before/after pairs because no production code
changed: the captures are the current, verified presentation.

## Tests

- `node --test test/stations.test.mjs`: 9/9 pass, including both
  positioning branches (one-way-on-shared-stops excluded; one-way
  serving its own station drawn).
- `npm test`: 1815 pass, 3 fail, 3 skipped. The 3 failures
  (`test/pages.test.mjs` sketch, `test/pmtiles-pack.test.mjs`,
  `test/pmtiles-warm.test.mjs`) are pre-existing on this branch —
  this change touches no code (`git diff` empty for tracked files);
  the pmtiles failures are a missing vendored file in the copied
  `public/` data of this worktree.

## Side observation (not #697)

GTFS route `131` (187 trips, next-period services only) is not on
RTD's map layer, so it is reported in `meta.json`
(`gtfsRoutesNotOnMap`) and not drawn — the build's route set comes
from RTD's map layer by design. It has no trips in the current
period, so nothing is hidden today.

Reproduce the data check:

```sh
node --input-type=module -e "
import { loadGtfs } from './scripts/lib/gtfs.mjs';
import { stationService } from './scripts/lib/stations.mjs';
import { readFile } from 'node:fs/promises';
const gtfs = await loadGtfs('https://www.rtd-denver.com/files/gtfs/google_transit.zip');
const stations = JSON.parse(await readFile('public/data/stations.geojson','utf8')).features;
const r = stationService(gtfs.text, stations, { today: new Date('2026-12-14T00:00:00Z'),
  isRailRoute: (rt) => ['0','1','2'].includes(rt.route_type),
  lineOf: (rt) => rt.route_short_name || rt.route_id });
console.log(r.positioning);"
```
