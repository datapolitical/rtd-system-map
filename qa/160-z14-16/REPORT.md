# Issue #160 — zoom 14–16 visual review (job 714, branch mac/160-z14-16b)

## What was run

- Base: `527bbfac` (current main at start). Server: `npm run dev` on
  PORT=8790 (PID recorded in `dev.pid`, stopped at end of job). The dev
  server recut `public/tiles` on startup (ignored by git); no data rebuild.
- Method (from issue #160): real built RTD data (`public/data`, built
  2026-12-12), `/` page, 390x844 Chromium (software GL), Live off, light
  and dark. `capture.mjs` + `probe.mjs` in this folder.
- Coverage: 46 before pictures — Union Station at 13.9/14/14.5/14.9/15/
  15.5/15.9/16 light and 14/14.9/15/15.9/16 dark (both sides of the 14, 15
  and 16 handovers plus intermediate frames); Civic Center, Downtown
  Boulder, Aurora Metro at 14/15/16 light and 15/16 dark; terminals Denver
  Airport (14/15/16 + dark 16), Westminster, RidgeGate, Jeffco
  Government-Golden (15/16); selected rail A at Union (14.5/15.5/16 light,
  15 dark) and selected bus 15L (15/16 light, 15 dark) and bus AB at
  Boulder (15). All 46 PNGs were read by the agent (not only queried).
  `shots-before/index.json` records zoom/source/pick per shot.
- Partial: Live mode was off (static drawings reviewed); the animated
  pinch handoff was covered by stepped jumps, not gestures (the @deep
  `zoom-handoff.spec.mjs` gesture test was not run — noted below).

## Fix landed on this branch

Commit `b80fe2a2` "Fixes #160: a hall keeps its name when a route through
it is picked" (+ comment correction after):

- Defect: with bus AB picked at Downtown Boulder z15, the "Downtown
  Boulder" hall name disappeared (probe: `hall-label-3.5` rendered 0
  features picked vs present unpicked). Rider consequence: the station
  loses its name at its own hall while its airport bus is selected.
  Priority P2. No existing check caught it.
- Fix: in `public/js/sheets/style.js` the `hall-label` layer moved from
  before `bus-number` to after `keep-off-pick` and before
  `picked-street`/`picked-number`/`picked-stack`. Picked lists still
  placed first. Trade-off (accepted, documented in code): a plain route
  list at a hall mouth may give way to the hall name — observed "EV"
  disappearing at Civic Center z16 (`shots-after/civic-z16-light.png` vs
  `shots-before/civic-z16-light.png`); confined to the three bus halls.
- Test: new test in `test/sheets-pick.test.mjs` ("a bus hall keeps its
  name when a route through it is picked (issue #160, Boulder AB at
  z15)") asserts `keep-off-pick < hall-label < picked-number` for sheets
  3 and 4. Verified it fails without the fix (13 pass / 1 fail) and
  passes with it.
- After pictures: full 46-shot recapture in `shots-after/`; Boulder AB
  name is back (`shots-after/boulder-z15-busAB-light.png`), Union 15L,
  Civic plain and rail A spot-checked unchanged.

## Verification

- `node --test test/sheets-pick.test.mjs test/labels-vs-vehicles.test.mjs
  test/key-slot.test.mjs test/zoomin.test.mjs
  test/drawing-handoff.test.mjs` — 56 pass.
- `npm test` — first run 1558 pass / 1 fail / 3 skipped; the failure was
  this job's own `probe.mjs` tripping `test/no-map-serialize.test.mjs`
  (fixed to a block body; targeted rerun passes). No production-code
  failures.
- Playwright checks against the dev server on 8790:
  `sheets.spec.mjs` + `key.spec.mjs` — 11 passed, 1 failed
  (`key.spec.mjs` "Key opens and closes on touch taps…", panel not
  hidden after tap). The same test fails identically with the pre-fix
  `style.js` restored, so it is pre-existing in this environment, not
  caused by this change. Reported honestly as a partial check run.
- Probe after fix: `hall-label-3.5` renders with AB picked.

## Follow-ups filed as text

`ISSUES.md` in this folder has six items (I1 landmark paint order, I2
Aurora z16 missing bus numbers, I3 airport plane clustering, I4 "72" at
Westminster, I5 "1" on Civic hall, I6 Union double-label question), each
with rider consequence, priority, picture and check coverage, for the
orchestrator to file. Only I1/I2 are above P3.

## Servers

Dev server started by this job on PORT=8790 (npm PID in `dev.pid`);
stopped by exact PID at the end. `dev:live` was not started (Live off
review). No `npm ci`/`npm install` run. No PR, no deploy.
