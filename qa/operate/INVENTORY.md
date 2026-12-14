# Fault inventory and evidence assessment

This is the research half of [README.md](README.md): what was read, what it
covers, which classes are represented, and what is still unknown. The
machine-checked rule and class index is [COVERAGE.md](COVERAGE.md); it is
regenerated from the registry and the committed pins, so it cannot quietly
drift from the checks.

The inventory is **extensible, not exhaustive**. It was assembled by reading
the project catalog rather than by re-running a web survey on this runner.
That is a limitation, recorded below. The 39-class research catalogue
produced by the prior #314 coverage job (PR #652) is consolidated in this
branch at [qa/314-coverage/REPORT.md](../314-coverage/REPORT.md), with its
counts updated to the fresh runs in [README.md](README.md) (67 baseline
faults, 23 data pins); this inventory and the operating process around it
are its companions, not a duplicate. What they add is the operating
process, the machine-checked matrix and the gap list that the catalogue
itself says the issue still needs.

## Sources read, and how each is dated

| Source | What it is | Status / version |
|---|---|---|
| [DESIGN.md](../../DESIGN.md) | The map's objective, principles and design rules | Current; the ordered principles are the ranking used here |
| [docs/evaluation.md](../../docs/evaluation.md) | Scope, evidence and calibration rules | Current (agent-owned evaluation, 2026-11-21) |
| [docs/verification.md](../../docs/verification.md) | Who verifies what, and the device-only gaps | Current (2026-11-21) |
| [qa/rules/fault-classes.md](../rules/fault-classes.md) | A-K drawing fault taxonomy and where a detector runs | Current detector scope |
| [qa/rules/literature.md](../rules/literature.md) | 77 published-practice rules, 75 with a loaded source | Prior catalog; passages and retrieval recorded there |
| [qa/rules/design-invariants.md](../rules/design-invariants.md) | 109 DESIGN drawing rules and their checks | **Historical Classic audit** (`3e38acb`); not current-sheet acceptance |
| [qa/rules/registry.mjs](../rules/registry.mjs) / [rules.md](../rules/rules.md) | 67 current rules: hard/soft, check, pin or plant, consequence | Current; `npm test` enforces it |
| [qa/evaluation/README.md](../evaluation/README.md) | Coverage inventory by concern and remaining gap | 2026-11-21, updated by current checks |
| [qa/recall/README.md](../recall/README.md) | Historical Classic recall against 58 finds and planted faults | Frozen fixtures only; a regression ratchet, not current acceptance |
| [qa/screen/README.md](../screen/README.md) | Current map by rendered phone pixels, pins, plants, triage | Current suite (started 2026-12-11) |
| [qa/602-coverage/](../602-coverage/) | Whole-district pixel-coverage records | Two 2026-W51/W52 runs; shows sampling, not proof |
| Issues #114, #159, #248, #310, #591, #594, #602; PR #652 | Reported faults, plans, and the prior catalogue | Read in full where public; #310 and #602 are closed, #159/#248/#591/#594 open; the PR #652 catalogue is now in-branch at [qa/314-coverage/REPORT.md](../314-coverage/REPORT.md), counts updated |
| [qa/rules/fault-classes.md](../rules/fault-classes.md) A-K | Prior project catalogue of fault classes | Cross-referenced in [COVERAGE.md](COVERAGE.md) |

**Version boundary.** Historical Classic work (`qa/drawn`, `qa/lib`,
`qa/classic`, `qa/recall`) is regression evidence only. Current sheets
(`main`, `/`) and the smooth-zoom trial have separate scopes. A Classic recall
score, a pipelined data audit and a screenshot sample are three different
kinds of evidence and are not interchangeable.

## What the inventory contains

The issue's six starting categories are the primary map. Every current rule is
assigned to exactly one, and the generated matrix reports how many are
proven, quiet-only, unproven or unchecked in each:

