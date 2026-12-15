# #347 — Boulder HOP: drawn, but at the wrong frequency. Fixed.

## What the issue asked

Add the City of Boulder HOP to the map: it is not in RTD's GTFS, so a
source outside RTD was needed, plus a decision on scope and on marking it
as not RTD's (`gh issue view 347` was blocked in this job — HTTP 401
bad credentials — so the issue was read in full via the web: body,
the Dec 7 comment, and the Dec 14/15 referencing commits).

## State found on this branch (a0bbd355)

The decision and most of the work were already done and merged:

- Chris decided 2026-12-14: "Just show the hop for now. But build the
  parser so that we can include the others"
  (`docs/decisions/2026-12-14-extra-feeds.md`).
- The HOP draws from Via Mobility Services' Passio GTFS through the
  general parser in `scripts/lib/extra-feeds.mjs` (#353, `787242a2`),
  credited to the City of Boulder / operated by Via in card, Key,
  footer and `meta.json` (`sources.hop`). Source/licence record:
  `docs/hop-source.md`. Nothing about the route is hardcoded.

But the copied live build in `public/data/` drew the HOP at the wrong
frequency — Principle 1/3 harm (a rider reads the line's weight as how
often it comes):

| Measure (live `public/data/routes.geojson`, HOP) | Before |
|---|---|
| stretch `tier` / `wk` / `sa` | `peak` / null / null |
| `route_tier` / `route_wk` (directory agrees) | `frequent` / 12 |
| streets carrying HOP (examples) | class `c30`, hw 30 |

## Root cause

`parseExtraFeed` measures frequency and `stopTimes` on its
**normalised** text — frequency templates expanded, each route's
`direction_id` prefixed with its route_id, blank `direction_id`s given
the route's majority direction, final departures blanked. But
`scripts/build-data.mjs` handed `busStretches` the **raw** feed text.
In the real Via feed, 12 HOP trips (5 CW + 7 CCW, all evening) have a
blank `direction_id`; on the raw text they form a phantom third
direction with no midday departures, and `tierOf` reads that as
rush-hours-only (`peak`) for every HOP stretch. (Raw text also hides
frequency-template trips from stretches entirely.) `departureTables`
already expected `parsed.text`; the parser never returned it.

Reproduced on the real feed with the repo's own code
(`qa/.scratch/347-hop/repro.mjs`, feed = Via Passio zip, version
20260917, window 20261214–20270114):

- raw text (before): `tier=peak wk=null sa=null su=23`, route_tier `frequent/12`
- normalised text (after): `tier=frequent wk=12 sa=15 su=23`

## Fix (commit 29a8f79e)

- `scripts/lib/extra-feeds.mjs`: `parseExtraFeed` returns `text` (the
  normalised feed it measured), documented as the text downstream
  trip readers must use.
- `scripts/build-data.mjs`: extra-feed stretches are measured on
  `parsed.text ?? text`. Departures already used that expression.
- `test/extra-feeds.test.mjs`: new test with a loop feed carrying both
  failure shapes (blank-direction evening trips + Saturday frequency
  templates). It asserts the normalised stretches read
  `frequent/12` weekday and `12` Saturday, with a control asserting
  the raw text reads `peak`.

Test evidence (fail without fix, as required):

- Production reverted to `HEAD~1`, new test: **3 pass / 1 fail**
  (`parseExtraFeed returns the text it measured`).
- With the fix: **4 pass / 0 fail** in `test/extra-feeds.test.mjs`;
  `hop`/`stretches`/`other-times` suites also pass.

## Fresh-build evidence

`npm run build:data` in background (exit file 0; "Wrote public/data
in 1115.0 s"), with `BOULDER_HOP_GTFS_ZIP` pointing at the downloaded
Via feed. Log: `City of Boulder HOP feed: HOPCW (161 trips, 29 stops),
HOPCCW (161 trips, 31 stops); window 20261214 to 20270114; drawn: HOP
(#347)`; `extra feed lines drawn: HOP (60 stops)`.

Built `routes.geojson` HOP after (`hop-after-routes.json` here;
`hop-before-routes.json` is the live-build value):

- `tier=frequent wk=12 sa=15 su=23`, `sa_tier=frequent`,
  `wk_eve=23 (every30)`, `route_tier=frequent route_wk=12` — stretch
  and route now agree, and directory (`frequent`, 12/15/23, agency
  City of Boulder, operator Via) is unchanged.
- All 11 streets carrying HOP in `streets.geojson` are now class
  `c15`, hw 12 (before: shared HOP streets were `c30`/hw 30).

## Pictures (read by the agent, 390×844 Chromium, light + dark)

`before-*.png` = copied live build; `after-*.png` = fresh build with
the fix. Same four Boulder views (Downtown 12.5/15, Boulder Junction
15, CU 14) in both themes — 16 PNGs committed here, plus
`after-hop-card-light.png`.

Read myself, by pixels:

- Downtown z15 light, before: HOP-only streets thin grey-blue, same
  weight as the 204 — reads infrequent. After: the HOP street is a
  thick bright blue line comparable to Canyon Blvd's frequent line;
  `HOP` labels sit on it at both ends; 204 stays thin.
- Downtown z12.5 light, before/after: the HOP crossing goes from a
  thin grey line to a thick blue one through Boulder Junction;
  labels and the FF shield remain placed and readable.
- Downtown z15 dark, after: HOP line bright and thick, labels
  legible, no contrast loss.
- Card tap on the HOP street (projected route point, mouse tap):
  card shows `HOP — Every 12 min`, its stops on the picked line,
  other routes faded; footer still credits "City of Boulder HOP (Via
  Mobility Services)". No page errors in any capture
  (`before-views.json` / `after-views.json`).

Limits: before/after builds also differ by four days of RTD layer
refresh (the fresh build re-downloaded RTD's layers/GTFS), so small
non-HOP lettering differences in the pictures are not all from this
fix. The isolated effect of the fix is measured above by the repro
script and the unit test, same feed and code both ways.

## Checks

- `npm test` (once, after reverting the fresh build's tracked stamp
  files — `public/index.html`, icons, og/share cards — which are
  build output, not this change): **1952 tests, 1948 pass, 1 fail,
  3 skipped** (55 s). The one failure is `knot-bounds.test.mjs`
  (#516, downtown Denver): 41 vertices over 40 m off-street on the
  **freshly downloaded** streets data. It passes 3/3 on the data
  snapshot this branch shipped with (protected cache copy), with
  this fix's code in place — downtown Denver geometry is untouched
  by a Boulder HOP class change, so this is RTD-data drift in a
  fresh build, not a regression from #347. It needs its own look
  (bounds retune or new pin) on whoever next rebuilds data.
  An earlier full run also flagged `pages.test.mjs`; that was the
  fresh poster stamp on `public/index.html` and passes (14/14) once
  the stamp files are reverted to HEAD, as they are here.
- Dev server: `npm run dev` on the assigned port (8790) served the
  before and after captures (HTTP 200, tiles recut automatically);
  stopped by exact PID at the end of each use. The "dev server TDZ
  crash" commit seen in the issue activity does not apply to this
  tree (`scripts/dev.mjs:8` declares `root` before any use) and no
  crash reproduced.

## Unmet / open

- **Licence (human follow-up, does not block per the Dec 14
  decision):** Via's feed states no licence. `docs/hop-source.md`
  records who to ask (City of Boulder / Via) and what to ask. That
  question is still open and is Chris's to pursue; the drawing is
  credited and the decision to show the HOP now is already recorded.
- Everything else in #347 is met: source found and verified,
  decision made and recorded, HOP drawn through the same pipeline
  as RTD's routes, marked as the City's service operated by Via,
  and — with this fix — drawn at its true frequency (every 12 min
  weekdays) instead of rush-hours-only.
