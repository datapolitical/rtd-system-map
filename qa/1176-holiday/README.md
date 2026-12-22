# #1176: holiday service on Dec 24, 25, 31 and Jan 1

**The issue itself could not be read in this job.** `gh issue view 1176` answers
`HTTP 401: Bad credentials`, and the job rules forbid working around the blocked
GitHub access. This note therefore works from the issue's title only:
*"Holiday service: does the map tell the truth on Dec 24, 25, 31 and Jan 1?"*
Nothing here claims to meet a done-when I could not read.

Everything below is measured on the real build in `public/data` (RTD's GTFS
calendar and timetable as built) with `node qa/1176-holiday/audit.mjs`.

## What RTD's own calendar says

From `calendar.txt` plus `calendar_dates.txt` (`audit.mjs` prints these):

| Date | Services RTD runs | Meaning |
| --- | --- | --- |
| Thu 2026-12-24 | MT WK + HOP extras | weekday service |
| Fri 2026-12-25 | SU + HOP extras | Sunday service (Christmas Day) |
| Thu 2026-12-31 | MT WK + HOP extras | weekday service |
| Fri 2027-01-01 | SU + HOP extras | Sunday service (New Year's Day) |

The map's departures card and Live tiers already read this calendar
(`servicesOn`, `public/js/panel/departures.js`), so a holiday shows its own
timetable. Checked: for RTD's own services, the Live tiers at noon on Dec 25
and Jan 1 are identical to a normal Sunday's (running, class and wait), and
Dec 24/31 are identical to a normal Wednesday's.

## The defect found and fixed

On a holiday, many routes don't run at all, and their next trip can be days
away. The card only said a clock time: on Christmas Day at noon route 99 said
**"Not running now, starts 5:28am"** though its next trip is Monday 5:28am,
two days later. The rider is told service resumes in the morning when it
does not. This was worst exactly on the four dates: at noon on Dec 25 and
Jan 1, 19 routes had a next trip two or more days out (up to 3 days); on an
ordinary Wednesday only the not-yet-running route 131 did (1 route).

`nowPhrase` (`public/js/live-now.js`) now names the day: *tomorrow*, a
weekday within the week, or *in N days* beyond it. `routeTiers` carries the
words (`nextDay`) from the timetable date it already has. The Spanish
wordings are in `public/js/lang.js` (Monday-Friday added to its dictionary).

### The departures card against RTD's timetable, six places, four dates

`audit.mjs` also checks that what the card says is what RTD's timetable says:
at noon on each of the four dates, the next three hours of departures at six
places (two Denver rail stations, two Denver bus stops, two Boulder bus stops)
are compared, route by route and minute by minute, against the raw
`stop_times.txt`. Every place-day is equal (`audit-output.txt`). Run it with
RTD's feed:

```
node qa/1176-holiday/audit.mjs /path/to/google_transit.zip
```


Before / after on the real page, Christmas Day, 390x844, light:

| | card line |
| --- | --- |
| before (`card-99-20261225-before.png`) | `Not running now, starts 5:28am` |
| after (`card-99-20261225-after.png`) | `Not running now, starts Monday at 5:28am` |

The same card in dark (`card-99-20261225-dark-after.png`) reads the same and fits.

Tests: `test/live-now.test.mjs` gains "an idle route names the day of its next
trip, not just a clock time (#1176)" and the holiday test now asserts the day.
Without the `live-now.js` change three tests fail; with it all 16 pass.

## Still open for Chris

The static map (Live off) stays on the day type the reader picked, weekday
daytime by default, on a holiday too. That is the #233 decision ("the map
never switches to the current time on its own"), and the Key says what time
is shown. On Dec 25/Jan 1 a rider who has not turned Live on therefore sees
weekday frequencies while RTD runs Sunday service; choosing "Sunday" in the
Key shows the right drawing. Whether a holiday should hint at (or default
to) Sunday is a product decision, not changed here.

## Reproduce

```
node qa/1176-holiday/audit.mjs
```