1. **Source freshness and service semantics** (Principle 1). Feed date and
   build identity; lines, stations, order, ends, buses. Registry rules:
   `truth-*`, `feed-doubt`. Gaps: feed semantics upstream of the build
   (branches, short turns, days, accessibility information) are not all
   separately checked.
2. **Geography, topology and truthful rider claims** (Principle 1). Streets,
   joins, sides, crossings, loops, transfers. Registry: `shape-*`,
   `relation-*`, `transfer-false`, `bundle-*`. Gap: cross-zoom candidates
   need confirmation; a geometric crossing is not a transfer.
3. **Drawn geometry and association** (Principle 2). Line breaks, wobble, end
   marks, marks, bundles, spacing, route numbers. Registry: `line-*`,
   `mark-*`, `end-detached`, `number-*`, `bundle-*`, `spacing-off`.
4. **Legibility and hierarchy** (Principles 2-6). Names, letters, colour,
   contrast, minimum ink, clutter, model-only meaning. Registry: `label-*`,
   `colour-*`, `ink-thin`, `gap-thin`, `clutter*`, `trace-wrong`. Gaps:
   pixel-level hierarchy and the judgment class.
5. **Zoom, pan and interaction** (Principle 2 and 5). Flicker, arrival
   difference, drawing handover, steadiness, lost taps, performance.
   Registry: `flicker`, `arrival-differs`, `steady-*`; checks in
   `qa/checks/steps.spec.mjs`, `zoom-handoff.spec.mjs` and
   `qa/perf/interaction.mjs`.
6. **Accessibility and usability** (Principle 2). Controls, focus, names,
   target size, thumb reach, selection fit. Registry: `control-unnamed`,
   `target-small`, `select-fit`, `thumb-reach`, `key-mismatch`, `chrome-*`.
   Gaps: screen-reader speech, magnification reflow and physical touch.

The older A-K taxonomy remains the detector-facing class list. Its 11 groups
are mapped to registry rules and evidence in [COVERAGE.md](COVERAGE.md), with
the limit each group still leaves.

## Classes the prior reports did not cover, and where they landed

