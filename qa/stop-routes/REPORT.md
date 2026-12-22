# #1199 Stop cards: do the routes listed at a bus stop match RTD's schedule?

**Yes, for every sampled stop that has a card: no stop card lists a route that
does not serve its stop, misses one that does, or names one wrongly.** 70 stops
match exactly; the other 10 are accounted for below (6 stops sharing a ring, 3
families RTD draws as one number, 1 GTFS stop RTD's stops layer does not carry at
all). Done when read strictly: 79/80 have a card and match; the last has no card
to be wrong (explained, not fixed - see Gate F below).

## What was checked

- GTFS: RTD's current feed, `Sep26-37484-25-26-20261211-135420`
  (2026-09-27 to 2027-03-27, sha256
  `f10f761ad8f7a073a6820f6e61b344221c62c181257f9f084c62d2489bcdfab3`),
  downloaded on 2026-12-22 and used directly, not through the map's build.
- For each stop, the routes with at least one trip there on the next 7 days
  (2026-12-22 to 2026-12-28), from `stop_times.txt` joined to active services in
  `calendar.txt`/`calendar_dates.txt` and bus routes in `routes.txt`.
- The map's list: the route text on the drawn stop ring a tap opens
  (`public/data/sheet-*.geojson`, `kind: stop`), which is what the card reads.
- Sample: a seeded draw (seed 1199, mulberry32) from all bus stops with trips in
  those 7 days, walking the shuffled list and keeping a stop only when it is 800 m
  from every stop kept, so the 80 spread over downtown, the suburbs, Boulder,
  Park-n-Rides, and stops with one route and with many.

Reproduce:

```sh
curl -L -o qa/.scratch/1199/google_transit.zip https://www.rtd-denver.com/files/gtfs/google_transit.zip
unzip -q qa/.scratch/1199/google_transit.zip -d qa/.scratch/1199/gtfs
node qa/stop-routes/audit.mjs qa/.scratch/1199/gtfs public/data 1199
```

## Result

| kind | stops | meaning |
|---|---|---|
| match | 70 | the card's routes are exactly the schedule's |
| merged | 6 | the stop shares a ring with a neighbour 6-17 m away; the ring lists exactly this stop's routes |
| family | 3 | the card names the family's base number; the schedule runs its members |
| not on the map | 1 | a GTFS stop RTD's stops layer does not carry, so it has no card |
| extra route | 0 | |
| missing route | 0 | |
| wrong name/number | 0 | |

The 10:

| stop | name | card | GTFS in 7 days | why not exact |
|---|---|---|---|---|
| 25727 | Park Meadows Dr & Lincoln Ave Nearside | 483 | 483 | merged into ring 26439, 11 m |
| 11383 | 52nd Ave & Steele St | 48 | 48 | merged into ring 19302, 6 m |
| 17116 | Walnut St & 20th St | 204 | 204 | merged into ring 17115, 12 m |
| 12577 | Broadway & Poplar Ave | SKIP | SKIP | merged into ring 12578, 13 m |
| 21387 | S Quebec Way & S Xenia Way | 83D | 83D | merged into ring 21386, 9 m |
| 23721 | CO 93 & Mile Post 11 | GS | GS | merged into ring 23722, 17 m |
| 17963 | S Public Rd & E Spaulding St | 225, 287, LD1 | 225, 225T, 287, LD1 | 225T is a member of the 225 family |
| 22822 | 6800 Block Baseline Rd | 225 | 225, 225D, 225T | 225D/225T are members of the 225 family |
| 35525 | Marshall Rd & Main St | 228 | 228A, 228F | 228A/228F are members of the 228 family |
| 35567 | 8th & Coffman PnR Gate F | none | 287, 323, 324, 327, AL, BOLT, LD1, LX2 | no stop feature at all |

Notes:

- A family (225 with 225D and 225T) is one number on the map by design. The
  card's departures box still lists each member separately, so a rider sees the
  member they will board there.
- Gate F is a real gap, not a wrong list: `35567` is absent from the stops
  layer (Gate D, `33676`, too), so no ring, search result or card exists for it.
  The nearest ring is Gate C, 122 m away, and lists Gate C's routes. This
  belongs to the stops-layer coverage, not to the route list of a card, and is
  left for its own issue.

## Stop cards captured

390x844, Chromium, light and dark, real data (`qa/1199-stop-routes/`):

- `union-station-{light,dark}.png`: stop 33646, Union Station, one route
  (FreeRide), the most-served kind of downtown bay.
- `baseline-{light,dark}.png`: stop 22822, 6800 Block Baseline Rd, a suburban
  one-number stop whose card shows 225, 225D and 225T rows.
- `boulder-{light,dark}.png`: stop 17963, S Public Rd & E Spaulding St, a Boulder
  stop with 225, 225T, 287 and LD1 rows.

The visible rows on each card agree with the GTFS set at that stop. No build
change was needed, so there is no red/green test; the audit script is the check
and reruns with the same seed.
