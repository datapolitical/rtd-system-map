# #594 plan: detectors (or calibrated model-judging) for the judgment pins

Plan only — no browser run and no map code in this job. Base commit:
`2fc427c` (branch `jobs/728`). Issue text was read from the public GitHub API
(no `GH_TOKEN` on this runner): #594, "Detector or accepted-sampled-model plan
for judgment pins (p09/p12/p13 + hierarchy)", from #314 gap 5 (fault-class
coverage catalogue, job 701).

Conventions used below: estimates are agent minutes in the repo's issue style
(`Estimate: N min of agent time`); "Done when" lines quote #594's own
done-when, split per item. Every `file:line` was read in this checkout.

---

## 1. What exists today (evidence)

**The pins.** `qa/screen/pins.json` holds four `kind: "judgment"` pins, all
`status: "open"`:

| pin | lines | what it says |
|---|---|---|
| `p09-styles` | `qa/screen/pins.json:441` | "bus line styles (solid, dashed, pink dashed) are not explained anywhere" (drawing 0, zoom 8.9); note also flags the Live dot and zoom buttons in the same view |
| `p09-grid` | `qa/screen/pins.json:458` | "the downtown bus grid reads as streets" (drawing 2, zoom 12.85) |
| `p12-live-switch` | `qa/screen/pins.json:514` | "the Live switch does not show whether it is on" (drawing 1.5, zoom 11.1) |
| `p13-zoom-buttons` | `qa/screen/pins.json:533` | "the zoom buttons take thumb space" — "The minus, fit and plus pill at bottom left is 132 x 44 css px" |

**Why no run can raise them.** `qa/screen/score.mjs:41` returns
`'not this stage'` for any pin whose kind has no detector, and there is no
`judgment` detector in the registry (`qa/screen/detect/index.mjs:14`,
`DETECTORS`). Stage 2 recorded the same outcome: `p09-styles`, `p09-grid`,
`p12-live-switch`, `p13-zoom-buttons` — "judgment | not this stage"
(`qa/screen/notes/detect-run.md:100`, `:103`). The judge answer key also
skips them: `pinFindings` drops pins with no detector
(`qa/screen/look/judge.mjs:71`). Rules-only runs (`check:screen`, the nightly
rules run) therefore can never raise these pins, exactly as #594 says. The
only path that can mention them today is the weekly model critique
(`qa/screen/look/weekly.mjs:23` `critiqueViews`, `:118` `critiquePrompt`):
five standard views in both themes, generic prompt, second-call agreement
(`qa/screen/look/weekly.mjs:153`). It has no per-pin questions and no measured
recall on these pins.

**Two naming collisions to avoid.** (1) "Gap 5" in #594/#314 (judgment
faults) is not gap 5 of `qa/screen/notes/map-evaluation.md:304` (identity and
style consistency across zooms, faults 46/53/65) — that one already has
detectors (`qa/screen/detect/steady-style.mjs:2`,
`qa/screen/detect/steady-presence.mjs:3`, sources in
`qa/screen/lib/steady-config.mjs:19` and `:33`). (2) Hierarchy inversion is
catalogued locally as G1/G3 (`qa/rules/fault-classes.md:61`,
`qa/rules/fault-classes.md:64`) and survey faults 49/86
(`qa/screen/notes/map-evaluation.md:240`, `:277`); #594 calls it F18. Same
fault, three labels — the items below use the pin ids plus G1.

**What changed since the pins were filed (2026-12-11).** Two later pieces of
page work bear directly on p09-styles and p12, and any implementation must
re-verify the pins on the current build before building a detector (step 0 in
each item):