| Class | Why it was easy to miss | Where it is now |
|---|---|---|
| Drawn weight/tier vs feed headway | Build maths was unit-tested; nothing compared the shipped sheet to the feed | `qa/frequency.mjs` (#590) and the registry frequency classes |
| Live/Go rendered position, heading and alert marks | The weekly screen grid captures with Live off | `qa/screen/live.mjs` on the committed recorded feed, with plants and the 524 pin (#591, `qa/591-live-pixels/`); still a separate manual set, not in the weekly grid |
| Judgment: hierarchy, unexplained styles, unreadable Live state | No deterministic rule existed; only the sampled model look | Gap in [COVERAGE.md](COVERAGE.md); #594 |
| Cross-zoom corridor/terminal/label contradictions | Candidates, with no single truth source | `qa/cross-zoom/`; confirmation gap, #310 closed |
| Whole-district pixel coverage | Pixel checks are budget/seed samples, not a sweep | Coverage records in `qa/602-coverage/`; sampling remains a limit |
| A fault found after a clean run (detector silence) | A green report cannot tell "right" from "blind" | Pins and plants in `qa/screen/pins*.json`, `qa/recall/`, scored by `check:screen` and `check:recall` |
| Offline/tile/JS failure recovery | Riders see a blank or stale map, not an error in a check log | `public/js/sheets/faults.js` self-report and `qa/checks/faults.spec.mjs`; rider-visible recovery still sampled |
| Device/browser differences, reduced motion, magnification | Emulation is not the device | Named device/user gap in `docs/verification.md`; not owned by an issue |

## Research sources and applicability

The issue's starting points are already catalogued with sources and passages
in [qa/rules/literature.md](../rules/literature.md), which records 77 rules
and whether the full text, abstract or inferred wording was used. The live
map is geographically grounded, so schematic-layout findings (octilinear
ideal, topology-only simplification) are applied as rider-readability
principles, not as a demand to schematise. The label-continuity work is used
for pan/zoom stability. WCAG 2.2 is used for contrast and target-size
thresholds as standards; pixel tolerances here are project choices, tagged as
such in the code and triage records.

Not re-fetched in this job: the online transit-map layout survey
(`metromapsurvey-2020.pdf`) and the other papers. This runner was used offline
for repository work, so the catalogue records them as **prior
retrieval, not re-verified here**. That is a live gap: a later research pass
should confirm the survey or another official copy, and record retrieval
failure rather than silently omit it. Nothing in this inventory depends on an
unloaded source for a current check.

## Counterexamples and contradictions recorded

- A coarse drawing may legitimately omit detail; it is a fault only when it
  **contradicts** a closer drawing or the feed. The cross-zoom work keeps
  that distinction.
- A crossing is not a transfer; a missing graph cycle is not proof that a
  drawn loop is false; opposite-direction paths can be offset.
- A label may move between discrete sheets by design; that is not the same as
  instability in continuous zoom.
- A detector's finding is a candidate until triaged; a candidate count is not
  a fault count.
- A green run on a sampled view says nothing about an unsampled cell.

## Adding a newly discovered class

1. Name the class in `qa/rules/fault-classes.md` with its rider consequence
   and where a detector must run.
2. If a detector is possible, add a `qa/rules/registry.mjs` row (hard or soft,
   with its Principle and consequence) and a pin or plant.
3. If it is not yet detectable, add it to `GAPS` in
   [coverage.mjs](coverage.mjs) with its consequence, why it is unmeasured,
   and the issue that owns it.
4. Regenerate with `npm run check:operate -- --write`; `npm test` then fails
   if the page, a command, a rule, a pin or a plant no longer resolves.

## Recommended next work, in rider-consequence order

The ranking follows [docs/evaluation.md](../../docs/evaluation.md): false rider
information first, then unreadability/access, then frequency, association,
instability and polish. Dependencies on #248, #159 and #310 are named.

| Order | Work | Principle | Why now | Tracker / dependency |
|---|---|---|---|---|
| 1 | Verify Live/Go by pixels on a recorded fake feed, with plants and the 524-equivalent pin, then run it on a schedule | 1, 2 | The "right now" map is what a moving rider acts on; the weekly grid runs Live off | #591 |
| 2 | Add an RTD answer key that does not import the build (rail ends, stations per line, routes per stop) and compare the sheets | 1 | A self-consistent pipeline can hide a fault from every check that shares its inputs | #248 step 8; no issue yet |
| 3 | Confirm cross-zoom candidates into faults or controls, with triaged samples, and keep candidate counts out of fault counts | 1, 3 | Coarse drawings make corridor/terminal claims riders plan on | #310 is closed; confirmation needs a new issue |
| 4 | Turn the judgment pins and hierarchy into a deterministic proxy or a calibrated model row; keep it unmeasured until it clears | 2, 4 | Four owner-found faults have no rule detector, and basemap/bus hierarchy has none | #594 |
| 5 | Measure rendered coverage per drawing and publish the unmeasured share; use it to choose seeds, never as a sweep claim | 2 | The grid is a sample, and the sample's size is not currently a headline number | #602 records exist; no follow-up issue |
| 6 | Prepare the physical-device and assistive-technology session (VoiceOver speech, magnification, reduced motion, touch) | 2 | Emulation cannot speak, reflow or feel a tap | docs/verification.md; no issue tracker |
| 7 | Run a blind rider-task study for the Useful row | 3 | A map can pass every check and still fail the rider's question | #248 later phase |
| 8 | Keep motion and interaction budgets on a named GPU device; do not infer hardware timing from software GL | 5 | A felt hitch is a candidate fault with no hardware evidence | #159 |

## Limits of this assessment

- It indexes existing evidence and reads the catalog; it did not run the
  heavy recall, plant or browser suites.
- It does not establish current-sheet acceptance from Classic scores.
- It does not claim exhaustive detection. The generated matrix names every
  rule without evidence and every class without a check, and the gap table
  keeps the sampled and physical-device limits visible.
