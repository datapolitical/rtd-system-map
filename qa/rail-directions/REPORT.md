# Rail direction words (#1197)

Does every rail line say which way it is going, correctly, both ways? On the
station card, the route card and the Live vehicle label, against RTD's GTFS.

**Answer: yes.** Every rail departure the map keeps, at every platform, names
the same destination RTD's feed does, in both directions, including short-turn
trips and lines sharing track. The route cards name both terminals of every
line. The Live label names no terminal at all: its only direction word is the
compass word of the bearing it draws, and that word follows the next stop
correctly (below).

- Feed: `google_transit.zip` sha256 `f10f761a…f9dfab3`, the same feed the
  served build was made from (`public/data/meta.json`, `sources.gtfs.sha256`),
  so this is not a newer timetable compared with an older map.
- Data: `public/data` as built for this branch (the live build copied in).
- Method: `node qa/rail-directions/check.mjs` reads the feed independently -
  `trips.txt` (trip_headsign, direction_id), `stop_times.txt` (each trip's
  calls in order, its last stop, the stop after each one), `stops.txt` (names
  and positions) - and compares it with the built departures tables, the
  directory and the card code's own words. Exit 1 on a mismatch. Nothing about
  the network is named in the script; lines, stations and words all come from
  the two sources.

## Station card and Live label, every line x direction x 3 stations