- **There is now a Key panel.** `public/js/sheets/key.js:32` `keySections`
  builds, per drawing and theme, rows for bus frequency classes, train lines
  and letters, station marks, the pale spine dash, express (rose) and airport
  (indigo) buses, bus numbers, halls, lettered stops, stop rings, and — at
  the overview only — rush-hours dashed and few-trips dotted
  (`public/js/sheets/key.js:181`). It renders behind `#key-toggle` /
  `#key-panel` (`public/index.html:501`, `public/index.html:505`; built by
  `buildKeyPanel`, `public/js/sheets/main.js:1331`). So "not explained
  anywhere" is no longer literally true; the live question is whether what is
  *drawn* is *in the key for that drawing*, and whether a hidden panel counts
  as explained (a product call, §7). The stage-4d note that deferred a rule
  here — "it would fire on every view until the page gets a key"
  (`qa/screen/look/models.md:328`) — is now stale.
- **Live is now a mode segment, not a lone button.** Network | Live | Go
  (`#400`): the pressed segment gets a fill and inset ring
  (`public/index.html:188`), the Live dot is grey (`--note`) when off and
  amber (`--live`) when on (`public/index.html:190`), dimmed when stale
  (`public/index.html:192`), and the label gains an age ("Live, just now",
  `public/js/age.js:19`; state set in `public/js/live.js:445`). On/off is
  therefore *primarily* shown by the segment fill; the dot is a redundant
  glyph. The pin is partly answered by the redesign — what remains
  measurable is whether the states are *distinguishable at a glance in
  pixels*, including loading/stale. Stage 4d already names this hole:
  "The state of a control (on or off) is not measured"
  (`qa/screen/look/models.md:330`).

**Hierarchy today.** DESIGN.md orders strength rail > busiest bus streets >
stations > Live marks > quieter bus > FlexRide > not-running hairlines >
basemap (`DESIGN.md:1391`). No detector computes this order per view.
`clutter` measures subband entropy, not rank
(`qa/screen/phone/clutter.mjs:88`), as #594 says. But the ingredients exist:
`drawingLines` (`qa/screen/lib/style-lines.mjs:118`) already tabulates, per
drawing × theme and with no browser, every drawn line class's id, colour,
width and opacity, and `steady-style` already ranks classes by width and by
contrast against the land across drawings/themes
(`qa/screen/detect/steady-style.mjs:2`). Basemap line classes are not in that
table (it only reads `sheet-*` sources), which is the one missing input.

**Principles engaged** (`DESIGN.md:21`): P2 readability/UX (p12, p13, p09
styles legibility), P3 frequency obvious at a glance (p09-styles, hierarchy),
P4 association (p09-grid: lines read as streets), P5 calm (p13, p09-grid).
Nothing here may move a real feature to tidy the picture; detectors only
report.

---

## 2. Ranked list

Ranked by rider consequence × feasibility ÷ cost. "Rule" means a
deterministic pixel/data detector of the existing kinds (record → findings,
plant + pin, scored by `score.mjs`); "model" means the calibrated weekly
model-judge of §4.

| # | item | verdict | principle | estimate (agent min) |
|---|---|---|---|---|
| 1 | p12-live-switch — Live on/off state | **Rule** (pixel state-contrast), model journey only as acceptance check | P2 | 90 |
| 2 | p09-styles — unexplained line styles | **Rule** (drawn classes ⊆ Key rows per drawing) + sampled model/human check of discoverability | P2, P3 | 120 (+ calibration share, §4) |
| 3 | Hierarchy (G1) — basemap/bus louder than rail | **Rule, two tiers** (style-table rank nightly; pixel ink×contrast sampled) | P3, P5 | 180 |
| 4 | p13-zoom-buttons — thumb space | **Rule as reporting note now; fault threshold only after calibrated sample** (borderline model/human) | P2, P5 | 75 + 60 labelling |
| 5 | p09-grid — bus grid reads as streets | **Model/human only**, with numeric proxies reported alongside | P4 | 150 one-off calibration, then weekly piggyback |

Total to implement all five: ≈ 615 agent-min plus the shared calibration set
in §4 (≈ 150 min, counted in item 5). The issue's 240-min estimate covers the
plan plus the cheaper detectors; stopping after items 1–3 (≈ 390 min) already
satisfies #594's done-when for those pins, with items 4–5 satisfied by the
recorded-decision route (done-when branch (b)).

---

## 3. Item plans

