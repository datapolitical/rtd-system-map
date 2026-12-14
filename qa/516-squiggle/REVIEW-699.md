# Review of PR #699 — branch `mini/516-squiggle` (findings only, nothing pushed)

Reviewed at the job checkout tip `18a50a50` (= PR tip), base `e1f8859a`
(parent, #693). Three commits: `afcbd4c5` streets.mjs + test + before
image, `a02da34e` decision doc, `18a50a50` after captures + manifest.
Diff vs base: `scripts/lib/streets.mjs` +33, `test/streets-rules.test.mjs`
+17, `docs/decisions/2026-12-14-516-place-spurs.md` +13, captures in
`qa/516-squiggle/`. `gh` is not usable in this runner (no token), so the
PR body was not read; this reviews the diff and artifacts at HEAD.
No server was started for this review; captures were read by eye and
the geometry was checked with Node rebuilds (scripts in
`review699-probe.mjs` here, and the blast-radius rebuild described
below, run from the ignored scratch folder).

## Verdict in one paragraph

The code change does what its comments and decision doc say, in both
chain orientations and at its stated boundaries (probed), with no
hardcoded RTD facts. I found no correctness blocker in the code. The
weak part is the evidence package: the before/after captures do not
isolate this change (the "before" is the Dec-12 live build on Chris's
phone at an unrecorded zoom, and main-before-this-PR already shows a
clean Union Station at z14 in `qa/516-recheck/`), and on the data
shipped in this checkout the rule's entire measured effect is two
FreeRide segments at Union Station. The test pins the rule's existence
(verified by mutation) but none of its thresholds. Details and
severities below.

## What the change does (verified in code)

New block `scripts/lib/streets.mjs:453-472`, after the lap rule
(430-437) and the older frequent/curl terminal-spur rule (438-452),
before the reach/loop/detour rules:

- Condition: chain has exactly one loose end (`looseU !== looseV`),
  total length `len <= SPUR_MAX` (300 m, existing constant :230), and
  some stretch on the chain has `wk <= LAP_WK_MAX * 1.5` (= 30).
- `placeOn(chain)` (:331-340) returns the interior node nearest any
  place within `PLACE_ON` (60 m, existing constant :239), measured
  node-to-place.
- Keeps the junction side up to that node, empties the stretches of
  every dropped edge, `continue`s. Direction logic (`looseV`: keep
  edges `0..k-1`; else keep `k..end`) matches the older spur rule and
  is correct both ways (probed reversed, below).

## Correctness probes (synthetic, `review699-probe.mjs`)

All run against the PR code with the test file's own fixture style:

| case | result | per doc? |
|---|---|---|
| base: wk 30, place 10 m from interior node, curl 1.38 (< SPUR_CURL 1.6) | cut at place node, tip gone, junction kept | yes |
| wk 20 / wk 15, same mild curl | cut (new rule, not the old curl gate) | yes |
| wk 31 and wk 60, same place | kept whole | yes |
| reversed route (loose end at chain start) | cut correctly from the other side | yes |
| spur length 400 m (> SPUR_MAX) | kept whole | yes |
| place 70 m from nearest interior node (10 m from the terminal node) | kept whole | yes (interior-only) |
| isolated spur, both ends loose (no junction) | kept whole | yes (xor gate) |
| straight spur ending at the place | kept whole | yes |
| place within 60 m of a segment but >60 m from every node | kept whole | see F6 |
| stop placed at the spur tip, beyond the cut | **still cut** | see F3 |
| tier `peak` with wk 30 | cut (gate is wk-only, tier-blind) | see F7 |
| wk null | kept | yes |

## Mutation check on the new test

- PR code: `test/streets-rules.test.mjs` 13/13 pass.
- Parent `streets.mjs` (rule removed): 12 pass, 1 fail — exactly the
  new test, failing at `assert.ok(!reaches(cut, 600, 160))`
  ("the ramp past the place is gone"), `test/streets-rules.test.mjs:169`.
  Its first assert (`reaches(cut, 600, 100)`) passes under both codes
  because the uncut spur also passes through that point; the negative
  assert is what pins the rule.

## Real-data blast radius (parent vs PR rebuilds)

Method: `buildStreets` on the on-disk Dec-12 `public/data/routes.geojson`
(bus stretches), places from stations+facilities and stops as in
`scripts/build-data.mjs:767-773`, empty loads (both sides identical
conditions), PR code vs parent code, then a segment-set diff of the
outputs (4678 streets each side).

Result: **exactly one street feature changes geometry, systemwide:
2 FreeRide segments are dropped** —
`(-105.00290,39.75506)->(-105.00300,39.75502)` and
`(-105.00300,39.75502)->(-105.00351,39.75460)`, just NW of the Union
Station facility point. The cut end is ~34 m from that place point
and ~15 m from a "Union Station FreeRide" stop; the only stops beyond
the cut are hall-terminal stops shown with the hall. No other station,
Park-n-Ride or terminus in the Dec-12 data is truncated by this rule.

Caveat (material): the on-disk `routes.geojson` is the Dec-12 build's
*output* routes — already `shortenAtHall` + `clipAtHalls` processed
(`scripts/build-data.mjs:757,777`) — whereas a production
`build:data` feeds `buildStreets` the pre-clip stretches (:767). So
this measures the rule on already-hall-shortened input, not
necessarily on the author's build. Two hypotheses were tested:

- H1, author rebuilt from fresh/uncommitted data: the effect could be
  larger there, but nothing in `qa/516-squiggle/` records the build
  command, data date, halls report or a streets diff, so it cannot be
  verified from the PR artifacts.
- H2, author rebuilt from the on-disk Dec-12 data: the measurement
  above is the whole effect (2 segments), and most of the visual
  before/after difference is pre-existing main (#683/#688 sheets
  changes are already in the parent `e1f8859a`; see captures below).

Either way, the committed evidence does not isolate this change's
effect. That is finding F1.

## Captures, read by eye

`chris-2026-12-14-1021.png` (1206x2622 phone screenshot, iOS chrome):
blue knot of short ramps below the Union Station chips — the fault.
After captures (780x1688 = 390x844 @2x, matches manifest viewport):
knot gone at z12 (diagnostic), z13, z14 dark/light, z15, z16;
`15, 19` now ends at the bus-concourse edge; names/stop groups legible
in both themes; no new overlap or truncation visible at Union itself.
Manifest cameras z13-z16 are exact, 0 errors, one center
(`#z/39.7528/-105.0015`).

Attribution problems with this package:

1. The before is the live Dec-12 site from Chris's phone; its zoom/
   center are unrecorded, and it predates #683/#688, which are already
   in the PR's parent.
2. The parent's own recheck capture `qa/516-recheck/union-z14-dark.png`
   (main without this PR, camera `#14/39.7542/-105.0017`) already shows
   Union Station clean, same small pink hook NW of the hall. So
   "knot gone by eye" vs the phone screenshot does not demonstrate
   what this PR adds; there is no same-camera parent-vs-PR pair.
3. `after-z12-dark-diagnostic.png` — the closest match to the before
   framing — is not listed in `after/manifest.json` (5 shots listed,
   6 PNGs present) and has no recorded camera. It is the one capture
   that would make the same-observation comparison, and it is the one
   without provenance.
4. Light theme is captured only at z14; no neighboring-case capture
   (another station/Park-n-Ride spur) shows the rule leaving a
   legitimate terminal alone. Per `docs/evaluation.md:38-47` the
   before/after should carry commit/data hashes and the same
   observation; this folder carries neither hash nor build record.

## Hardcoding / repo guards

- No hardcoding in the logic: no route numbers, station names or
  coordinates added to `streets.mjs` (comments mention Union Station,
  as existing comments throughout the file do). Cut candidates come
  from RTD stretch headways (`wk`), the existing `SPUR_MAX`/`PLACE_ON`
  constants, and places passed in by the caller —
  `[...geo.stations, ...geo.facilities]` at
  `scripts/build-data.mjs:769` (pre-existing wiring, untouched here).
- `test/no-tailnet-addresses.test.mjs`: pass. No server/tailnet
  addresses in the diff.
- Decision doc follows the folder convention
  (`docs/decisions/YYYY-MM-DD-<issue>-<slug>.md`); `npm run decisions`
  builds it into the log without error.

## Test suite

- Targeted: `streets-rules`, `streets`, `halls`, `drawn-streets`,
  `frequency-check`, `street-handover`, `pair-split` — 64/64 pass.
- Full `npm test`: 1809 pass / 3 fail / 1812. The 3 fails are
  pre-existing in this runner, verified against parent code:
  `test/pages.test.mjs` front-page sketch test (fails identically with
  parent `streets.mjs`; `--t:` timing off by one) and
  `pmtiles-pack`/`pmtiles-warm` (missing `public/vendor/pmtiles.mjs`
  in this copy — the known runner-noise family). No new failures from
  this PR.

## Findings

### F1 (evidence, medium) — captures don't isolate the change

As above: before is Dec-12 live at unknown zoom; parent main is
already clean at Union z14; on shipped data the rule drops 2 FreeRide
segments. The PR needs a build record (command, data built date,
halls report) plus either a same-camera parent-vs-PR capture pair or
a streets segment diff from the author's actual build input, so the
claimed Union effect is attributable to this rule and its systemwide
reach is counted. The z12 diagnostic should either join the manifest
with its actual camera or be removed.

### F2 (test, medium-low) — test pins removal, none of the thresholds

`test/streets-rules.test.mjs:161-172` fails if the rule is removed
(mutation-verified), but by the file's own header standard (:5-8,
"fails if … its threshold doubled") it under-pins every gate of the
new rule: no wk>30 keep case (probed: wk 31/60 keep, but unasserted —
changing `* 1.5` to `* 3` would pass this test), no length>300 keep
case (`SPUR_MAX` doubling would pass; no test in the suite bounds
`SPUR_MAX` today), no near-miss place case for this rule (a place
70 m from the nearest interior node keeps the tip — probed; the
existing PLACE_ON pin at :241 covers the loop rule, not this block),
and no reversed-orientation case (probed correct). Suggested asserts:
wk 60 near place keeps 600,160; length-400 spur keeps its tip; place
at (600,170) keeps the tip; reversed spur cuts at 600,100.

