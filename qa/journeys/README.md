# Rider journeys: answer key + seeded task generator + browser harness (#333, steps 1–4)

The automated rider-journey evaluation in #333:
**step 1, the answer key**, **step 2, the task spec**, **step 3, the
Playwright harness**, and **step 4, the first end-to-end run**
([RUN-1.md](RUN-1.md)). Steps 5–7 (random-exploration pass, real-rider
calibration, runbook) are not built yet — see "What comes next".

Every answer a simulated rider gives is graded here against RTD's own
published data, never against the agent's claim and never against the map's
own build output.

## Files

| File | What it is |
|---|---|
| `answer-key.mjs` | Independent reader of RTD's GTFS zip, GTFS-realtime protobufs (`Alerts.pb`, `TripUpdate.pb`, `VehiclePosition.pb`) and ArcGIS facilities layer, plus the per-kind grader. |
| `tasks.mjs` | Seeded generator: turns a feed into the 20 plan tasks (5 personas), each with a prompt, finish line and expected answer. |
| `extract.mjs` | Pure transcription of what a rider reads off a card (clocks, frequency phrases, headsigns) into grader answers. |
| `harness.mjs` | Playwright driver: search, tap, read the card, per-step trace + screenshots, grade. Start-small drivers (C1 C2 C4 V1 V2); everything else `not-gradable` with a reason. |
| `RUN-1.md`, `run-1/` | First end-to-end run (step 4): verdicts, pictures read, findings. |
| `../../test/journeys.test.mjs` | Unit tests on a synthetic mini-GTFS and hand-encoded GTFS-RT. Wrong answers must fail. |
| `../../test/journeys-harness.test.mjs` | Extractor + harness-plan tests (planted wrong clocks/tiers, not-gradable dispatch). |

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
node --test test/journeys.test.mjs test/journeys-harness.test.mjs   # or: npm run check:journeys
```

## The harness (step 3)

```sh
PORT=8788 npm run dev &        # the site, real RTD data in public/data
LIVE_PORT=8789 npm run dev:live &   # the Live relay (C2 alerts; C4 tiers are local)
npm run journeys:run -- --ids C1,C2,C4,V1,V2 --seed 333 --theme light --out qa/journeys/run-1
```

Chromium, 390×844, light or dark (`--theme`). Each task gets a fresh
page, drives search → tap result → read the card exactly as a rider
would, and records a per-step trace (the four cognitive-walkthrough
questions plus a think-aloud, the action, a screenshot) in
`<out>/results.json`, with `<out>/report.md` sorted confident-wrong
first. Options: `--at ISO` (simulated rider instant; default the next
weekday service date at 10:07 in the feed's time zone, held with
Playwright's clock as in `qa/departures.mjs`), `--now` (everything at
the real instant), `--base URL` (default `checkURL()`), `--out DIR`
(default `qa/.scratch/journeys/run-<stamp>`).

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
`test/journeys-harness.test.mjs` (13 tests) covers the harness's pure side:
card-clock transcription (12-hour edges, live-relative refusal), tier
boundaries (16 min is not 15-or-better), picking the named route's row over
the first row, the simulated-time zone conversion, and the not-gradable
dispatch for A1–A3/R3. Both files run under `npm run check:journeys`.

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

## Drivers, times and not-gradable tasks

| Task | Driver (rider path) | Answer transcribed from |
|---|---|---|
| C1 | search the stop number, read the stop card | the named route's first clock on the card |
| C2 | Live on, search the route, tap its alert badge if drawn | the popup headline, or `[]` when no badge is drawn for the route after a relay snapshot |
| C4 | search the route; read the card + “Times through the week”, then Live on and read the restated card | “Every … min (now)” phrases → tiers |
| V1 | search the airport station | the departure row headed to the prompt's destination |
| V2 | search the hub station, expand “All departures and lines” | rail chips (lines) + departure headsigns (ends) |

C2 is a now-answer: its route is picked by the seeded generation, but
its expected alerts are recomputed from a fresh `Alerts.pb` at the
driving instant. If the Live relay never delivers a snapshot within
90 s, C2 returns `not-gradable` (environment), never a guessed “none”.

A1–A3 (screen-reader journeys) and R3 (share-link round-trip) return
`not-gradable` with a reason: keyboard reachability is not VoiceOver
speech, and the `url-roundtrip` check has no driver yet. Tasks outside
the start-small slice likewise return `not-gradable` until their
drivers land (step 7). A driver error is `not-gradable` with the error
kept in the trace, never a pass.

Live-relative departure times (“4 min”, “Now”) cannot be graded as
clocks and transcribe to no answer; the Network-mode cards the drivers
read show scheduled clocks.

## First end-to-end run (step 4): [RUN-1.md](RUN-1.md)

Seed 333, light theme, 2026-12-14: C1, C2, C4, V1 `right`; V2 `wrong`.
The V2 lines part is exact; its ends part fails the key's exact
headsign-string set while naming every outbound terminal readably —
a key-semantics finding recorded in RUN-1, not hidden by loosening
the grader. The C2 tap-a-badge branch was verified against a route
with a drawn detour alert (route 12 control shot in `run-1/shots/`).

## What comes next (#333 plan)

5. **Random-exploration pass** against invariants.
6. **Real-rider calibration**; then runbook + findings→issues (step 7) and
   scaling to all 20 tasks. Also open from Run 1: the V2 ends grading
   by terminal station rather than raw headsign strings (answer-key
   change, needs its own regression tests), a dark-theme run, and the
   planted-fault build check in the issue's "Done when".

Estimate spent so far: step 1 (answer key) + step 2 (task spec) ≈ the
plan's 180 + 60 min; step 3 (harness) + step 4 (first run) ≈ the
plan's 240 + 180 min. Steps 5–7 remain.