### Item 1 — p12-live-switch: control state must be visible in pixels

**Step 0 (re-verify).** Capture the pin view (11.1, 39.745, −104.99) in
Network-on and Live-on states, both themes, phone viewport. The phone checks
have never read Live-on: "Live and Go modes were not on (the relay is off in
these captures)" (`qa/screen/phone/notes/phone-run.md:13`). The control
record today is `{sel, name, box, opaque, bg, texts}` only
(`qa/screen/inpage.mjs:144`) — no pressed state, no pseudo-element colour.

**Verdict: rule detector feasible.** What it measures, per mode state
(Network / Live / Go, plus Live loading and stale where reachable):

- the pressed segment's fill contrast against the unpressed segments and
  against the mode-control background (sampled pixels inside each segment's
  box from the rider capture);
- the Live dot glyph: mean colour of the 8 px `::before` disc
  (`public/index.html:190`) in on vs off captures — require the on/off pair
  to differ by a set ΔE (CIEDE2000, the repo's colour yardstick in
  `qa/screen/lib/colour.mjs`, used by `qa/screen/detect/colour-close.mjs:40`)
  and the stale state to differ from both;
- a DOM cross-check that `aria-pressed` (`public/index.html:515`, set at
  `public/js/sheets/main.js:1525`) agrees with the pixel verdict — pixels
  rule, DOM only explains.

Fires when two states a rider must tell apart are pixel-identical (ΔE under
threshold) or the dot and segment disagree. Severity: fault (P2: "is Live on"
is the question Live exists to answer, `DESIGN.md:527`).

**Hook points.**

- Capture: extend `findControls` (`qa/screen/inpage.mjs:103`) to also record
  `pressed` (`aria-pressed`), `disabled`, and the `::before` background
  colour for `#live-button`; pixel sampling in `measure.mjs` beside the
  control-text contrast work, or in the states driver
  (`qa/screen/phone/drive.mjs:103` `modeStates`) which already reads controls
  per state — add Live-on/Go-on states there (plant the state by toggling
  `aria-pressed` in-page if the feed is unreachable in capture; the detector
  measures pixels, so a planted DOM state exercises it honestly).
- Detector: new `qa/screen/detect/control-state.mjs`, registered in
  `DETECTORS` (`qa/screen/detect/index.mjs:14`); thresholds in
  `qa/screen/config.mjs` beside `controls` (`qa/screen/config.mjs:55`).
- Pin: rekind `p12-live-switch` from `judgment` to the new kind in
  `qa/screen/pins.json:517` so `score.mjs:41` judges it; add a
  `not-a-fault` control pair (Network-on capture must raise nothing for the
  Live segment).

**Plant + controls (must fail without the fix).** Plant: set the on-dot
colour equal to the off colour (in-page style override) → detector fires;
clean Live-on/Network-on pair → silent. Record-level unit test in the
`test/screen-phone.test.mjs` pattern (found on planted, silent on clean;
`qa/screen/phone/notes/phone-run.md:137`), plus the browser plant scored by
`score.mjs` plants. Thresholds are never loosened to pass (run
`npm run check:recall` before touching any existing threshold, per
CLAUDE.md; this item adds a kind, changes none).

**Model part.** None in routine runs. One acceptance journey question in the
weekly set (§4): "Is Live on in this picture?" with known answer from the
capture state — measures whether a *person-like reader* can tell, which the
ΔE rule cannot. If the model repeatedly answers wrong while the rule passes,
that is a finding about emphasis, not about pixel difference, and it goes to
a human sample (§4), not to a threshold tweak.

**Done when (issue branch (a)).** Detector + plant + pin scored `found` on
the pin view in both themes and both states; clean control silent; unit
tests fail with the detector removed. Capture cost: one extra state per
`modeStates` run.

Estimate: 90 min of agent time.

### Item 2 — p09-styles: every drawn line style is explained in the Key

