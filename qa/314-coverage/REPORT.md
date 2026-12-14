# Issue #314 coverage catalogue: fault classes, checks, recall, gaps

Research only. No map, build or check code was changed. No browser was run.
Every file, rule, threshold and score below was read from the checkout at
commit `527bbfa` (branch `jobs/701`, base `527bbfac32f06d32901c3938dd51015afa93346c`).

Issue #314 body was read in full (the GitHub API returned it; the issue has
**0 comments** — verified, not assumed). Its Phase-1 inventory ask is what this
catalogue discharges for the code-and-data side; the issue itself stays open
until a practical tool and operating process exist (its Acceptance section).
Nothing here claims exhaustive detection.

## How to read this report

- **Fault class** — something a rider (or a person presenting the system to a
  rider) could see go wrong on the phone, grouped by rider consequence and
  mapped to DESIGN.md's ordered Principles (1 truth, 2 pleasure/readability,
  3 frequency at a glance, 4 label belongs to one thing, 5 calm/not crowded,
  6 looks designed). The class IDs `F01…F32` are this report's; the older
  `qa/rules/fault-classes.md` A–K taxonomy is cross-referenced in Appendix A.
- **Check** — the file(s) and rule/kind that claim to catch the class today,
  on the *current* continuous map (`main`, `/`) unless marked historical.
  "Current" checks: `qa/screen/**` (browser screen suite + five no-browser
  data families), `qa/checks/**` Playwright specs (`npm run check`), the
  single-purpose scripts in `qa/*.mjs`, `qa/cross-zoom/**`,
  `qa/evaluation/**`, `qa/perf/interaction.mjs`, and ~152 unit tests in
  `test/`. Historical Classic checks (`qa/drawn/**`, `qa/lib/detect.mjs`,
  `qa/classic/**`, `qa/recall/**`) are scored separately and **cannot
  establish current-map acceptance** (`docs/evaluation.md`, `qa/recall/README.md`).
- **Recall evidence** — measured on known faults and plants:
  - Historical Classic: `qa/recall/finds.json` (58 finds) scored in
    `qa/recall/baseline.json` (seed 1, 5 per kind) via `npm run check:recall`.
  - Current screen suite: `qa/screen/pins.json` (26 pins), `qa/screen/pins-data.json`
    (9 pins, 3 `found` + 4 `absent` controls + 2 plants), planted faults in
    `qa/screen/plant.mjs` (15 browser plants) and `qa/screen/lib/data-families.mjs`
    (2 data plants), and the fault baseline `qa/screen/baseline-data.json`
    (343 faults made 2026-12-12).
  - "No recall proof" means: no pin, no plant, and no scored find measures
    whether the check fires on that class at that scope. A check that exists
    but has never been scored is listed as **unproven**, not covered.
- **Coverage verdict per class:** `covered` (check + recall proof at current
  scope), `partial` (check exists but recall is thin, sampled, note-capped,
  or historical-only), `unproven` (check exists, no recall measurement),
  `none` (no check). Gaps are ranked in §4 by rider consequence
  (Principle 1 > 2 > 3 > 4 > 5 > 6, per `docs/evaluation.md`).

## 1. The check inventory, as it actually stands

### 1.1 Current-map checks (the only ones that can evidence acceptance)

