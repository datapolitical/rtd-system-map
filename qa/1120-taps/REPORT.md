# #1120 — station and stop taps at z13-16 on a phone

**Issue text could not be read in this job.** `gh issue view 1120 --comments`
answered `HTTP 401: Bad credentials`, and this job's rules block GitHub access.
The work follows the issue's title ("Taps: station and stop taps open the right
thing at z13-16 on a phone, and how fast"), DESIGN.md's "Tap a route to
highlight it" and "Bus stations are rooms" (Terminals: "A tap on a gate or a
stop over a hall opens that stop; elsewhere on the hall, its station"), and
docs/principles.md. The issue's own done-when could not be checked against this
report.

## What was checked

Real RTD data on disk (no rebuild), served by `qa/perf/serve-range.mjs` on
PORT 8788. Chromium on the Mac's GPU (ANGLE Metal), phone viewport 390x844,
device scale 3, touch, at Union Station, Civic Center and Downtown Boulder,
zooms 13, 14, 15 and 16. Each drawn station mark, station name, hall, stop,
stop letter and line letter was tapped at its own projected mark, re-projected
just before every tap (the map pans as cards open, so points gathered earlier
go stale), and the card that opened was read against the feature tapped.

## Two defects found and fixed

1. **A crowded tap box took the first feature the renderer listed, not the one
   under the finger.** At z14, tapping the drawn `Y` of 17th St & Arapahoe St
   opened **17th St & Curtis St** (its Z routes 0, 6, 9, 19, 52, 83L). The
   handler used `hit([...])[0]` for stations, stop groups, letters and route
   lists. `nearestMark` (public/js/route-stops.js) now picks the nearest drawn
   mark (a station bar measured at its middle) in that box, and the handler
   uses it for station/name, group-stop/letter and route-number hits. The same
   tap now opens **17th St & Arapahoe St** (Y, 10, 28, 32, 38, 43, 44).
   Stop rings already resolved by distance (`nearestStop`); nothing changed
   there.
2. **A tap on a hall opened the bus street under it.** At z13 the Wade Blank
   Civic Center hall opened "Routes on this street" (a 20-route street list),
   and Downtown Boulder's hall opened a one-route street card. DESIGN.md says a
   tap on a hall opens its station. The handler now reads the hall (and, since
   the hall's name label carries no id, the hall its name belongs to): a rail
   station's hall carries that station's id and opens the station card (Union
   Station Transit Center now opens Union Station at z14 and z15), and a
   bus-only hall names itself with "Bus station" (no station card exists for
   bus-only terminals in the timetable data). At z16 a gate stop drawn over a
   hall still opens that stop, as the design says.

No other wrong card was found: in the sweep after the fix, every drawn station
mark, station name, stop, stop group and line letter that was tapped opened
the feature it was drawn as (plus the hall cases below).

## How fast

Measured in the page at 390x844 DPR 3, Chromium on the M2 Pro GPU, unthrottled,
with Event Timing for input delay and a `MutationObserver` + animation frame
from the map's `click` to the painted card:

| | click to card painted | input delay |
|---|---|---|
| warm taps, z13 | p50 18 ms, p90 27, max 32 (n=8) | not reported |
| warm taps, z14 | p50 18 ms, max 24 (n=2) | not reported |
| warm taps, z15 | p50 26 ms, max 27 (n=2) | not reported |
| warm taps, z16 | p50 19 ms, p90 24, max 30 (n=19) | not reported |
| cold tap at `sheetsReady` | 24-132 ms (n=10 that opened a card) | 79-108 ms (n=4) |

Warm taps paint their card in about one frame (p50 19 ms over all zooms, max
32 ms). The first tap after the map says it is ready is the slow one (up to
~130 ms to paint, ~100 ms input delay) because it queues behind the load's
trailing work; nothing here is a long task of ours, but a 4x-slowed CPU would
stretch the cold figure.

## Pictures

Committed under `before/` and `after/`, light and dark, same camera and tap
point in each pair (the bundle was swapped, not the page):

- `civic-hall-z13-*`: before "Routes on this street"; after "Wade Blank Civic
  Center Station / Bus station".
- `arapahoe-stop-z14-*`: before "17th St & Curtis St"; after "17th St &
  Arapahoe St".

Read by me: civic-hall-z13 light before and after, arapahoe-stop-z14 light
before and after, civic-hall-z13 dark after. The other three were captured the
same way but not looked at. `qa/1120-taps/capture.mjs` reproduces them
(`node qa/1120-taps/capture.mjs after`; for `before`, serve the previous
bundle from `public/js/sheets/first.js` first).

## Tests

`npm test`: 2317 tests, 2313 pass, 4 skipped, 0 fail.

`test/route-stops.test.mjs` gains the nearest-mark test (order does not
matter, a bar is measured at its middle, an empty list is null). With
`public/js/route-stops.js` at HEAD the test file fails to load
(`SyntaxError: ... does not provide an export named 'nearestMark'`); it passes
with the change. The page-level behaviour is covered by the captures above,
not by a browser test.

## What is not done or not verified

- The issue's own done-when could not be read, so this report says what was
  found and fixed, not that the issue is complete.
- A physical phone was not checked (Chromium's phone profile only; no
  VoiceOver pass).
- Follow-up (2026-12-22): a hall with no drawn station name used to say only
  "Bus station", a dead end. It now opens RTD's stop or station from the
  directory: the hall's own id first, then its name, then the nearest stop
  within 250 m. A rail entry opens its station card (lines and station
  departures); any other opens a stop card with its routes and next
  departures. `qa/1120-taps/scan.mjs` finds whatever hall and stop group are
  actually drawn, taps each mark's middle and asserts the card: the hall at
  Union Station Transit Center opened Union Station with 7 route buttons and
  scheduled departures, and the 17th St & Arapahoe St stop group opened
  itself, not its neighbour.
- Station-name taps are resolved by the name's anchor, not by its
  collision-shifted text box; in a crowded corner the anchor can be a few
  pixels from the drawn words.