**Step 0 (re-verify).** On the current build, list for drawing 0 (pin view
8.9) the line classes actually drawn and the Key rows for drawing 0. The
suspected gaps are narrower than in December: part-time dashed/dotted rows
exist only at the overview (`public/js/sheets/key.js:181`) and the key says
so; express rose and airport indigo rows exist (`public/js/sheets/key.js:129`,
`:137`); the pale spine dash row exists (`public/js/sheets/key.js:121`). Any
class drawn but not keyed — or keyed but never drawn at that drawing — is the
residual fault.

**Verdict: rule detector feasible for coverage; discoverability is
model/human-sampled.** What the rule measures, per drawing × theme:

- drawn style classes: the distinct line classes in the rendered features
  (record `lines[].cls`, `qa/screen/measure.mjs:367`) mapped to the closed
  list the style draws (`bus`, `bus-part-time`, `bus-limited`, `bus-spine`,
  express/airport bodies and pairs in `public/js/sheets/style.js:531`,
  `:548`, `:550`, `:539`), plus mark classes (station tick/dot, letter disc
  vs square, shields, planes, stop rings) from `records.marks`;
- keyed classes: the row ids `keySections` returns for that drawing/theme
  (`public/js/sheets/key.js:32`) — a pure function, unit-testable in Node
  with no browser;
- finding `style-unkeyed` for each drawn class with no key row, and
  `style-undrawn` for each key row whose class is never drawn at that
  drawing. Severity: note first; promotion to fault only after the §4 triage
  sample shows ≥ 70% real (the house rule, `docs/evaluation.md:132`).

What no rule can measure: whether a first-time rider finds the hidden
`#key-toggle` button (`public/index.html:501`) or understands a row. That
residual is exactly a journey-style question — "What does the pale dashed
line mean on this map?" — routed to §4 weekly, and the recorded decision in
§7 asks Chris whether "in the hidden panel" counts as explained.

**Hook points.**

- Reader: new `readKeyPanel` beside `readKey` in
  `qa/screen/phone/page.mjs:53` (the existing reader covers only the
  stop-group `#key` table, `public/index.html:498`); it returns the panel's
  row ids per drawing. Driven from the existing key mode
  (`qa/screen/phone/drive.mjs:202` `modeKey`, registered `:279`).
- Detector: extend `keyMismatch` (`qa/screen/phone/key.mjs:26`) or add
  `styleUnkeyed` beside it in `qa/screen/phone/key.mjs`, registered via
  `PHONE_DETECTORS` (`qa/screen/phone/index.mjs:10`) so `detectAll`
  (`qa/screen/detect/index.mjs:23`) runs it. Pure cross-check of
  `keySections` vs style layers can also run browser-free in
  `test/screen-phone.test.mjs` style (cf. `key-mismatch` test,
  `test/screen-phone.test.mjs:142`).
- Pin: rekind `p09-styles` (`qa/screen/pins.json:444`) to the new kind;
  `p09-styles` view is drawing 0, where part-time rows must appear.

**Plant + controls.** Plant: remove one row from `keySections` output for a
drawing (or add a dash pattern to a bus layer in a capture plant) → fires;
current build → silent, or fires only on classes the executor lists as
known gaps with reasons. Both directions tested (drawn-not-keyed and
keyed-not-drawn), mirroring `compareKey` (`qa/screen/phone/key.mjs:15`).

**Done when (branch (a) for coverage, (b) for discoverability).** Detector +
plants + pin scored; a limitations note in `qa/screen/notes/` records the
discoverability sampling (weekly journey question, §4) and Chris's
disposition on whether the hidden panel satisfies "explained".

Estimate: 120 min of agent time (reader + detector + plants + tests), plus
its share of §4.

### Item 3 — Hierarchy: strongest-ink ordering matches DESIGN.md

**Verdict: rule detector feasible in two tiers; the metric needs one
calibration pass, not a model.** DESIGN.md's order
(`DESIGN.md:1391`): rail > busiest bus > stations > Live marks > quieter
bus > FlexRide > not-running hairlines > basemap. #594's paraphrase drops
Live/FlexRide ranks that a phone Network view may not draw; the detector
checks the order among classes *present* in the view.

