# #357 — fresh verification and Jan 3 decision pack, 2026-12-16 (job 1559, from db7a0b69)

Issue done-when: "the map shows the January service from 2027-01-03, and
the watcher alerts automatically the next time a published schedule
takes effect." Today is 2026-12-16 (runner clock), so the first half
cannot be completed now without breaking Principle 1 (nothing a rider
acts on is wrong): a build today must draw December service, exactly as
the Dec 15 live build does. This pack verifies, fresh on the current
build, that the machinery for the second half works, and states the
exact Jan 3 sequence. No production code changed; the only edits are
docs (the runbook's one stale word, below) plus this evidence.

## Already merged — verified present at HEAD, not reimplemented

- Watcher alert: `refresh/check.mjs` `scheduleDue()` + `refresh/watch.mjs`
  (PR #363), reporting the **latest** start now in effect (PR #753 fix
  for the multi-start masking defect, with regression test in
  `test/refresh.test.mjs`).
- Date picking: `scripts/lib/gtfs.mjs` `representativeDates()` bounded
  to the period in effect on the build day (PR #659), so a December
  build draws December service although the feed carries January, and a
  build on/after the January start picks the new period for every kind.
- Hourly systemd timer: `refresh/systemd/rtd-map-watch.timer` (hourly,
  :23, Persistent=true).

## Fresh verification on the real Dec 15 build (this checkout)

`node qa/357-january-alert-1559/verify-357.mjs` — ALL CHECKS PASS
(`verify-357-output.txt`):

- Build on disk: built 2026-12-15T22:29:38Z, sampled dates
  2026-12-15/19/20 (period 20260927..20270102), GTFS
  Sep26-37484-25-26-20261211-135420, feed 20260927..20270327.
- Departures index already carries the next period starting 20270103
  (derived from the index, not hardcoded).
- `scheduleDue(current meta, real index)`: silent through
  2027-01-03T06:59Z, due at 2027-01-03T07:00Z (Denver midnight) with the
  stable string "a service period starting 2027-01-03 is now in effect
  (map built 2026-12-15)" — one alert, deduped by the watcher.
- `representativeDates()` sweep, per-feed calendar reconstructed from
  the real index: **every build day 2026-09-27..2027-03-27 (182 days)**
  picks only its own period, is never due at build time, and is due at
  the next start iff built before it; reproduces `meta.dates` exactly.
- Watcher end to end: `node refresh/watch.mjs --dry-run` on 2026-12-16
  printed "unchanged since 2026-12-15T22:29:38.637Z"
  (`watch-dryrun-2026-12-16.log`) — correctly silent before Jan 3.

Gap checked and deliberately left: the watcher does not hash the HOP
extra feed (`meta.sources.hop`). That feed regenerates on a rolling
window (docs/hop-source.md), so hashing it would false-alert; its
service starts are still covered by `scheduleDue` once a rebuild has
carried them into the live index. Out of #357's January scope.

## Tests

Full `npm test`: 1987 tests, 1985 pass, **2 fail**, 0 skipped
(`npm-test-summary.txt`). Both failures are pre-existing at HEAD
db7a0b69 and unrelated to this docs-only change: "real-data carry
regression: 37/38 continues from 14 to 16" in
`test/lettering-plan.test.mjs` (one 37 label at the reported place at
14: 0 !== 1). Proven by stashing this change's docs edits and re-running
that file on clean HEAD: identical 49 pass / 2 fail. The refresh and
tiers suites relevant to #357 pass (in the full run above).

## Docs fix in this change

`docs/upkeep.md` step 1 said the check reads the index "for the earliest
service period that starts after the build" — stale since PR #753. Now
"the latest service start that has taken effect since the build's
sampled days, so each schedule that takes effect alerts once even when
a second published start follows the first." A dated decision note
(`docs/decisions/2026-12-16-357-schedule-alert-latest-start.md`) records
the supersession of the 2026-12-09 "earliest" wording. Docs-only: no
test can fail for prose, and none was invented.

## Screenshots (pixels read by me, 390×844, DSF 2, Chromium)

`current-{light,dark}-{opening,downtown}.png` — local `npm run dev` on
PORT=8788 (`?tiles=loose`, as in earlier #357 captures). All four read:
opening view (Union Station, N/B/G/A/W/E/C/T lines, stations legible)
and Union/downtown at z14 (bus route lists 15/19/6,43 legible) in both
themes. December service drawn correctly; no blank bands, no page
errors, 4 distinct hashes (`capture.log`). No January pixels are
claimed: that belongs to the Jan 3 rebuild's own check. Dev server
stopped by its exact recorded PIDs; port 8788 verified free after.

## Decision pack for Chris — what happens on 2027-01-03

No decision is needed today; the standing rules already decide it:

- **Option A (recommended, current rule):** phone alert → reviewed
  rebuild. At Denver midnight the hourly check sends "RTD map: a
  schedule takes effect". Then upkeep.md steps 2–5: `npm run build:data`,
  check (`npm test`, accuracy vs last build, phone-size sheets both
  themes, `meta.unmatched.gtfsRoutesNotOnMap` — route 131 in January is
  #437's note), preview, deploy from main, confirm `meta.dates` are in
  the new period and the watcher goes quiet.
- **Option B (rejected):** auto-rebuild/auto-publish on the alert date.
  Rejected by DESIGN Rule 2 and the January milestone ("no unreviewed
  rebuild may be published"; "an alert alone is not a service switch").

Suggested issue comment for the orchestrator to post (not posted from
this runner): "2026-12-16 re-verification (job 1559): watcher alert and
date-pick verified on the Dec 15 build (182/182-day sweep, Denver-
midnight boundary, watcher dry-run silent). January rebuild still
happens on/after 2027-01-03 when the alert fires; evidence in
qa/357-january-alert-1559/."

## Unmet — exactly

1. **January rebuild / map showing January service from 2027-01-03:**
   not done and not doable on 2026-12-16 (Principle 1; Rule 2). Happens
   via Option A above. This change is therefore Refs #357, not Fixes.
2. Nothing else. The watcher half of the done-when is implemented,
   tested, and re-verified today; it will alert automatically the next
   time a published schedule takes effect.
