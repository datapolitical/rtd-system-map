# #347 — Boulder: the HOP is not in RTD's data. Decision package.

**No production code or data was changed for this issue.** Adding the HOP
means either asking RTD to publish it in the feeds this build already
follows, or teaching the build a second agency's feed — a scope and
maintenance decision only Chris can make (DESIGN.md, "Zero maintenance",
Rule 1; Principles 1 and 3). This folder is the evidence he needs to decide:
measured numbers, the gap on today's map in pixels, and a labeled mockup of
what adding it would look like.

**Recommendation (mine, for Chris to overrule): Option C, HOP only** —
merge Via's two HOP GTFS routes into one "HOP" route, static map first,
Live second, discovered via a feed catalog rather than a hardcoded vendor
URL. Rationale and the cheaper alternatives are in §5–§6; the exact
questions to answer are in §7.

---

## 1. What the HOP is

- **Boulder Circulator**: a bright-orange loop bus, clockwise
  and counterclockwise, through Downtown Boulder Station, Pearl Street,
  Boulder Junction, 29th Street Mall, CU Boulder / the Hill and Folsom
  Field. Debated since 1994; provided by the **City of Boulder**, operated
  by **Via Mobility Services**, funded in partnership with **RTD and
  CU Boulder** (City of Boulder, "HOP Bus" page).
- Fare $2.75, and the same fare is a 3-hour pass that transfers to RTD
  routes — it is fare-integrated with RTD, not a private shuttle.
- Ridership (City of Boulder, 2024 fast facts): **545,487 rides, ≈1,490/day**
  — the size of a mid-table RTD bus route.