| Suite | Entry | Scope it actually runs | Fails the build when |
|---|---|---|---|
| Unit tests | `npm test` (`test/*.test.mjs`, 152 files) | Pure Node; a few read built data and skip in CI | Always (CI `test.yml`) |
| Browser health/selection | `npm run check` (`qa/checks/*.spec.mjs`, `qa/playwright.config.mjs`) | Chromium, phone viewports, both themes; `health`, `sheets`, `startup`, `steps`, `key`, `route-stops`, `sketch`, `lowzoom-names`, `zoom-handoff` (@deep excluded by default) | In CI only via nightly health (see below) |
| Sheets regressions | `node qa/sheets.mjs` (`npm run check:sheets`) | One phone size, both themes; launch + audit regressions | Manual only |
| Whole-district | `qa/wholecheck.mjs` | Browser, both themes; framing, names-on-sheet-0, pick | Manual only |
| Accessibility | `qa/a11y.mjs` (`npm run check:a11y`) | axe + accessibility tree + announcements + focus, 393×760, both themes | Manual only |
| Theme | `qa/theme.mjs` | Toggle agreement, camera/pick preserved, keyboard, saved pref | Manual only |
| Poster/sketch | `qa/poster.mjs`, `qa/checks/sketch.spec.mjs` | Loading sketch vs settled map | Manual / in `check` |
| Label stability | `qa/labels.mjs` | 100 px pan pixel-diff, both themes, sheet zooms | Manual only |
| Search | `qa/search.mjs` (data + page) | Every route/station/P&R/stop findable by name/number; browser pointer/keyboard/SR | Manual only |
| Departures data+page | `qa/departures.mjs` | Built tables recounted from raw GTFS; card rows vs tables, phone+desktop, both themes, weekday+holiday clocks | Manual only |
| Live predictions | `qa/live-predictions.mjs` (fake/real/old) | Card live-vs-scheduled rendering, stale/failing feed, relay stop | Manual only |
| Panel route | `qa/panel-route.mjs` (data + page) | Every directory route's panel complete; browser words vs directory | Manual only |
| Go heading | `qa/go-heading.mjs` + `qa/go-heading-gate.mjs` (#494) | Heading verdicts on captured vehicle features | Manual gate |
| Live parity | `qa/live-parity.mjs` + `test/live-parity.test.mjs` | Live-off pixel parity noise floor (≤1 px, ≤3 levels) | Unit test |
| Bus accuracy | `qa/accuracy.mjs` (`npm run check:accuracy`) | Drawn bus pieces vs RTD ArcGIS line + GTFS shapes, every sheet; wrong-street / missing / off | Manual only |
| Cross-zoom corridors | `qa/cross-zoom/corridors.mjs` (+ `coverage/geometry/topology/meetings/findings.mjs`) | Offline candidate scan: corridor/terminal/label/connection claims across drawings; **candidates, not confirmed faults** (its README) | Manual only; no baseline gate |
| Evidence collector | `qa/evaluation/run.mjs` + `checks.mjs` (`npm run check:evidence`) | Sheets profile: whole-feature audits (station identity, duplicates, stray stops ≤12 px, name presence sheets 2–4) + fingerprinted captures. **Shares pipeline inputs; not independent GTFS truth** (`docs/evaluation.md`) | Manual only; findings need triage |
| Smooth in use | `qa/perf/interaction.mjs` (`npm run check:interaction`, #471) | Mac job, CPU 4×, Network/Live/Go downtown at z11/14.5/16; long tasks, frame gaps, refresh cost vs DESIGN.md budgets; recorded feed | Manual (Mac job) only |
| Screen suite — browser | `npm run check:screen` (`qa/screen/run.mjs`: grid → capture → measure → detect → collect → score) | Phone 402×874@3× and phone-bars ~700 px; drawings at band bottom/middle/top−0.05; **Live off** (`capture.mjs:27`); weekly model step only under `check:screen:weekly` | Reports only; CI browser workflow fails only on crash |
| Screen suite — data families | `npm run check:screen:data` (`qa/screen/data-checks.mjs` → truth/colour/shape/relations/steady) | Whole built data vs raw GTFS feed, all drawings, both themes where applicable; scored vs `pins-data.json`; new/gone vs `baseline-data.json` | CI `screen-data.yml` fails only on crash or pin miss/raise; **a new fault never fails it** |
| Nightly screen run | `npm run check:nightly` (`qa/screen/nightly.mjs`, timer on the server → Mac job) | Data + browser rules (no model) vs live site; fault groups to coordinator | Reports only, never gates |
| Weekly round | `qa/round/round.mjs` | Evidence collector + data summaries + model look; posts review items | Manual/weekly |

### 1.2 Historical Classic checks (regression scores only — not current acceptance)

| Suite | Entry | What it is |
|---|---|---|
| Drawn model | `qa/drawn/model.mjs` + `lines/routes/ends/packs/shapes/covered/labels/marks/streets.mjs`, driven by `qa/checks/run.mjs` | Plain-Node re-render of the *Classic* style; whole-district line checks at half-zooms 10–17, place checks (22 places: 12 busiest + 10 seeded) at z14/z17 |
| Map report | `node qa/checks/report.mjs` (`npm run check:classic:map`) | Runs the above as a report on a frozen Classic build |
| Sweep | `qa/sweep/sweep.mjs` + `qa/lib/detect.mjs` | Pixel detectors (`continuity/marks/labels/letters/contrast`) over browser captures; severities 1–9 (`qa/lib/detect.mjs:24`) |
| Classic specs | `qa/classic/checks/*.spec.mjs` (`npm run check:classic[:deep]`) | a11y, buses, continuity, contrast, drawn, key, labels, letters, live, marks, stations, visual — require an explicitly selected `classic-archive` server |
| Recall harness | `qa/recall/recall.mjs` (`npm run check:recall`), `plant.mjs`, `pins.mjs`, `finds.json`, `baseline.json`, `fixtures.json` | Scores the drawn-model checks against 58 pinned finds + planted faults on 5 frozen builds (0fe749b, 74d93c6, 430ea4a, e2bae25, 3e38acb); ratchet fails only if a caught find is newly missed or a planted kind drops |

### 1.3 How the two recall systems actually score today (measured, not claimed)

**Historical Classic (`check:recall`, `baseline.json` seed 1):**

- Finds: 58 pinned in `finds.json`; only **34 fixture:find pairs are scored** in
  `baseline.json`. 18 caught by the report at its own places/zooms, **16 missed
  by both the report and a pointed run**. The other **24 finds (32 fixture:
  pairs) have no baseline entry at all** — they are recorded but unscored:
  all #117 pick/route-off-shape finds (`route-off-shape`, `pick-*`, `name-on-pick`,
  `name-clipped`), #150 `label-pan`/`poster-mismatch`, #118/#126 pick finds,
  #210 `lost-tap` ×2, #288 `pick-line-missing`, 6× `corridor` cross-zoom finds,
  `304-boulder-drawing-flash` (`drawing-gap`), `535-marker-sizes`,
  `524-live-next-stop-arrows`. A find with no score proves nothing either way.
- The 16 scored misses (all on 0fe749b/430ea4a) span kinds with **no detector
  at all**: `off-street`+`kink` (42-15th-corner), `arrow`, `stop-off-line`
  (×2), `strand-step` (×2), `terminal-shape`/`self-crossing`, `duplicate`/
  `extra-mark`, `platform-join` (hairline), `over-line` (name on line),
  `slot` (dashed wander), `hook`. The detector being blind ≠ the report not
  looking: `looking` is false for every miss, i.e. even pointed at the place,
  no kind fired.
- Planted (430ea4a, 53 plants of 12 kinds, 5 each except overshoot 2 and
  terminal-shape 1): pipeline **29/53**. Perfect: `gap`, `rail-gap`, `step`,
  `stray-piece`, `tick` (5/5), `overshoot` (2/2). Partial/blind: `hook` 2/5,
  `off-street` 0/5 pipeline (1/5 targeted), `slot` 0/5 (1/5), `stray-stop`
  0/5 pipeline but **5/5 targeted** (detector works, report never looks —
  22 places only), `extra-mark` **0/5 both**, `terminal-shape` **0/1 both**.
- Note the asymmetry the README itself states: a fault caught only when
  pointed there means sampling is the gap; caught by neither means the
  detector is blind. Both failure modes are present and frozen in baseline.

**Current screen suite (`check:screen` / `check:screen:data`):**

- `pins.json`: 26 pins from the owner's five phone screenshots (2026-12-11).
  25 `open`, 1 control (`p10-control`, `not-a-fault`). By kind: `label-covered`
  ×4, `label-under-control` ×5, `label-cut` ×2, `label-far` ×2, `end-detached`
  ×3, `colour-close` ×2, `line-wobble`, `names-uneven`, `number-rotated` ×1,
  `truth-rail` ×1 (control), **`judgment` ×4 — no detector exists**
  (`p09-styles` unexplained bus styles + Live dot; `p09-grid` downtown grid
  reads as streets; `p12-live-switch` Live segment shows no on/off;
  `p13-zoom-buttons` zoom pill takes thumb space). These four are model-review
  territory by design (`score.mjs` returns "not this stage" for them) and the
  weekly model step is the only thing that looks at them — `check:screen`
  rules-only runs never can.
- `pins-data.json`: 9 pins — 3 must-find (`shape-direction` downtown drawings
  1/1.5, `colour-close` E~N, + 2 plants) and 4 must-stay-absent controls
  (downtown quiet at finer drawings; line D positioning trains; express colour
  handoff; rail casing ≥3:1) and 2 plants (rail-gone-from-a-drawing →
  `steady-presence`; two-rail-lines-one-colour → `colour-close`). This proves
  the *data* families fire and stay quiet on those four contracts. It is the
  **only** recall proof for the five data families, and it covers 3 fault
  kinds + 2 plants out of ~30 data kinds (`decision-kinds.mjs` `SQUARED`).
- Browser plants (`qa/screen/plant.mjs`, 15): one per detector —
  `label-covered`, `label-far`, `label-under-control`, `label-cut`,
  `label-faint`, `label-overlap`, `name-missing`, `names-uneven`,
  `chrome-faint`, `chrome-covers`, `end-detached`, `line-wobble`, `line-gap`,
  `mark-covered`, `mark-off-line`. **No plant exists for `number-rotated` or
  `number-sparse`** (detectors in `detect/lines.mjs` with no plant and, for
  `number-sparse`, no pin either). Plants run only in the `plants` set;
  whether each plant is currently found is a run result, not a property of
  the repo — no committed score proves a green plants run today.
- Severity caps (`qa/screen/config.mjs:97`): 14 browser kinds are capped to
  `note` because a hand-judged sample of 12 was <70% real
  (`end-detached` 33%, `label-faint` 50%, `label-far` 17%, `label-overlap`
  unrated, `line-gap` 0/4, `line-wobble` 3/3 but n=3, `mark-covered` 8%,
  `mark-off-line` 1/2, `chrome-faint`, `chrome-covers` 0/8, `names-uneven`
  0/12, `number-rotated` 17%, `number-sparse` 0/12, `arrival-differs` 42%).
  A capped kind still reports; it just never counts as a fault in the
  baseline/nightly fault lists. Measured false-alarm rates this high mean
  **precision is unproven for most browser kinds** — recall without precision
  cannot be read as "covered".
- `baseline-data.json` (343 faults, 2026-12-12): only **4 kinds** appear as
  faults — `colour-ground` ×276 (badge/line vs every ground, light theme),
  `colour-close` ×34, `shape-direction` ×26, `shape-off` ×7. **Zero** faults
  for truth, relations (other than shape), steady-presence/style, feed-doubt
  on that day's data. That is consistent with "the map is right there" *or*
  "those families were quiet" — the baseline alone cannot distinguish them;
  only the pins (§ above) can, and they cover a handful of contracts.
- Drawings/themes: data families run all 8 drawings (0, 1, 1.5, 2, 2.5, 3, 3.5, 4),
  both themes for colour/steady. Browser grid: band bottom/middle/top−0.05,
  phone + phone-bars, both themes when asked; budget-capped (~35 views/theme
  default `--budget 350` for the `grid` set across the district) with a seeded
  sample above a few hundred views (`grid.mjs`). It is a sampled screen
  check by construction, not a whole-district pixel proof.

## 2. Catalogue of rider-visible fault classes

Principle in brackets. "Check" names the current-map checker first;
historical equivalents are noted where they differ. Severity of the *class*
is rider consequence if it ships (see §4 ranking).

### 2.1 Wrong facts (Principle 1) — a rider acts on it and is misled

| ID | Class (what the rider sees) | Current check (file · rule/kind) | Recall evidence | Verdict |
|---|---|---|---|---|
| F01 | **Wrong street:** a bus line drawn on a street the route does not run on, or off its own street; the rider waits on the wrong corner | `qa/screen/detect/shape-direction.mjs` `shape-direction`/`shape-off` (15° over 201 px windows; >5 px from every own-route street for ≥24 px); `qa/accuracy.mjs` wrong-street per sheet vs ArcGIS+GTFS; `qa/screen/truth.mjs` does not judge street position | Data pins d01/d02 (downtown drawings 1/1.5 must-find) + d03 control (quiet ≥2) — the *direction* half is pinned. **Off-street half: 7 faults in baseline, no pin, no plant** on current data. Historical: planted `off-street` 0/5 pipeline, 1/5 targeted; find 42-15th-corner missed both ways | **partial** — direction proven, off-street unproven on current map |
| F02 | **Missing/wrong route on a street:** a route drawn where it has no trips, or a street line claiming routes that don't stop there | `qa/screen/truth.mjs` `truth-bus` (in finest drawing / drawn-without-trips); `qa/accuracy.mjs` missing stretches (classified loop/ramp/short-end/terminus/source-disagreement/fault); `qa/evaluation/checks.mjs` route identity vs pre-drawing data (**not** independent truth) | No pin, no plant for `truth-bus`. Historical `corridor` finds (6) unscored; cross-zoom candidates exist but are explicitly unconfirmed counts | **unproven** |
| F03 | **Wrong frequency/weight:** a line drawn bold every-15 when it is hourly, or vice versa; "how often" is the map's main job | **`qa/screen/truth.mjs` never compares drawn tier/weight to the feed** (grep: no tier/headway check there). `qa/panel-route.mjs` checks panel *words* against the directory (both from the same build), `test/tiers.test.mjs`/`test/stretches.test.mjs` unit-test the *build's* tier maths on fixtures | No pin, no plant, no rider-level recall for "drawn weight ≠ feed frequency". Build-side unit tests prove the calculator, not that the shipped drawing matches the feed a rider reads | **none (at rider level)** — highest-consequence gap, see Gap 1 |
| F04 | **Wrong station/line membership:** a line shown serving a station it doesn't stop at, or missing one it does; wrong order; wrong end station | `qa/screen/truth.mjs` `truth-station`/`truth-order`/`truth-line` (feed vs shipped data, independent read of raw GTFS); `qa/evaluation/checks.mjs` audit (pipeline-consistent only) | Data pin d04 is a *control* (positioning-only line D must stay absent) — proves one suppression contract. No must-find pin for a wrong station/order/end. No plant. Historical: no equivalent scored | **partial** — checker exists whole-network; recall proof is one negative control |
| F05 | **Stale map:** built from an older feed than RTD now publishes; footer date lies or is missed | `qa/screen/truth.mjs` `truth-feed` (feed dates cover today; built sha/version vs published sha/version); `refresh/watch.mjs` phone alert on RTD change (ops, not QA) | No pin/plant. `truth-feed` has never been scored as "fires when the build is one runboard behind" | **unproven** |
| F06 | **Stop off its line / on the wrong line:** a stop dot far from every route that serves it, or a rail-only stop drawn as a street stop | `qa/evaluation/checks.mjs` `stray-stop` (no own-route street within 12 CSS px — generous diagnostic, `docs/evaluation.md`); screen-data `shape-side` (stop on wrong side of its line) + `feed.mjs` `feed-doubt` (feed stop >100 m from shape) | Evaluation synthetic controls only (`test/evaluation.test.mjs`); no current-map pin/plant for a moved stop. Historical: planted `stray-stop` 0/5 pipeline, 5/5 targeted (sampling gap); finds 42-15th-stops, 42-ninemile-stops missed both | **partial** — detector proven synthetically/historically-targeted; current whole-feature proof thin |
| F07 | **Duplicate / extra mark:** a station drawn twice, an extra mark with no station behind it | Historical drawn `duplicate` (`qa/drawn/marks.mjs`); current: `qa/evaluation/checks.mjs` exact-geometry duplicates (distinct platforms allowed); `steady-presence` does not flag extras | Historical planted `extra-mark` **0/5 both ways**; find 42-ninemile-marks missed both. Current: synthetic control in `test/evaluation.test.mjs` only; no screen pin/plant | **partial (historical-blind, current-unproven)** |
| F08 | **Line runs past its end / stops short:** rail carried past the terminus mark, under a roof it shouldn't pass, or ending short of its station | `qa/screen/detect/lines.mjs` `end-detached` (>8 px bare ground to end badge); truth `truth-order` ends; evaluation ends audit | Screen pins p03-N/G/C (3, open) — but kind is **note-capped at 33% real** (`config.mjs:98`: starts being "by design" at some drawings). Historical: planted `overshoot` 2/2; find 42-union-rail-past caught. Plant `line-shortened` exists | **partial** — kind capped to note; "short" proven by pin+plant, "past" proven historically only |
| F09 | **False connection / false transfer:** two lines drawn touching/crossing so they read as one through-line or a transfer that isn't; phantom continuation past a hub | `qa/screen/detect/transfer-false.mjs` `transfer-false`; `relation-crossing.mjs` `relation-crossing`; `qa/cross-zoom/meetings.mjs` (endpoints only, cannot infer transfer) | Relations triaged note (`transfer-false` ~2/12 real; `relation-crossing` clustered at Union, no honest rate). No pin/plant. Historical B5 (W-A/C-G/E-N reads) has no scored find | **unproven** |
| F10 | **Branch/terminus claim wrong:** coarse drawing shows a branch, loop or end the finer drawing/feed contradicts (cross-scale contradiction) | `qa/screen/detect/shape-kept.mjs` `shape-kept` (frequent street vanishes where it should stay), `shape-loop.mjs` `shape-loop`; `steady-presence` gap/dropped across drawings; `qa/cross-zoom/corridors.mjs` candidates | `shape-kept` severity note in config; `shape-loop` 0/12 real (capped). No pin/plant. Cross-zoom README: candidate counts are **not** confirmed fault counts | **unproven** |
| F11 | **Station drawn unserved/served wrong:** gray "no trains" ring on a served station or full mark on a suspended one | Build derives from GTFS (`scripts/lib/*` station service); `qa/screen/truth.mjs` compares feed-served vs map-served stations (`truth-station`); unit tests `test/stations.test.mjs` | d04 control covers the positioning-line case only. No pin for served↔unserved flip. Historical: no scored equivalent | **unproven** |

### 2.2 Unreadable / illegible (Principle 2, and 3 for line weight)

| ID | Class | Current check | Recall evidence | Verdict |
|---|---|---|---|---|
| F12 | **Name struck through / covered by a line:** bus lines painted over station-name letters (the #114 opening-view fault) | `qa/screen/measure.mjs` pixel `covered` → `detect/label-covered.mjs` `label-covered` (struck ≥0.05, lost ≥0.20+letters; LB-02) | Pins p01-8.9, p01-9.7-ne/w/s (4, open) + plant `line-across-name`. Kind **not** capped (owner screenshots override model rate) — the one browser kind trusted as fault on sight. No committed green plants score proves it fires today | **partial** — best-pinned browser class; still sampled views only |
| F13 | **Name too faint:** glyph contrast <3:1 against its surround | `detect/label-faint.mjs` `label-faint` (LB-11; ≥25% of landed pixels <3:1) | Plant `name-faint` exists. Kind **note-capped 50% real**. No pin | **unproven** |
| F14 | **Rail colour too weak / badge illegible:** official pale fills under 3:1 | `detect/colour-ground.mjs` via steady family (`colour-ground`, WCAG 1.4.11 3:1; rail fault, bus note by decision) | 276 baseline faults (badge-A/C/G/R etc.) — wait: d06 pin expects these **absent** as faults because casing models the decision; baseline counts them as faults pending triage. Plants: none for ground contrast. Historical sweep `contrast` (severity 5) unscored here | **partial** — checker fires loudly (276); whether each is a rider fault is untriaged (precision unproven) |
| F15 | **Two lines indistinguishable by colour:** side-by-side or meeting lines too close in normal vision or CVD sim, either theme | `detect/colour-close.mjs` `colour-close` (CIEDE2000; normal/protan/deutan/tritan) | Pins p08-NE, p08-GC (2, open); data pin d07 (E~N must-find fault); plant d09 (B~T one colour must-find). Baseline: 34 faults. **Strongest colour proof in the suite** | **covered** (within whole-network data scope; bus-bus pairs share ink by design and are excluded) |
| F16 | **Line/marks too thin or gaps too thin to separate on a phone:** sub-millimetre ink, sliver bundle gaps | `qa/screen/phone/minsize.mjs` `ink-thin`/`gap-thin` (Ledermann 2022: 0.2 mm line, 0.15 mm gap; all notes) | No pin/plant. Notes by construction ("no source calls any a hard minimum"). Historical `uneven-gap`/`sliver` finds: lincoln-gap caught on e2bae25 only | **unproven** |
| F17 | **Control text unreadable:** chrome text <4.5:1 over the map, or controls covering the network | `detect/chrome.mjs` `chrome-faint` (UI-03), `chrome-covers` (UI-04); `detect/controls.mjs` | Plants `control-dimmed`, `control-huge` exist. Both kinds **note-capped** (chrome-faint 1/5 confirmable; chrome-covers 0/8). No pin | **unproven** |
| F18 | **Basemap louder than the network:** streets/parks/water competing; hierarchy inverted (bus ≥ rail) | No pixel-level hierarchy detector. Indirect: `crew`-style checks don't exist; `clutter.mjs` measures entropy, not hierarchy. Historical: nothing scored | No pin/plant. Pin p09-grid ("downtown bus grid reads as streets") is `judgment` — **no detector** | **none** |
| F19 | **Hierarchy wrong for frequency:** quiet street drawn as strong as frequent; part-time dashed pattern misread; rush-hour-only claimed where feed says otherwise | Build-side only (tier maths in `scripts/lib/gtfs.mjs`/`stretches.mjs`, unit-tested). Screen-side: `steady-style` checks *consistency* (same line same style across drawings/themes), not *truth* (style matches feed headway) | No pin/plant at rider level. See F03 — same root gap | **none (rider-level)** |

### 2.3 Ambiguous labels and association (Principle 4)

| ID | Class | Current check | Recall evidence | Verdict |
|---|---|---|---|---|
| F20 | **Station name nearer another station than its own / floating far** (Yale pin; Denver Airport pin) | `detect/label-far.mjs` `label-far` (LB-03; nearer-other fault, far >16 px note) | Pins p02, p11-yale (2, open) + plant `name-far`. Kind **note-capped 17% real** | **partial** — pinned + planted, precision poor |
| F21 | **Served station unnamed on screen / uneven naming** (neighbours named, this one blank) | `detect/name-missing.mjs` `name-missing`; `detect/names-uneven.mjs` `names-uneven` (LB-09) | Pin p07 (1, open) + plants `name-removed`, `higher-rank-removed`. `names-uneven` **note-capped 0/12**; `name-missing` 2/3 (too few to rate, uncapped) | **partial** |
| F22 | **Rail letter missing / on wrong line / hidden in bundle** | Screen pixel pass measures letter discs (`mark-covered` covers discs); data `steady-presence` classes `number`. Historical: `letters()` in `qa/lib/detect.mjs` (`letter-missing` sev 3) + Classic `letters.spec.mjs` seeded views | No current pin named for a missing/wrong letter. Historical Classic letters specs have seeded-detector controls but score the Classic renderer, not current sheets | **partial (historical) / unproven (current)** |
| F23 | **Bus number rotated, sparse, or tied to the wrong street** | `detect/lines.mjs` `number-rotated` (LB-04, >30°), `number-sparse` | Pin p14-rotated (1, open, downtown grid). **No plant for either kind.** Both **note-capped** (17% / 0%). Historical `name-on-pick` etc. unscored | **partial** — one pin, no plant, capped |
| F24 | **A label the reader cannot tie to anything (judgment class):** line styles unexplained (solid/dashed/pink dashed), Live state unreadable, downtown grid reading as streets | **No rule detector.** Weekly model critique (`qa/screen/look/weekly.mjs`, Muse Ember, double-call agreement) is the only automated look; human Fix/Leave via review page | Pins p09-styles, p09-grid, p12-live-switch, p13-zoom-buttons are `judgment` — `score.mjs` returns "not this stage". The model step runs weekly only, on 5 standard views; rules-only nightly/`check:screen` never sees them | **none (rules)** — model-only, sampled, weekly |

### 2.4 Crowding, calm and designed look (Principles 5–6)

| ID | Class | Current check | Recall evidence | Verdict |
|---|---|---|---|---|
| F25 | **Crowded/cluttered view:** too much ink competing; clutter jump at a drawing handoff | `qa/screen/phone/clutter.mjs` `clutter`/`clutter-jump` (subband entropy; all notes) | No pin/plant. "Clutter" has no pass/fail threshold agreed with a rider task | **unproven** |
| F26 | **Broken/jagged/wobbly linework:** zig-zag, kink, circuit-board jog, hairline gaps at phone size | `detect/lines.mjs` `line-wobble`, `line-gap`; data `shape-rail`, `shape-jump`, `shape-direction` | Pin p04 (1, open) + plants `line-kinked`, `line-piece-removed`. Both browser kinds **note-capped** (wobble n=3; gap 0/4). Data shape kinds: `shape-join/rail/jump` note-capped after triage; `shape-off` fault after repair (6/7 judged real) | **partial** |
| F27 | **Bundle/pack faults:** order flips, uneven gaps/slivers, a line hidden in a pack, marks reading as breaks | `detect/bundle.mjs` `bundle-flip`/`bundle-join`; `relation-crossing`; `spacing-off` | All relations kinds **note-capped** (triage <70% or unratable). No pin/plant. Historical pack faults (`drift`, `steep-ease`, `uneven-gap`, `sliver`, `swap`) caught on e2bae25 finds but the same kinds missed on 0fe749b — and they score Classic, not current | **unproven (current)** |
| F28 | **Hub/mark scale faults:** mark much larger than neighbours, marks not parallel, askew ticks, ends uneven | Historical `qa/drawn/ends.mjs` (`marks-not-parallel`, `mark-askew`, `mark-short`, `ends-uneven`, `marks-nested/overlap`). Current: `mark-covered`/`mark-off-line` only (ink/on-line, not shape/parallel) | Historical finds caught on e2bae25 (103-union-marks-parallel, airport-skew) — Classic only. No current pin/plant for parallel/askew/scale | **none (current)** for shape-of-mark; historical only |
| F29 | **Terminal/hall drawing faults:** outline crossing itself, name on terminal, line past roof, bus over hall | Historical `qa/drawn/shapes.mjs` self-crossing etc. Current: `shape-loop` (closed shapes) is the nearest, capped 0/12 | Historical planted `terminal-shape` **0/1 both**; find 42-ninemile-terminal missed. Current: no pin/plant | **unproven** |

### 2.5 Zoom, pan, interaction and loading (Principle 2 "pleasure to use")

| ID | Class | Current check | Recall evidence | Verdict |
|---|---|---|---|---|
| F30 | **Label/geometry instability across zoom or pan:** name flips side, flickers shown→gone→shown, drawing handoff flash/jump, arrival differs link-vs-move | `qa/screen/phone/flicker.mjs` `flicker`; `qa/screen/arrival.mjs` `arrival-differs`; `qa/labels.mjs` pan pixel-diff; `qa/checks/zoom-handoff.spec.mjs` (@deep, manual cold-cache pinch); steady `shape-jump`/`steady-presence` across drawings | `arrival-differs` **note-capped 42%**. Historical finds `label-pan`, `poster-mismatch`, `drawing-gap` (304) all **unscored** in recall baseline. No current pin/plant for flicker/arrival | **partial** — detectors exist; recall unscored on current map |
| F31 | **Slow / janky in use:** long tasks, frame gaps, expensive Live refresh, slow first load | `qa/perf/interaction.mjs` (#471, Mac + 4× CPU, budgets = DESIGN.md "Smooth in use"); `qa/perf/load.mjs` measurements (not checks); `test/load-speed.test.mjs` unit floor; `qa/checks/startup*.spec.mjs` error paths | **No recall concept applies** (budgets, not detectors). Runs only as a Mac job; nothing in CI gates it. Physical-phone behaviour explicitly unproven (`docs/evaluation.md`: emulation ≠ device) | **partial** — real check, manual-only, unproven on hardware |
| F32 | **Controls cover the map / bad framing:** names under search/attribution, opening view doesn't fit network, picked route unframed, tap targets too small, thumb reach | `detect/label-under-control.mjs`, `label-cut.mjs`, `chrome-covers`; `qa/screen/phone/targets.mjs` `target-small` (WCAG 2.5.8, fault <24 px), `select.mjs` `select-fit`, `controls.mjs` `thumb-reach`; `qa/wholecheck.mjs` framing; `qa/checks/steps.spec.mjs` | Pins: `label-under-control` ×5, `label-cut` ×2 (open) + plants `control-over-name`, `name-cut`, `control-huge`. `label-under-control` is the **one kind meeting the 70% fault rule** (75%, 9/12). `target-small` faults are real faults by WCAG. `select-fit`/judgment zoom-pill (p13) unproven | **partial→covered** for under-control/cut/target-small; framing-fit unproven |

### 2.6 Live, panels, search and accessibility (Principles 1–2 in motion)

| ID | Class | Current check | Recall evidence | Verdict |
|---|---|---|---|---|
| F33 | **Live vehicle wrong:** off-route undimmed, wrong heading/arrow, missing arrow, wrong route number/letter, stale position shown as fresh, position glide (must jump) | Screen browser suite runs **Live off** (`capture.mjs:27`). Coverage is unit tests (`test/live-*.test.mjs` ×10, `test/go*.test.mjs` ×3: aliases, freshness boundaries, jump-not-glide, heading rules #524) + `qa/live-predictions.mjs` (cards) + `qa/go-heading.mjs` gate + `qa/perf/interaction.mjs` (recorded feed) | Find `524-live-next-stop-arrows` (`hook`) unscored in recall; “present” on its build. **No pixel-level rider check that a live vehicle sits at its reported position/heading on the rendered map** — the screen suite by construction never turns Live on | **partial (unit) / none (rendered pixels)** |
| F34 | **Live alerts wrong/missing/dominating:** closure/alert badge on wrong line, alert text wrong, mark covering names, "alerts aren't loading" suppressed or spurious | Unit tests `test/live-alerts.test.mjs`, `test/live-map-alerts.test.mjs`, `test/live-badges.test.mjs`; `qa/live-predictions.mjs` stale/failing paths. Screen suite Live-off → blind | No pin/plant. DESIGN.md rule "marks go under names" and "nothing dominates" (Chris 12-13) have **no pixel check** | **none (rendered)** |
| F35 | **Panel/departures wrong:** next departures wrong route/direction/minute, scheduled shown as live, skipped call shown, panel off-screen or covering its subject | `qa/departures.mjs` (data recount + page rows vs tables); `qa/panel-route.mjs` (directory completeness + words vs directory); `qa/live-predictions.mjs` (live-vs-scheduled rendering) | Strongest panel proof in the repo (independent recount from raw GTFS). Still build-internal for *which departures the feed intends* — a feed-semantics error upstream of both readings survives | **covered (data) / partial (feed semantics)** |
| F36 | **Search/pick wrong:** result not found, wrong card opened, picked route unframed/unlabelled, name-on-pick knocking out the label | `qa/search.mjs` (every entity findable); `qa/pickcheck.mjs` + `pickcheck-browser.mjs` (every route every sheet: gaps/stubs/crossings/steps/names/strays + framing); `qa/screen/phone/select.mjs` `select-fit` | Historical pick finds (×10 kinds) **all unscored** in recall; current pickcheck has no scored recall baseline either — it enumerates, it doesn't prove it catches | **partial** — enumerative checks, no recall scores |
| F37 | **Accessibility failure:** unnamed control, unfocusable, bad focus order, live region silent, contrast of UI text, keyboard trap | `qa/a11y.mjs` (axe + a11y tree + announcements, both themes); `detect/controls.mjs` `control-unnamed`; `chrome-faint` (4.5:1). Unit: `test/screen-*.test.mjs` | axe catches its known classes; **VoiceOver speech, magnification reflow, reduced-motion behaviour and physical touch are explicitly unproven** (`docs/evaluation.md`, `docs/verification.md`). No pin/plant for SR announcement *content* | **partial** |
| F38 | **Basemap identity errors:** place name reading as a station, highway shield reading as a bus number, interchange/shield on a bus line, neighbourhood duplicate of a station name | Pixel suite classifies basemap labels as notes (`config.basemapClasses`); `label-faint` per-class findings. No dedicated detector for shield-as-route-number or place-as-station | No pin/plant. Historical `over-line` find (42-union-name) missed both ways | **unproven** |
| F39 | **Failure silence:** tiles fail/slow, drawing absent during pinch, JS error — rider sees blank/wrong map with no warning | `qa/checks/faults.spec.mjs` (injected error/tile/gap → collector, @deep); `public/js/sheets/faults.js` self-report (kinds: transit-gap, tile-failed/slow, js-error, stall); `qa/checks/startup.spec.mjs` recovery messages; nightly health | Injected-fault specs prove the *collector*, not rider-visible recovery. Find `304-boulder-drawing-flash` unscored. Tile-slow threshold (3 s) and stall (5 s) unproven against rider perception | **partial** |

### 2.7 Cross-cutting: what "covered" still doesn't mean

- **Whole-network vs sampled.** Data families (`truth/colour/shape/relations/steady`)
  and evaluation audits are whole-feature. Every browser pixel check —
  including the screen suite grid — is sampled (budget-capped views at band
  bottom/mid/top, seeded places). A fault outside the sample is invisible to
  the run, exactly as historical `stray-stop` 0/5-pipeline/5/5-targeted proved.
- **Precision is mostly unproven.** Walked samples of 12 per kind put most
  browser kinds under 70% real; data kinds `shape-join/rail/jump`,
  `transfer-false`, `shape-loop`, relations-cluster kinds are capped to notes
  for the same reason. `colour-ground`'s 276 baseline faults are untriaged
  (d06 control says the casing decision models them away — the count and the
  pin disagree until triaged).
- **"Not this stage" is a real category.** Four judgment pins, `flicker`,
  phone kinds and all Live rendering sit outside the rules-only nightly run.
  The weekly model step is sampled (5 standard views) and model-judged;
  `docs/evaluation.md` is explicit that preference scores do not establish
  rider task success and that no applicable unmeasured gate permits an
  overall pass.
- **CI gates are narrow.** `test.yml` (unit + recall ratchet), `screen-data.yml`
  (crash/pin only), `checks-nightly.yml` (health only). Branch-preview map
  checks are disabled by Chris's choice (2026-11-13). A red screen finding
  never blocks a merge today.

## 3. Summary matrix (counts)

| Verdict | Classes | IDs |
|---|---|---|
| covered | 3 | F15, F35-data, F32-part |
| partial | 16 | F01, F04, F06, F07, F08, F12, F14, F20, F21, F22, F23, F26, F30, F31, F33-unit, F36, F37, F39 |
| unproven | 11 | F02, F05, F09, F10, F11, F13, F16, F17, F25, F27, F29, F38 |
| none (rider-level) | 5 | F03/F19, F18, F24-rules, F33-pixels, F34-rendered |

(An ID can appear in two rows where data vs rendered coverage differ; the
table in §2 is authoritative.)

## 4. Ranked gaps (rider consequence = Principle order)

Ranking rule (`docs/evaluation.md`): false rider information (P1) >
unreadability/access (P2) > frequency hierarchy (P3) > association (P4) >
instability/crowding (P5) > polish (P6). Within a tier, a whole-network
blind spot outranks a sampled one, and a class with *no* check outranks a
check with weak recall.

### Gap 1 — Drawn frequency/weight is never checked against the feed (F03/F19) · P1+P3
The map's main job ("how often") is computed build-side and unit-tested as
maths, but no current check reads the shipped drawing's tiers/weights and
compares them to an independent read of GTFS headways. A build regression
(or a stretch-merge error) that draws an hourly street as frequent — or
erases a frequent corridor to rail-weight — passes every rider-level check:
`truth.mjs` compares lines/stations/order/ends, never tiers; `steady-style`
checks a line keeps *its own* style across drawings, not that the style is
*true*; `panel-route.mjs` compares panel words to the same build's directory.
Historical precedent: DESIGN.md records Flatiron Flyer drawn every-15 to
Aurora and six more routes with the same error — exactly this class, caught
by a person. **No pin, no plant, no recall score exists for it.**
Ready-to-file text: Issue A (§5).

### Gap 2 — Live/Go rendering is never pixel-checked (F33/F34) · P1+P2
The screen suite captures **Live off by construction** (`qa/screen/capture.mjs:27`),
so vehicle position/heading truth, alert placement, closed-stop Xs and Go
markers — the entire "right now" map a rider on the move acts on — have unit
tests for the *logic* but no rendered-pixel proof that what the rider sees is
at the reported place, points the reported way, and never dominates names
(Chris 12-13: nothing overpowers the view). The unscored find
`524-live-next-stop-arrows` (arrows missing in LIVE downtown) is the standing
example of a class with logic coverage and no screen recall. `qa/go-heading.mjs`
gates headings on captured features; it does not prove pixels.
Ready-to-file text: Issue B (§5).

### Gap 3 — Whole-network wrong-fact checks have almost no recall proof (F02, F04, F05, F11) · P1
`truth.mjs` is the suite's only independent-feed whole-network checker, and
its entire committed recall proof is: one must-stay-absent control (line D
positioning trains, `pins-data` d04), one colour plant reuse, and zero
baseline faults on the day recorded. There is no must-find pin for a dropped
station, a wrong end, a reordered line, a route drawn without trips, a
served↔unserved flip, or a build one runboard stale — and no plant that
breaks shipped data and demands `truth-*` fire. The evaluator (`qa/evaluation`)
audit that *does* run whole-feature checks `STOP_REACH_PX=12` against
pre-drawing data, which `docs/evaluation.md` itself flags as non-independent.
A detector with no scored fault is indistinguishable from a detector that
never fires. Ready-to-file text: Issue C (§5).

### Gap 4 — 32 of 58 historical finds are recorded but unscored; the ratchet watches only 34 (cross-cutting) · P1–P5
`finds.json` grew to 58 finds (cross-zoom, pick, live-arrow, marker-size,
drawing-flash, lost-tap…) but `baseline.json` still scores 34 fixture:find
pairs — and 16 of those are frozen misses. The unscored set is precisely the
newest fault territory (cross-zoom corridors, selected-route honesty,
pinch-flash, tap loss, live arrows): the classes current work keeps
rediscovering. `check:recall` cannot fail on them, `qa/cross-zoom/` produces
candidates with no confirmed-fault baseline, and the screen pins cover a
different (newer) fault set — so three partial ledgers each miss what the
others hold. Rider consequence: every unscored class ships with the same
assurance as a class with no check at all.
Ready-to-file text: Issue D (§5).

### Gap 5 — Judgment/meaning class has no rule detector; model step is sampled and weekly (F24, F18) · P2+P4
Four owner-found faults — unexplained line styles (`p09-styles`), downtown
grid reading as streets (`p09-grid`), Live on/off unreadable
(`p12-live-switch`), zoom pill eating thumb space (`p13-zoom-buttons`) —
plus hierarchy inversion (F18: basemap/bus louder than rail) have no
deterministic check. `score.mjs` classifies them "not this stage"; the
nightly rules-only run and `check:screen` can never raise them; the weekly
model critique samples 5 views and a model-vs-model agreement rule decides.
These are not polish: an unexplained dashed/pink style is a Principle-3
frequency claim the rider cannot decode, and an unreadable Live state is a
Principle-2 failure. Docs are honest about this (`docs/evaluation.md`
Calibration) but honesty is not coverage.
Ready-to-file text: Issue E (§5).

### Gap 6 — Precision unproven for most browser kinds; 276 colour-ground faults untriaged (F14, F13, F17, F26, F27) · P2
A detector that cries wolf trains everyone to ignore it. 14 browser kinds are
note-capped below the 70% rule; `colour-ground` carries 276 baseline faults
that pin d06 simultaneously declares must-not-be-faults (casing decision) —
until triaged, nobody can say whether the map has 276 contrast faults or the
checker models the wrong ground. The same applies, smaller, to relations
(`transfer-false` ~2/12, `shape-loop` 0/12) and chrome kinds (0/8). False
alarms at this rate also mask true positives in the nightly findings list.
No dedicated issue text below (ranked 6th); the fix is per-kind triage
sampling recorded in each family's config, already the stated process —
it needs finishing, not inventing.

### Gap 7 — Sampling blind spots: browser pixel checks never cover the whole district (F12, F20–F23, F30, F32) · P2/P4
Screen grid is budget/seed-sampled; pins prove the detector at the pin's
camera, not across the district. Historical proof of the failure mode:
`stray-stop` plants 5/5 targeted, 0/5 pipeline. Current equivalents (a name
struck through in an unsampled suburb, a letter lost in a bundle nobody
framed) have no whole-network pixel proof and cannot inherit one from the
data families, which measure geometry, not pixels. Mitigation exists
(pre-check `plan.mjs` proposes views; weekly seed rotates) but rotation≠coverage.
Not in top 5 only because Gaps 1–5 can mislead every rider; this one misleads
riders in unsampled places.

### Gap 8 — Cross-zoom contradiction candidates are unconfirmed by design (F10) · P1/P3
`qa/cross-zoom/corridors.mjs` + `qa/screen` `shape-kept`/`steady-presence`
can disagree by construction (coarse drawing vs finer drawing vs GTFS: any
two can be wrong). The cross-zoom README is explicit: counts are candidates,
not faults; geometric intersection ≠ transfer. Riders, meanwhile, *do* read
the coarse view as a claim ("this street has a bus"). Until a candidate
confirmer exists (rider-claim labelling per corridor + triaged controls),
this P1 class has detection without judgement.

### Gap 9 — Bundle/mark-shape detectors exist only in the Historical model (F27, F28, F29) · P4–P6
Order flips, hidden-line-in-pack, askew/non-parallel marks, uneven ends and
self-crossing terminals were Classic drawn-model kinds. On the current map
the nearest equivalents are note-capped relations kinds and `shape-loop`.
`bundle-flip/join`, `mark-askew` shape and `terminal-shape` self-crossing
have no current pin or plant; historical `terminal-shape` plants scored
0/1 and `extra-mark` 0/5 even there. Consequence is association/polish
(P4–P6), hence below the P1–P2 gaps, but a flipped pair in a shared bundle
*is* a wrong-line fact to a rider tracing colours.

### Gap 10 — No recall proof for stability/interaction classes (F30, F31, F39) · P2
Flicker, arrival-differs, pan-flip, drawing-flash, lost taps and rich
failure-silence are each checked by *something* (labels pan-diff, handoff
spec @deep, faults collector specs, interaction budgets) and scored by
*nothing* on the current map: the three historical finds for this territory
are unscored, `arrival-differs` is capped at 42%, and `interaction.mjs`
budgets run only as manual Mac jobs with software-GL/GPU caveats documented.
A hitch the rider feels is a P2 fault with currently anecdotal evidence.

## 5. Top-5 gaps as ready-to-file issues

Wording follows the repo's issue conventions (evidence, Done when,
`Estimate: N min of agent time`). Milestones: Gaps 1–3 belong with the
"Prove it works" milestone that holds #314; file under that name rather
than inventing one. **These texts are for a person to file** — this job does
not post to GitHub.

### Issue A (Gap 1) — Drawn frequency is never verified against the feed

**Title:** Verify drawn line weight/tier against GTFS headways (rider-level frequency truth check)

**Evidence.** `qa/screen/truth.mjs` compares feed lines, stations, order and
ends to the shipped data but never compares a drawn line's tier/weight to the
feed's headway; `qa/screen/detect/steady-style.mjs` checks style *consistency*
across drawings/themes, not truth; `qa/panel-route.mjs` compares panel words
to the same build's directory. The build-side tier maths is unit-tested
(`test/tiers.test.mjs`, `test/stretches.test.mjs`) as calculator fixtures, not
as shipped-drawing truth. DESIGN.md records the live precedent: Flatiron
Flyer drawn every-15 to Aurora (and 83, 225, 228, AB, AT, NB likewise) —
caught by a person, not a check. No pin in `qa/screen/pins-data.json` and no
plant in `qa/screen/lib/data-families.mjs` covers a wrong tier. Catalogue:
`qa/314-coverage/REPORT.md` F03/F19, Gap 1. Principles 1 and 3.

**Done when.**
- A check (new family or `truth-bus` extension) reads shipped sheets'
  tiers/weights and an *independent* read of GTFS headways for the same
  window (9–3 weekday for the full map), whole-network, and reports every
  stretch whose drawn tier disagrees by ≥1 tier, with route, stretch extent
  and both headways in the finding.
- Recall proof committed: at least one must-find data pin (a real stretch
  with a known disagreement, or a planted tier flip in shipped data found
  in the planted run and absent clean, in the style of pins-data d08/d09)
  plus one must-stay-absent control (a bunched-route stretch correctly
  tiered by the average-gap rule).
- Baseline updated in the same commit if the check finds real disagreements
  on current data (each listed with rider consequence, not buried as a count).
- `npm run check:screen:data` scores it; a deliberate tier flip in a scratch
  copy makes the pin fail (detector demonstrated, not asserted).

Estimate: 240 min of agent time

### Issue B (Gap 2) — Live/Go rendering has no pixel check

**Title:** Pixel-verify Live and Go vehicle/alert rendering (screen suite runs Live-off)

**Evidence.** `qa/screen/capture.mjs:27` captures with Live off; every
`qa/screen/detect/*` kind therefore sees the Network map only. Live/Go
correctness rests on unit tests (`test/live-*.test.mjs`,
`test/go*.test.mjs` — logic, aliases, freshness, jump-not-glide) plus
`qa/live-predictions.mjs` (cards) and `qa/go-heading.mjs` (feature gate).
No check proves on pixels that a vehicle sits at its reported position with
its reported heading, that alert badges/closures land on the right line
without covering names (Designer rule + Chris 12-13 "nothing overpowers the
view"), or that off-route trains dim and Go markers never sit on each other.
Standing find `524-live-next-stop-arrows` in `qa/recall/finds.json` (still
present on its build, unscored) is a rendered Live fault no suite scored.
Catalogue: `qa/314-coverage/REPORT.md` F33/F34, Gap 2. Principles 1 and 2.

**Done when.**
- A Live-on browser set (fake/recorded feed, injected — labelled as such;
  plus one real-feed smoke) captures Network/Live/Go at ≥3 zooms × 2 themes
  and asserts by pixels: each drawn vehicle ink centroid within tolerance of
  its feed position projected to screen, heading pointer within tolerance of
  feed bearing, alert marks within tolerance of their lines/stations.
- "Nothing dominates" assertable: no alert/vehicle/closure ink covers a
  station/place name glyph box beyond the `label-covered` lost threshold in
  Live/Go views (reuse `measure.mjs` machinery with Live on).
- Planted-fault proof: one displaced vehicle and one misplaced alert in the
  fake feed are caught; clean recorded feed raises nothing.
- The 524 arrow case (or its current equivalent on today's build) is pinned
  as a screen pin with camera/theme and shown found-or-fixed.

Estimate: 300 min of agent time

### Issue C (Gap 3) — Truth family has no must-find recall proof

**Title:** Give the truth family must-find pins and plants (dropped station, wrong end, stale feed)

**Evidence.** `qa/screen/pins-data.json` proves `truth` only by d04, a
must-stay-*absent* control (line D positioning trains correctly suppressed).
No pin demands `truth-station`, `truth-order`, `truth-line` (extra/missing),
`truth-bus` or `truth-feed` fire on a real or planted fault; the two data
plants (`lib/data-families.mjs` `plantRun`) cover `steady-presence` and
`colour-close` only. `baseline-data.json` (2026-12-12) holds **zero** truth
faults — consistent with a correct map *or* a blind checker. The
whole-feature alternative, `qa/evaluation/checks.mjs`, audits against
pre-drawing pipeline data (`docs/evaluation.md`: "not independent GTFS
truth"), so it cannot substitute. Catalogue: F02/F04/F05/F11, Gap 3. Principle 1.

**Done when.**
- Each `truth-*` kind has ≥1 committed proof: a must-find pin on today's data
  *or* a `plantRun`-style plant (fault injected into a copy of shipped data,
  found planted, absent clean) — dropped station, extra station, wrong
  order, wrong end, phantom line/route, served↔unserved flip, stale-feed build.
- A deliberately corrupted scratch build (one station deleted) fails the
  pin score; the clean build passes it (shown in the PR/run output).
- Non-firing kinds on current data are listed in the data pin note with the
  reason (correct-map evidence vs unexercised), so silence is interpretable.

Estimate: 180 min of agent time

### Issue D (Gap 4) — A third of recall finds are unscored; three ledgers, no union

**Title:** Score the unscored finds (24 historical finds + cross-zoom candidates need a baseline)

**Evidence.** `qa/recall/finds.json` holds 58 finds; `qa/recall/baseline.json`
scores 34 fixture:find pairs (18 caught, 16 frozen misses). Unscored:
all #117 pick/route-off-shape finds, #150 `label-pan`/`poster-mismatch`,
#118/#126 pick finds, #210 `lost-tap` ×2, #288 `pick-line-missing`, six
`corridor` cross-zoom finds, `304-boulder-drawing-flash`, `535-marker-sizes`,
`524-live-next-stop-arrows`. `check:recall` cannot regress on them.
`qa/cross-zoom/` meanwhile emits candidates its README says are not
confirmed faults, with no triaged baseline; `qa/screen/pins.json` covers a
third, newer set (26 pins, 4 of them `judgment` with no detector). Result:
the fault classes newest work keeps hitting have the weakest regression
protection. Catalogue §1.3, Gap 4. Principles 1–5 ("a detector that reports
nothing at a known fault is broken" — CLAUDE.md).

**Done when.**
- Every find in `finds.json` either has a scored baseline entry or an
  explicit unscored reason recorded on the find (fixture unavailable /
  detector kind not yet built / moot since <commit>), so the scored fraction
  is computable from the file.
- `check:recall` output prints scored/unscored counts with denominators
  (finds caught / scored finds; plants caught / planted per kind) in CI summary.
- Cross-zoom candidate kinds each get: one confirmed control (real fault
  confirmed by finer drawing + GTFS agreement) and one known-good control,
  recorded in `qa/cross-zoom/` validation, before any count is quoted.
- No find is deleted to improve the score; frozen misses stay visible.

Estimate: 200 min of agent time

### Issue E (Gap 5) — Judgment faults (unexplained styles, Live state, hierarchy) have no detector

**Title:** Detector or accepted-sampled-model plan for judgment pins (p09/p12/p13 + hierarchy)

**Evidence.** `qa/screen/pins.json` pins `p09-styles` (bus styles solid/
dashed/pink-dashed unexplained anywhere; Live dot says nothing on/off),
`p09-grid` (downtown bus grid reads as streets), `p12-live-switch` (Live
segment shows no on/off), `p13-zoom-buttons` (zoom pill takes thumb space) —
all kind `judgment`; `qa/screen/score.mjs` returns "not this stage" for
them. Rules-only runs (`check:screen`, nightly) can never raise them; the
weekly model critique (`qa/screen/look/weekly.mjs`) samples 5 standard views
with double-call agreement. Hierarchy inversion (basemap/bus louder than
rail, F18) likewise has no pixel detector — `clutter.mjs` measures entropy,
not rank. Catalogue: F18/F24, Gap 5. Principles 2, 3, 4.

**Done when.**
- For each judgment pin, either (a) a deterministic pixel/data detector with
  a plant + pin (e.g. contrast of Live on/off state glyph; style-legend
  presence in the key; rail-vs-bus ink-area×contrast rank per view), or
  (b) a recorded decision (limitations.md-style note in `qa/screen/notes/`)
  that the class is model/human-only, with sampling (views × frequency ×
  reviewer) and a `not-a-fault`/by-design disposition where Chris so judges.
- Hierarchy check: per sampled view, strongest-ink ordering matches
  DESIGN.md Hierarchy (rail > frequent bus > stations > quiet bus > hairline
  > basemap) in both themes, with boundary examples retained.
- Weekly model path, if kept for any class, states its measured recall/
  false-alarm rate on pins+plants (`look/models.md` process) — unmeasured
  means listed as unmeasured, per `docs/evaluation.md`.

Estimate: 240 min of agent time

## Appendix A — Cross-reference to the older A–K taxonomy

`qa/rules/fault-classes.md` (Classic-era, from first principles) maps onto
this catalogue as: A continuity → F08/F26/F10; B junctions/hubs → F09/F27;
C shared track → F27; D marks → F07/F08/F28; E line letters → F22/F23;
F colour → F14/F15; G hierarchy → F18/F19; H bus streets → F01/F02/F10;
I labels → F12/F13/F20/F21/F23; J framing/interface → F32; K whole-view
review → F24 (the model `look/` step). Classes with **no A–K ancestor**
(new since the continuous map): F03/F19 tier truth, F05 staleness,
F11 served-state, F30 stability across continuous zoom, F31 smooth-in-use,
F33/F34 Live/Go rendering, F35 departures semantics, F37 accessibility
beyond axe, F39 failure silence. The A–K list should be read as historical
scope text, not current coverage (`qa/rules/README.md`).

## Appendix B — Method and limits of this catalogue

- Sources read in full or by targeted grep: Issue #314 (body; 0 comments),
  `qa/recall/README.md`, `docs/evaluation.md`, `docs/verification.md`,
  `qa/rules/fault-classes.md`, `qa/screen/README.md`, `qa/evaluation/README.md`,
  `qa/checks/README.md`, `package.json`, DESIGN.md (principles, modes,
  quality floor, live rules), and every detector/config/pin/baseline file
  named above. Counts (58 finds, 34 scored, 53 plants, 343 baseline faults,
  26+9 pins, 15 browser plants, 152 test files) were computed from the files,
  not copied from prose.
- **Nothing was executed.** No `npm test`, no `check:recall`, no browser.
  Scores quoted are the committed baselines/pins as stored, which may lag
  the code beside them (the very failure mode Gap 4 describes). A "covered"
  verdict here means "a check exists and committed evidence says it fired
  once, on that scope" — not "it fires today". Re-running is the first step
  of each top-5 issue.
- No real server, tailnet or site address is written in this file; check
  entry points are named by command/file only.
- Completeness is aspirational (Issue #314's own caveat). Classes were
  derived from rider tasks in DESIGN.md ("What people can do"), the A–K
  taxonomy, every detector kind in the repo, and every pin/find/plant kind —
  a fault none of those sources imagined is, by construction, missing here.
  The process for adding one is §5 Issue D's scored-finds discipline.
