# Route cards vs RTD's schedule (#1210)

Checked 2026-12-22 on branch `mac/1210-auto-route-cards-does-the-sta-12220821`,
from main `42e3fd0`. Question: does the frequency a route card states match
RTD's schedule for every route and period?

## How it was checked

`qa/frequency-cards/check.mjs` is an independent script: it reads the GTFS feed
directly with its own CSV reader and its own headway rule, and never imports
the build's code or its frequency tables. It reads the card's figures from
`public/data/directory.json`, the data the card uses, and the hours from
`directory.json` `windows` and `meta.json` `window`.

- **Feed**: RTD's `google_transit.zip`, sha256 `f10f761a…dfab3`, version
  `Sep26-37484-25-26-20261211-135420` -- the same feed `public/data/meta.json`
  names for the build, so the card data and the schedule are one timetable.
- **Days**: the coming week from 2026-12-22 -- weekday 2026-12-22, Saturday
  2026-12-26, Sunday 2026-12-27. 2026-12-25 is skipped: the feed marks it a
  holiday (weekday service removed, Sunday service added).
- **Periods and hours**: weekday midday 9am-3pm, morning peak 6-9am,
  afternoon peak 3-6pm, evening 7-10pm; Saturday and Sunday midday 9am-3pm.
- **Rule** (DESIGN.md, "Frequency and schedules"): for each direction, at the
  stop with the most departures in the window, the gap between departures is
  summarized by its median, or by the average where departures bunch (over
  1.5x the median) or are unevenly spaced (the middle half spans over a
  quarter of the median). The less frequent direction sets the route's
  figure. Where several stops tie for busiest, the least frequent of them is
  taken, so the figure is a promise every busiest stop keeps.

## Result before the fixes

**15 of 714 figures flagged** (119 routes x 6 periods).

All 15 differences have one cause: **several stops tie for busiest in the
period, with different gaps, and the card read a different tied stop than
this script.** The card's choice was accidental: the build sorted its stop
list in place to pick the midday stop, and every other period was then read
from that reordered list, so a tie was settled by midday count. The largest
were AB afternoon peak (card 30, a busiest stop runs every 60), LX2 afternoon
peak (70 vs 110) and NB midday (74 vs 88).

- **9**, weekday midday: card 60, GTFS 63 (differs by -3 min). Directions: dir 0 n=6 med=60.0 mean=61.8; dir 1 n=6 med=62.6 mean=62.3.
- **14**, weekday 6-9am: card 30, GTFS 38 (differs by -8 min). Directions: dir 0 n=5 med=30.3 mean=37.6; dir 1 n=6 med=30.0 mean=30.0.
- **24**, weekday 3-6pm: card 59, GTFS 62 (differs by -3 min). Directions: dir 0 n=4 med=50.0 mean=42.0; dir 1 n=3 med=61.5 mean=61.5.
- **35**, weekday 6-9am: card 30, GTFS 38 (differs by -8 min). Directions: dir 0 n=5 med=32.0 mean=37.5; dir 1 n=7 med=30.0 mean=29.7.
- **44**, weekday 6-9am: card 60, GTFS 63 (differs by -3 min). Directions: dir 0 n=6 med=35.0 mean=34.9; dir 1 n=3 med=62.5 mean=62.5.
- **48**, weekday 7-10pm: card 30, GTFS 33 (differs by -3 min). Directions: dir 0 n=7 med=30.0 mean=29.8; dir 1 n=6 med=33.0 mean=30.8.
- **139**, weekday 6-9am: card 60, GTFS 63 (differs by -3 min). Directions: dir 0 n=3 med=61.5 mean=61.5; dir 1 n=3 med=63.0 mean=63.0.
- **204**, weekday 3-6pm: card 15, GTFS 20 (differs by -5 min). Directions: dir 0 n=13 med=15.0 mean=13.8; dir 1 n=10 med=16.0 mean=19.8.
- **402L**, weekday 7-10pm: card 60, GTFS 63 (differs by -3 min). Directions: dir 0 n=3 med=62.5 mean=62.5; dir 1 n=4 med=60.0 mean=59.0.
- **AB**, weekday 3-6pm: card 30, GTFS 60 (differs by -30 min). Directions: dir 0 n=6 med=30.0 mean=30.0; dir 1 n=4 med=60.0 mean=50.0.
- **ART**, weekday 7-10pm: card 30, GTFS 37 (differs by -7 min). Directions: dir 0 n=6 med=30.0 mean=35.8; dir 1 n=5 med=30.0 mean=37.5.
- **CV**, weekday 6-9am: card 56, GTFS 71 (differs by -15 min). Directions: dir 0 n=2 med=70.5 mean=70.5; dir 1 n=0 med=- mean=-.
- **DASH**, Saturday: card 30, GTFS 35 (differs by -5 min). Directions: dir 0 n=11 med=30.0 mean=34.5; dir 1 n=12 med=30.0 mean=29.9.
- **LX2**, weekday 3-6pm: card 70, GTFS 110 (differs by -40 min). Directions: dir 0 n=2 med=110.0 mean=110.0; dir 1 n=1 med=- mean=-.
- **NB**, weekday midday: card 74, GTFS 88 (differs by -14 min). Directions: dir 0 n=5 med=73.5 mean=73.5; dir 1 n=5 med=87.5 mean=77.0.

