# #114 detector-generality clause: class A–K coverage statement (2026-12-15)

Scope statement requested by the 2026-12-15 closure assessment on #114
(comment 7746224864): the done-when requires the checks to find every class
“without being pointed at these places” (`qa/rules/fault-classes.md`).
This note maps each class A–K to (a) pointed-pin coverage, (b) unpointed
detectors and what currently proves them, and (c) gaps. It is evidence
accounting only: no threshold loosened, no detector changed.

## Principles applied

`docs/principles.md`: “six priorities in order: accuracy, use, frequency,
label ownership, calm, and looking designed. When two pull against each
other, the higher one wins.” Principle 1: “Nothing a rider acts on is
wrong”; Principle 2: “It is a pleasure to use, and everything can be
read”; Principle 4: “Every label clearly belongs to one thing. A label
that can't be tied to its line or place at a glance is dropped, not
nudged”; Principle 5: “The map is calm, not crowded.”

## What “pointed” and “unpointed” mean here

- **Pointed**: the fault is scored only in the view/place the pin names —
  `qa/screen/pins.json` (27 pins, each with its own camera, targets and
  theme) and `qa/recall/` (Classic finds pinned to ground points with a
  radius; scored “when pointed there” as well as by the default report).
  A pointed catch proves the detector *can* fire at that place; it does
  not prove the detector runs everywhere.
- **Unpointed**: a detector family run over the whole drawn model (all
  five drawings, both themes where applicable) with no place list —
  `qa/screen/data-checks.mjs` families (truth, colour, shape, relations,
  steady, plants) — plus the 2026-12-15 full run (`qa/screen-1215/`:
  every family ok, 2,832 findings, data pins 20 found / 4 clean /
  0 missed). The data *plants* in that run are seeded faults in the
  model itself and the same whole-model families must catch them: that
  is the closest existing evidence to the clause, and it is scored in
  `qa/screen-1215/plants.json` (17 plant kinds).

## Per-class verdicts

Counts from `qa/operate/COVERAGE.md` (evidence fingerprint
`6a65626519731f8e`): 70 registered rules (22 hard, 48 soft); 67 with a
check; **36 proven by a fault pin or plant, 3 quiet-only, 28 with a
check but no recall evidence, 3 with no check** (`key-explains-styles`,
`bus-numbers-tied`, `live-switch-state`).

Recall scope, honestly: `qa/recall/README.md` states the scope is
“historical Classic fixtures only. A green run … does not establish
acceptance of the current sheets.” Of 59 recorded finds, 34
find:fixture pairs are scored and 18 caught at their own places; 32
finds are unscored (15 picked-route Classic, 3 route-off-shape, 5
interaction/motion, 7 cross-zoom, 2 Live); 7 of 12 planted kinds have
any catch; label faults are “not planted yet”. Recall therefore proves
nothing about the current sheets beyond regression on Classic.

