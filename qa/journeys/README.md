# Rider journeys: answer key + seeded task generator (#333, steps 1–2)

The first slice of the automated rider-journey evaluation in #333:
**step 1, the answer key**, and **step 2, the task spec**. Steps 3–7 (the
browser harness, first end-to-end run, random-exploration pass, real-rider
calibration, runbook) are not built yet — see "What comes next".

Every answer a simulated rider gives is graded here against RTD's own
published data, never against the agent's claim and never against the map's
own build output.

## Files

| File | What it is |
|---|---|
| `answer-key.mjs` | Independent reader of RTD's GTFS zip, GTFS-realtime protobufs (`Alerts.pb`, `TripUpdate.pb`, `VehiclePosition.pb`) and ArcGIS facilities layer, plus the per-kind grader. |
| `tasks.mjs` | Seeded generator: turns a feed into the 20 plan tasks (5 personas), each with a prompt, finish line and expected answer. |
| `../../test/journeys.test.mjs` | Unit tests on a synthetic mini-GTFS and hand-encoded GTFS-RT. Wrong answers must fail. |

## Independence (the rule that makes grading mean anything)

`answer-key.mjs` and `tasks.mjs` import **only** Node built-ins, the `fflate`
zip library, and each other. They never import `scripts/`, `live/` or
`public/`, and never read `public/data/` (including `meta.json`'s families).
So a bug in the map's pipeline cannot also be a bug in the grader. A test
enforces this by scanning the sources, and also asserts no station or route
is hardcoded: routes, stops, stations, service dates, headways and alert
text all come from the feeds at run time. The only constants are the feeds'
published addresses (all overridable), GTFS spec constants, and the grading
tolerances below.

Two deliberate deviations from the plan comment, both forced by that rule:

- **V3** in the plan mapped buses at the hub "through `meta.families`".
  `meta.json` is build output, so instead V3 lists the GTFS route names
  serving stops within 250 m — the feed's own truth, ungrouped.
- **P5** (which route serves a named street) is **skipped**, honestly:
  GTFS shapes do not name streets, and the only street geometry in the repo
  is the build's. It needs a street source independent of the build before
  it can be graded. The generator reports it in `skipped` with that reason
  rather than inventing an expected answer.

## Use

```js
import { loadGtfs, loadRtFeed, discoverFacilitiesLayer, fetchFacilities, gradeAnswer } from './answer-key.mjs';
import { generateTasks, gradeJourney, START_SMALL_IDS } from './tasks.mjs';

const feed = await loadGtfs();                       // or { file: 'path/to/google_transit.zip' }
const rtAlerts = await loadRtFeed('Alerts.pb');      // needed only for C2
const layer = await discoverFacilitiesLayer();       // follows RTD's ArcGIS Experience -> web map
const facilities = await fetchFacilities(layer.url); // needed only for V4

const { tasks, skipped } = generateTasks(feed, { seed: 333, at: new Date(), rtAlerts, facilities });
const small = generateTasks(feed, { seed: 333, tasks: START_SMALL_IDS, rtAlerts }); // C1 C2 C4 V1 V2

gradeJourney(task, riderAnswer); // { verdict: 'right'|'wrong'|'unanswered'|'not-gradable', ... }
```

Same seed + same feed => same tasks: candidate pools are sorted before the
seeded draw, so feed row order cannot change the result (tested).
Generation over the real feed takes about a minute; tests over the fixture
take under a second.

```sh
node --test test/journeys.test.mjs   # or: npm run check:journeys
```

## Answer shapes and grading

`gradeAnswer(task, answer)` dispatches on `task.check.kind`. Tolerances are
project choices: departures ±120 s (a rider reads a clock), headway minutes
±max(2, 10%), route/line lists exact set equality (case-insensitive),
facilities name + exact spaces. An empty/missing answer is `unanswered`,
never right — except `alerts`, where `[]` *is* the answer "no alert".
Composite tasks grade every part and are right only when all parts are.

| Kind | Rider answer | Right when |
|---|---|---|
| `next-departure`, `last-departure` | `"HH:MM"` clock string | within 120 s of the expected departure |
| `alerts` | list of alert headers (`[]` = none) | presence matches; if alerts exist, a claimed header matches one |
| `headway-tier` | tier word or minutes | same tier (`none`, `15/30-min-or-better`, `hourly`, `infrequent`) |
| `headway-minutes` | minutes | within tolerance of the expected headway |
| `route-list` | list of route names, or one name | exact set match |
| `line-ends` | list of terminal/headsign names | exact set match |
| `station-served`, `yes-no` | yes/no, served/not | matches expected boolean |
| `rail-path` | `{line}`, `{direct:false}`, `"no direct train"` | line matches a direct expected ride; "no direct" only when none exists |
| `facilities` | `{name, spaces}` | name matches and spaces match (when the feed states them) |
| `composite` | object keyed by part (`parts[].from`) | every part right |
| `harness-a11y`, `url-roundtrip` | — | `not-gradable` here; graded by the step-3 harness |

A wrong verdict carries `severity: 'false information'` (rider consequence
first, per `docs/evaluation.md`); a confident wrong answer is exactly a
`wrong`, so the harness can rank it first as #66 specified.

## The 20 tasks

Places, routes and times are seeded from the feed (`at` defaults to now).
The hub station is data-derived (the station most rail lines serve); the
airport station is found by name in the feed, preferring stations a line
actually ends at. P1's "address" is seeded from a real stop's location
because address search is not built; its expected answer (routes within a
400 m walk, most-frequent route, next departure) is computed from GTFS.

| ID | Persona | Graded by | Needs |
|---|---|---|---|
| C1 next departure | commuter | answer key | — |
| C2 alert on my line | commuter | answer key | `Alerts.pb` |
| C3 last trip tonight | commuter | answer key | — |
| C4 Live tier vs midday | commuter | answer key (composite tiers) | — |
| V1 airport → downtown train | visitor | answer key | — |
| V2 hub lines + ends | visitor | answer key (composite) | — |
| V3 buses at the hub | visitor | answer key | — |
| V4 nearest Park-n-Ride + spaces | visitor | answer key | ArcGIS facilities |
| P1 most frequent bus near a place | planner | answer key (composite) | — |
| P2 area → airport by train | planner | answer key | — |
| P3 15-min-or-better noon / 9pm | planner | answer key (composite) | — |
| P4 route ends + Sunday headway | planner | answer key (composite) | — |
| P5 route serving a named street | planner | **skipped** (see above) | street source |
| A1 keyboard-only Key (thick vs dashed) | screen-reader | harness | browser |
| A2 keyboard-only route panel | screen-reader | harness | browser |
| A3 station + next trains non-visually | screen-reader | harness | browser (expected trains supplied) |
| R1 Sunday 30-min-or-better network | researcher | answer key | — |
| R2 15-min-or-better near downtown at noon | researcher | answer key | — |
| R3 shareable view round-trip | researcher | harness | browser |
| R4 station served this week? | researcher | answer key | — |

## Tests: what they prove

`test/journeys.test.mjs` (18 tests) drives a synthetic mini-GTFS (invented
stations/routes, built segment by segment in the test) and GTFS-RT bytes
encoded by a hand-written protobuf encoder in the test — so the decoder is
checked against an independent writer, not against the build's own decoder.

- **Known-good controls with hand-computed truth:** e.g. the next `10`
  departure at the fixture stop at 10:07 is 10:15; the last is 21:17;
  weekday midday headway 15, Sunday 30; the removed-by-exception date
  really has no service. These numbers are worked out from the fixture by
  hand, not copied from the code's output.
- **Planted wrong answers fail, one per kind:** a clock an hour late, a
  claimed/invented alert, a wrong tier, a dropped hub line, an invented
  terminal, wrong parking spaces, "yes" for a closed station, a direct
  train where none exists. Correct answers pass in every case.
- **Generator:** same seed → identical tasks; reversed `stops.txt` rows →
  identical tasks; another seed draws differently; all 20 ids emitted or
  honestly skipped (only P5); the start-small slice (C1, C2, C4, V1, V2)
  grades right/wrong as above; harness tasks return `not-gradable`, never a
  silent pass.
- **Mutation check (run by hand while building):** widening the departure
  tolerance to ±999999 s made 2 tests fail; restored, all pass. The tests
  therefore fail without correct code, not merely pass alongside it.

## Real-data verification (2026-12-14)

Against RTD's published feeds (GTFS `Sep26-37484-25-26-20261211-135420`,
sha256 `f10f761ad8f7…`, 131 routes / 8,178 stops / 43,708 trips; 53 alert
entities; 131 ArcGIS facilities), seed 333 at the run time generated 19
tasks + P5 skipped, including the start-small five. All 15 answer-key
tasks graded their expected answers `right`. Two answers were additionally
recomputed by an independent Python parser (stdlib `zipfile`/`csv` only)
straight from the downloaded zip: C1's next trip (exact trip id and
24:29:43) and V1's airport line serving both stations — both matched.

That real-data run also caught four defects the fixture tests had missed,
all fixed and regression-tested: the airport pick could land on an
en-route airport-area station instead of the terminus; "no direct train"
answers graded `unanswered`; the C4 90-minute window broke at midnight;
A3 listed buses among the "next trains". Generation takes ~50 s on the
full feed (headways are recomputed per route; memoised within a run).

## What comes next (#333 plan)

3. **Harness** — Playwright on the Mac machine, per-step cognitive
   walkthrough + trace + screenshots, reusing `qa/lib/page.mjs`; grades
   through `gradeJourney`. A1–A3 and R3 wait on this, as does the
   `url-roundtrip` check.
4. **First end-to-end run** — 2 personas × 5 tasks (`START_SMALL_IDS`).
5. **Random-exploration pass** against invariants.
6. **Real-rider calibration**; then runbook + findings→issues (step 7) and
   scaling to all 20 tasks.

Estimate spent so far: step 1 (answer key) + step 2 (task spec) ≈ the
plan's 180 + 60 min. The harness (step 3, ≈240 min) is the next undone step.
