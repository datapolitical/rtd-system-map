# #1209: does the search box find every station, route and Park-n-Ride riders type?

Checked on the built data on disk (`public/data/meta.json`: build `b16361f`, built
2026-12-17): 77 rail stations, 110 bus routes and 90 Park-n-Rides. Every name below
comes from RTD's data at run time; no name is written into the check.

## Method

`matrix.mjs` builds the search index the page builds (`buildIndex`, from
`directory.json`, `facilities.geojson`, `stops.geojson`, `landmarks.geojson`,
`areas.geojson` and `routes.geojson` as far as each exists) and asks it each of these:

- the exact name or number, and the same in lowercase;
- a common short form: without "Station", or "&" written "and" (or the reverse);
- one typo: a dropped letter, a wrong letter, or two letters the other way round.

The **first result** is the first row the box shows (`shortList`'s first item, which
is what `box.js` renders at the top). It counts as **right** when it is the station,
the route, or the Park-n-Ride typed. A Park-n-Ride within 300 m of a rail station is
found as that station (DESIGN.md, "Search"), and that also counts as right.

## Results, English

| what | queries | first result right |
| --- | --- | --- |
| stations, exact | 77 | 77 |
| stations, lowercase | 77 | 77 |
| stations, no "Station" | 1 | 1 |
| stations, one typo (3 styles) | 226 | 219 |
| bus routes, exact | 110 | 110 |
| bus routes, lowercase | 110 | 110 |
| bus routes, one typo (3 styles) | 59 | 30 |
| Park-n-Rides, exact | 90 | 90 |
| Park-n-Rides, lowercase | 90 | 90 |
| Park-n-Rides, no "Station" | 50 | 50 |
| Park-n-Rides, "&" → "and" | 1 | 1 |
| Park-n-Rides, one typo (3 styles) | 270 | 270 |

Every station, route and Park-n-Ride is found by its exact name as the first result:
**277 of 277**, and lowercase and short forms are 100% too. The 36 misses are all
typos, listed below.

## Spanish mode

`?lang=es` on the real box in Chromium at 390x844: all 1161 queries were typed and
their first row compared with the English index run. **Every first row was the same
(0 mismatches)**, headings and interface words in Spanish. RTD's names are facts and
are not translated (`lang.js`), so the Spanish result is the English result with
Spanish labels.

## Tapping the first result

A sample of 20 (8 stations, 6 routes, 6 Park-n-Rides, spread across each list and
keeping Union Station): type the exact name, tap the first row, then check the card
that opened and where the map went. 390x844 Chromium, light and dark.

**40 of 40 captures** opened the right card, and the 28 station/Park-n-Ride captures
put the map 0–159 m from the place (median 0 m; the offset is the card making room).
The Park-n-Rides near a station rightly opened that station's card (for example
"40th / Airport - Gateway Park Station" → "40th / Airport - Gateway Park").
Images: `captures/`, one per target and theme; `captures.json` is the record.

## Fix: a swapped pair of letters is one slip

A transposition ("Unino" for "Union", "Bonud" for "Bound") counted as two edits, so
it was not forgiven in words of four or more letters, while a missing or wrong letter
was. `editWithin` in `public/js/search/find.js` now treats an adjacent swap as one
slip (Damerau-Levenshtein). The new test in `test/search-find.test.mjs` failed before
the change (`33 pass, 1 fail`) and passes after (`34 pass, 0 fail`).

Typo queries whose first row is right, by style:

| kind | swapped pair, before | swapped pair, after |
| --- | --- | --- |
| stations | 48 / 74 | 72 / 74 |
| bus routes | 2 / 23 | 14 / 23 |
| Park-n-Rides | 68 / 90 | 89 / 90 |

## Misses (all typos)

All 36 are the same cause: after the slip the word is **three letters or shorter**,
and the matcher only forgives a slip in words of four or more letters (`near` in
`find.js`). A one-letter slip of a three-letter name is a different name far more
often than a typo ("15L" vs "19L", "ART" vs "ATR"), so this stays as it is; the exact
name always finds it.

| kind | name | typo style | query | first result |
| --- | --- | --- | --- | --- |
| station | "61st / Pena" | dropped | "61t / Pena" | (nothing) |
| station | "Nine Mile" | dropped | "Nie Mile" | (nothing) |
| station | "Yale" | dropped | "Yae" | (nothing) |
| station | "41st / Fox" | dropped | "41t / Fox" | (nothing) |
| station | "Knox" | dropped | "Knx" | (nothing) |
| station | "Oak" | wrong | "Oxk" | (nothing) |
| station | "Oak" | swapped | "Oka" | stop: Baseline Rd & Wewoka Dr |
| route | "15L" | wrong | "19L" | (nothing) |
| route | "15L" | swapped | "1L5" | (nothing) |
| route | "83D" | wrong | "89D" | (nothing) |
| route | "83D" | swapped | "8D3" | (nothing) |
| route | "83L" | wrong | "89L" | (nothing) |
| route | "83L" | swapped | "8L3" | (nothing) |
| route | "88L" | wrong | "89L" | (nothing) |
| route | "88L" | swapped | "8L8" | (nothing) |
| route | "93L" | wrong | "99L" | (nothing) |
| route | "93L" | swapped | "9L3" | (nothing) |
| route | "104L" | dropped | "10L" | (nothing) |
| route | "116X" | dropped | "11X" | (nothing) |
| route | "120L" | dropped | "12L" | (nothing) |
| route | "120X" | dropped | "12X" | (nothing) |
| route | "145X" | dropped | "14X" | (nothing) |
| route | "169L" | dropped | "16L" | (nothing) |
| route | "402L" | dropped | "40L" | (nothing) |
| route | "ART" | wrong | "AxT" | (nothing) |
| route | "ART" | swapped | "ATR" | station: Theatre District / Convention Center |
| route | "BOLT" | dropped | "BOT" | place: Denver Botanic Gardens |
| route | "DASH" | dropped | "DAH" | route: South Dahlia |
| route | "HOP" | wrong | "HxP" | (nothing) |
| route | "HOP" | swapped | "HPO" | (nothing) |
| route | "JUMP" | dropped | "JUP" | (nothing) |
| route | "LD1" | wrong | "Lx1" | (nothing) |
| route | "LD1" | swapped | "L1D" | (nothing) |
| route | "LX2" | wrong | "Lz2" | (nothing) |
| route | "LX2" | swapped | "L2X" | (nothing) |
| route | "SKIP" | dropped | "SKP" | (nothing) |

## Rerunning

With built data on disk (`npm run build:data` if it is missing):

```
npm run check:search                       # the matrix; fails only on non-typo misses
node qa/search-check/spanish.mjs            # needs PORT=8788 npm run dev
node qa/search-check/capture.mjs            # needs PORT=8788 npm run dev; writes captures/
```
