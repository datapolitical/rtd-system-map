# #437 — Ready for RTD's January 2027 service change by December 31

Date: 2026-12-15. `gh` is unauthenticated in this job (401 on
`gh issue view 437`), so the issue text could not be read here; this
report reconstructs its acceptance from the repo: the December build
must draw December service, the January period (starting 2027-01-03 in
the feed already published) must take over on rebuild, and the watcher
must alert when it takes effect. Prior work on the same transition:
#357 (watcher + representative-date bounds, merged), #313 (no
Loop–Peoria service in January; T discontinued).

Principles applied (docs/principles.md): 1 accuracy first — a
January drawing must not show T running in January; 2 pleasure/readability
in light and dark at phone size.

## Verdict

Ready, with one defect found by rehearsal and fixed here. The January
rebuild itself runs on/after 2027-01-03 (Rule 2: a person builds, looks,
deploys; nothing auto-publishes, and drawing January service in December
would itself break Principle 1). Everything that must be true before
that rebuild was verified on real data, and a full faked-clock January
build was rehearsed end to end.

## Verified on the December build

- `verify-437.mjs` (output `verify-437-output.txt`): ALL CHECKS PASS.
  - Sampled dates 2026-12-15/19/20 (December period); feed and
    departures index already carry the period starting 2027-01-03
    (`*_3883` services, 20270103..20270327).
  - `scheduleDue()` with the live meta and full index (which now also
    carries the HOP feed's services): silent through
    2027-01-03T06:59Z, due at 2027-01-03T07:00Z (Denver midnight) with
    stable string "a service period starting 2027-01-03 is now in
    effect (map built 2026-12-15)" — the watcher alerts once.
  - `representativeDates()` on RTD's calendar reconstructed from the
    index: every build day 2026-12-01..2027-01-31 picks its own
    period's services (62/62), cross-checked against scheduleDue; a
    January rebuild's meta is never due again.
  - Note: #357's verifier now fails on this build because it mixes the
    HOP services (2025..2027 calendar) into RTD's reconstruction; the
    production build picks each feed's days from its own feed, so
    `verify-437.mjs` reconstructs RTD-only and checks scheduleDue
    against the full index. The #357 script itself was left untouched.
- Watcher end to end, 2026-12-15: `node refresh/watch.mjs --dry-run`
  against the live site printed "unchanged since 2026-12-15T10:56:35.498Z"
  (`watch-dryrun.txt`) — correctly silent before January.

## What changes in January (measured)

`jan-diff.mjs` with the build's own functions on the published feed
(SHA-256 matches `meta.json`): representative days move to
2027-01-04 (MT_3883+WK_3883) / 01-09 / 01-10. Weekday tier changes:
T frequent→none (121→0 trips, discontinued), ART every30→none (70→0),
D limited→none (5→0); 131 none→every30 (0→63, January-only);
0B, 3, 51, 65, 133 step up to frequent; 24, 66, 169 to every30;
0L frequent→infrequent; AB1/AB2 rework (below). Saturday/Sunday lists
are in `jan-diff-output.txt`.

## January rehearsal build

`fake-date.mjs` (clock = 2027-01-04T18:00Z) + `scripts/build-data.mjs`
to scratch output, real live ArcGIS/OSM downloads and the cached feed:
succeeded (logs `rehearsal-build.log`, `rehearsal-build2.log`; summary
`rehearsal-summary.txt`). January meta: dates in `*_3883`, 67 stations
served (no station loses service — every T station is also on C/E/R),
counts within Rule-3 bounds, HOP current, `scheduleDue` null after
rebuild. Two data-driven consequences to expect on the real rebuild:

- Route 131 is January-only in GTFS but absent from RTD's December
  map layer, so it draws only when RTD flips its runboard layers.
  `meta.unmatched.gtfsRoutesNotOnMap` will say so; the watcher alerts
  on the layer change too. Runbook note added (docs/upkeep.md).
- AB splits into AB1+AB2 (AB3 ran only on December Saturdays, 9 trips;
  January directory/search carry AB1 and AB2). Data-driven, no code.

## Defect found and fixed: ended rail line drew as running

First rehearsal pixels (`jan-*-t-corridor.png`, `jan-*-opening.png`):
T drew full-strength red with T letters on the default weekday view
although its tier is `none` — rail lines carried running flags only
for evening/Saturday/Sunday (`re/rs/ru`), never weekday, so a line
ended mid-feed while RTD's map still listed it looked frequent
(Principle 1). Fix, mirroring the existing other-times mechanism:
`runs_wk` measured in `scripts/build-data.mjs`, carried as `rw`
through `scripts/lib/sheets.mjs` and `scripts/lib/zoom-rail.mjs`,
applied in `public/js/sheets/style.js` (`railNotRunning` weekday
branch; letters already filter on it). Absent on older builds the
line still runs, so December data is unaffected.

Test: `test/other-times.test.mjs` new case — fails without the fix
(`rw` undefined; 9 pass/1 fail), passes with it (targeted run:
other-times + tiers + refresh = 37/37). Second rehearsal proves it in
pixels: `jan2-*-t-corridor.png` shows T faded to a pale line with no
T letters in light and dark, E unchanged; `jan2-light-opening.png`
likewise; downtown captures byte-identical to the first rehearsal.

## Screenshots (390×844, Chromium, light+dark, read by me)

- `dec-{light,dark}-{opening,downtown,t-corridor}.png` — December
  build: T red with T letters in the SE corridor, ART labelled
  downtown.
- `jan-*.png` — first January rehearsal (pre-fix): T still full
  strength (the defect), ART label gone downtown.
- `jan2-*.png` — January rehearsal with the fix: T faded, no T
  letters, E and the rest unchanged.

Local serving note: captures use the page's `?tiles=loose` against
`npm run dev` on PORT=8788 (wrangler dev here does not answer PMTiles
range requests; the live site does). December `public/data` and tiles
were restored after the January captures (meta verified
2026-12-15 build). No deploy; `public/data` was never committed.

## Remaining / not done

- The real January rebuild + deploy on/after 2027-01-03, prompted by
  the watcher's alert; then confirm `meta.dates` are `*_3883` and
  `gtfsRoutesNotOnMap` has cleared 131 once RTD's layers flip.
- The fix changes the build/sheets code fingerprint: the December
  data on disk predates it, so deploying that data with this code
  needs a restamp; the January `build:data` regenerates it anyway.
- `gh` was unavailable here, so #437's exact done-when wording could
  not be checked; if it names anything beyond the above, it is not
  covered by this report.

## Re-verified on current HEAD (2026-12-15, after #781/#826 drawing changes)

A second January rehearsal build with the current code (faked clock
2027-01-04T18:00Z, live ArcGIS/OSM, same GTFS feed sha256) succeeded:
`rehearsal-current.log` (120 routes, 7563 stops, 67 stations served,
9 rail, tiers none 5; T tier none / 0 trips /
runs_wk false, ART none, AB1+AB2, GTFS routes not on map 131+AB3).
January meta `scheduleDue` is null on 2027-01-03 and 2027-01-20.
`verify-437.mjs` on the December build on disk still reports ALL CHECKS
PASS (`verify-437-current.txt`).

Captures `jancur-{light,dark}-{opening,downtown,t-corridor}.png`
(390×844, Chromium, `?tiles=loose`, read by me): T corridor shows the
pale faded rail line with no T letters in both themes; E and the other
lines unchanged; downtown has no ART label. `public/data` and
`public/tiles` were swapped to the scratch rehearsal only for these
captures and restored (meta built 2026-12-15T22:29:38.637Z); dev server
stopped. No code changed in this pass; the real January rebuild +
deploy remains time-gated on/after 2027-01-03.