## What was fixed

1. **The tie is now deliberate and conservative** (`scripts/lib/gtfs.mjs`,
   `routeFrequency`): the stop list is no longer reordered by the midday
   figure, and stops tied for busiest take the least frequent of them, as a
   day already takes its less frequent direction. Test:
   `test/route-card-frequency.test.mjs` fails before the change and passes
   after (verified by reverting the file).
2. **A missing weekend row is left out, never guessed**
   (`public/js/panel/route.js`): the card showed "Saturday: No service" when
   the data carried no Saturday at all, while DESIGN says a row the data does
   not have is left out. Test: the last case of
   `test/panel-route.test.mjs` ("data built before the rows existed..."),
   red before and green after.

## Result after the fixes

Running the same independent check against the directory the fixed code
writes for this feed (`qa/frequency-cards/fixed-directory.mjs`) flags
**0 of 714 figures**.

57 figures on 43 routes change, most by 1-3 minutes. The large ones are cards
that promised more service than the least frequent busiest stop keeps: LX2
afternoon peak 70 -> 110, AB 30 -> 60, CV morning peak 56 -> 71, NB midday
74 -> 88, 14 and 35 morning peak 30 -> 38, ART evening 30 -> 37. Two routes'
tiers move with them (3 every-30 -> hourly, 9 hourly -> infrequent); hourly
and infrequent share one look, so only route 3's drawing could change weight,
and stretch tiers (not the route tier) set the drawn bus weights.

## Captures

Twelve cards at 390x844, light and dark, panel open:
`qa/frequency-cards/captures/` (24 PNGs). The card text was read from the page
and compared with `routePanel(entry)` for each: **all 12 matched** their built
data (title, headline, every row, first/last trips, and the card line's
frequency). They are A, B, 0, 15L, AB, 225, 206, 139, MetroRide, LD1, HOP and
FF. The HOP's card line has no ends ("Every 12 min"); its figures come from the
City of Boulder's feed, not RTD's.

## Listed, not fixed

- **MetroRide**: the headline says "A few trips a day" while the rows say
  every 10 minutes at both peaks and 73 trips run that day. One midday trip in
  one direction makes the day "infrequent". That is a wording/product choice
  (what a rush-hours route with one midday trip should say), not a measurement
  difference.
- **The HOP** is not in RTD's GTFS (City of Boulder service, Via buses), so it
  is outside the RTD comparison; its card is measured from Boulder's feed
  through the build's own normalization.
- Differences that come from the documented average rule (bunched or uneven
  departures) are by design: the card states the rider's interval, not the
  raw median. After the tie fix none of them exceeds 2 minutes.

## How to run

```
unzip -q google_transit.zip -d gtfs
node qa/frequency-cards/check.mjs gtfs public/data          # the shipped card data
node qa/frequency-cards/fixed-directory.mjs                 # needs qa/.scratch/gtfs.zip
node qa/frequency-cards/check.mjs gtfs qa/.scratch/frequency-cards-fixed
PORT=8794 npm run dev &                                     # for the captures
node qa/frequency-cards/capture.mjs
```

## The table

Card / GTFS, in minutes. `!` marks a difference over 2 minutes, a card headway
GTFS has none for, or an omitted period. Weekend and peak hours are in the
labels above; a week period with no service shows the card's word and `n=` the
departures.

