# Rider journeys: answer key + seeded task generator + browser harness (#333, steps 1–5 and most of 7)

The automated rider-journey evaluation in #333:
**step 1, the answer key**, **step 2, the task spec**, **step 3, the
Playwright harness**, **step 4, the first end-to-end run**
([RUN-1.md](RUN-1.md)), the Run-1 follow-ups closed in
**Run 2** ([RUN-2.md](RUN-2.md)): V2 ends graded by terminal-station
identity, a dark-theme run, the planted-fault build check, and the
first step-7 driver (R3); and **Run 3** ([RUN-3.md](RUN-3.md)): C2
rerun where the relay binds, step-7 drivers P2/P4/R4/V3/V4, and the
step-5 seeded exploration pass (`explore.mjs`); **Run 4** ([RUN-4.md](RUN-4.md)):
the P1 driver; **Run 5** ([RUN-5.md](RUN-5.md)): the P3 driver; and
**Run 6** ([RUN-6.md](RUN-6.md)): the R1 and R2 drivers, which exposed
the rectangle-vs-radius question.
Remaining: step 6 (real-rider/VoiceOver calibration) and the driver for
C3 — see "What comes next" and the "Runbook".

Every answer a simulated rider gives is graded here against RTD's own
published data, never against the agent's claim and never against the map's
own build output.

## Files