### F3 (correctness risk, low-medium) — stops beyond the cut don't block it

`placeOn` considers places only. A stop at the spur tip beyond the
nearest-place node does not prevent the cut (probed: still cut),
unlike the neighboring rules, which protect boarded segments
(`served()` stop handling :300-326; the lap rule's
`served(chain, true) === 0` gate :431). On the shipped data the one
real cut is unaffected (ends ~15 m from a FreeRide stop; only
hall-terminal stops beyond), so this is a latent risk for fresh data:
a ≤300 m terminal spur that passes a station point and then serves a
real stop beyond it would be truncated short of that stop. Either
guard with `served()`-style stop logic or record in the decision doc
that boarded-beyond-place spurs are accepted as ending at the place.

### F4 (maintainability, low) — magic coupling and duplicated cut block

- `wk <= LAP_WK_MAX * 1.5` (:460) is 30 only because `LAP_WK_MAX` is
  20 today. The "30 minutes" of the decision doc coincides with the
  `every30` tier edge (`scripts/lib/gtfs.mjs:273`), not with the lap
  constant; retuning `LAP_WK_MAX` would silently retune this gate. A
  named constant (e.g. `PLACE_SPUR_WK_MAX = 30`) would say what is
  meant.
- The keep/drop block (:463-470) duplicates the older spur rule's
  (:443-450) verbatim. Factoring one helper, or folding the new
  condition into the old block, would keep the two from drifting.