| Class | (a) Pointed pins | (b) Unpointed detectors + proof | (c) Gaps | Verdict |
|---|---|---|---|---|
| **A Continuity** (A1–A5) | Recall gap/hook/dangling/step finds (Classic, pointed); screen pin `end-detached` ×3, `line-wobble` ×1 | `shape-*`/`line-gap`/`end-detached` over whole model (1215 shape: 1,701 findings); data plants `rail-gone-from-a-drawing` (d08), `rail-end-hook` and `rail-stray-piece` caught whole-model (stray after the 2026-12-15 fix, below) | Operate taxonomy: 5 rules, 3 proven, 2 unproven; line-gap/wobble note-capped; hook/stray have no current pin | **Proven for break/gap, hook and stray plants**; severity note-capped |
| **B Junctions/hubs** (B1–B5) | Recall union/ninemile finds (Classic, pointed); screen `label-under-control` at hub views | `bundle-join` data plant (d23) caught whole-model; `mark-covered`, `relation-*` families run unpointed | 5 rules, 3 proven, 2 unproven; nothing measures hub-mark-out-of-scale (B4) or knot-in-junction (B3) | **Partially proven** — join/cross proven; B3/B4 no detector |
| **C Shared track** (C1–C4) | Recall `uneven-gap`/`drift` (Lincoln, Alameda — Classic, pointed) | **Strongest unpointed proof**: data plants `bundle-flip`, `bundle-join`, `bundle-gap` (d22–d24) all caught over the whole model; relations family 559 findings | 7 rules, 4 proven, 3 unproven; relations kinds note-capped after triage; Classic pack detectors score Classic only | **Proven for flip/join/gap plants**; note-cap limits severity claims |
| **D Marks** (D1–D5) | Recall `extra-mark`/`end-unmarked`/`skew` (Classic, pointed); screen `mark-covered` family | Truth family: planted dropped/extra station (d10, d11, d19) caught whole-model | 2 rules mapped, both proven — but no current check measures mark size (D4), parallel marks, askew ticks or uneven ends | **Partially proven** — presence/absence proven; size/parallelism (D4/D2) not measured |
| **E Letters/numbers** (E1–E3) | Screen pins at named views; recall has no E pins on current sheets | `number-*` detectors exist in `detect/lines.mjs`; no whole-model plant for a missing/wrong letter | 3 rules, 1 proven, 1 unproven, 1 quiet; `number-sparse` has no pin or plant; both number kinds note-capped | **Not proven unpointed** |
| **F Colour** (F1–F3) | Screen `colour-close` ×2 (pointed views); weekly finding 024ec12d1e54 found by look, not detector | Colour family unpointed (1215: 269 findings); data plant `two-rail-lines-one-colour` (d09) caught | 5 rules, 2 proven, 2 quiet-only, 1 unproven; `colour-ground` carries a large baseline count a control models away — needs triage; no colour-blind/greyscale plant | **Proven for same-colour pair plant**; F2/F3 unproven |
| **G Hierarchy** (G1–G4) | None pointed on current sheets (Boulder items 53–59 were human rechecks, #161) | **None.** No pixel check compares bus strength to rail, or measures the busiest corridor in a bus-only area | 4 rules, **0 proven, 4 unproven** — the weakest class | **Not proven; no unpointed detector exists** |
| **H Bus streets** (H1–H6) | Recall Classic off-street/step/tick finds (pointed); screen `shape-*` sampled views | Shape family unpointed; recall plants (Classic) cover cut/step/tick/off-street for 7/12 kinds | 5 rules, 2 proven, 3 unproven; `shape-loop` note-capped (0 of 12 real); closed-loop (H6) and bundle-width jumps unproven on current data; H5 fragments have no plant | **Partially proven (Classic) / not proven unpointed on sheets** |
| **I Labels** (I1–I5) | Screen pins are the main proof: `label-covered` ×4, `label-under-control` ×5, `label-cut` ×2, `label-far` ×2, `label-jump` ×1, `names-uneven` ×1 — all pointed by construction | Label detectors run in sampled views only; recall states label faults “not planted yet”; stability tier covers label-pan/flicker records, not placement | 11 rules, 11 proven — but pins are sampled views, “not the whole district”; most label kinds note-capped | **Proven pointed; not proven unpointed** |
| **J Framing/interface** (J1–J4) | Screen `label-under-control`/`label-cut` pins at opening views; #115 guard test for J4 specifically | `chrome-covers`/`chrome-faint`/`controls` detectors; opening-view checks at the two phone sizes run in nightly/weekly | 8 rules, 2 proven, 6 unproven; J4 exercised only at grid viewports; named-view framing (J3) has no whole-set detector | **Partially proven at opening sizes; J3/J4 generality not proven** |
| **K Unanticipated** (K1) | Weekly look (`qa/screen/look/`) found 024ec12d1e54 — a human/model judgement at a named view | The look itself is the detector: fixed view set, weekly, sampled | 1 rule, 0 proven, 1 unproven; “cannot see fine detail or establish rider task success” (COVERAGE.md) | **Not proven as a detector**; it is a sampled review, by design |

## Overall verdict on the clause

**Not proven.** The clause (“find every class without being pointed at
these places”) is established only where a whole-model data plant has
been caught: continuity-break (A, plant d08), bundle flip/join/gap
(C, d22–d24), same-colour pair (F, d09), and truth-family presence/
absence (feeds D). Everywhere else the evidence is pointed pins
(screen pins and Classic recall), sampled views (labels, framing,
look), note-capped families (shape/relations), or nothing (G, K, and
the 28 operate rules with a check but no recall evidence). The
2026-12-15 nightly run proves the unpointed families *run* over the
whole model and find 75 baseline faults — it does not prove they catch
a seeded fault of each class, because for G, E, I, J and K no such
plant exists, and for A/B/H the taxonomy itself records unproven arms.

## Experiment that would prove it (per unpointed class)

One seeded fault per class, in the model (not the page), scored by the
address-free whole-model run — the pattern d08/d22–d24 already use —
with a clean control. Cheap where the detector exists; detector-first
where it does not:

1. **A-hook / A-stray**: extend `qa/screen/plant.mjs`/data plants with a
   hook at a route end and a stray 6 m piece (recall plants already
   define both shapes on Classic); run `data-checks` plants family.
2. **B3/B4**: no detector measures knot-in-junction or oversized hub
   mark — build the measure first, then plant an oversized mark.
3. **E**: plant a dropped line letter (remove a route's numbers in one
   drawing) and a letter moved onto the neighbouring bundle line.
4. **F2/F3**: plant a rail colour shifted toward its ground and a
   non-rail feature in a rail hue; add greyscale/colour-blind arm.
5. **G**: build the area×contrast measure (bus vs rail ink per view;
   busiest-corridor strength in a bus-only view), then plant a corridor
   drawn at street weight. This is the largest gap and the one #114's
   Boulder block (53–59) sits in.
6. **H5/H6**: plant a floating fragment (filter a route's middle) and a
   closed loop where no street closes; lift `shape-loop` from
   note-cap only if the plant is caught and controls stay clean.
7. **I**: plant requires placement replay (recall README, #47) — when
   label placement is replayable, plant a name forced onto a line and
   a place name dropped in a whole-model run, at both opening sizes.
8. **J3/J4**: plant = a named view framed off-subject / an opening zoom
   on a drawing threshold at a third phone size; detector is the
   framing audit over *all* named views, not the opening only.
9. **K**: cannot be planted by construction — the honest proof is to
   keep the weekly look and record, per new fault kind it finds, the
   class it became and the detector built for it (fault-classes.md
   already requires this). K stays “sampled review”, stated as such.

Each plant needs a clean control and must be caught by the
address-free run, not by a pointed pin. Until rows 1–9 are scored,
closing #114 should cite this statement, not claim generality.

No Claude/Codex used. No threshold loosened.

## Per-class plant experiments (2026-12-15, mac-jobs 1430 + 1432)

One seeded fault per class that lacked unpointed proof, added to the existing
data plant run (`plantRun` in `qa/screen/lib/data-families.mjs`, the same
harness as d08/d22–d24), each scored planted-vs-clean on the same whole-model
run with no pointed pin. No new detector was built; no threshold loosened.
Runs: job 1430 (plants ok, 183 s; 18 data pins found / 0 missed) and job 1432
(plants ok, 184 s) after fixing the F2 victim selection. Principles applied,
again: "Nothing a rider acts on is wrong" (1) — a letter or name that vanishes
at one zoom is a rider-facing wrong; "Every label clearly belongs to one
thing" (4).

| Plant (class) | Detector (whole-model, unpointed) | Planted | Clean | Verdict |
|---|---|---:|---:|---|
| `letter-gone-from-a-drawing` (E) | `steady-presence` (number class) | 1 | 0 | **Caught** — E proven unpointed for a dropped letter |
| `station-name-gone-from-a-drawing` (I) | `steady-presence` (name class, lettering plan) | 1 | 0 | **Caught at data level** — a name unstopped on one drawing; page placement (collision, cut, cover) still only pointed/screen-sampled |
| `rail-colour-set-to-ground` (F2) | `colour-ground` | 1 | 0 | **Caught** — F2 proven unpointed for a rail line at its ground's colour (victim chosen among rails the clean run passes; first try 1/1 was the victim already flagged clean) |
| `rail-end-hook` (A) | `shape-rail` | 3 | 0 | **Caught** as note-capped findings — detector fires unpointed; severity claim still capped |
| `rail-stray-piece` (A) | `shape-rail` | 0 → **1** | 0 | **Caught after the fix below** (was missed twice: 4-point piece, then a 10-point piece ~1 km off-track). Run on the fixed code: planted 1 / clean 0, `strayPiece: true`, 14 px of piece up to 118.9 px from any real rail (job 1464) |
| `bus-middle-removed` (H5) | `shape-kept` | 14 | 14 | **Inconclusive as scored**: `shape-kept` already fires 14× on the clean drawing and the plant changed the count not at all; neither caught nor clean control |
| `bus-closed-loop` (H6) | `shape-loop` | — | — | **Not scored**: no drawing was clean of `shape-loop` findings, so no honest control existed (the kind is retired as a fault and runs as a note) |
| G hierarchy | — | — | — | **No detector exists** (0/4 proven stands). Planting a too-strong corridor is possible in the data, but nothing measures it; detector-build is a separate decision |
| B3 knot-in-junction, B4 oversized hub mark | — | — | — | **No detector exists**; not planted, same reason |
| J3/J4 framing generality | — | — | — | Not planted here: framing needs named-view/page context, not a data mutation |
| K unanticipated | — | — | — | Cannot be planted by construction; stays sampled weekly look, as above |

Revised clause accounting: unpointed proof now additionally covers E (dropped
letter), F2 (rail at ground colour), A-hook, and I at the data level. Still
unproven unpointed: H5/H6 (inconclusive/not scoreable with current
note-capped kinds), I placement on the page, J3/J4, G and B3/B4 (no
detector), K (by design). Two early job failures (1427, 1428) were wiring
bugs in the new plants (hex vs RGB arrays; missing relations config), fixed
without touching any detector.

## A-stray fix (2026-12-15, jobs 1459/1460/1464)

Diagnosis: `shape-rail` only judged a piece through its 201 px windows — it
had to sit >3 px off-track for 16 px inside one window. A short piece ~1 km
off-track (118.9 px at its drawing's top zoom) never accumulated that run
before the window edge, so it scored 0/0 twice however far off it floated.
Principle 1 applies directly: "Nothing a rider acts on is wrong" — a stray
rail piece is a line a rider can act on that leads nowhere.

Fix, smallest that catches it without touching the other rules
(`qa/screen/detect/shape-rail.mjs`, `rail.farPx/farRunPx/farShare` in
`qa/screen/lib/shape-config.mjs`): a per-line stray tally beside the window
rule — if at least 75% of one drawn rail piece's sampled length sits more
than 12 px from any real rail line, for at least 4 px of it, the piece is
`shape-rail` with `strayPiece: true`. 12 px sits beyond the ~10 px the
shape-rail triage judged fine (a real S-bend drawn 10 px off,
notes/shape.md), so build smoothing still passes; `sidewaysPx` (3),
`runPx` (16), `bendDeg` and `bends` are unchanged, and no other class's
threshold moved. A stray finding outranks a window finding at the same
place in thinning (both fire on a 14 px piece; without this the window
finding kept the place and the stray was thinned away — job 1454/1457).

Verification, all on the queue against the fixed code: `check:recall`
(job 1459) — nothing worse than baseline.json (planted 29/53 default,
36/53 targeted, unchanged), so the recall rule holds. Unit tests
(job 1460) — 10/10, including a short far piece caught and short on-track
and ~10 px smoothing-distance pieces clean. Data checks (job 1464) —
`rail-stray-piece` planted 1 / clean 0; every other plant's planted/clean
counts identical to the pre-fix run (hook 3/0, bundles, colour, letters,
names); data pins 20 found / 0 missed; shape notes 1643 (was 1644: the
stray replaces its duplicate window finding).

Outcome: A-stray is proven unpointed. The A row above ("hook/stray not
proven") now reads: break/gap, hook and stray all proven unpointed by
whole-model plants; severity stays note-capped with the rest of
`shape-rail`.