One end (the terminal the direction leaves from), the middle station, and a
station shared with another rail line. "Card says" is the built departure
headsign a rider reads at that station (the row's words after "to"); "GTFS
says" is the same trip's `trip_headsign` read through the map's own sign rule;
"Last stops in GTFS" is where those trips really end, so a short turn shows as
its own word (the E's Lincoln and Southmoor, the W's Federal Center). "Live
word" is what the vehicle card says for a train there: the compass word of the
bearing to its next stop, or "Train" with none.

### Station card and Live words, every line and direction

| Line | Direction | Station (kind) | Card says | GTFS says | Card = GTFS | Last stops in GTFS | Live word | Live next stop | Live ok |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A | 0 | Union Station (end) | Denver Airport | Denver Airport | yes | Denver Airport Station | Eastbound | 38th / Blake Station | yes |
| A | 0 | Central Park (middle) | Denver Airport | Denver Airport | yes | Denver Airport Station | Eastbound | Peoria Station | yes |
| A | 0 | Peoria (shared) | Denver Airport | Denver Airport | yes | Denver Airport Station | Eastbound | 40th  / Airport - Gateway Park Station | yes |
| A | 1 | Denver Airport (end) | Union Station | Union Station | yes | Union Station | Westbound | 61st / Pena Station | yes |
| A | 1 | Central Park (middle) | Union Station | Union Station | yes | Union Station | Westbound | 40th / Colorado Station | yes |
| A | 1 | Peoria (shared) | Union Station | Union Station | yes | Union Station | Westbound | Central Park Station | yes |
| B | 0 | Westminster (end) | Union Station | Union Station | yes | Union Station | Eastbound | Pecos Junction Station | yes |
| B | 0 | Pecos Junction (middle) | Union Station | Union Station | yes | Union Station | Southbound | 41st / Fox Station | yes |
| B | 0 | 41st / Fox (shared) | Union Station | Union Station | yes | Union Station | Southbound | Union Station | yes |
| B | 1 | Union Station (end) | Westminster Station | Westminster Station | yes | Westminster Station | Northbound | 41st / Fox Station | yes |
| B | 1 | Pecos Junction (middle) | Westminster Station | Westminster Station | yes | Westminster Station | Northbound | Westminster Station | yes |
| B | 1 | 41st / Fox (shared) | Westminster Station | Westminster Station | yes | Westminster Station | Northbound | Pecos Junction Station | yes |
| C | 0 | Littleton / Mineral (end) | Union Station | Union Station | yes | Union Station | Northbound | Littleton / Downtown Station | yes |
| C | 0 | I-25 / Broadway (middle) | Union Station | Union Station | yes | Union Station | Northbound | Alameda Station | yes |
| C | 0 | Alameda (shared) | Union Station | Union Station | yes | Union Station | Northbound | 10th / Osage Station | yes |
| C | 1 | Union Station (end) | Mineral | Mineral | yes | Littleton / Mineral Station | Westbound | Ball Arena / Elitch Gardens Station | yes |
| C | 1 | I-25 / Broadway (middle) | Mineral | Mineral | yes | Littleton / Mineral Station | Southbound | Evans Station | yes |
| C | 1 | Alameda (shared) | Mineral | Mineral | yes | Littleton / Mineral Station | Southbound | I-25 / Broadway Station | yes |
| E | 0 | RidgeGate Parkway (end) | Union Station | Union Station | yes | Union Station | Northbound | Lone Tree City Center Station | yes |
| E | 0 | Yale (middle) | Union Station | Union Station | yes | Union Station | Northbound | Colorado Station | yes |
| E | 0 | Belleview (shared) | Union Station | Union Station | yes | Union Station | Northbound | Southmoor Station | yes |
| E | 1 | Union Station (end) | RidgeGate | RidgeGate | yes | Ridgegate Parkway Station | Westbound | Ball Arena / Elitch Gardens Station | yes |
| E | 1 | Yale (middle) | Lincoln, RidgeGate, Southmoor | Lincoln, RidgeGate, Southmoor | yes | Lincoln Station, Ridgegate Parkway Station, Southmoor Station | Southbound | Southmoor Station | yes |
| E | 1 | Belleview (shared) | Lincoln, RidgeGate | Lincoln, RidgeGate | yes | Lincoln Station, Ridgegate Parkway Station | Southbound | Orchard Station | yes |
| G | 0 | Wheat Ridge / Ward Road (end) | Union Station | Union Station | yes | Union Station | Eastbound | Arvada Ridge Station | yes |
| G | 0 | Clear Creek / Federal (middle) | Union Station | Union Station | yes | Union Station | Eastbound | Pecos Junction Station | yes |
| G | 0 | Pecos Junction (shared) | Union Station | Union Station | yes | Union Station | Southbound | 41st / Fox Station | yes |
| G | 1 | Union Station (end) | Wheat Ridge Ward Station | Wheat Ridge Ward Station | yes | Wheat Ridge / Ward Road Station | Northbound | 41st / Fox Station | yes |
| G | 1 | Clear Creek / Federal (middle) | Wheat Ridge Ward Station | Wheat Ridge Ward Station | yes | Wheat Ridge / Ward Road Station | Westbound | 60th / Sheridan - Arvada Gold Strike Station | yes |
| G | 1 | Pecos Junction (shared) | Wheat Ridge Ward Station | Wheat Ridge Ward Station | yes | Wheat Ridge / Ward Road Station | Westbound | Clear Creek / Federal Station | yes |
| N | 0 | Union Station (end) | 124th – Eastlake | 124th – Eastlake | yes | Eastlake /124th Ave | Northbound | 48th Ave/Brighton Blvd @ Nat`L Western Ctr | yes |
| N | 0 | Original Thornton / 88th Ave (middle) | 124th – Eastlake | 124th – Eastlake | yes | Eastlake /124th Ave | Northbound | Thornton Crossroads / 104th Ave Station | yes |
| N | 0 | Union Station (shared (the end)) | 124th – Eastlake | 124th – Eastlake | yes | Eastlake /124th Ave | Northbound | 48th Ave/Brighton Blvd @ Nat`L Western Ctr | yes |
| N | 1 | Eastlake / 124th Ave (end) | Union Station | Union Station | yes | Union Station | Southbound | Northglenn / 112th Ave Station | yes |
| N | 1 | Original Thornton / 88th Ave (middle) | Union Station | Union Station | yes | Union Station | Southbound | Commerce City / 72nd Ave Station | yes |
| N | 1 | Union Station (shared) | – | – | yes |  | – | – | yes |
| R | 0 | RidgeGate Parkway (end) | Peoria Station | Peoria Station | yes | Peoria Station | Northbound | Lone Tree City Center Station | yes |
| R | 0 | Dayton (middle) | Peoria Station | Peoria Station | yes | Peoria Station | Eastbound | Nine Mile Station | yes |
| R | 0 | Belleview (shared) | Peoria Station | Peoria Station | yes | Peoria Station | Eastbound | Dayton Station | yes |
| R | 1 | Peoria (end) | RidgeGate Station | RidgeGate Station | yes | Ridgegate Parkway Station | Southbound | Fitzsimons Station | yes |
| R | 1 | Dayton (middle) | RidgeGate Station | RidgeGate Station | yes | Ridgegate Parkway Station | Westbound | Belleview Station | yes |
| R | 1 | Belleview (shared) | RidgeGate Station | RidgeGate Station | yes | Ridgegate Parkway Station | Southbound | Orchard Station | yes |
| T | 0 | Lincoln (end) | Alameda Station | Alameda Station | yes | Alameda Station | Northbound | County Line Station | yes |
| T | 0 | Southmoor (middle) | Alameda Station | Alameda Station | yes | Alameda Station | Northbound | Yale Station | yes |
| T | 0 | Belleview (shared) | Alameda Station | Alameda Station | yes | Alameda Station | Northbound | Southmoor Station | yes |
| T | 1 | Alameda (end) | Lincoln Station | Lincoln Station | yes | Lincoln Station | Southbound | I-25 / Broadway Station | yes |
| T | 1 | Southmoor (middle) | Lincoln Station | Lincoln Station | yes | Lincoln Station | Southbound | Belleview Station | yes |
| T | 1 | Belleview (shared) | Lincoln Station | Lincoln Station | yes | Lincoln Station | Southbound | Orchard Station | yes |
| W | 0 | Jefferson CO Government-Golden (end) | Union Station | Union Station | yes | Union Station | Eastbound | Red Rocks College Station | yes |
| W | 0 | Sheridan (middle) | Union Station | Union Station | yes | Union Station | Eastbound | Perry Station | yes |
| W | 0 | Auraria West Campus (shared) | Union Station | Union Station | yes | Union Station | Westbound (same both ways) | Empower Field at Mile High | yes |
| W | 1 | Union Station (end) | Federal Ctr, Jeffco | Federal Ctr, Jeffco | yes | Federal Center Station, Jefferson CO Government-Golden Station | Westbound | Ball Arena / Elitch Gardens Station | yes |
| W | 1 | Sheridan (middle) | Federal Ctr, Jeffco | Federal Ctr, Jeffco | yes | Federal Center Station, Jefferson CO Government-Golden Station | Westbound | Lamar Station | yes |
| W | 1 | Auraria West Campus (shared) | Federal Ctr, Jeffco | Federal Ctr, Jeffco | yes | Federal Center Station, Jefferson CO Government-Golden Station | Westbound (same both ways) | Decatur-Federal Station | yes |

### Route card, every line

| Line | Card title | Card says | GTFS terminals | Card = GTFS |
| --- | --- | --- | --- | --- |
| A | A Line | Union Station – Denver Airport | Denver Airport Station (dir 0) / Union Station (dir 1) | yes |
| B | B Line | Union Station – Westminster | Union Station (dir 0) / Westminster Station (dir 1) | yes |
| C | C Line | Union Station – Mineral | Union Station (dir 0) / Littleton / Mineral Station (dir 1) | yes |
| E | E Line | Union Station – RidgeGate | Union Station (dir 0) / Ridgegate Parkway Station (dir 1) | yes |
| G | G Line | Union Station – Wheat Ridge Ward | Union Station (dir 0) / Wheat Ridge / Ward Road Station (dir 1) | yes |
| N | N Line | Union Station – 124th – Eastlake | Eastlake /124th Ave (dir 0) / Union Station (dir 1) | yes |
| R | R Line | Peoria – RidgeGate | Peoria Station (dir 0) / Ridgegate Parkway Station (dir 1) | yes |
| T | T Line | Alameda – Lincoln | Alameda Station (dir 0) / Lincoln Station (dir 1) | yes |
| W | W Line | Union Station – Jeffco | Union Station (dir 0) / Jefferson CO Government-Golden Station (dir 1) | yes |

All 54 rows equal. The N's "shared (the end)" row is honest: the N shares
track with other lines only at Union Station. The one row where the card reads "–"
is the N arriving at Union Station: there is nothing to board, so nothing is
said, which is right.

## The whole network, not a sample

The same check over every rail platform stop and every departure in the build:

- 90,249 card entries at 132 platform stops in 67 station groups, compared with
  the feed's own trips: **0** with other words than GTFS, **0** GTFS boardable
  calls absent from the card, **0** extra.
- The D line is in the feed but not drawn (its one-way trips are trains getting
  into position, a documented rule). It is included in the count: where it
  shares a platform its words match too.

## Route card

Each line's card names both ends; each name sits at a terminal the feed's trips
actually reach, and every feed terminal has a card end. The title is "<line>
Line" for all nine.

See the route table above.

## Live vehicle label

The Live label is the line letter in its pill; tapping a vehicle opens a card
whose direction word is `compass(bearing)` (Northbound, Eastbound, Southbound
or Westbound), and "Train" when there is no bearing at all. It never names a
terminal. The bearing the map draws prefers the direction to the vehicle's next
stop over RTD's reported bearing (#524), so the word follows the next stop.

A snapshot of RTD's VehiclePosition feed at 2026-12-22 06:50 Denver time had
48 rail vehicles. For 8 of them RTD's own reported bearing pointed more than
90 degrees from the next stop (several reported 0 at a terminal); the card
prefers the next stop's word instead, which is the correct one. 5 had no next
stop (they were at a terminal): there the card falls back to the reported
bearing, which can only describe where the train came from, not where it will
leave - a limit of the label, not a wrong word.

Compass words are coarse by design. At Auraria West Campus both W directions
say "Westbound", because the track leaves the station west before turning
(table rows W dir 0 and W dir 1 shared). The station card at the same place
tells the two apart by terminal: "W to Union Station" and "W to Jeffco". That
is the one place where a Live word alone cannot tell a rider which direction
the train goes; adding the trip's terminal to the vehicle card would be a
product change (needs Chris).

## Captures

390x844, Chromium, light and dark, English and Spanish, at the shared-track
stations: `qa/1197-rail-direction-words/` holds the station card (collapsed and
all departures) and the route card for Union Station and for Auraria West
Campus. The words read in them match the tables above: for example Auraria
West's expanded card lists C to Union and to Mineral, E to RidgeGate and to
Union, W to Union and to Jeffco in both languages.

## Change

- `public/js/lang.js`: `Train` had no Spanish translation, so a rail vehicle
  with no compass word read "Train" in Spanish while "Bus" read "Autobús". It
  is now "Tren". `test/lang.test.mjs` covers it (it failed before the change).

Nothing else needed a fix: no direction word the map says differs from GTFS.

## Limits

- The Live vehicle card was not captured in a browser: it needs the live relay.
  Its words were read from the card's own code and the live snapshot above.
- Trip headsigns are RTD's words; the map keeps them as they are, except for
  dropping the line prefix and "to" (`sign`). Both sides of every comparison
  use that same rule, and the last stop is checked beside it so a stale headsign
  cannot pass unnoticed.