| File | What it is |
|---|---|
| `answer-key.mjs` | Independent reader of RTD's GTFS zip, GTFS-realtime protobufs (`Alerts.pb`, `TripUpdate.pb`, `VehiclePosition.pb`) and ArcGIS facilities layer, plus the per-kind grader. |
| `tasks.mjs` | Seeded generator: turns a feed into the 20 plan tasks (5 personas), each with a prompt, finish line and expected answer. |
| `extract.mjs` | Pure transcription of what a rider reads off a card (clocks, frequency phrases, headsigns) into grader answers. |
| `harness.mjs` | Playwright driver: search, tap, read the card, per-step trace + screenshots, grade. Drivers for C1 C2 C3 C4 V1 V2 R1 R2 R3 P1 P2 P3 P4 R4 V3 V4; everything else `not-gradable` with a task-specific reason. |
| `explore.mjs` | Step-5 seeded exploration pass: samples stops/stations/routes beyond the 20 tasks, grades card invariants against GTFS. |
| `RUN-1.md`, `run-1/` | First end-to-end run (step 4): verdicts, pictures read, findings. |
| `RUN-4.md`, `run-4-p1/` | Run 4: P1 driver (most frequent bus near a stop + next departure). |
| `RUN-5.md`, `run-4-p3/` | Run 5: P3 driver (15-min-or-better at noon and 9 pm, read route by route). |
| `RUN-2.md`, `run-2-light/`, `run-2-dark/`, `run-2-planted/`, `run-2-r3/` | Run 2: V2 by terminal identity, dark theme, planted-fault build check, R3 driver. |
| `RUN-3.md`, `run-3-light/`, `run-3-dark/`, `run-3-c2-83l/`, `run-3-explore-light/`, `run-3-explore-1-light/` | Run 3: C2 where the relay binds, five more drivers, exploration pass; first draw preserved as adjudication evidence. |
| `RUN-6.md`, `run-6-r1/`, `run-6-r2/` | Run 6: the R1 driver reads every route card's Sunday row (wrong on FF vs FF1 family naming and JUMP 35 vs 29); the R2 downtown-network driver (wrong: 31 missing from the view, 0L outside the radius, FF family name). |
| `RUN-7.md`, `run-7-r2/`, `run-8-r2/` | Run 7: R2 redefined station-anchored (no 2 km circle); the first pass and the rerun after the key gained the station's own stops. |
| `RUN-9.md`, `run-9-r1/` | Run 9: R1 rerun on current main after #736 (JUMP average gap) and #741 (family chip name) — **right**, 43 routes on both sides. |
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
- **P5** (which route serves a named street) is **skipped**, honestly, for
  two exact reasons (rechecked 2026-12-15; this is the blocker recorded on
  #333):
  1. *No independent street geometry for the answer key.* GTFS shapes do
     not name streets, and the only named-street geometry in the repo is
     the build's own (`scripts/lib/streets.mjs`). Grading against it would
     let a build bug be its own expected answer, breaking the independence
     rule above. It needs a street source fetched independently — e.g.
     OpenStreetMap named ways, fetched directly by `answer-key.mjs` the
     way facilities are fetched from ArcGIS — plus a stated tolerance for
     "a shape serves this street".
  2. *No rider surface answers the whole-street question.* Tapping a drawn
     street gives the routes on that stretch only ("Routes on this
     street", `public/js/sheets/pick.js`); nothing lists every route on a
     whole named street (e.g. all of Colfax, end to end). A whole-street
     expected list therefore cannot be graded against the segment answer
     a rider can actually read — the same mismatch Run 6/R2 recorded for
     the 2 km circle vs the phone view. P5 must be re-anchored to one
     named stretch (a place on the street, as P1/P3 are anchored to a
     stop) before a driver can be built.
  The generator reports it in `skipped` with that reason rather than
  inventing an expected answer.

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
| `route-list` | list of route names, or one name | exact set match, except a family chip's name (`FF`) and its variant subname (`FF1`) are the same service |
| `line-ends` | list of terminal names | by terminal-station identity when the key carries `terminals` (shortened/full card names match; invented, dropped, duplicated or ambiguous terminals fail), else exact set match |
| `station-served`, `yes-no` | yes/no, served/not | matches expected boolean |
| `rail-path` | `{line}`, `{direct:false}`, `"no direct train"` | line matches a direct expected ride; "no direct" only when none exists |
| `facilities` | `{name, spaces}` | name matches and spaces match (when the feed states them) |
| `composite` | object keyed by part (`parts[].from`) | every part right |
| `url-roundtrip` | `{ centre: [lon, lat], zoom }` | centre within 50 m and zoom within 0.05 of the expected view |
| `harness-a11y` | — | `not-gradable` here; needs a real-device VoiceOver pass (step 6) |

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
| R2 15-min-or-better lines at the hub at noon | researcher | answer key (harness driver) | browser |
| R3 shareable view round-trip | researcher | answer key (harness driver) | browser |
| R4 station served this week? | researcher | answer key | — |

## Tests: what they prove

`test/journeys.test.mjs` (23 tests) drives a synthetic mini-GTFS (invented
stations/routes, built segment by segment in the test) and GTFS-RT bytes
encoded by a hand-written protobuf encoder in the test — so the decoder is
checked against an independent writer, not against the build's own decoder.
`test/journeys-harness.test.mjs` (22 tests) covers the harness's pure side:
card-clock transcription (12-hour edges, live-relative refusal), tier
boundaries (16 min is not 15-or-better), picking the named route's row over
the first row, the simulated-time zone conversion, share-hash parsing,
url-roundtrip grading, and the not-gradable dispatch for A1–A3. Both
files run under `npm run check:journeys`.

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
| V2 | search the hub station, expand “All departures and lines” | rail chips (lines) + departure headsigns (ends, graded by terminal identity) |
| R3 | open the shared link for the expected view, read the settled camera, reopen the link | settled camera centre/zoom on the second opening |
| C3 | search the stop, open its card | the card's “Last trip tonight” line |
| P2 | search the origin station, expand its card | the departure row headed to the airport |
| P4 | search the route; read card ends, open “Times through the week” | card ends (terminal identity) + the Sunday row's minutes |
| R4 | search the station; open its card | departures shown or absent (`served` true/false) |
| V3 | search the hub station, expand its card | the card's bus chips (key counts stops within 250 m; see RUN-3 for the FF-grouping discrepancy) |
| R1 | open the Key and pick Sunday, then search each route, open its card, unfold “Times through the week” | the Sunday midday row of every route card |
| V4 | search the nearest Park-n-Ride's name, open the matching result | the opened card's name + "N parking spaces" (distinctive-token name match) |
| P1 | search the stop, read its card's per-route rows | the route with the smallest stated headway + that row's first clock ([RUN-4.md](RUN-4.md); the now-rate stands in for midday, a recorded limitation) |
| P3 | search the stop, list its routes, then search each route and read its “Times through the week” rows at noon and 9 pm | yes when any route states 15 min or better in that window, no when all state worse, unanswered when a window is not covered ([RUN-5.md](RUN-5.md)) |

C2 is a now-answer: its route is picked by the seeded generation, but
its expected alerts are recomputed from a fresh `Alerts.pb` at the
driving instant. If the Live relay never delivers a snapshot within
90 s, C2 returns `not-gradable` (environment), never a guessed “none”.

A1–A3 (screen-reader journeys) return `not-gradable` with a reason:
keyboard reachability is not VoiceOver speech. Tasks with no driver yet
likewise return `not-gradable` until their drivers land (step 7). A
driver error is `not-gradable` with the error kept in the trace, never
a pass. R3 is driven (Run 2): the answer is the settled camera after
reopening the shared link.

Live-relative departure times (“4 min”, “Now”) cannot be graded as
clocks and transcribe to no answer; the Network-mode cards the drivers
read show scheduled clocks.

## First end-to-end run (step 4): [RUN-1.md](RUN-1.md)

Seed 333, light theme, 2026-12-14: C1, C2, C4, V1 `right`; V2 `wrong`.
The V2 lines part is exact; its ends part failed the key's exact
headsign-string set while naming every outbound terminal readably —
a key-semantics finding recorded in RUN-1, not hidden by loosening
the grader. The C2 tap-a-badge branch was verified against a route
with a drawn detour alert (route 12 control shot in `run-1/shots/`).

## Run 2 ([RUN-2.md](RUN-2.md)): the Run-1 follow-ups, closed

Light **and** dark: C1, C4, V1, V2 `right` (V2 now by terminal-station
identity — each line-direction's dominant outbound end, not raw
headsign strings and not short-turn pattern termini). The
planted-fault build check is done: shifting the built departures for
the C1 stop by +37 min flipped C1 to `wrong` in the browser (10:32am
read vs GTFS 10:25), with the clean runs as controls. R3 gained a
driver and grades `right` (exact camera round-trip). One honest gap:
in Run 2's environment the Live relay could not bind its assigned
port, so C2 is `not-gradable` there in both themes (Run 1's C2
coverage stands; rerun C2 where the relay can bind).

## Runbook

```sh
npm run check:journeys   # unit tests only, no browser (~1 s)
PORT=8788 npm run dev &  LIVE_PORT=8789 npm run dev:live &
npm run journeys:run -- --seed 333 --theme light --out qa/journeys/run-<n>-light
npm run journeys:run -- --seed 333 --theme dark  --out qa/journeys/run-<n>-dark
npm run journeys:run -- --ids R3 --seed 333 --out qa/.scratch/journeys/r3-check
npm run journeys:run -- --ids R1 --seed 333 --theme light --out qa/journeys/run-6-r1
node qa/journeys/explore.mjs --seed 3333 --theme light --out qa/journeys/run-<n>-explore-light
```

- Stop only the server PIDs you started (record them at launch); never
  kill by name or port — other jobs share the machine.
- Read `report.md` confident-wrong first. A `wrong` verdict is a
  finding (severity: false information), not a harness failure: save
  the run folder and its shots, then file it against the map. A
  `not-gradable` verdict names its environment reason in the report —
  check that reason before claiming coverage.
- Changing a grader or a threshold: the planted-wrong tests must still
  fail (`npm run check:journeys`), and a new run on the same seed
  should flip only the intended verdicts. Never loosen a grader to
  pass a run; record the discrepancy instead (Run 1's V2 is the model).
- Planted-fault build check: back up one built departures chunk,
  shift one stop's first gap by a non-headway-multiple offset, run
  that stop's task, expect `wrong`, restore the file byte-identical
  (hash-check), rerun clean as the control. `RUN-2.md` records the
  worked example.

## Run 3 ([RUN-3.md](RUN-3.md)): C2 where the relay binds, five drivers, exploration

Light **and** dark on the current build: C1 C2 C4 V1 V2 R3 P2 P4 R4 V4
`right`; V3 `wrong` on branch-group naming (card chip FF vs GTFS
FF1/FF2 — recorded discrepancy, not loosened). New step-7 drivers
P2/P4/R4/V3/V4; V4's key now asks for the nearest facility *with
parking* and grades facility names by distinctive tokens. Step 5's
exploration pass (`explore.mjs`) sampled 16 stops/stations/routes
beyond the 20 tasks: final draw 16/16 right; its first draw caught
two answer-key bugs (sparsest-stop headways; via-headsign ambiguity),
both fixed with regression tests — the map was right in each case.
Two real map gaps are filed from this run (texts in RUN-3.md):
search finds nothing for variant codes 228A/FF1, and the GTFS D line
is absent from the directory, search and station cards.

## Run 6 ([RUN-6.md](RUN-6.md)): R1, the Sunday network

The R1 driver opens the Key on Sunday, then reads the Sunday row of all 131
route cards (431 s). Verdict **wrong**: the map draws the FF family as
“FF” where the key names FF1 (the V3 family-naming difference again), and
the JUMP card says every 35 min where the key computes 29 (a real
disagreement at the 30-minute boundary, worth an issue). Routes 131 and D
have no search result (D is the known missing line). The grader is not
loosened for any of it.

## What comes next (#333 plan)

6. **Real-rider calibration** (needs people; A1–A3 need a real-device
   VoiceOver pass — prepared question for Chris in RUN-2's scope note).
7. Driver for C3 — it keeps a
   task-specific `not-gradable` reason in the harness until a rider
   surface exists. R2 is driven from the hub station card (Run 7). P5 remains skipped (needs an independent street
   source). Findings from any run go to issues, confident-wrong
   first, with the run folder as evidence.

Estimate spent so far: step 1 (answer key) + step 2 (task spec) ≈ the
plan's 180 + 60 min; step 3 (harness) + step 4 (first run) ≈ the
plan's 240 + 180 min; Runs 2–6 on top of that. Step 6 and C3's driver
remain. Run 6's R2 exposed the 2 km circle vs the phone view's rectangle.
