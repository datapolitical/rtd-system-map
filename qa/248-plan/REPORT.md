# #248 re-assessed: what changed since 2026-11-27, and the updated evaluator plan

Research only. No map code was changed, no browser or dev server was run, and
nothing was posted to GitHub. This report re-reads every "Where we are" bullet
of #248 against the checkout at `2fc427c` (branch `jobs/718`), merges job 701's
fault-class catalogue (39 classes, 10 ranked gaps, filed as #590–#594 under the
#314 umbrella), and gives an updated ranked plan with draft sub-issue texts for
the steps no open issue covers.

Method and limits:

- `#248`, `#314` (including its latest comment: the 701 catalogue is done and
  its top five gaps are filed as #590–#594), `#590`–`#594`, `#333`, `#45` and
  `#167` were read in full. `gh` is not usable in this runner (no `GH_TOKEN`;
  the unauthenticated API is rate-limited), so issues were read from their
  public web pages and candidate states verified from each page.
- Code was read, not executed: `qa/`, `test/`, `scripts/`, `package.json`,
  `qa/recall/`, `qa/screen/`, `qa/evaluation/`, `qa/cross-zoom/`, `docs/` and
  DESIGN.md's rubric. Counts below were computed from the committed JSON
  ledgers (`qa/recall/finds.json`, `qa/recall/baseline.json`,
  `qa/screen/pins.json`, `qa/screen/pins-data.json`,
  `qa/screen/baseline-data.json`). Timings from #248 were **not** re-run, so
  speed claims are marked unmeasured where the repo records none.
- No RTD network fact (route, station, layer, colour, zoom band) is stated as
  a constant here; places and routes are referred to generically or by the
  pin/fixture id that already holds them.

## 1. One-paragraph summary of what changed

Since the 2026-11-27 assessment (main `a65f76b`), the centre of gravity moved
from Classic to the current sheets map and then to a new **screen suite**
(built 2026-12-11 onward, `qa/screen/README.md:3`): rendered-pixel detectors
and five no-browser data families (`truth`, `colour`, `shape`, `relations`,
`steady`) now read the shipped sheets and, for `truth`, an independent read of
the feed (`qa/screen/truth.mjs:1-6`); a weekly model step was calibrated
against a frozen 40-item answer key with drift floors
(`qa/screen/look/models.md:34-42`, `qa/screen/look/models.md:347-354`) but its
journey questions are explicitly "not trusted" (`qa/screen/look/models.md:119-123`);
and #314/job 701 catalogued 39 fault classes against today's checks, filing the
top five gaps as #590–#594. What did **not** change: the historical recall
ratchet's numbers are frozen exactly as #248 recorded them, there is still no
single command that returns an overall verdict, no complete rubric scorecard
has been published since the all-"Unmeasured" 2026-11-21 baseline, and the
map's headline frequency claim (line weight/tier) is still never checked
against the feed as drawn (#590).

## 2. Re-assessment of every "Where we are" bullet

Verdicts: **still true** · **changed** (how, with file:line) · **obsolete**.

### Bullet 1 — "No place to write a rule" → **changed (fragmented places exist; no compiled rulebook)**

- The mechanism #248 criticised is still visible verbatim: hand-coded,
  issue-numbered browser checks, e.g. the #145 lettering check now at
  `qa/sheets.mjs:33-41`, alongside a dozen sibling checks in the same file
  (`qa/sheets.mjs:42-169`).
- But rules now have several homes instead of one prose audit:
  `qa/rules/README.md:3-6` now labels the 109-rule audit historical Classic
  (the audit itself is frozen at 2026-11-11, `qa/rules/design-invariants.md:1-5`);
  `qa/rules/fault-classes.md` is the scope catalogue; `qa/rules/literature.md`
  holds sourced rules; each screen detector carries a rule id and the suite
  states its rules-first design (`qa/screen/README.md:161-163`); thresholds
  live in config files with provenance (`qa/screen/config.mjs:1-2`); and
  `qa/screen/decision-kinds.mjs:1-8` keeps one row per finding kind squared
  against the decision log, failing a test if a kind has no row.
- Still missing, exactly as #248's step 6 envisaged: no `qa/rules/rules.md`,
  no hard/soft rule list compiled onto a query library, and neither `turf`
  nor `fast-check` was adopted (absent from `package.json:45-58` dependencies).
  The "how a rule becomes a check" prose is still the Classic-era flow
  (`qa/rules/README.md:83-91`).
- Verdict detail: the *absence* is obsolete; the *compilation* step is not
  done. See plan step 12 (draft F).

### Bullet 2 — "The geometry detectors can't see today's map" → **changed (obsolete as an absolute claim)**

- Still true of the Classic stack: `qa/drawn/README.md:1-4` ("Classic
  regression support… The current map uses `npm run check`"), and
  `check:classic*` scripts remain regression-only (`package.json:25-29`).
- Obsolete for the current map. The no-browser families read the shipped
  `sheet-<id>.geojson` files directly: truth via `qa/screen/lib/data-families.mjs:16-29`,
  shape at `qa/screen/shape.mjs:5` (per-drawing reads at `qa/screen/shape.mjs:80,101`),
  relations at `qa/screen/relations.mjs:64`, steady at `qa/screen/steady.mjs:65`.
  The browser suite measures rendered pixels (`qa/screen/measure.mjs`) and
  runs ~30 detectors (`qa/screen/detect/`). Cross-zoom checks read every
  sheet (`qa/cross-zoom/corridors.mjs:22-26`). The whole-feature audit visits
  every sheet feature (`qa/evaluation/checks.mjs:24-47`).
- Residual truth: detection is not proof. Only two data plants exist
  (`qa/screen/lib/data-families.mjs:57-85`), the truth family's recall is
  unproven (#592), and bundle/mark kinds lack current-map plants (plan step 11).

### Bullet 3 — "Recall is Classic-only … precision unmeasured" → **still true for `qa/recall`; changed around it**

- `qa/recall/README.md:3-10` still scopes the suite to historical Classic
  fixtures only, and warns a green run "does not establish acceptance of the
  current sheets".
- The numbers are **unchanged to the digit** (recomputed from
  `qa/recall/baseline.json`): finds caught 18 of 34 fixture:find pairs by
  both the default report and the pointed scan; plants 29 of 53 by default,
  36 of 53 when pointed at. The blind kinds are the same: terminal-shape 0/1
  (`qa/recall/baseline.json:93`), off-street 0/5 by default (1/5 pointed,
  `qa/recall/baseline.json:133`), stray-stop 0/5 by default and 5/5 pointed
  (`qa/recall/baseline.json:143`), extra-mark 0/5 both ways
  (`qa/recall/baseline.json:148`). The 5 min 51 s runtime was not re-run here,
  so that figure is now unmeasured, not confirmed.
- Around it, three newer partial ledgers appeared (701 Gap 4): screen pins
  (26, `qa/screen/pins.json`), data pins (9, of which 2 are plants,
  `qa/screen/pins-data.json`), and cross-zoom fixtures (7 verified examples,
  `qa/cross-zoom/validation.md:59-63`). None is scored by `check:recall`.
- Precision: the old "320 to 4,916 unexplained findings" is superseded by a
  triage regime — a kind is a fault only after a judged sample reaches 70%
  (`docs/evaluation.md:131-135`; browser kinds capped in
  `qa/screen/config.mjs:98-117`, data kinds in `qa/screen/lib/*-config.mjs`) —
  but it is unfinished: `qa/screen/baseline-data.json` (2026-12-12) holds 343
  fault keys, 276 of them one `colour-ground` kind that pin d06 simultaneously
  requires to stay absent as a fault (`qa/screen/pins-data.json:93-110`
  generically: a must-stay-absent control settled by decision). See plan
  step 8 (draft B).

### Bullet 4 — "19 of 45 pinned finds never scored … nothing since launch is pinned" → **changed (count worse; pinning now happens elsewhere)**

- `qa/recall/finds.json` now holds 58 finds. `qa/recall/baseline.json` scores
  34 fixture:find pairs covering only 26 unique find ids, so **32 unique
  finds are unscored** in the ratchet (computed). The unscored set is the
  newest territory: pick/selected-route honesty, label-pan and
  loading-picture finds, lost taps, cross-zoom corridor finds, a
  drawing-flash find, a marker-size find, and a Live-arrow find — the same
  classes job 701 flags in Gap 4. Frozen misses (16) remain visible, per
  `qa/recall/README.md:119-125`.
- "Nothing found since launch is pinned" is obsolete: the screen pins
  (`qa/screen/pins.json`, faults people found on the live screen, tied to
  views), data pins and cross-zoom fixtures above are all post-launch pins —
  but in three separate ledgers, so a regression in one is invisible to the
  others' ratchets. This is #593 (plan step 4).

### Bullet 5 — Coverage by rubric line → **changed row by row; no overall pass yet**

The rubric itself changed: DESIGN.md now has **three** gates (Accurate,
Legible, Smooth — `DESIGN.md:3831-3835`), where the 2026-11-21 card had two.
Per #248 row:

| Row | Was (11-27) | Now | Evidence |
|---|---|---|---|
| Accurate (gate, P1) | partial, shared inputs | **changed-partial** | `truth.mjs` compares feed vs shipped data for lines/stations/order/ends/bus presence and feed staleness (`qa/screen/truth.mjs:115-141,245-261`) reading GTFS independently of the *drawing* (`qa/screen/lib/feed.mjs:1`), though it imports the build's CSV helper (`qa/screen/lib/feed.mjs:15`). The evaluation audit still states it is "not independent GTFS truth" (`qa/evaluation/checks.mjs:1-3`, `docs/evaluation.md:82-88`). `qa/accuracy.mjs:5-9` cross-checks sheets against GTFS/ArcGIS but imports the build's sheet lib (`qa/accuracy.mjs:27-28`). Tiers/weights are never compared (#590); truth recall is unproven (#592). |
| Legible (gate, P2) | partial, unit tests only | **changed** | Rendered-pixel contrast exists: glyph `faint` under 3:1 measured per pixel (`qa/screen/measure.mjs:19,107-116`), `label-faint` (`qa/screen/detect/label-faint.mjs:1`), control text under 4.5:1 (`qa/screen/detect/chrome.mjs:1-17`, `qa/screen/config.mjs:59`), line/mark contrast vs ground (`qa/screen/detect/colour-ground.mjs:1-5`). But `label-faint` and `chrome-faint` are note-capped at 50% and 1-of-5 judging rates (`qa/screen/config.mjs:101,108`), and 276 `colour-ground` baseline faults are untriaged (step 8). |
| Association (P4) | partial | **changed-partial** | Detectors exist for name-to-mark distance, overlap, missing and uneven names plus false-transfer/position relations, but most are note-capped (`qa/screen/config.mjs:102-110`; `qa/screen/lib/relation-config.mjs:15-19` judges transfer-false at roughly 2 of 12 real). A detector is not yet a verdict (step 8). |
| Across zooms (P5) | partial | **changed-partial** | `steady-presence`/`steady-style` compare presence, colour and width order across drawings and themes; `shape-jump` compares neighbouring drawings; cross-zoom candidates plus 7 frozen controls exist (`qa/cross-zoom/validation.md:59-63`). But candidates are explicitly "not confirmed faults" (`qa/cross-zoom/README.md:18-20`) and in #593's scope. |
| Phone (P2) | partial | **changed-partial** | Station-name-under-control is a fault (`qa/screen/config.mjs:26-29,114`), plus label-cut, target-size and thumb-reach checks (`qa/screen/config.mjs:118-125`). One phone pin (zoom pill) remains kind `judgment` with no detector (#594). |
| Drawn on purpose (P6) | partial | **changed-partial** | Rail end/gap/wobble/mark detectors (`qa/screen/README.md:242-244`), shape and bundle families. Bundle kinds exist on the current map but have "nothing found on real data; planted test only" (`qa/screen/notes/relations.md:12-13,86`); askew/self-crossing mark judgement is still Classic-only (701 Gap 9 — see §3 correction). |
| Topographicity (P6) | partial | **changed-partial** | Shape family measures direction/off-street/join against real streets, accuracy measures offsets; but shape-join/rail/jump are note-capped after triage (`qa/screen/lib/shape-config.mjs` severity note). |
| Useful (P3) | eye only | **still eye/model only as a verdict** | Weekly journey questions exist but are "not trusted": the best model measured answered 17 of 24 against a bar of 20, and the free model scored 19 of 24 in one run and produced no score in the next (`qa/screen/look/models.md:119-123,363-367`). No rubric score is derived. Successor: #333 (open). |
| Hierarchy (P3) | eye only | **changed-partial, still no row verdict** | Indirect measures exist: width/colour *order flips* across drawings (`steady-style`), rail-vs-bus contrast set by deliberate decision (`qa/screen/lib/steady-config.mjs:50-51`), clutter entropy (below). No per-view rank check (rail > frequent bus > …) exists — that is F18 in #594. |
| Calm (P5) | eye only | **changed-partial** | #248's optional step 9 was built: a Rosenholtz subband-entropy clutter number plus clutter-jump at hand-overs (`qa/screen/phone/clutter.mjs:1-9,87-98`), explicitly a note with no pass mark. |
| Coherence, Gorgeous (P6) | eye only | **still true** | Only the weekly model critique (five standard views, double-call agreement, `qa/screen/README.md:248-251`) touches them; it is not calibrated as a rubric scorer (step 13). |
| Smooth (gate, P2) | — (new gate) | **changed** | An interaction check exists and is the named measure (`package.json:30`, `qa/perf/interaction.mjs`; DESIGN.md "Smooth in use"). Its budgets still run as a manual tier with no recall scoring (701 Gap 10, step 10). |

- "The only current scorecard marks every judged row Unmeasured" — **still
  true in substance**. The newest cards are two narrow 2026-11-28 issue cards
  that state the full rubric is unmeasured or pending (`scorecards.md:14-28,30-62`);
  the last overall card remains 2026-11-21 "incomplete; no overall pass" with
  every judged row Unmeasured (`scorecards.md:64-90`). The evidence collector
  still hard-codes `acceptance: INCOMPLETE…` and an unmeasured list that even
  predates the screen suite (it still lists rendered contrast as unmeasured,
  `qa/evaluation/run.mjs:37-39`) — three verdict systems (`check:evidence`,
  screen pin scores, data-pin scores) that do not reconcile. That is plan
  step 6.

### Bullet 6 — Review-request tally (32 since 2026-11-11; ~9 checkable) → **obsolete as a statistic; mechanism changed**

- The tally was a period count in #248. Review requests and picks live in the
  review service's own store outside this repo, so the 32/11/12/9 split
  cannot be recomputed from the checkout and should not be quoted as current.
- Mechanism changed: the weekly round posts per-finding review items with
  Fix/Leave choices and adds the data-check summary (`qa/round/round.mjs:15-28`,
  `qa/round/round.mjs:242-263`); the screen report carries rule, measured
  number, crop and live link per finding (`qa/screen/report.mjs:1-9`).
- Still true in the small: `shotctl publish` refuses only a manifest without
  a title/`ask` (`review/shots.py:351-362`) — no evaluator report is required
  or shown, and physical-phone behaviour remains person-only evidence
  (`docs/evaluation.md:97-98`). See plan step 14 (draft H).

### Bullet 7 — Speed and "what keeps it from running on every change" → **changed; the no-verdict core is still true**

- Test count/timing: "530 tests, 9.8 s" is obsolete. The checkout has 154
  test files, and dated in-repo validation recorded full-suite passes around
  774–787 tests in early December (`qa/cross-zoom/validation.md:310-312,350`).
  No current `npm test` runtime is recorded in the repo and none was run here:
  **unmeasured**.
- Weekly round: no longer "38 captures, ~10 min". It now chains the evidence
  collector, sheet checks, accuracy check, no-browser screen families and a
  model look (`qa/round/round.mjs:15-28`). Recorded costs: screen data checks
  "about 5 minutes" (`docs/evaluation.md:147`); a full screen-data CI run
  16–21 minutes including building data (`docs/evaluation.md:171`).
- No single command / no verdict: **still true**. There is no `evaluate`
  script (`package.json:19-41`). What exists gates on different things:
  `check:evidence` always reports INCOMPLETE (`qa/evaluation/run.mjs:37`);
  `check:screen:data` exits nonzero only on a crashed family or missed pin
  (`qa/screen/data-checks.mjs:9-10`); the browser screen run is report-first
  with a rules-only default making "zero model calls"
  (`qa/screen/run.mjs:140`, `docs/evaluation.md:109-119`); nightly "reports
  and never gates" (`docs/evaluation.md:187-188`). The closed #45 ("one
  command, one report") delivered the Classic-era `check:map`, and closed
  #167 delivered version-scoped evidence — neither is a current-map verdict.
- One heavy job at a time: still true for heavy Node QA, by a flock wrapper
  (`scripts/qa-heavy.sh:2-8`, wired into `package.json:31-36`); browser
  captures still favour a real-GPU Mac (`qa/screen/README.md:230-235`), now
  with a GitHub-hosted alternative (`qa/screen/README.md:276-292`).
- Branch-preview checks off: the workflow file still exists
  (`.github/workflows/checks-preview.yml:41-51`) but repo guidance records it
  was turned off on 2026-11-13 (`CLAUDE.md:129`); its GitHub enablement state
  is not verifiable from the checkout. A scoped screen-data CI job does run on
  pull requests touching the relevant files (`docs/evaluation.md:165-174`).

### #248's ranked plan and decisions, in one table

| #248 step | Status today |
|---|---|
| 1 Recall on current sheets | Partially superseded by screen/data pins and cross-zoom fixtures; the unified scored ledger is #593, truth recall #592. |
| 2 One command, one verdict | Not built (bullet 7). Draft A (step 6). |
| 3 Geometry checks on sheets | Mostly built (shape/relations/steady/bundle/screen lines); per-kind plant/pin proof incomplete (#592, step 11). Turf not adopted; geometry is hand-rolled. |
| 4 Rendered checks | Mostly built (measure + label/chrome detectors, sampled views); Live-off by construction (#591) and sampled coverage (step 9) remain. |
| 5 Calibrated judge | Built differently: 40-item frozen answer key, audit rates, drift floors 34/40 and 17/20 (`qa/screen/config.mjs:91-92`), weekly double-agreement. No kappa, no held-out rubric rows, journeys not trusted. Residual: step 13. |
| 6 Rules in plain words, compiled | Not built as `rules.md`; seeds exist (rule ids, `decision-kinds.mjs`, literature/fault-class catalogues). Draft F (step 12). |
| 7 Review requests carry verdict | Partially (round/screen reports carry numbers); `shotctl` gate not built. Draft H (step 14). |
| 8 Independent RTD answer key | Mostly built as `truth.mjs`+`feed.mjs` (GTFS-only; rail ends/stations/order, bus presence, staleness — no routes-per-stop, no tiers). Residuals are #590/#592; #333 also plans an answer-key slice. |
| 9 Clutter number (optional) | Built (`qa/screen/phone/clutter.mjs:1-9`), as a note with no pass mark. Done as a measure. |
| 10 Blind rider task test | Covered by open #333 (research + plan, ≈960 min); #66 is closed. Weekly journey questions are a precursor, explicitly not trusted. |

De-facto answers to #248's six pre-decisions (recorded for Chris to confirm or
strike, not treated as settled policy): (1) checks were built on **both** the
browser drawing and the shipped sheets data; (2) no kappa bar was adopted —
acceptance is accuracy-on-a-key plus drift floors, and the judge still does
not score rubric rows; (3) the judge runs **weekly**, nightly is rules-only
(`qa/screen/look/models.md:3-6`); (4) the work sits in the existing
"Prove it works" milestone with #248/#314/#590–#594/#333; (5) agents drafted
the rules/configs, Chris's pins and picks adjudicate; (6) soft discipline is
"no worse than baseline" via `baseline-data.json` new/gone lists and the
recall ratchet, with fault-vs-note severity instead of fixed thresholds for
most kinds.

## 3. Merging job 701's gaps (39 fault classes → #590–#594)

Job 701's summary matrix (covered 3; partial and unproven the bulk; none at
rider level for frequency truth, judgment/rendered classes) is taken as
reported, with its own caveat that an ID can appear in two rows where data vs
rendered coverage differ. Its ten ranked gaps map onto issues and plan steps
as follows — nothing below duplicates a filed gap:

| 701 gap | Classes | Filed as | Plan step |
|---|---|---|---|
| 1 Drawn frequency never checked vs feed | F03/F19 | **#590** (240 min) | 1 |
| 2 Live/Go rendering never pixel-checked | F33/F34 | **#591** (300 min) | 2 |
| 3 Truth family has almost no recall proof | F02/F04/F05/F11 | **#592** (180 min) | 3 |
| 4 32 of 58 finds unscored; three partial ledgers | cross-cutting | **#593** (200 min) | 4 |
| 5 Judgment/meaning has no detector; weekly model sampled | F24/F18 | **#594** (240 min) | 5 |
| 6 Precision unproven; 276 colour-ground faults untriaged | F14/F13/F17/F26/F27 | none (701 filed no issue) | 8 = draft B |
| 7 Pixel checks never cover the whole district | F12/F20–F23/F30/F32 | none | 9 = draft C |
| 8 Cross-zoom candidates unconfirmed by design | F10 | #593's cross-zoom controls (plus closed #310's fixtures) | 4 (inside #593) |
| 9 Bundle/mark detectors only in Historical model | F27/F28/F29 | none | 11 = draft E |
| 10 No recall proof for stability/interaction | F30/F31/F39 | none (#471 closed: the interaction *check* exists) | 10 = draft D |

Two corrections to 701 found while re-reading current code (evidence over
report): **Gap 9 overstates.** `bundle-flip`/`bundle-join` *do* exist on the
current map as data-family relations kinds with planted unit tests
(`qa/screen/relations.mjs:8,32`; `qa/screen/detect/bundle.mjs:1-10`;
`test/screen-relations.test.mjs:77-93`) — what they lack is a must-find pin or
plant on real data (`qa/screen/notes/relations.md:86`). Genuinely absent are
current-map equivalents for mark-askew shape and self-crossing terminals.
**Gap 7's mitigation is partly stale:** the screen README describes a
`plan.mjs` pre-check proposing views (`qa/screen/README.md:187-190`), but no
`qa/screen/plan.mjs` exists today; view choice is the grid's
station/pin/seeded allocation (`qa/screen/grid.mjs:62,161-189`).

Overlap checks performed (open-state searches for evaluate/verdict, triage/
precision, sampling/whole-district, flicker/stability, shotctl/review): open
and relevant are #248, #314, #590–#594, #159 (continuous-zoom checks), #114
(opening-view faults), #333 (rider journeys), #445/#331 (specific map/
lettering faults, not QA infrastructure) and #16 (old line-ordering research).
Closed and therefore *not* coverage: #45, #65, #66, #103, #165, #167, #310,
#471, #494. Drafts below are scoped to the gaps none of the open issues claim.

## 4. Updated ranked plan

Ranking follows DESIGN.md Principle order (docs/evaluation.md: "false rider
information > unreadability/access > frequency hierarchy > association >
instability/crowding > polish"), and within a tier a whole-network blind spot
outranks a sampled one, and no check outranks weak recall (701's rule).
Estimates are agent-time guesses carried from the filed issues or set in the
drafts; they sum to ≈4,070 min if every step were done (#590–#594 and #333
contribute 2,120 min). That is an inventory, not a schedule: steps 1–5 are
already filed and sequenced by their own issues.

| # | Step (issue) | Rider consequence (Principle) | Done when (short) | Estimate |
|---|---|---|---|---|
| 1 | Drawn tier/weight vs independent GTFS headways (**#590**) | A street drawn frequent that is not (or vice versa) misdirects every trip choice — **P1, then P3** (the map's main job) | Whole-network check on shipped tiers vs a 9–3 weekday headway read; ≥1 must-find pin/plant + 1 bunched-route control; baseline lists real disagreements individually | 240 min |
| 2 | Pixel-verify Live/Go vehicles, headings, alerts (**#591**) | Rider on the move acts on a wrong position/heading/alert — **P1+P2** | Live-on captures at ≥3 zooms × 2 themes assert vehicle/alert ink placement by pixels; displaced-vehicle and misplaced-alert plants caught, clean feed quiet; standing Live-arrow find pinned or shown fixed | 300 min |
| 3 | Must-find pins/plants for every `truth-*` kind (**#592**) | Dropped station, wrong end/order, phantom route or stale build passes silently — **P1** | Each truth kind has a pin or plant (found planted, absent clean); corrupted scratch build fails, clean passes; non-firing kinds explained in the pin note | 180 min |
| 4 | Score the unscored finds; confirm cross-zoom controls (**#593**) | Newest fault classes regress invisibly; coarse-view claims rider reads as fact go unjudged — **P1 (cross-zoom) to P5** | Every one of the 58 finds scored or given a recorded unscored reason; scored/unscored counts printed with denominators; each cross-zoom kind has a confirmed-fault and a known-good control | 200 min |
| 5 | Detector or accepted-sampled-model plan for judgment pins + hierarchy (**#594**) | Unexplained line styles (a frequency claim), unreadable Live state, hierarchy inversion — **P2, then P3/P4** | Per pin: detector+plant, or a recorded model/human-only decision with sampling; per-view ink-rank matches the DESIGN hierarchy in both themes; any model path states measured recall/false-alarm rate | 240 min |
| 6 | **Draft A:** one command, one verdict (`npm run evaluate`) | A version can be called good while a gate is unmeasured — false assurance on **P1/P2 gates** | One report: gates + ten rows as pass/fail/unmeasured with worst example and capture links; nonzero exit on failed gate or missed pin; no-browser tier states its own scope; `check:evidence`'s hard-coded INCOMPLETE list reconciled | 300 min |
| 7 | Automated rider journeys, graded vs GTFS (**#333**, open) | Confident wrong answers and stuck tasks a detector cannot see — **P1 (confident wrong) / P3 (Useful)** | Per #333: seeded personas/tasks in a real browser, answers graded against an independent key, confident-wrong first; planted-wrong build caught | 960 min |
| 8 | **Draft B:** finish precision triage (note-capped kinds; 276 colour-ground) | Crying wolf trains readers to ignore real faults; 276 baseline faults nobody can interpret — **P2** | Every note-capped browser/data kind has a recorded judged sample and rate in its config (fault/note/retire); colour-ground reconciled with its must-stay-absent pin; baseline regenerated with changes listed | 300 min |
| 9 | **Draft C:** whole-district pixel-coverage accounting | Faults in unsampled places ship with sampled assurance — **P2/P4** | Per drawing/theme coverage map (measured share of labels/stations, pins and pre-check candidates always in, held-out seed); budget spent by stated priority; a planted fault in a previously unsampled cell is caught when the seed rotates | 300 min |
| 10 | **Draft D:** recall proof for stability/interaction kinds | Flicker, arrival differences, lost taps feel broken with anecdotal evidence — **P2** | Each stability kind (flicker, arrival-differs, pan/label continuity, drawing-flash, lost-tap) has pin/plant/control with denominators inside a named tier; interaction budgets run in that tier or are listed unmeasured | 240 min |
| 11 | **Draft E:** current-map proof for bundle/mark/terminal shapes | A flipped pair in a bundle is a wrong-line fact; askew/self-crossing marks mislead tracing — **P4, then P6** | bundle-flip/join, mark-askew equivalent and terminal self-cross each have a current-map pin+plant or a recorded retirement; `shape-loop` precision resolved or kind retired | 240 min |
| 12 | **Draft F:** plain-words rule registry (`qa/rules/rules.md`) | Rules scattered across configs/notes cannot be audited for coverage — cross-cutting **P1–P6** | ≥20 rules, hard/soft marked, each linked to detector + pin/plant or explicitly "no check yet"; a test fails if the registry and `decision-kinds.mjs` disagree | 240 min |
| 13 | **Draft G:** calibrate a judge for whole-view rubric rows | Unmeasured rows stay opinion; a bad judge invents scores — **P5/P6** (Calm/Coherence/Gorgeous, Useful) | Labelled capture set with held-out part; per-row agreement/kappa over ≥3 runs reported; judge scores only rows clearing a bar Chris sets — or is recorded not-trusted | 210 min |
| 14 | **Draft H:** review requests carry the verdict | Chris is asked checkable questions with no number attached — process cost on **P2** | `shotctl publish` requires/embeds the step-6 report for the same build (fingerprint-matched); review page shows gates; measurable asks carry their measured value | 120 min |

Sequencing notes: step 6 (verdict) is glue — it can start before steps 1–5
finish, but its report only becomes trustworthy as they land; step 14 depends
on step 6. Step 11's bundle proof should reuse step 3/4's plant machinery
rather than invent a third. Step 7 (#333) reuses steps 1/3's answer-key work;
its ≈180 min answer-key phase overlaps #590/#592 and should not be counted
twice if both proceed.

## 5. Draft sub-issue texts (for steps not covered by an open issue)

File under #314/#248 when scheduled. Wording follows repo issue style; each
carries its estimate. None of these duplicates #590–#594, #159, #114 or #333.

### Draft A — One command, one verdict (`npm run evaluate`)

> **Evidence.** No `evaluate` script exists (`package.json:19-41`). The
> evidence collector always reports `INCOMPLETE` with a hard-coded unmeasured
> list that predates the screen suite (`qa/evaluation/run.mjs:37-39`);
> `check:screen:data` gates only on crashed families/missed pins
> (`qa/screen/data-checks.mjs:9-10`, `docs/evaluation.md:165-174`); the
> browser screen run is report-first (`docs/evaluation.md:109-119`); nightly
> never gates (`docs/evaluation.md:187-188`). Closed #45 delivered the
> Classic-era one-report flow; closed #167 delivered version-scoped evidence.
> Neither reconciles today's five verdict fragments into the DESIGN rubric
> (three gates, ten rows, `DESIGN.md:3827-3855`), and docs require an
> unmeasured applicable gate/row to prevent an overall pass
> (`docs/evaluation.md:43-45`).
>
> **Done when.**
> - `npm run evaluate -- --url <preview>` writes one report/fingerprint for
>   the build: Accurate/Legible/Smooth gates and all ten rows as pass, fail
>   or unmeasured, each with worst example and capture/report link; it exits
>   nonzero on a failed gate or missed pin and never invents a score.
> - A no-browser tier (`--cheap`: unit tests, truth/data families, recall
>   score) runs the same report shape and prints its own scope limits.
> - `qa/evaluation/run.mjs`'s hard-coded unmeasured list is derived from the
>   same source, so the two collectors cannot disagree silently.
> - A deliberately corrupted scratch build (one station deleted from shipped
>   data) flips Accurate to fail in the report; the clean build does not.
>
> Estimate: 300 min of agent time

### Draft B — Finish precision triage: note-capped kinds and the 276 colour-ground faults

> **Evidence.** A kind counts as a fault only after a judged sample reaches
> 70% (`docs/evaluation.md:131-135`). Fourteen browser kinds sit below that
> bar in `qa/screen/config.mjs:98-117` (several at 0–17% judged real, some
> "too few to rate"), and data kinds carry `triageNote` caps in
> `qa/screen/lib/*-config.mjs` (e.g. `qa/screen/lib/relation-config.mjs:15-19`,
> shape kinds 0–4 of 12). `qa/screen/baseline-data.json` (2026-12-12) holds
> 343 fault keys, 276 of them `colour-ground`, while pin d06 requires no such
> fault for the controlled cases (`qa/screen/pins-data.json:93-110`):
> until triaged, nobody can say whether the map has 276 contrast faults or
> the checker models the wrong ground (701 Gap 6; classes F13/F14/F17/F26/F27).
>
> **Done when.**
> - Each note-capped kind has a recorded sample (seeded picks judged one by
>   one) and its real-rate written in its family config, with an explicit
>   disposition: fault with threshold rationale, repaired rule, or retired
>   kind. "Too few to rate" is replaced by a stated minimum-evidence rule.
> - The `colour-ground` baseline is triaged: sampled findings judged against
>   the casing decision, the 276 keys either confirmed as faults (listed
>   individually), reclassified as notes with the decision cited, or the
>   detector's ground model corrected — with `baseline-data.json` regenerated
>   in the same commit and every change listed, not buried as a count.
> - Nightly findings lists print each kind's measured rate beside its count,
>   so a low-precision kind cannot masquerade as a fault flood (or hide one).
>
> Estimate: 300 min of agent time

### Draft C — Whole-district pixel coverage: measure what the sample misses

> **Evidence.** Browser pixel checks are budget-capped (350 views/theme,
> `qa/screen/grid.mjs:62`) and seed-sampled (`qa/screen/grid.mjs:161-189`);
> pins prove a detector at the pin's camera, not across the district (701
> Gap 7). The suite README describes a `plan.mjs` pre-check proposing views
> (`qa/screen/README.md:187-190`) but no such file exists today. Historical
> proof of the failure mode is in the recall ledger: kinds caught only when
> the scan is pointed at them (`qa/recall/README.md:73-80`).
>
> **Done when.**
> - Each run emits a coverage record per drawing/theme: share of stations,
>   labels and pins actually measured, cells never yet measured, and the seed;
>   cumulative coverage across rotating seeds is computable from the records.
> - View allocation is by stated priority (pins and pre-check candidates
>   first, then stations/ends, then seeded remainder), replacing any stale
>   `plan.mjs` description with the real mechanism or restoring the tool.
> - Held-out proof: a fault planted in a cell the current seed does not
>   measure is caught when the seed rotates to it (or the cell is promoted by
>   the priority rule), and a same-seed rerun is reproducible.
> - `check:screen` summaries print measured-vs-total denominators per kind;
>   no whole-network claim is made from a sample.
>
> Estimate: 300 min of agent time

### Draft D — Recall proof for stability and interaction kinds

> **Evidence.** Stability is checked by fragments and scored by none on the
> current map (701 Gap 10): flicker (`qa/screen/phone/flicker.mjs:47-53`,
> note), arrival-differs (42% judged real, capped note,
> `qa/screen/config.mjs:113`), label pan continuity (`qa/labels.mjs`), the
> interaction budgets (`package.json:30`, `qa/perf/interaction.mjs` — the
> check built under closed #471), and three unscored historical finds
> (lost-tap ×2, drawing-flash) in `qa/recall/finds.json`. Manual Mac-only
> budget runs leave the Smooth gate (`DESIGN.md:3835`) without a regression
> ratchet.
>
> **Done when.**
> - Each stability kind above has at least one scored proof: a must-find pin
>   (real find or recorded interaction probe) and/or a planted fault caught
>   in the planted run and absent clean, with denominators in a named tier's
>   summary (extends #593's ledger; does not rebuild #471's budgets).
> - Interaction budget results enter that tier's report with the
>   software-GL/GPU caveat stated, or are explicitly listed unmeasured.
> - A deliberately induced flicker/stall in a scratch run is caught by the
>   scored kind; the clean run raises nothing.
>
> Estimate: 240 min of agent time

### Draft E — Current-map proof (or retirement) for bundle, mark-shape and terminal kinds

> **Evidence.** Correcting 701 Gap 9 against code: `bundle-flip`/`bundle-join`
> exist as relations kinds with planted unit tests
> (`qa/screen/relations.mjs:8,32`, `qa/screen/detect/bundle.mjs:1-10`,
> `test/screen-relations.test.mjs:77-93`) but have found nothing on real data
> and have no must-find pin (`qa/screen/notes/relations.md:12-13,86`).
> `shape-loop` is triaged at 0 of 12 real (`qa/screen/lib/relation-config.mjs:16`).
> Mark-askew shape and terminal self-crossing exist only as Classic/recall
> kinds, where terminal-shape plants scored 0/1 (`qa/recall/baseline.json:93`).
> A flipped pair inside a shared bundle is a wrong-line fact to a rider
> tracing colours (P4).
>
> **Done when.**
> - `bundle-flip` and `bundle-join` each have a must-find data pin or a
>   `plantRun`-style plant on shipped data (found planted, absent clean), or
>   a recorded retirement with the reason.
> - A current-map equivalent for askew/non-parallel marks and for
>   self-crossing terminal outlines either ships with pin+plant, or is
>   recorded as accepted-unmeasured in the family config with the rider
>   consequence stated.
> - `shape-loop` is repaired and re-judged, or retired; its config note is
>   updated either way. No detector is deleted to improve a score.
>
> Estimate: 240 min of agent time

### Draft F — Rules in plain words: `qa/rules/rules.md`, hard and soft

> **Evidence.** Rules live scattered across detector headers, config
> provenance comments (`qa/screen/config.mjs:1-2`), `qa/rules/literature.md`,
> `qa/rules/fault-classes.md`, and one-row-per-kind decisions
> (`qa/screen/decision-kinds.mjs:1-8`); the 109-rule audit is frozen Classic
> (`qa/rules/design-invariants.md:1-5`). No single list states each rule,
> whether it is hard (fails the version) or soft (one number, no worse than
> last version), or whether a live check with a pin/plant backs it (#248
> step 6). Severity fault/note and the two-threshold scheme in
> `qa/screen/lib/relation-config.mjs` are a partial, implicit version of
> hard/soft.
>
> **Done when.**
> - `qa/rules/rules.md` holds ≥20 rules in plain words, each marked hard or
>   soft, each naming its detector (or "no check yet"), its pin/plant, and
>   its rider consequence by DESIGN Principle.
> - A test fails if a live finding kind has no registry row, or a registry
>   row claims a check that does not exist (registry ↔ `decision-kinds.mjs`
>   ↔ detector index kept in agreement mechanically).
> - The evaluate report (Draft A) can list every rule as live, failing or
>   no-check-yet from the registry alone.
>
> Estimate: 240 min of agent time

### Draft G — Calibrate the judge for whole-view rubric rows (or record it not trusted)

> **Evidence.** The model step is measured for reading/audit/journeys, not
> for rubric rows: a frozen 40-item key with drift floors
> (`qa/screen/look/models.md:34-42`, `qa/screen/config.mjs:91-92`), audit
> rates per kind, and journey questions explicitly not trusted (best 17/24
> vs a bar of 20, `qa/screen/look/models.md:119-123,203-204`). Weekly
> critique samples five standard views with double-call agreement
> (`qa/screen/README.md:248-251`). #248 proposed kappa ≥0.6 per row over
> three runs before a judge may score Calm/Coherence/Gorgeous; no kappa has
> been computed (no occurrence in `qa/`), and #594 covers judgment *pins*,
> not rubric-row scoring. Deciding the bar is a product call for Chris.
>
> **Done when.**
> - A labelled set of ≥40 whole-view captures (approved, planted-bad and
>   borderline), with a held-out part never used for prompt tuning, and
>   per-row human labels recorded.
> - Per-row agreement (kappa or an explicitly chosen equivalent) and
>   false-alarm rate reported over ≥3 runs of the configured model; the
>   weekly critique states which rows, if any, it may score.
> - Either the judge scores only rows clearing the agreed bar in the
>   evaluate report, or the outcome is recorded as not-trusted with the
>   numbers — unmeasured rows stay unmeasured in `scorecards.md` practice.
>
> Estimate: 210 min of agent time

### Draft H — Review requests carry the version's verdict

> **Evidence.** Measurable questions now often arrive with numbers from the
> round/screen reports (`qa/round/round.mjs:22-28`, `qa/screen/report.mjs:1-9`),
> but `shotctl publish` requires only a title and `ask`
> (`review/shots.py:351-362`) and the review page shows no gate state (#248
> step 7, still open in substance; no open issue covers it).
>
> **Done when.**
> - `shotctl publish` refuses a manifest whose embedded evaluator report
>   (Draft A) is missing or fingerprint-mismatched to the captures' build;
>   the refusal message names the missing report and command.
> - The review page shows the report's gates (pass/fail/unmeasured) with a
>   link to the full report; each item's ask that has a measured value
>   carries that value instead of prose alone.
> - A manifest with a matching report publishes unchanged in shape for
>   existing consumers (additive fields only).
>
> Estimate: 120 min of agent time

## 6. What this report does not claim

- No check was run: recall, screen, evidence and unit timings above are
  quoted from in-repo records, not re-measured in this job. Fresh runs may
  move counts (notably `baseline-data.json`, dated 2026-12-12).
- Issue states were verified from public pages at read time; #314 remains the
  umbrella and may re-scope drafts before filing. Candidate drafts should be
  re-searched (`is:open`) at filing time, as this report's searches were.
- #248's literature review was not re-litigated: its conclusions (planted
  faults complement real finds; hard/soft split; judges weak at fine-grained
  attribution; pixel diffs show change, not wrongness) are consistent with
  what was later built, e.g. rules-first screen design
  (`qa/screen/README.md:37-40`) and journeys-not-trusted
  (`qa/screen/look/models.md:203-204`). Package adoptions proposed there
  (`turf`, `fast-check`) were not taken up; whether to adopt them is folded
  into Drafts E/F rather than assumed.
