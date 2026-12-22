# 2026-12-22: a card whose schedule has ended says so (#1198)

The build bakes RTD's GTFS. If a rebuild is missed around a service change, the map keeps
RTD's replaced schedule, and the page had no way to say it. With the clock past the data's end,
a station card read "No departures in the next 3 hours" as if it were a quiet hour (the HOP
feed's calendar runs later than RTD's, so `servicesOn` still found a service in effect for the
date), and a route card showed its weekday frequencies as current.

## The change

- `public/js/panel/departures.js`: `upcoming` reads the service day in progress (before 3 a.m.
  it is yesterday's, as `lastTripTonight` already did) and the latest `to` date of the services
  its records' patterns run on (`timetableEnd`). Past that date it returns `through` with no
  rows. `departuresHtml` and `departuresSaid` then say "The schedule may be out of date: this
  map's timetable runs through <date>. Check RTD's site for current times." A date before the
  feed starts still reads "doesn't cover today".
- `public/js/panel/route.js`: `routePanel` takes `{ today, through }` and returns `stale` when
  today is past the feed's end; `outOfDateHtml` renders the same notice, which the sheets' page
  puts under the card's hint, outside the "Times through the week" fold.
- `public/js/sheets/main.js` passes `meta.sources.gtfs.end` (feed_info's end, already in the
  built meta.json) and the rider's local date. The route card knows no time zone, so its
  comparison is by the device's date; the notice is hedged ("may be").

Live and Go are untouched: their positions come from the real-time feed, not the schedule. In
the fixed-clock captures the feed's own timestamps read as very old, which a real clock does
not do.

## Evidence

- `test/panel-departures.test.mjs`: a timetable that ended while another service still covers
  the date (the masking case); the 12:02 a.m. boundary where yesterday's late trips still run;
  a stop where trips only end. Without the change the masked case reads "No departures".
- `test/panel-route.test.mjs`: the notice's HTML and spoken form, the last day itself, and no
  end known. `test/lang.test.mjs`: its Spanish.
- Real-data captures at 390x844, Chromium, clock fixed at 2027-04-05 12:00 Denver (past
  feed_info's 2027-03-27 end), light and dark: `qa/1198-schedule-ended/`.
