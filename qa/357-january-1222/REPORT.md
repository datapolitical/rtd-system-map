# #357 on 2026-12-22 (mac job 12220033, from 348f84576)

Issue: "Rebuild when RTD's January schedule starts (2027-01-03), and alert
when a published schedule takes effect". `gh` is blocked in this job (401 Bad
credentials), so the issue text is taken from this repo's own record:
`qa/357-january-candidate/REPORT-2026-12-15.md` quotes the done-when as "the
map shows the January service from 2027-01-03, and the watcher alerts
automatically the next time a published schedule takes effect", and merged
PRs #363, #659 and #753 state the same split.

## State on 2026-12-22

The alert half is built and on main (`refresh/check.mjs` `scheduleDue()`,
wired into `refresh/watch.mjs`). The rebuild half is calendar-bound: it can
only happen on or after 2027-01-03, and a person runs it and looks before
deploying (DESIGN.md Rule 2, docs/upkeep.md steps 2-5). Today is 2026-12-22,
so nothing can be rebuilt yet without drawing January service to December
riders (Principle 1).

## What was checked today (all real data, read-only)

`node qa/357-january-1222/verify-357.mjs` - ALL CHECKS PASS
(`verify-output.txt`). It fetches the live site's `meta.json` and departures
index and RTD's real GTFS zip (sha256 checked against the live build's
recorded source), then calls the same functions the build and hourly check
call. Nothing is rebuilt.

- Live build 2026-12-22T06:34:18Z, deployed from this exact commit
  (`/deploy-manifest.json`), dates weekday 2026-12-21, Saturday 2026-12-26,
  Sunday 2026-12-27.
- `node refresh/watch.mjs --dry-run`: "unchanged since
  2026-12-22T06:34:18.847Z" - no data change and no schedule due today.
- Real feed: 10 services in two periods, 20260927 (5, ending 20270102) and
  20270103 (5, ending 20270327).
- `representativeDates()` sweep over all 182 build days 20260927..20270327:
  every day's three sampled dates stay inside that day's period, never the
  next one early. A 2027-01-02 build still picks December dates
  (12-31, 01-02, 12-27); a 2027-01-03 build picks the January period
  (Sunday 01-03, weekday 01-04, Saturday 01-09).
- `scheduleDue(live meta, live index)`: silent at 2026-12-22T12Z and at
  2027-01-03T06:59Z (still Jan 2 in Denver), due at 2027-01-03T07:00Z
  (Denver midnight) with the stable string "a service period starting
  2027-01-03 is now in effect (map built 2026-12-21)".
- Route 131: its 187 trips all belong to services starting 20270103, and it
  is still in the live `meta.unmatched.gtfsRoutesNotOnMap`, so RTD's map
  layers have not flipped yet (#437). The rebuild must be run again when
  they do; the hourly check alerts on that layer edit too.

## Visual check

`dec22-{light,dark}-{opening,downtown}.png`, 390x844 DSF 2, Chromium, from
the live site (HEAD code, 2026-12-22 data), captured by `capture.mjs` and
read by me: the opening view and Union Station/downtown at zoom 14 draw fully
in both themes - rail lines, bullets, stations, names, streets, stop group -
with no blank bands and no page errors (`capture-live.log`, four distinct
hashes).

A local `npm run dev` capture was blank (chrome only): the job's copied
`public/data` is mini's 2026-12-17 build while this worktree's code is
2026-12-22, so the two do not match. The live deploy at this commit draws
correctly, so that is a stale copied data folder, not a map defect. The dev
server was stopped by its recorded PID (58609) afterwards.

## Unmet - exactly what remains

The first half of the done-when: **the map showing January service from
2027-01-03.** It cannot be done on 2026-12-22 by design. On 2027-01-03 the
expected sequence is: phone alert "RTD map: a schedule takes effect" ->
`npm run build:data` -> check (`npm test`, `npm run check:accuracy`, phone
captures) -> deploy (upkeep.md steps 2-5) -> confirm `meta.dates` are in the
20270103 period and the watcher goes quiet. Re-run the build if route 131 is
still unmatched (layers not flipped). This job does not close #357.

## Tests

No production code changed, so the suite is as at HEAD: `npm test` - 2332
tests, 2326 pass, 1 fail, 5 skipped. The one failure is the pre-existing
first-frame bundle freshness check ("the first-frame bundle is fresh, keeps
deferred imports dynamic, and leaves maplibre external (#587)",
`test/load-speed.test.mjs`): the committed `public/js/sheets/first.js` differs
from a fresh `bundleFirst()` of HEAD's sources in this checkout (175870 vs
180538 bytes). It is unrelated to this job (only qa evidence was added) and
is reported, not changed here.