| Route | Midday | am | pm | Eve | Saturday | Sunday |
|---|---|---|---|---|---|---|
| A | 15/15 | 15/15 | 15/15 | 24/24 | 15/15 | 15/15 |
| B | 60/60 | 30/30 | 30/30 | 60/60 | 60/60 | 60/60 |
| C | 15/15 | 15/15 | 15/15 | 30/30 | 15/15 | 15/15 |
| E | 15/15 | 15/15 | 15/15 | 30/30 | 15/15 | 15/15 |
| G | 15/15 | 15/15 | 15/15 | 30/30 | 15/15 | 15/15 |
| N | 30/30 | 30/30 | 30/30 | 30/30 | 30/30 | 30/30 |
| R | 15/15 | 15/15 | 15/15 | 30/30 | 15/15 | 15/15 |
| T | 15/15 | 15/15 | 15/15 | 30/30 | 15/15 | 15/15 |
| W | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 |
| 0 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 |
| 0B | 30/30 | 30/30 | 30/30 | 30/30 | 30/30 | 30/30 |
| 0L | 15/15 | 15/15 | 15/15 | none/n=0 | none/no data | none/no data |
| 1 | 60/60 | 59/61 | 61/61 | 61/61 | 60/60 | 60/60 |
| 3 | 30/31 | 31/31 | 30/30 | 32/32 | 30/30 | 30/30 |
| 3L | few(6)/n=0 | 60/60 | 60/61 | none/n=0 | none/no data | none/no data |
| 4 | 60/60 | 30/30 | 30/30 | 60/60 | 60/60 | none/no data |
| 6 | 30/30 | 30/31 | 30/30 | 44/44 | 30/30 | 60/60 |
| 7 | 30/30 | 30/30 | 30/30 | 30/30 | 60/60 | 60/61 |
| 8 | 30/30 | 61/61 | 37/38 | 64/64 | 60/61 | 60/60 |
| 9 | 60/63 **!** | 60/62 | 61/61 | 65/65 | 60/60 | 60/60 |
| 10 | 20/20 | 20/20 | 20/20 | 30/31 | 30/30 | 30/30 |
| 11 | 30/30 | 30/30 | 30/30 | 63/64 | 30/30 | 60/60 |
| 12 | 24/24 | 15/15 | 16/16 | 30/30 | 30/30 | 30/30 |
| 14 | 30/30 | 30/38 **!** | 30/30 | 30/30 | 30/30 | 60/60 |
| 15 | 10/10 | 10/12 | 10/10 | 15/15 | 15/15 | 15/15 |
| 15L | 10/10 | 10/10 | 8/8 | 22/22 | 15/15 | 15/15 |
| 16 | 10/10 | 15/15 | 10/10 | 30/30 | 15/15 | 15/15 |
| 17 | 15/15 | 15/15 | 15/15 | 30/30 | 30/30 | 30/30 |
| 19 | 30/30 | 30/30 | 29/30 | 56/56 | 60/60 | 60/60 |
| 20 | 30/30 | 30/30 | 30/30 | 61/62 | 60/60 | 60/60 |
| 21 | 15/15 | 15/15 | 15/15 | 30/30 | 30/30 | 30/30 |
| 22 | 30/30 | 30/30 | 30/30 | 45/45 | 30/30 | 60/60 |
| 23 | few(14)/n=1 | 60/62 | 60/61 | none/n=0 | none/no data | none/no data |
| 24 | 60/60 | 60/62 | 59/62 **!** | 60/60 | 60/60 | 60/60 |
| 28 | 60/60 | 60/60 | 61/61 | 61/61 | 60/60 | 60/60 |
| 30 | 15/15 | 15/15 | 15/15 | 30/30 | 15/15 | 15/15 |
| 31 | 10/10 | 10/10 | 10/10 | 15/15 | 15/15 | 30/30 |
| 32 | 60/60 | 61/61 | 62/62 | 60/60 | 60/60 | 60/60 |
| 35 | 30/30 | 30/38 **!** | 30/30 | 30/30 | 30/30 | 60/60 |
| 36 | 60/60 | 60/61 | 60/61 | 61/61 | 60/60 | 60/60 |
| 37 | 51/51 | 30/30 | 30/30 | few(1)/n=1 | none/no data | none/no data |
| 38 | 30/30 | 30/31 | 30/30 | 30/30 | 30/30 | 30/30 |
| 40 | 15/15 | 15/15 | 15/15 | 30/30 | 15/15 | 30/30 |
| 42 | 30/30 | 16/16 | 15/16 | 30/30 | 30/30 | 30/30 |
| 43 | 15/15 | 8/8 | 8/8 | 30/30 | 15/15 | 15/15 |
| 44 | 60/60 | 60/63 **!** | 60/60 | 61/61 | 60/60 | 60/60 |
| 45 | 30/30 | 30/30 | 30/30 | 30/30 | 30/30 | 30/30 |
| 46 | 30/30 | 30/30 | 30/30 | none/n=0 | 30/30 | 60/60 |
| 48 | 30/30 | 30/30 | 30/31 | 30/33 **!** | 30/30 | 30/30 |
| 49 | 30/30 | 30/30 | 30/30 | 60/60 | 30/30 | 30/30 |
| 51 | 30/30 | 30/30 | 30/30 | 44/44 | 30/30 | 30/30 |
| 52 | 30/30 | 30/30 | 30/30 | 60/60 | 30/30 | 60/60 |
| 53 | 60/60 | 60/61 | 60/60 | 60/60 | 60/60 | 60/60 |
| 59 | 60/60 | 64/64 | 60/60 | 70/70 | 60/60 | 60/60 |
| 65 | 30/30 | 30/30 | 30/30 | 60/60 | 30/30 | 60/60 |
| 66 | 60/60 | 59/61 | 59/60 | 61/61 | 60/60 | 60/60 |
| 72 | 60/60 | 60/60 | 60/61 | few(1)/n=1 | 60/60 | none/no data |
| 73 | 15/15 | 15/15 | 15/15 | 30/30 | 30/30 | 30/30 |
| 76 | 30/30 | 30/30 | 30/30 | 36/36 | 30/30 | 30/30 |
| 80 | 60/60 | 60/60 | 60/60 | few(1)/n=1 | none/no data | none/no data |
| 83D | 30/30 | 30/30 | 30/30 | 30/30 | none/no data | none/no data |
| 83L | 30/30 | 30/30 | 30/30 | 30/30 | 30/30 | 30/30 |
| 88 | 30/30 | 60/62 | 30/30 | 60/60 | 30/30 | 60/60 |
| 88L | 60/60 | 60/60 | 60/60 | 60/60 | 60/60 | 60/60 |
| 92 | 30/30 | 60/61 | 30/30 | 60/60 | 30/30 | 60/60 |
| 93L | 60/60 | 60/60 | 61/61 | 60/60 | 60/60 | 60/60 |
| 99 | 30/30 | 30/30 | 30/30 | 60/60 | none/no data | none/no data |
| 100 | 30/30 | 30/30 | 30/30 | 60/60 | 60/60 | 60/60 |
| 104L | 60/60 | 60/61 | 50/50 | 44/44 | 60/60 | 60/60 |
| 105 | 15/15 | 15/15 | 15/15 | 30/30 | 15/15 | 15/15 |
| 112 | 60/60 | 60/60 | 63/63 | none/n=0 | 60/60 | 60/60 |
| 116X | few(6)/n=0 | 60/60 | 60/60 | none/n=0 | none/no data | none/no data |
| 120 | 60/60 | 32/32 | 31/31 | 60/60 | 60/60 | 60/60 |
| 120L | 60/60 | 60/61 | 61/61 | 61/61 | 60/60 | none/no data |
| 120X | 30/30 | 15/15 | 19/19 | 40/40 | 40/40 | none/no data |
| 121 | 15/15 | 15/15 | 15/15 | 30/30 | 15/15 | 30/30 |
| 130 | 30/30 | 30/30 | 30/30 | 30/30 | 30/30 | 30/30 |
| 133 | 30/30 | 30/30 | 30/30 | 30/30 | 30/30 | 30/30 |
| 135 | 60/60 | 30/30 | 30/30 | 62/62 | 60/60 | 60/60 |
| 139 | 60/60 | 60/63 **!** | 60/62 | 60/61 | 60/60 | 60/60 |
| 145X | few(4)/n=1 | none/n=0 | few(1)/n=1 | none/n=0 | few(4)/n=1 | few(4)/n=1 |
| 153 | 15/15 | 15/15 | 15/15 | 30/30 | 30/30 | 30/30 |
| 169 | 60/60 | 60/61 | 64/66 | 60/60 | 60/60 | 60/60 |
| 169L | few(11)/61 | 64/64 | 34/34 | none/n=0 | few(10)/60 | few(10)/60 |
| 204 | 25/25 | 21/21 | 15/20 **!** | 30/30 | 60/60 | 60/60 |
| 205 | 30/30 | 30/30 | 30/30 | 60/60 | 30/30 | 30/30 |
| 206 | 60/60 | 39/39 | 31/31 | none/n=0 | none/no data | none/no data |
| 208 | 60/60 | 34/34 | 60/60 | few(1)/n=1 | 60/60 | none/no data |
| 225 | 25/25 | 21/21 | 15/15 | 33/33 | 30/30 | 30/30 |
| 228 | 60/60 | 60/60 | 62/62 | 60/60 | 60/60 | 60/60 |
| 287 | 60/60 | 31/31 | 30/32 | 60/60 | 60/60 | none/no data |
| 323 | 60/60 | 60/60 | 60/60 | few(1)/n=1 | 60/60 | none/no data |
| 324 | 30/30 | 30/30 | 30/30 | 33/33 | 60/60 | 60/60 |
| 326 | 30/30 | 30/30 | 30/30 | few(1)/n=1 | 60/60 | none/no data |
| 327 | 60/60 | 60/60 | 60/60 | few(1)/n=1 | 60/60 | none/no data |
| 402L | 60/60 | 60/60 | 60/61 | 60/63 **!** | 60/60 | 60/60 |
| 483 | 60/60 | 60/60 | 66/67 | 60/60 | none/no data | none/no data |
| 520 | 60/60 | 60/61 | 60/60 | few(1)/n=1 | 60/60 | none/no data |
| AB | 41/41 | 30/30 | 30/60 **!** | 60/60 | 60/60 | 60/60 |
| AL | 60/60 | 60/60 | 64/64 | 60/60 | 60/60 | 60/60 |
| ART | 30/30 | 30/30 | 30/30 | 30/37 **!** | 60/61 | 60/60 |
| AT | 60/60 | 60/60 | 60/60 | 60/60 | 60/60 | 60/60 |
| BOLT | 47/48 | 30/30 | 30/30 | 58/58 | 60/60 | 60/60 |
| Bound | 15/15 | 15/15 | 15/15 | 30/30 | 30/30 | 30/30 |
| CV | few(6)/n=0 | 56/71 **!** | 60/60 | none/n=0 | none/no data | none/no data |
| DASH | 30/30 | 16/16 | 15/15 | 60/62 | 30/35 **!** | 60/60 |
| EV | few(6)/n=0 | 60/60 | 60/60 | few(1)/n=1 | none/no data | none/no data |
| FF | 15/15 | 9/9 | 9/9 | 30/30 | 15/15 | 30/30 |
| FreeRide | 3/3 | 3/3 | 3/3 | 6/6 | 6/6 | 6/6 |
| GS | few(8)/n=1 | 90/90 | 92/92 | none/n=0 | none/no data | none/no data |
| HOP | 12/no data | 12/no data | 12/no data | 22/no data | 15/no data | 23/no data |
| JUMP | 15/15 | 15/15 | 15/15 | 30/30 | 30/30 | 30/30 |
| LD1 | few(12)/n=1 | 60/60 | 78/78 | few(1)/n=1 | none/no data | none/no data |
| LX2 | few(8)/n=1 | 93/93 | 70/110 **!** | none/n=0 | none/no data | none/no data |
| MetroRide | few(73)/9 | 10/10 | 10/10 | none/n=0 | none/no data | none/no data |
| NB | 74/88 **!** | 68/68 | 45/45 | 68/68 | 60/60 | 60/60 |
| PD | few(6)/n=0 | 57/57 | 69/69 | none/n=0 | none/no data | none/no data |
| RX | few(12)/n=0 | 45/45 | 46/46 | few(1)/n=1 | none/no data | none/no data |
| SKIP | 10/10 | 8/9 | 10/10 | 15/15 | 15/15 | 19/20 |
