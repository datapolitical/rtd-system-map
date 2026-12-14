# #248 re-assessed: evaluator status at `e5ffb6b`

Research only. No map code was changed and no browser or dev server was run.
This report re-reads #248 and every filed evaluator sub-issue against the
checkout at `e5ffb6b` (branch `jobs/884`), then states what the evaluator can
prove today, what it still cannot, and the ranked work left. It supersedes the
`2fc427c` report in `31b4727`.

Method and limits:

- #248, #314, #590–#594, #600–#607, #333 and the related open issues #159,
  #114, #115 and #161 were read. `gh` is not usable in this runner (no
  `GH_TOKEN`; the unauthenticated API is rate-limited), so issues were read
  from their public web pages and the code/ledgers were read directly.
- No browser was run. Counts come from the committed JSON ledgers and from the
  no-browser checks recorded below. `npm test` was run once after this report
  was written; its result is in §7. The frequency check was run once against
  the checkout's `public/data` and the feed.
- No RTD network fact (route, station, layer, colour, zoom band, service date)
  is stated as a constant. Places are named only through existing pin or
  fixture ids; the one frequency run reports its own data-derived counts.

## 1. Status in one paragraph

The evaluator moved from a research plan to a working, mostly assembled
instrument. Since the morning report at `527bbfa`, every evaluator sub-issue
filed by that plan except **#591** and **#594** is closed: the one-command
verdict (#600), precision triage (#601), coverage records (#602), stability
tier (#603), bundle/mark/terminal proof (#604), plain-words rules (#605),
frozen-but-untrusted judge (#606) and review-request verdict (#607) all
landed. `npm run evaluate` now writes one fingerprinted report for three gates
and ten rows, with pass/fail/unmeasured, worst examples and links; the rules
registry holds **67** rules (**21 hard, 46 soft**, 3 with no check yet); the
frequency check now compares drawn tiers with GTFS headways re-measured
from the feed; 23 data pins include 16 plants (12 truth); 26 screen pins and 58
recall finds are recorded, with 26 finds scored and 32 given recorded reasons;
the stability tier catches 5 of 5 induced kinds with 0 clean controls raised;
and the review page refuses a manifest without a verdict for the pictured
build.

What remains is narrower but still rider-visible: #591 still lacks its one
real-feed smoke; #594 has a plan but no judgment/hierarchy detector; #606 has
40 frozen views but no human labels, so no rubric row is trusted; #333 has
steps 1–4 but not steps 5–7, the dark run, the planted-wrong build or the V2
ends-key fix. Whole-district coverage is still a 30-view demo rather than a
full-budget record. Most importantly, the data gate can pass while **67 known
data faults** stand (34 `colour-close`, 26 `shape-direction`, 7 `shape-off`),
and the browser-side known faults (notably `arrival-differs` and selected
routes under the page's own pill) were not rerun here. Those are map faults,
not missing evaluator machinery, but a green "Accurate" gate must not be read
as a map with no known faults.

## 2. What landed since the morning report

| Issue | State | What exists now | Residual |
|---|---|---|---|
| #590 frequency vs feed | Closed | `qa/frequency.mjs` compares route, stretch, street and sheet-piece tiers against GTFS re-measured with the build's own rules. `npm run check:frequency` on this checkout: **118 routes, 163 stretches, 4,567 streets, 19,770 sheet bus lines + 199 pairs checked, 12,824 skipped, 0 mismatches**. `--plant` has three fault targets and a clean control. | Plant path not rerun here; skipped pieces are stated. |
| #591 Live/Go on pixels | **Open** | `qa/screen/live.mjs` runs against a committed relay recording (8 vehicles, 49 alerts at `2026-12-14T09:58:59Z`): 18 clean views, light and dark, 390×844; plants for a moved vehicle, a hidden vehicle and a moved alert; pin 524 replayed and shown fixed. | One **real-feed smoke** (`--feed`) is the remaining Done-when bullet; the issue comment says so. |
| #592 truth-family recall | Closed | `qa/screen/pins-data.json` has 12 truth plants (dropped/extra station, unserved flip, wrong order, wrong end, missing/phantom line, stale feed, missing feed record, drawn dropped station, missing/phantom bus) plus controls; corrupted scratch build fails and clean passes. | A data pin proves its family; it is not whole-network proof. |
| #593 unscored finds | Closed | `qa/recall/finds.json` has **58** finds. `qa/recall/baseline.json` scores **26** unique finds; all **32** others carry a recorded reason (Classic build never frozen, picked-route/pan/loading state outside recall's model, cross-zoom scored elsewhere, Live/Go outside recall). Cross-zoom controls are in their own test. | Current-map recall is still not a scored ratchet; the reasons expose that gap. |
| #594 judgment + hierarchy | **Open** | `qa/594-judgment/PLAN.md` only. Four pins remain kind `judgment`; no per-view ink-rank check. | Detector-or-decision work, then three product calls once numbers exist. |
| #600 one command, one verdict | Closed | `npm run evaluate` writes one report with Accurate/Legible/Smooth gates and ten rows, worst example and capture/report link; `--cheap` is no-browser; nonzero on a failed gate or missed pin; fingerprint includes build/data/report. | Not rerun in this job; its own tests pass in the suite. |
| #601 precision triage | Closed | One minimum-evidence rule (10 judged, or every finding with at least 6; 70% real); every note-capped kind has a judged record and disposition; 276 colour-ground badge keys were confirmed and repaired, and the regenerated baseline is **67** keys. | The 67 remaining faults are known, not fixed by triage. |
| #602 whole-district coverage | Closed | Coverage record per drawing/theme; priority allocation (pins, restored `plan.mjs` pre-check, stations/ends, seeded remainder); cumulative union across seeds; denominators printed; synthetic held-out and same-seed tests. | The committed evidence is a **30-view demo**: drawings 0–2.5, no cells measured at 3, 3.5 or 4. A full-budget weekly record is still to accumulate. |
| #603 stability tier | Closed | Five kinds (`flicker`, `arrival-differs`, `label-pan`, `drawing-gap`, `lost-tap`) with induced and clean records from real Chromium runs. This job's check: **5/5 induced caught, 0/5 clean controls raised, 4/4 stability finds have a scored proof**. Interaction budgets are explicitly unmeasured (need a real GPU). | Budgets remain unmeasured; the records are proxies for the frozen builds. |
| #604 bundle/mark/terminal | Closed | `bundle-flip` and `bundle-join` have must-find plants on shipped data (d22/d23); `shape-loop` retired as a fault kind (0 of 12 real) and kept as a note; `mark-askew` and `terminal-outline-self-crossing` recorded as accepted-unmeasured with rider consequences. | Mark/terminal shapes have no detector. |
| #605 rules registry | Closed | `qa/rules/rules.md` from `registry.mjs`: **67 rules, 21 hard, 46 soft, 3 no check yet** (`key-explains-styles`, `bus-numbers-tied`, `live-switch-state`). A test fails if registry, decision kinds and detector index disagree. | Rules with no check are visible, not covered. |
| #606 judge calibration | Closed as **not trusted** | 40 frozen whole views (20 train / 20 held-out), empty label template, `rubric-status.json` `calibrated: false`, `trusted: []`; the weekly step states the judge may score no row. | Human labels, approved/bad/borderline classification and the bar are missing; the numbers are unmeasured. |
| #607 review carries verdict | Closed | `shotctl publish` refuses a manifest without an evaluation summary or with a mismatched build commit; the review page shows gates, failing rules and measured ask values. | Depends on a trustworthy `npm run evaluate` report. |
| #333 rider journeys | **Open** | Steps 1–4: independent answer key, seeded 20-task spec, Playwright harness, first run. Run 1: C1/C2/C4/V1 right, V2 wrong because the key compares raw headsign strings, not terminal stations. | Steps 5–7 (random pass, real-rider calibration, runbook), dark theme, planted-wrong build, V2 ends-key fix. |

## 3. Where the evaluator stands on #248's seven bullets

1. **A place to write a rule: changed.** Rules now have a machine-readable
   home (`qa/rules/registry.mjs`, rendered to `rules.md`) with hard/soft level,
   check, pin/plant and rider consequence, kept in agreement by a test. The
   old prose audit remains historical Classic. The gap is no longer "no place";
   it is that 3 rules still have no check and that a rule is not a verdict.
2. **Geometry detectors cannot see today's map: obsolete.** Truth, colour,
   shape, relations and steady read the shipped `sheet-*.geojson`; the browser
   suite reads rendered pixels; cross-zoom reads every sheet. The residual is
   proof depth: pins/plants are not whole-network recall.
3. **Recall is Classic-only: still true for `qa/recall`, changed around it.**
   The historical ratchet remains 18 of 34 finds and 29 of 53 plants (36 of 53
   pointed); its numbers did not move. The newer screen pins, data pins and
   cross-zoom controls are separate ledgers. The 32 recorded reasons make the
   split honest, but they do not turn current-map coverage into a scored
   ratchet.
4. **Unscored finds: changed.** 26 unique finds are scored; 32 have reasons;
   the reason field names the missing model/interaction state or the unfrozen
   build. This is the issue's required outcome, not proof of current-map
   recall.
5. **Rubric rows: changed row by row, no overall pass.** Accurate, Legible,
   Smooth and the ten rows now have evidence sources, but the scorecards still
   keep judged rows Unmeasured; #606 keeps the whole-view rows unmeasured; and
   a gate can pass with known faults. No overall pass has been earned.
6. **Review requests: changed.** The review manifest now requires the
   evaluated version's verdict and fingerprint; the page shows the gates. The
   measurable-ask problem is addressed in the mechanism; whether asks carry a
   number is still a per-request authoring duty.
7. **Speed / one command: changed.** `npm run evaluate` exists, with the cheap
   no-browser tier and the browser tier; `check:evidence`'s separate
   hard-coded list was reconciled into the same report. The old "no single
   command" claim is obsolete. What remains is dispatch time and the quality
   of the evidence the command can report.

## 4. What the evaluator can say today

Commands that now exist:

- `npm run evaluate -- --url <preview>`: one report with three gates and ten
  rows, fingerprint, worst example and links; exits nonzero on failed gate or
  missed pin. `--cheap` runs tests, data families and recall without a browser
  and prints its own scope.
- `npm run check:frequency`: drawn tier/weight against GTFS, reported clean
  today.
- `npm run check:screen:data`: five data families and the 23 data pins, with
  the 16 plants; it fails only on a crashed family or a missed/raised pin, not
  on a map fault.
- `npm run check:screen -- --url ...`: browser pixel checks, report-first.
- `npm run check:screen:live -- --url ...`: recorded-feed Live/Go pixels.
- `npm run check:recall`: the historical Classic ratchet plus the stability
  tier; still Classic-scoped for its fixtures.
- `npm run check:journeys` and `npm run journeys:run`: answer-key/harness
  tests and the seeded rider slice.
- `npm run check:nightly` / `check:nightly:list`: rules-only nightly report,
  not a gate.

What those commands can and cannot establish:

- **Can:** a drawn tier disagrees with GTFS; a detector misses a known/planted
  fault; a truth plant is invisible; a stability find has no proof; a rule has
  no check; a review request has no verdict for its build.
- **Cannot yet:** say the map has no known faults. The 67 data faults are in
  `baseline-data.json` and are deliberately not gate failures. The last
  consolidated list in `qa/screen/notes/decisions.md` also records browser
  faults such as `arrival-differs` and selected routes under the page's own
  pill; those browser kinds were not rerun in this job.
- **Cannot yet:** score a whole-view rubric row. The judge is frozen and
  untrusted; every row stays Unmeasured until human labels and the bar exist.
- **Cannot yet:** prove whole-district coverage. The mechanism is built and
  the demo is honest about its tiny scope, but drawings 3–4 have never been
  measured by a committed run.
- **Cannot yet:** verify Live/Go placement on a real feed. The recorded feed
  and plants prove the check; the real-feed smoke is the missing bullet.
- **Cannot yet:** call current-map recall a ratchet. The 32 reasons are a
  ledger, not a percentage.

## 5. Updated ranked plan

The ordering keeps DESIGN.md's principle order: false rider information first,
then unreadability/access, frequency hierarchy, association, instability, and
polish. Within a tier, a whole-network blind spot outranks a sampled one, and
weak recall outranks a new check.

| Rank | Work | Rider consequence | Done when | Estimate / owner |
|---|---|---|---|---|
| 1 | **#591 real-feed smoke** | A rider acts on a wrong vehicle, heading or alert in Live/Go (P1/P2). | `live.mjs --feed` against the relay, same 18-view set, clean or explained; issue Done-when then fully met. | 30–60 min, agent. |
| 2 | **#594 judgment and hierarchy** | Unexplained line styles imply frequency; Live on/off is unreadable; rail/bus rank can invert (P2, P3/P4). | Per pin, a detector with plant or a recorded sampled/human-only decision; per-view ink rank matches DESIGN hierarchy in both themes; model path states recall/false-alarm. | 240 min, agent, plus 3 Chris calls after measurement. |
| 3 | **#333 rider journeys, remainder** | A confident wrong answer or stuck task is invisible to a detector (P1/P3). | Steps 5–7; dark theme; planted-wrong build caught; V2 terminal-station grading fixed with regression tests. | 300–420 min, agent. |
| 4 | **#606 labels and bar** | Unmeasured Calm/Coherence/Gorgeous/Useful rows remain opinion; a bad judge would invent scores (P5/P6). | At least the 20 held-out views labelled 0–3/cannot tell; approved/bad/borderline classification; floors confirmed or changed; then kappa/false-alarm over ≥3 runs. | Chris labelling/decision, then 210 min agent. |
| 5 | **Whole-district coverage record** | Faults in unmeasured cells ship with sampled assurance (P2/P4). | A full-budget run per theme recorded, then successive seeded runs until the union is reported; a planted fault in a previously unmeasured cell caught when its seed arrives. | 120–300 min, agent/weekly job. |
| 6 | **Known-fault policy or fixes** | The map still carries 34 `colour-close`, 26 `shape-direction` and 7 `shape-off` data faults, plus browser faults; a green Accurate gate can hide them (P1/P2). | Either fix the faults, or record each as an accepted limitation with rider consequence and make the gate/row print the count and policy. | Map work, not sized here; decision first. |
| 7 | **Current-map recall ratchet** | The 32 finds with reasons cannot catch a regression; current-map recall is not a percentage (P1–P5). | Score current screen/data/cross-zoom pins and plants in one ratchet with denominators, or record why each remains outside it. | 180–240 min, agent. |
| 8 | **Overall scorecard** | "How close we are" still cannot be read as one truthful row set (cross-cutting). | Every row measured or explicitly unmeasured with evidence; an overall pass only when no applicable gate/row is unmeasured. | Follows 1–7; no separate build. |

Steps 1–4 are existing issues. Steps 5–7 are follow-ups to closed or
partially delivered work; they should get their own issues before they are
scheduled, not reopen a closed issue whose Done-when was met.

## 6. Decisions for Chris

These are product calls, not agent-resolvable work. The first four are the
new choices needed before the remaining evaluator work can settle; item 5 only
confirms practice already in the code.

1. **#606 labels and bar.** Fill the 20 held-out views in
   `qa/606-rubric/labels.template.json` (0–3 or cannot tell), mark the
   approved/bad/borderline classification, and confirm or change the proposed
   floors (kappa ≥ 0.6, recall ≥ 0.85, false alarm ≤ 0.15, cannot tell ≤ 0.25
   over ≥ 3 runs). Until then the judge may score no rubric row.
2. **#594's three calls, after the measured numbers exist:** does an
   explanation only inside the hidden Key count as "explained"; what
   thumb-cluster share is unacceptable (or is the cluster by design); and if
   calibration confirms downtown bus lines read as streets, is that a restyle
   or accepted.
3. **Known faults and the gate.** Should the 67 known data faults (and the
   browser faults) be fixed before launch, or recorded as accepted
   limitations? If accepted, should `npm run evaluate` show a green Accurate
   gate with the count beside it, or should known faults fail the gate? Today
   the data checks deliberately do not fail on map faults.
4. **Full coverage cadence.** Is a full-budget coverage run per theme part of
   the weekly round, and who reads accumulated never-measured cells? The
   mechanism exists; the operating choice does not.
5. **#248's original six decisions, de-facto answers to confirm or strike:**
   (1) checks are built on both the browser drawing and the shipped sheets;
   (2) no kappa bar is in force because the judge is untrusted; (3) the model
   judge runs weekly, nightly is rules-only; (4) the work stays in the
   existing "Prove it works" milestone; (5) agents drafted the rules and Chris
   adjudicates pins/picks; (6) soft rules are "no worse than the last version"
   via baseline/ratchet, with hard/soft marked in the registry. These are
   recorded as current practice, not as settled policy.

## 7. Test run and closure

`npm test` was run once after this report was written: **1,723 tests, 1,721
pass, 2 fail** (0 cancelled, 0 skipped, 0 todo; 58.4 s). Both failures are the
same environment artefact, not a code or data assertion: `test/pmtiles-pack`
and `test/pmtiles-warm` cannot import `public/vendor/pmtiles.mjs`, which is
absent from this checkout; all other pmtiles tests ran. `node scripts/vendor.mjs`
is the local repair, but this job was told not to run the build, so the test
run is reported as it stands. No `public/data` test failed.

Issue #248 has no Done-when of its own; its deliverable is the assessment and
ranked plan, with sub-issues filed when work is scheduled. That is now done
again against `e5ffb6b`: the sub-issues are filed, 11 are closed, and the two
open evaluator gaps plus the rider-journey remainder are named above. This
report does not claim the evaluator is finished, and it does not turn any
unmeasured row into a score. The decisions in §6 remain for Chris; they do not
block the assessment itself.

## Appendix: evidence locations

- `qa/evaluation/evaluate.mjs` — one verdict; `qa/evaluation/run.mjs` —
  evidence collector.
- `qa/rules/registry.mjs`, `qa/rules/rules.md` — 67 rules.
- `qa/frequency.mjs`, `qa/README.md` — frequency check.
- `qa/screen/pins.json`, `qa/screen/pins-data.json`,
  `qa/screen/baseline-data.json` — 26 screen pins, 23 data pins, 67 baseline
  faults.
- `qa/recall/finds.json`, `qa/recall/baseline.json`, `qa/recall/README.md` —
  58 finds, 26 scored, 32 reasons, stability tier.
- `qa/screen/notes/decisions.md`, `qa/screen/notes/colour-ground-triage.md` —
  known faults and the colour-ground triage.
- `qa/602-coverage/README.md`, `qa/screen/coverage.mjs` — coverage records and
  the 30-view demo.
- `qa/591-live-pixels/README.md`, `qa/screen/fixtures/live-feed.json` — Live
  recorded-feed proof and the missing real-feed smoke.
- `qa/594-judgment/PLAN.md` — unbuilt judgment/hierarchy work.
- `qa/606-rubric/REPORT.md`, `qa/606-rubric/rubric-status.json` — frozen,
  untrusted judge.
- `qa/journeys/README.md`, `qa/journeys/RUN-1.md` — rider-journey steps 1–4
  and the V2 key finding.
- `review/shots.py` — review-request verdict gate.
