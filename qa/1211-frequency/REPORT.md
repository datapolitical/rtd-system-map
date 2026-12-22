# #1211 — Frequency drawing: is every route drawn in the frequency class RTD's schedule gives it?

**Short answer: yes, as far as the data can be measured.** Every RTD route's drawn
frequency tier and headway match the tier RTD's own GTFS schedule gives it, along
every bus stretch and on every drawn sheet bus line (19,914 lines + 209 airport
pairs). The HOP, drawn from the City of Boulder's separate feed, matches that
feed too. No route was found drawn in a wrong frequency class.

This job could not read the issue's own Done-when: `gh` is blocked on this Mac
(`HTTP 401`), and no copy of the issue text is in the worktree. So the answer
below is the measured answer to the question in its title, not a claim that an
unread acceptance criterion is met.

## What was run

- Build: `42e3fd049`, the branch's base, with `public/data` the current live build
  (GTFS `Sep26-37484-25-26-20261211-135420`, sha256 `f10f761…`, weekday sample
  2026-12-16, from `public/data/meta.json`).
- Feed: RTD's `google_transit.zip`, downloaded 2026-12-22; its sha256 matches the
  build's recorded feed exactly, so the check compares against the same schedule
  the build used.
- `npm run check:frequency` (`qa/frequency.mjs`, #590): re-measures the feed with
  the build's own rules and compares route, stretch, street and sheet levels.
- `npm run check:frequency -- --plant`: recall proof (clean control, then three
  planted faults that must be caught).
- An independent cross-check (`independent.mjs`) that reads the GTFS with its own
  CSV reader and its own median/headway maths, imports no build code, and
  compares each route with the drawn `route_tier`/`route_wk`.

## Results

| Level | Checked | Mismatches |
|---|---|---|
| route (whole-route tier/headway) | 119 routes | 0 |
| stretch (tier along each bus stretch) | 163 | 0 |
| street (combined buses/hour, class, all-day route count) | 4,610 | 0 |
| sheet (bus line class and tier) | 19,914 + 209 pairs | 0 |

12,876 street/sheet items were skipped as too short to judge (the checker's own
documented sampling limit), not as passes.

Before this job's checker fixes the same run reported 21 mismatches
(`check-before.txt`):

- **1 was the HOP**: it is drawn from the City of Boulder's feed, which RTD's
  feed does not carry, so the checker called it "unknown (no min)". Measured
  from its own feed (downloaded from the URL recorded in `meta.json`
  `sources.hop`), the HOP's weekday midday headway is 12 min, tier `frequent`
  exactly as drawn (`route_tier: frequent`, `route_wk: 12`). Saturday 15,
  Sunday 20. The HOP feed is a rolling-month feed, so its current sha256
  differs from the build's recorded copy while the drawn figures still agree.
- **20 were short smoothed street pieces**: every one is at most 179 m long, and
  each is drawn in a neighbour's class by the drawing's own `smoothClasses` rule
  (`scripts/lib/streets.mjs`): a class holding under `CLASS_MIN` = 200 m takes
  its neighbour's class when the routes match. The class-vs-buses-per-hour
  self-check should only judge pieces at least `CLASS_MIN` long; the street
  re-run still compares the rest against GTFS.

## Recall and independent control

- `npm run check:frequency -- --plant`: clean control PASS (0 mismatches),
  3/3 plants caught (a frequent FF stretch drawn hourly; an hourly NB street
  drawn frequent on sheet 4; a part-time PD street drawn all-day). Before the
  fixes the clean control failed on the two false-alarm kinds above.
- Independent check: of 119 GTFS short names, 95 agree exactly with the drawn
  tier and headway. The rest are explained, not faults:
  - 12, 204, 37, BOLT: the naive median differs, but the drawn headway is exactly
    the *average* gap (24, 25, 51, 47), the documented rule for unevenly spaced
    trips.
  - 145X, 23, LX2: no midday trips; the map's `peak` rule (morning and evening
    service) gives the drawn tier, which the simple script does not implement.
  - GS, LD1, MetroRide: a single midday trip; the map's rule calls that
    `infrequent`, the script `none`.
  - 225/225D/225T, 228A/228F, AB1/AB2, AT, FF1/FF2/FF4/FF5, NB1: the map draws
    each family as one line and measures it together; the script measures each
    member alone. Not compared.
  - 169L is the one unexplained edge: the feed runs duplicated trips at the same
    times, the map's conservative reading is `infrequent`, the script's is
    `hourly` (two midday departures an hour apart). Rider effect is a thinner
    line on a limited route, and the discrepancy comes from duplicated trips,
    not from a route drawn as another route.

## Checker changes (the only code changed)

- `qa/frequency.mjs`: a route the build draws from an extra feed (named by
  `meta.json` sources' `drawn`) is no longer reported as a mismatch; it is
  counted and named as not judged by this check. The class-vs-`bph`
  self-check now judges only streets at least `CLASS_MIN` long.
- `scripts/lib/streets.mjs`: `CLASS_MIN` exported (no behaviour change).
- `test/frequency-check.test.mjs`: two tests added (a short smoothed piece
  passes; an extra-feed route is not judged). Both fail on the old checker and
  pass now; the existing long-street control still catches a wrong class.

## Tests

`npm test`: 2395 tests, 2389 pass, 1 fail, 5 skipped. The one failure
("the first-frame bundle is fresh…", #587) is pre-existing: it fails the same
way on the untouched base, because this worktree serves the live build's
`public/js/first.js`, not a fresh bundle of these sources.
`node --test test/frequency-check.test.mjs`: 7/7 pass (the two new tests fail
on the old checker, shown before the fix).

## Pictures read

`shots/` holds 390x844 Chromium captures (2x) at downtown Denver z14, the
short FF/RX piece by Union Station z16, and the HOP in Boulder z15, light and
dark. Read: `downtown-z14-light`, `ff-union-z16-light`, `ff-union-z16-dark`,
`boulder-hop-z15-light`. The frequent streets read with their band/spine against
the quiet hairlines in both themes; nothing in them contradicts the measured
classes.

## Limits

- The issue's own Done-when was not readable in this job (no `gh`), so it is
  not certified met.
- The HOP check used its current rolling feed, not the build's exact copy.
- `qa/frequency.mjs` judges the shipped `public/data`; it cannot judge a feed
  it does not have.
- No physical phone was used; captures are Chromium emulation.