**Tier A — style-table rank (no browser, nightly-capable).** For each
drawing × theme, `drawingLines` (`qa/screen/lib/style-lines.mjs:118`) gives
each network class's colour, width, opacity. Strength per class =
`width × contrast(colour composited over land, land)` (WCAG ratio against
the ground, the same yardstick as `qa/screen/detect/colour-ground.mjs` and
the steady `theme` order in `qa/screen/detect/steady-style.mjs:2`). Add
basemap classes (streets, water, parks/labels are fills/text — use their
dominant stroke/fill contrast × nominal width from the captured style,
`qa/screen/capture.mjs:143` saves the full style JSON once per run) and
station marks (mark box vs rail width). Fire when a lower-ranked class
out-strengths a higher-ranked one by more than a margin, in either theme.
This tier joins the no-browser families (`check:screen:data`) so CI runs it
on style/data changes.

**Tier B — pixel rank (sampled views, browser).** Per sampled view
(smoke set + pin views, both themes), isolate each class group the way the
rail pass already does (`qa/screen/capture.mjs:125`, pass `R`) — extend the
pattern to bus classes and basemap lines — and measure ink pixels × mean
contrast-against-ground from the isolated pass. Report the rank vector per
view; fire on inversion. Tier B exists because Tier A cannot see overlaps,
casings, washes and label halos; Tier A exists because Tier B is sampled.

**Known metric trap (state it in the detector).** Total ink area favours
the basemap (streets are everywhere) over a sparse rail line, so
area × contrast alone will false-alarm inversion everywhere. Tier B
therefore reports *two* numbers per class: total ink×contrast (the #594
suggestion) and median per-length strength (width × contrast along the
stroke). The fault rule fires only when *both* orderings invert, or when
Tier A (per-length by construction) inverts — boundary examples retained in
the finding either way. If calibration shows the two disagree systematically
(e.g. downtown where bus ink legitimately exceeds rail ink by coverage),
the order is judged on per-length strength and total ink is kept as evidence,
not verdict. This choice is recorded in the detector header, not buried.

**Hook points.** New `qa/screen/detect/hierarchy.mjs` (Tier A, pure over
`drawingLines` output, like `colourClose` at
`qa/screen/detect/colour-close.mjs:57`) registered in
`qa/screen/detect/index.mjs:14`; picture inputs via `lib/style-lines.mjs:118`
plus basemap classes from the captured style. Tier B: capture passes in
`qa/screen/capture.mjs:125` (beside `R`), measured in
`qa/screen/measure.mjs`, detector kind `hierarchy` reading record ink
sums. Severity cap in `qa/screen/config.mjs` severity table until the §4
sample rates it (house rule: ≥ 70% of ≥ 10 judged real before `fault`,
`docs/evaluation.md:132`).

**Plant + controls.** Record-level plants (house pattern): swap a bus
class width above rail width in the Tier A table → fires; restore → silent.
Pixel plant: thicken one bus layer in a capture plant → Tier B fires on that
view. Controls: the five standard views in both themes judged by a person
once (§4 gold set) must not fire — these become the `not-a-fault` pins.
Boundary examples (views where the top two classes are within the margin)
are retained in findings, per #594's "with boundary examples retained".

**Done when (branch (a) + hierarchy bullet).** Per sampled view, strongest-
ink ordering matches `DESIGN.md:1391` in both themes or a finding names the
inversion with its numbers; plants caught, clean controls silent; unchanged
classes between drawings still caught by steady-style (no double-counting:
hierarchy fires on order within a drawing, steady on change across).

Estimate: 180 min of agent time (Tier A 120, Tier B 60 + plants).

### Item 4 — p13-zoom-buttons: thumb space