### F5 (decision doc accuracy, low)

`docs/decisions/2026-12-14-516-place-spurs.md`:

- Typo: "Spours" (:12).
- "This replaces, for place-served spurs, the older … cut" — the older
  block still runs first and still handles place-served frequent
  curls; the new block is an additive fallback for the cases the old
  gates miss, not a replacement. The doc should say so.
- "a station or Park-n-Ride place": the `places` argument is all
  stations + facilities (LRT/PNR/TS/STN/BUS classes in the data,
  including a second facility point for Union Station itself), which
  is broader than the sentence suggests.
- The causal story (every-30 routes outside the frequent gate, gentle
  curl) is plausible for 19 (wk 30 in the shipped data) but is not
  what the shipped-data measurement shows — the only cut there is
  FreeRide at wk 3 (frequent; the curl gate is what it misses). If the
  author's build really cut the every-30 concourse ramps, that is
  exactly the fresh-build evidence F1 asks to record.

### F6 (wording, low) — "within PLACE_ON of the stretch" is node distance

`placeOn` measures place-to-node, not place-to-segment (:328-337
comment says "within PLACE_ON of the stretch itself"). A place within
60 m of a segment but >60 m from all its nodes does not trigger
(probed). This matches the existing `served()` approximation and the
doc's "one of its interior nodes", but the code comment and the doc's
"ends at its point nearest that place" overstate segment geometry;
"nearest interior node to a place within PLACE_ON" is the accurate
phrase in both.

### F7 (observation, low) — gate is tier-blind, as are its neighbors

A `peak`-tier stretch with wk 30 cuts (probed); a route scheduled
every 30 whose stretch measures wk 31 does not. This mirrors the
pre-existing frequent gate (:429, wk-only) and the doc's headway-only
wording, so it is consistent house behavior, not a new defect — noted
only because the doc says "a route of 30 minutes or better" without
the stretch-level, tier-blind qualification.

## Bottom line

No code correctness blocker found: the rule behaves as documented on
every probed boundary, nothing is hardcoded, the directed test fails
without the rule, and the full suite shows no new failures. What is
missing is attributable evidence (F1) and threshold pins (F2), plus
the latent stops-beyond risk (F3) to accept explicitly or guard.
Fixing F1/F2 and the F5 wording would make the PR's claims match its
artifacts; the code itself needs no change beyond the optional F4
tidy.
