# #357 — verification and one fix on 2026-12-15 (job 1256, from 8cc68083)

Issue: "Rebuild when RTD's January schedule starts (2027-01-03), and alert
when a published schedule takes effect". `gh` is blocked in this job (401
Bad credentials), so the issue text was taken from this repo's own record:
`qa/357-january-candidate/REPORT-2026-12-15.md` quotes the done-when as
"the map shows the January service from 2027-01-03, and the watcher alerts
automatically the next time a published schedule takes effect", and merged
PRs #363/#659 state the same split. DESIGN.md Principle 1 (nothing a rider
acts on is wrong) and Rule 2 (a person rebuilds and looks before deploying;
no unreviewed rebuild may be published) bound what can happen on Dec 15.

## What was already in place (verified, not reimplemented)

- Watcher alert: `refresh/check.mjs` `scheduleDue()` wired in
  `refresh/watch.mjs` (#363), hourly systemd timer. Reads the live build's
  `meta.json` dates + `departures/index.json` starts, feed tz America/Denver.
- Build-time date picking: `scripts/lib/gtfs.mjs` `representativeDates()`
  bounded to the period in effect on the build day (#659), so a December
  build draws December service although the feed carries January.
- Runbook: `docs/upkeep.md`, "When RTD changes its data".

## Defect found and fixed here

`scheduleDue()` reported the **first** service start after the build,
forever. The merged departures index can carry two starts after a build
(an extra feed's period first, then the main January period). Once the
first took effect, the returned string never changed, and the watcher
dedups by hash of that string — so the second schedule taking effect
would never alert unless a rebuild happened in between.

Fix (`refresh/check.mjs`): report the **latest** start now in effect.
The string stays stable between starts (one alert per taking effect) and
changes when the next start begins (alerts again). Single-start behaviour
is unchanged. Regression test in `test/refresh.test.mjs`
("a second published schedule taking effect later is not masked by the
first"): fails before the fix (Jan 3 returns the Dec 20 string), passes
after. Nothing about RTD's dates is hardcoded.

Note on a probe artifact, for the record: feeding `representativeDates()`
a *merged* calendar (main + spanning extra-feed services) does pick the
next period early — periodEnd goes modal-spanning. The real build never
does that: it samples per feed (`scripts/build-data.mjs` main GTFS,
`scripts/lib/extra-feeds.mjs` separately). The probe below mirrors the
real per-feed use; no production change was made for the artifact.

## Verification on the real Dec 15 build (this checkout)

`node qa/357-january-1256/verify-357.mjs` — ALL CHECKS PASS
(`verify-357-output.txt`):

- Build on disk: built 2026-12-15T10:56:35Z, sampled dates
  2026-12-15/19/20 (all in period 20260927..20270102), GTFS
  Sep26-37484-25-26-20261211-135420, feed 20260927..20270327.
- Index (18 services incl. extra feeds) already carries the next period
  starting 20270103 — derived from the index, not hardcoded.
- `scheduleDue(current meta, real index)`: silent through
  2027-01-03T06:59Z, due at 2027-01-03T07:00Z (Denver midnight) with the
  stable string "a service period starting 2027-01-03 is now in effect
  (map built 2026-12-15)".
- `representativeDates()` sweep, per-feed calendar reconstructed from the
  real index: **every build day 2026-09-27..2027-03-27 (182 days)** picks
  only its own period's main services for every kind of day, is never due
  at build time, and is due at the next start iff built before it. The
  sweep reproduces this build's `meta.dates` exactly.
- Tests: `node --test test/refresh.test.mjs test/tiers.test.mjs` —
  28/28 pass (the new multi-start test fails without the fix: 27/28).
- Watcher end to end: `node refresh/watch.mjs --dry-run` on 2026-12-15
  printed "unchanged since 2026-12-15T10:56:35.498Z"
  (`watch-dryrun-2026-12-15.log`) — correctly silent before Jan 3.

Full suite (`npm test` once, at the end): 1947 tests, 1944 pass, 0 fail,
3 skipped.

## Screenshots (pixels read by me, 390×844, DSF 2, Chromium)

`current-{light,dark}-{opening,downtown}.png` — local `npm run dev` on
PORT=8790 (tiles recut by dev.mjs first; `?tiles=loose` switch, as in the
earlier candidate captures, because local wrangler here does not answer
PMTiles ranges). All four read: the December-service map drawn correctly
in both themes — opening view (Union Station, N/B/G/A/W lines, stations
and labels legible) and Union Station/downtown at zoom 14 (route-label
bundles legible). No blank bands, no page errors (`capture.log`,
4 distinct hashes). No January-service pixels are claimed: a Dec 15
build must draw December service (Principle 1). Server stopped by its
exact recorded PIDs afterwards; neighbouring jobs' servers untouched.

## Unmet — exactly what remains, and why it cannot be done on 2026-12-15

The first half of the done-when: **the map showing January service from
2027-01-03.** Drawing January service now would show December riders the
wrong service for Dec 15–Jan 2 — the #356/#659 bug this issue exists to
fix. Deliberately there is also no automatic rebuild/publish: the hourly
check only alerts (DESIGN Rule 2; `docs/upkeep.md`). So on 2027-01-03 the
expected sequence is: phone alert "RTD map: a schedule takes effect" →
`npm run build:data` → check → deploy (upkeep.md steps 2–5) → confirm
`meta.dates` are in the 20270103 period and the watcher goes quiet.
This issue stays open until that reviewed rebuild lands; this change
does not close it (committed as Refs #357, not Fixes #357).