**Verdict: rule feasible as a reporting note; the fault line is a judgment
that must be calibrated, then enforced by the rule.** The geometry is
already measured three ways: total chrome share and middle-third sits
(`chromeCovers`, `qa/screen/detect/chrome.mjs:31`; threshold 0.20,
`qa/screen/config.mjs:60`), top-quarter reach (`thumbReach`,
`qa/screen/detect/controls.mjs:22`; `qa/screen/config.mjs:55`), and target
size (`targetSmall`, `qa/screen/phone/targets.mjs:115` — the zoom pill's
buttons are 44 × 44 and pass). Stage 2 already concluded: "`chrome-covers`
and the two judgment pins need a person's call on what share of a phone the
chrome may take" (`qa/screen/notes/detect-run.md:262`). None of the three
measures the pin's actual claim: the *bottom-left thumb cluster* — `#steps`
132 × 44 (`public/index.html:141`) with `#locate-wrap` stacked above it
(`public/index.html:153`) and `#theme-toggle` bottom-right
(`public/index.html:147`) — competing for the one-thumb zone.

**What the rule measures (new kind `thumb-cluster`, note severity).**
Per view: the union box of controls whose centre falls in the bottom third
of the phone screen; its share of screen area; the nearest gap between
cluster members; overlap of the union with the map content the page framed
(not reusable directly — `label-under-control` already covers labels).
Reported always (like `chrome-covers` at `qa/screen/detect/chrome.mjs:24`
`coveredShare`); fires as a *note* above the current 0.20-style share until
calibration sets a fault line.

**Hook points.** New detector beside `thumbReach` in
`qa/screen/detect/controls.mjs:22`, thresholds in
`qa/screen/config.mjs:55` (`controls` block); input is the existing control
boxes (`qa/screen/inpage.mjs:144`). No capture change needed. Pin rekind:
`p13-zoom-buttons` (`qa/screen/pins.json:536`) to `thumb-cluster` once the
fault line exists; until then it stays `judgment` and the note is the
evidence.

**Calibration (the judgment part).** Human-label a seeded sample of phone
views (both themes, all modes incl. Go where the cluster hides,
`public/index.html:218`) as "thumb cluster blocks map use: yes/no" (§4 gold
protocol). Choose the fault threshold on the training half only; report
recall/false-alarm on the held-out half. If held-out κ < 0.4 the class stays
model/human-sampled (branch (b)) and the rule remains a note. Plants:
enlarge `#steps` in-page → note fires; shrink/hide (Go state) → silent.

**Done when.** Either (a) threshold set from held-out labels, pin rekinded
and scored, plants pass; or (b) recorded decision (§7 note) that the
cluster is by-design at its measured share, with the sampling that supports
it. Either way the numbers are in every run from now on.

Estimate: 75 min rule + tests, 60 min labelling/calibration share.

### Item 5 — p09-grid: the downtown bus grid reads as streets

**Verdict: model/human only. No honest rule exists.** "Reads as streets" is
a Gestalt judgement (bus strokes coincident with the street grid, in street
colours/weights, with numbers along them). The available proxies each miss
the claim: `colour-close` compares rail classes and skips bus~bus pairs by
design (`qa/screen/detect/colour-close.mjs:61`) and has no basemap-street
class to compare against; `clutter` counts entropy, not resemblance
(`qa/screen/phone/clutter.mjs:88`); `ink-thin`/`gap-thin` measure millimetres
(`qa/screen/config.mjs:122`). A rule built on any of these would fire on
every dense downtown view (false-alarm flood) or nowhere. Per #594 branch
(b), this pin gets the accepted, calibrated model-judge treatment of §4,
recorded as a limitations decision — not a detector-shaped pretence.

**What is measured instead.**

- Weekly journey-style question on the pin view and downtown grid views
  (drawings 2–2.5, both themes): "Are the thin lines in this picture bus
  routes or streets? Name one thing that tells you." Known answer derived
  from the record (bus classes present, street classes present), scored by
  set comparison like `isRight` (`qa/screen/look/weekly.mjs:106`).
