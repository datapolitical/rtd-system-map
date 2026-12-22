# Overnight (#1177): between the last trip and the first

What a rider sees in the small hours, when almost nothing runs (about 1-5 AM
Denver). Measured on the 2026-12-22 build with Playwright's clock fixed to
the hours below, Chromium, iPhone 14 viewport (390x844), light and dark, real
RTD data from `public/data/`.

The issue's body was not readable from the machine this ran on (GitHub access
is blocked in the job), so the scope is read from its title. The two fixes
below stand on their own; the last section is the design question that needs
Chris.

## How much runs

`node qa/1177-overnight/measure.mjs 35207 <times...>` reads the build's own
departures tables. On a Tuesday, of 125 routes in the tables:

| Denver time | routes running now |
| --- | --- |
| 1:30am | 3 |
| 2:30am | 7 |
| 3:30am | 30 |
| 4:30am | 81 |
| 5:15am | 108 |
| 5:45am | 112 |

So between about 1:30 and 3:00 the Live map is nearly the whole network drawn
as faint hairlines: `live-0230-light.png`, `live-0230-dark.png`. By 4:30 it is
mostly back (`live-0430-light.png`).

## Fixed

1. **A stop's card named a trip that had already gone.** `lastTripTonight`
   mixed today's and yesterday's service, so from 1 to 3 AM it took a
   past-midnight trip of the *next* service day as tonight's last:
   at 1:30am, "Last trip tonight: R to RidgeGate Station, 12:58am (after
   midnight)", a time 23 hours away that reads as one just missed. It now
   reads the service day in progress (RTD's day starts at 3 a.m., the same
   boundary Live uses), so it says "none left today" until the new day starts.
   `public/js/panel/departures.js`.
2. **An empty card said nothing about when service returns.** At 1:30am a
   station card read only "No departures in the next 3 hours", though the
   first trip was at 4:54. It now adds "Next trip 4:54am" (and the screen
   reader says "next trip at 4:54am"), from the earliest departure past the
   window, or stays quiet when none is left today.
   `public/js/panel/departures.js` (`upcoming` returns `next`).

Before and after, Lone Tree City Center at 1:30am:
`card-0130-before-light.png`, `card-0130-after-light.png`,
`card-0130-before-dark.png`, `card-0130-after-dark.png`.

Tests: `test/panel-departures.test.mjs` covers both. Without the fix, 2 of
19 fail ("expected: 480", and "expected '12:40am', actual '1:30am'"); with it,
19 pass.

## What Live says when nothing runs: built

The options weighed were: **A**, say it once in the Key's Live line; **B**,
keep the normal drawing with a note (contradicts #12's hairline rule); **C**,
do not restore Live at night; **D**, leave it. The issue's rule settles it:
say plainly that no vehicles run and when service starts, never look like a
load failure, stay calm. Only **A** does that, so its wording is built, in
the one place a rider sees it without opening anything: the status line under
the mode control.

With a healthy feed and no vehicles, it reads *"No live vehicles right now.
Next line starts 3:33am."* (2:30am) or *5:32am* (4:30am): the next start of a
line that is not running now, from the same tiers that draw the map
(`nextLineStart`, `live-now.js`). It says *live vehicles*, not *no lines*:
some all-night routes are still drawn running (3 routes at 1:30am, 7 at
2:30am on a Tuesday), so "nothing is running" would be false. When the feed
is down, its existing failure line still comes first and this line is not
shown. After #1176 a next trip on another day is named with its day
("tomorrow at 5:00am"), not a bare clock time.

Captures, 390x844, both themes, fixed clock, empty relay snapshot:
`live-empty-0230-{light,dark}.png`, `live-empty-0430-{light,dark}.png`;
`summary.json` has the line and the drawn transit count (2,070-2,252
features) for each. The Dec 25 overnight lines were checked in the same run.