- Geometry (measured from Via GTFS shapes, §3): one loop of **9.08 km
  clockwise / 9.10 km counterclockwise**, bbox
  lon −105.284…−105.251, lat 40.005…40.024. **60 unique stops**
  (30 clockwise trips' stops, 32 counterclockwise, with shared stops).
  The two directions coincide within 10 m for 69% of the clockwise shape,
  so on a map it is essentially **one loop line**, with split sections
  where the directions take different streets (College Ave/9th St vs
  18th St/Euclid/Colorado Ave around CU; Walnut St vs Pearl St at the
  Boulder Junction detour added 2 Sep 2025).
- Streets it runs on that today's map draws with no line at all or only a
  crossing line: Pearl St (9th–30th), Walnut St (14th–32nd), Folsom St
  (Canyon–Colorado), 9th St/College Ave, Euclid Ave/18th St, Colorado Ave,
  Pearl Parkway/Junction Place (new, Sep 2025).

## 2. Proof it is absent from the data this map is built from

Checked 2026-12-14 against the live build (`public/data/meta.json`, built
2026-12-12) and against RTD's sources directly:

| Source | Result |
|---|---|
| RTD ArcGIS routes layer (`RTD_GIS_Current_Runboard/FeatureServer/4`, the layer the build discovers from RTD's Experience item) | 131 features; `ROUTE LIKE '%HOP%'` → **0** |
| RTD GTFS (`google_transit.zip`, downloaded 2026-12-14; SHA-256 `f10f761a…ab3`, **identical to the built `meta.json`**) | 131 routes; no HOP/HOPCW/HOPCCW; SKIP, BOUND, JUMP, DASH are present |
| Built map data (`routes.geojson`, `directory.json`, `meta.json`) | 118 routes in the directory, none HOP; `unmatched.gtfsRoutesNotOnMap` is only `["131"]` — HOP is in neither feed, so nothing in the build even reports it missing |
| RTD realtime (`open-data.rtd-denver.com/.../VehiclePosition.pb`, sampled 2026-12-13 ≈22:20 Denver, after HOP's last Sunday trip) | 240 vehicles, no HOP route ids — inconclusive for daytime, see §6 |

RTD itself treats the HOP as external: its public schedules list carries
"route HOP — HOP Bus" linking **out** to bouldercolorado.gov/services/hop-bus,
whereas SKIP/BOUND/JUMP link to RTD's own schedule pages.

## 3. Where good HOP data does exist

Two independent public sources agree on the loop:

1. **Via Mobility Services GTFS** (publisher Passio), catalogued in
   Transitland Atlas as `f-9xj5s-viamobilityservices~co~us` and on the
   Colorado GTFS download site. Downloaded 2026-12-14:
   feed `20261213–20270113`, version `20260917`, 9 routes total.
   HOP is two routes: `6097 HOPCW` (colour `CE5504`) and
   `6098 HOPCCW` (`4E0963`), shapes of 537/538 points, 9.08/9.10 km
   (shape_dist_traveled), 60 stops between them.
   It also publishes GTFS-realtime (vehiclePositions / tripUpdates /
   serviceAlerts on the same Passio host) — sampled 2026-12-13 ≈22:20
   Denver it returned an empty header-only feed, consistent with service
   having ended for the night; a daytime sample is still owed (§6).
2. **City of Boulder ArcGIS** `trans/TransitRoute` MapServer, layer 5
   "HOP": 2 features (Clockwise/Counter Clockwise, ROUTETYPE Local),
   lengths 29,031 ft / 29,802 ft (8.85/9.08 km), Clockwise last edited
   2025-09-15, Counter Clockwise 2026-12-11 — i.e. maintained, and current
   with the Sep 2025 Boulder Junction expansion. Its `RTDSCHEDULE` field
   points at the City HOP page.

### Frequency, measured from the Via GTFS (not copied from publicity)

Computed from `trips.txt`/`stop_times.txt`/`calendar*.txt` per direction:

| Day kind | Trips/dir | Midday headway (9:00–15:00) | Notes |
|---|---|---|---|
| Typical weekday (Wed 2026-10-14, in session) | 67 | **12 min** (59 of 66 gaps exactly 12) | 7:00–19:xx, then 22 min to ≈21:20. Tier under `tierOf` (≤15): **frequent** — same step as SKIP (10 min) |
| Saturday (2026-12-12) | CW 39 / CCW 56 | CCW **15 min**; CW alternates 15/30 (median 22.5) | ⚠ Asymmetry — see flag below |
| Sunday (2026-12-13) | 38 | **23 min** (tier: every30) | |
| Winter/summer break weekdays | — | weekday service **removed** by calendar exception; Saturday pattern substituted (2026-12-14,15,16,17, 21–25, 28–31, 1 Jan) | ⚠ 2026-12-14 is itself a break day |

Two flags for whoever builds it:

- **Saturday clockwise looks wrong in the feed** (15,30,15,30… departures):
  either a real resource pattern or a GTFS bug. The City's Saturday
  timetable page needs checking with Via before the Saturday tier is
  trusted. Nothing about the weekday picture depends on it.
- **Representative-date choice must be per feed.** The build's
  `representativeDates()` (`scripts/lib/gtfs.mjs:122`) skips any date with
  a calendar exception, so run on the Via feed alone it would pick an
  in-session weekday (12 min — the honest "typical weekday"). But if Via
  trips were measured on *RTD's* representative dates (weekday
  2026-12-14 in the current build — a CU winter-break day), the HOP would
  be measured on its Saturday pattern and drawn a tier too quiet on
  streets it shares with nothing else. A December build is exactly when
  this bites.

## 4. The gap on today's map, in numbers and pixels

### Numbers (measured 2026-12-14, built `routes.geojson` vs Via shapes)

Point-to-segment distance from every HOP shape point to the nearest RTD
route geometry in the built data:

- Clockwise: **27.9% of its 9.08 km within 25 m** of any RTD line
  (2.53 km); median distance to an RTD line **123 m**.
- Counterclockwise: **19.0% within 25 m** (1.73 of 9.10 km); median **138 m**.

Stops: of the 60 unique Via HOP stops, only **8 are within 50 m of an RTD
stop, 20 within 100 m, 38 within 200 m**; the farthest is College Ave &
9th St, 528 m from the nearest RTD stop (Broadway & University Ave).
So stops cannot be borrowed from RTD's stop layer — they would have to
come from Via's `stops.txt` (or HOP would draw with no stops of its own).

### Pixels (390×844, Chromium, light and dark, real built data — read by eye)

Files in this folder; `before` is the shipped map today, `mock` is the
same view with the Via loop overlaid at runtime (no production change).

- `boulder-loop-z12.5-light-before.png` — at the loop zoom the whole
  HOP rectangle is blank except the lines that cross it: Canyon Blvd
  (205, AB, BOLT), Arapahoe Ave (JUMP), Broadway (the maroon
  204/225/AB/DASH/FF/GS/SKIP pack), 28th St (AB, FF) and Bound on 30th.
  The BOULDER town label sits in the empty middle where Pearl St runs.
- `boulder-detail-z15-light-before.png` — in detail, **Pearl St, Walnut
  St and Folsom St are named streets with no transit line on them**
  (the only mark on Pearl is FF's badge at its 29th St terminus).
  A rider standing on Pearl & 20th sees the nearest drawn line a block
  away on Canyon or 28th.
- `boulder-loop-z12.5-light-mock-hop-frequent.png` /
  `…-dark-mock-hop-frequent.png` — the loop as one frequent bus line.
  It fills exactly the blank rectangle, crosses SKIP at Broadway and
  Downtown Boulder Station, and meets BOUND/JUMP/205 where it should.
  Two honest artifacts: (a) raw Via shapes are lane-offset, so on Pearl
  and Folsom the mock draws a pale **double line** — production bundling
  (`scripts/lib/stretches.mjs`) would merge CW+CCW onto the street
  centreline like every other two-way street, so a shipped HOP would
  look calmer than this mock; (b) the Sep 2025 Junction Place/Pearl
  Parkway detour reads as a small kink east of Bound at z12.5 — real
  geometry, but a candidate for the low-zoom simplification the build
  already applies elsewhere.
- `boulder-loop-z12.5-dark-mock-hop-via-colours.png` — the same loop in
  Via's own GTFS colours (CW orange under CCW purple, hence mostly
  purple where they coincide). Buses on this map are **not** drawn in
  route colours (tier ink carries them, DESIGN.md "Hierarchy"), so this
  shot exists only to show the CW/CCW split sections; it is not a
  proposed look.

## 5. Options

| | A. Leave it out (status quo) | B. Ask RTD to add HOP to its ArcGIS + GTFS | C1. Add HOP to the build, static only | C2. C1 + Live from Via's realtime | D. Add all of Via / all Boulder locals |
|---|---|---|---|---|---|
| What riders get | Boulder core as today; Pearl/Walnut/Folsom show no bus (see §4) | A correct HOP with **zero** new code paths if RTD publishes it — it would flow through discovery, frequency, Live and departures automatically | HOP drawn at its true frequency (weekday frequent), named in route lists/search/panels; no live vehicles | C1 plus HOP buses in Live/Go from Via's GTFS-RT | Also Eldo, Gold Hill Climb, Lyons Flyer, Mountain Rides, Nederland, Park-to-Park, Shelter (Via's other 7), and by the same logic CU's Stampede/Williams Village |
| Maintenance | None | None for us; depends on RTD's priorities and timetable | A second feed to watch: catalog discovery, its calendar quirks (§3 flags), a vendor URL that can move. Build must fail loudly if the feed vanishes (Rule 3) rather than silently dropping the loop | C1 plus a second realtime source in the relay | Every new source multiplies the above; Stampede has no GTFS in Via's feed at all, so D is really two more feeds |
| Live/departures truth | — | Complete if RTD publishes (their RT/GraphQL would need to carry it too) | Departures panels can be built from Via `stop_times`; Live would show a frequent line with **no vehicles ever** — a Principle-1 wart to label honestly or accept | Complete: Via publishes vehiclePositions/tripUpdates; the relay (`live/src/worker.mjs`) gains a second pb source merged into the same state | Same problem ×7–9 routes |
| Effort (agent time, rough) | 0 | An email + waiting; re-check sources quarterly | ~2–4 days: second-feed source in `scripts/build-data.mjs` + catalog discovery + per-feed representative dates, geometry from `shapes.txt` through the existing stretch bundling, stops merge (60 stops), directory/search/panel URL (City HOP page, not an RTD nextride link), departure tables, Key text, sheets/tiles/poster rebuild, tests, light+dark Boulder captures | C1 + ~1–2 days: relay merge, route/trip mapping (6097/6098 → HOP), Go/Live pixel checks| Weeks; seasonal routes (Eldo/P2P run May–Sep only) and mountain routes overlapping RTD's NB need their own calls |
| Risks | The map's opening promise is "all of Denver's transit"; Boulder's most frequent streetcar-free corridor is missing, and Pearl St — downtown's main street — shows nothing | RTD has so far chosen to link out rather than publish; may never do it | Saturday-CW data flag (§3); license/attribution for redistributing Via shapes/stops is **unconfirmed** (§6); low-zoom Junction kink | Relay complexity; Via RT pauses silently = HOP vanishes from Live while the static line remains | Scope with no stopping rule: if Via, why not Stampede (10-min weekday CU shuttle), Transfort, etc.? |

**On scope, a defensible line exists for HOP-only:** the HOP is a public,
fare-integrated city route that RTD co-funds and lists on its own
schedules page. CU's Stampede/Williams Village are university-internal
shuttles (weekday-only, no public fare); Via's other routes are mountain/
seasonal services, several overlapping RTD's NB. "Public routes RTD
co-funds or lists" is a criterion that stops somewhere; "every bus in
Boulder" is not.

## 6. Unverified — must be settled before any build (whichever option)

1. **License.** Via's `feed_info.txt` carries no license. Transitland/BTS
   listings describe the agency feed as CC-BY-3.0; that needs confirming
   with Via/City of Boulder before shapes/stops are redistributed in a
   public build, and attribution wording agreed.
2. **Saturday clockwise** 15/30 alternation (§3) — confirm with the City
   timetable / Via.
3. **Daytime realtime.** Sample Via's vehiclePositions at midday, and
   check whether RTD's daytime pb/GraphQL also carries HOP vehicles
   (the 2026-12-13 ≈22:20 sample was after service ended: 240 RTD
   entities, no HOP; Via's feed empty — both inconclusive for midday).
4. **Catalog discovery target.** Transitland Atlas DMFR
   (`passio3.com.dmfr.json`) currently names the Passio URL. A build rule
   "follow the catalog to Via's current GTFS, fail if ambiguous" keeps
   Rule 1's spirit; the exact catalog (Transitland Atlas vs Mobility
   Database) is a build-design choice for the implementation issue.
5. **Route URL / panel.** Via routes carry no `route_url`; the panel link
   would be the City HOP page (the same link RTD's schedules list uses),
   with fare/service wording from the City, not RTD's.

## 7. The decision — questions for Chris

1. **Add the HOP at all?** (A: no — accept the §4 gap; C: yes.)
2. **Scope:** HOP only (recommended criterion: public routes RTD co-funds/
   lists), or a wider "all Boulder locals" rule (D — Stampede included)?
3. **Source:** build the second-feed path now (C), or email RTD first and
   only build if they decline (B)? — B costs nothing to try and, if it
   works, deletes the whole second-feed problem permanently.
4. **Live in v1?** Static-only first (C1, honest label), or wait until
   Via realtime is merged too (C2) so Live never shows a vehicle-less
   frequent line?

## 8. Method / reproducibility

- RTD absence: ArcGIS query `ROUTE LIKE '%HOP%'` on the routes layer named
  in the built `meta.json` (count query, 2026-12-14); RTD GTFS downloaded
  2026-12-14, SHA-256 compared with `meta.json` (match).
- Via measurements: `google_transit.zip` from the Passio URL catalogued by
  Transitland, downloaded 2026-12-14; frequencies computed from
  trips/stop_times/calendar with calendar_dates exceptions applied
  (typical days: Wed 2026-10-14, Sat 2026-12-12, Sun 2026-12-13).
  Raw feeds and derived GeoJSON were **not** committed (license §6.1);
  numbers above are reproducible from the public feed.
- Gap distances: built `public/data/routes.geojson` segments vs Via
  shapes, point-to-segment, metres.
- Pictures: `qa/.scratch/347-hop/capture.mjs` (Playwright Chromium,
  390×844, `tiles=loose` as in other captures, Live off), real built data;
  mockups add a runtime GeoJSON layer over the live map and are bannered
  "MOCKUP #347 … not shipped" in every mock frame. No production file was
  modified to make them.
- Build: `public/data/meta.json` built 2026-12-12T20:18:04Z, GTFS
  `Sep26-37484-25-26-20261211-135420`.

## 9. What was not done

No production code, data, DESIGN.md or decision-log change (there is no
decision yet to log); no RTD/City/Via contact; no deploy. `npm test` on
this branch: **1728 pass, 0 fail, 3 skipped** (exit 0; the two pmtiles
test files initially failed only because this worktree's ignored
`public/vendor/` copy lacked `pmtiles.mjs` — regenerating it with
`node scripts/vendor.mjs` made the full suite pass, no tracked file
changed).