- Proxies reported alongside (never as verdicts): bus-ink share of network
  ink downtown, bus-vs-street colour distance once basemap street classes
  join the `drawingLines` table (item 3's input), clutter number. If a
  proxy later separates human-labelled fault/no-fault views on held-out
  data (AUC reported, threshold pre-registered on train half), it may be
  promoted to a note — that promotion is a new decision, not assumed here.

**Hook points.** Question generation beside `traceQuestions`
(`qa/screen/look/weekly.mjs:73`); prompt beside `critiquePrompt`
(`qa/screen/look/weekly.mjs:118`); answers verified by the existing
second-look pattern (`qa/screen/look/weekly.mjs:169`). Gold labels enter the
§4 protocol; the pin stays `judgment` and is scored by the §4 numbers, not
by `score.mjs` (which by design only scores detector kinds,
`qa/screen/score.mjs:41`).

**Done when (branch (b)).** Recorded decision note in `qa/screen/notes/`
stating: model-only class, sampling (pin view + seeded downtown views,
both themes, weekly), reviewer (configured model `look.model`,
`qa/screen/config.mjs:88`, with monthly human refresh §4), measured
recall/false-alarm/κ on held-out labels (or "unmeasured" until the first
calibration run completes — never silently assumed), and Chris's disposition
if he judges the downtown grid by-design.

Estimate: 150 min one-off (gold set + questions + first calibration), then
≈ 0 marginal weekly (piggybacks the critique run).

---

## 4. Shared calibration protocol for every model-judged part

Applies to item 2's discoverability, item 4's threshold, item 5 wholesale,
and item 1's acceptance question. It extends the machinery that already
exists rather than inventing a parallel one.

**Gold set (frozen before any model call).** Follow the judge-key precedent:
items and key built and committed before the first model call
(`qa/screen/look/judge.mjs:90` `build`; rationale in
`qa/screen/look/models.md:34`). Per pin: positives = the pin view(s) +
planted variants; negatives = clean controls (same drawing/theme/mode,
judged no-fault); borderline views retained and labelled as such (excluded
from headline recall, reported separately). Target 40 items per pin
(20/20) for the first calibration — the judge key's size, whose 2.5-points-
per-item granularity is already documented
(`qa/screen/look/models.md:62`). Human labels first, by a second pair of eyes
where possible: the builder's own labels are reported separately from the
independent labels, because "a second run by the author remains self-review"
(`docs/evaluation.md:35`; same warning at
`qa/screen/notes/detect-run.md:7`).

**Held-out discipline.** Split items 50/50 by seeded shuffle, stratified per
pin (the `hashSeed`/`mulberry32` pattern, `qa/screen/grid.mjs`). Prompt
wording, thresholds and the ΔE/margin choices are tuned on the training half
only; headline numbers come from one scoring pass on the held-out half.
This is the house rule already: "After tuning one sample, use another seed
as a held-out check and retain failures" (`docs/evaluation.md:15`).

**Metrics (per pin and pooled).** With human gold `G ∈ {fault, no-fault}`
and model verdict `M ∈ {fault, no-fault, cannot tell}` (the audit schema,
`qa/screen/look/audit.mjs:23`):

- recall = caught / gold faults; false-alarm rate = accepted / gold
  no-faults; cannot-tell rate reported on its own and **never counted as
  right** (the `scoreJudge` precedent, `qa/screen/look/judge.mjs:32`);
- Cohen's κ on answered items: `κ = (p_o − p_e) / (1 − p_e)`, `p_o` observed
  judge-vs-gold agreement, `p_e` agreement expected from the two marginals.
  κ is computed per pin; pooling across pins with different base rates is
  reported only alongside the per-pin values. (No κ exists anywhere in the
  repo today — this protocol introduces it; say so in the first report.)
- builder-vs-gold agreement alongside judge-vs-gold, so self-review bias is
  visible.

**Acceptance floors (proposed project choices, mirroring the drift floors
in `qa/screen/config.mjs:92`).** A pin's model-judge step is *accepted* only
if held-out: κ ≥ 0.6 (substantial agreement), recall ≥ 17/20-equivalent
(≥ 0.85 of gold faults), false-alarm ≤ 3/20-equivalent, cannot-tell ≤ 25%.
Below any floor the class stays human-sampled (branch (b) with numbers, not
silence). Floors are adopted in `config.mjs` beside `look.drift` when the
first calibration runs; they are not loosened to pass a run.

**Drift.** Add the judgment items to the frozen judge key so the weekly
drift check (`qa/screen/look/drift.mjs:12` `driftPlan`, floors
`qa/screen/config.mjs:92`) covers them; a floor breach already routes to the
`look.premium` fallback (`qa/screen/config.mjs:86`). Re-run full calibration
when the model or prompt changes (house rule: re-measured when the prompt
changes, `qa/screen/config.mjs` / `qa/screen/README.md:211`).

**Cadence (views × frequency × reviewer).**

| layer | views | frequency | reviewer |
|---|---|---|---|
| rules (items 1–4 notes/faults) | pins set + smoke + grid sample, both themes | every `check:screen` run; Tier A hierarchy also in `check:screen:data` (CI) | deterministic detector |
| nightly rules | live site, rules only | nightly | deterministic detector (`docs/evaluation.md:183`) |
| model-judge questions | pin views + 5 standard views × 2 themes | weekly (`check:screen:weekly`, second-call agreement, `qa/screen/look/weekly.mjs:153`) | `look.model` (`qa/screen/config.mjs:88`) |
| drift check | frozen judge key incl. judgment items | weekly | same model, floors enforced |
| human refresh | seeded 12–25 views per pin (`sampleKinds`, `qa/screen/look/audit.mjs:35`) | monthly | agent (builder labels reported separately); Chris only for §7 questions |

Unmeasured until first calibration: items 2-residual, 4-threshold, 5. Per
`docs/evaluation.md:44`, an unmeasured applicable row prevents an overall
pass — the notes must say "unmeasured" until the held-out run exists.

---

## 5. What not to do

- Do not rekind a pin to a new kind before its detector + plant exist;
  `score.mjs:41` will then report `missed` instead of `not this stage`,
  which is honest only once the detector is real.
- Do not promote any new kind from note to fault without the §4 triage
  (≥ 70% of ≥ 10 judged real, `docs/evaluation.md:132`); `config.severity`
  caps enforce this (`qa/screen/detect/index.mjs:25`).
- Do not tune thresholds on the reported (held-out) set, and do not count
  "cannot tell" as agreement — both precedents are load-bearing
  (`qa/screen/look/judge.mjs:32`, `docs/evaluation.md:15`).
- Do not let the model-judge write map code or move features; it reports,
  a person decides (weekly-groups already restricts what model faults may
  become, `qa/screen/weekly-groups.mjs`).

## 6. Sequence

1. Item 1 (p12) — smallest, closes the "state not measured" hole.
2. Item 2 (p09-styles) — Key panel now exists; coverage rule is cheap.
3. Item 3 Tier A (hierarchy style rank) — reuses `drawingLines`; Tier B after.
4. §4 gold set (items 2/5 shared) — one labelling session serves both.
5. Item 4 threshold + item 5 questions on the same gold set.
6. Drift-key extension + limitations note (§7) committed with the first
   calibration numbers, whatever they are.

## 7. Decisions needed from Chris (product trade-offs only)

Per `docs/verification.md:48`, only these need him; everything else above is
routine agent work:

1. Does a style explained only inside the hidden Key panel count as
   "explained" for p09-styles, or must the map itself carry the explanation?
2. For p13: what thumb-cluster share (if any) is unacceptable — or is the
   current cluster by-design regardless of share?
3. For p09-grid: if calibration confirms riders/models read downtown bus
   lines as streets, is that a must-fix (restyle) or accepted (the grid
   *is* the streets)?

Until he answers, items proceed to the reporting/note stage and the pins
stay `open` with the measured numbers attached.

---

*Evidence gaps in this plan: pin views were not re-captured (no-browser job)
— step 0 of items 1–2 covers that; basemap class table for Tier A does not
exist yet (item 3 names the input); Live-on capture states have never been
read by the phone checks (item 1 names the driver change). No estimate here
includes Chris's labelling time in §4.*
