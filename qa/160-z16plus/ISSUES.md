# #160 review, zoom 16 to deepest (16.6) — findings for the orchestrator to file

Band: drawing 3.5 (zoom 15) to sheet/drawing 4 (zoom 16), then 16 → 16.6 (HIGHEST).
Page `/`, real RTD data (`public/data/` from mini's live build, commit base
527bbfac), 390×844 @2x Chromium, light and dark, Live off.
Pictures: `png/` (29 shots, `manifest.json`), probes `probe*.mjs`/`probe*.json`,
after-fix tier-3 shots in `png-after/`. I read all 29 PNGs myself.

**Fixed on this branch (not below):** landmark tier 3 was gated at zoom 17 while
`HIGHEST = 16.6`, so its 81 places could never appear. `landmarkLayers` now takes
the deepest sheet's zoom (16) from the page (`public/js/sheets/main.js`,
`SHEETS.at(-1).zoom`); `test/zoomin.test.mjs` fails without it (verified by
stashing the fix: 1 fail → 5 pass with it). No RTD facts hardcoded: the gate is
derived from the sheet table, not a copied number.

---

## Issue 1 — Landmark names are struck through by roads painted over them

**Title:** Landmark names struck through by ground roads (all tiers, worst at 16+)

**Priority:** P2 (Principle 2 readability / Principle 4 label belongs to one thing).
Rider consequence: a place name a rider is trying to read to orient ("is this my
stop's area?") has a road casing through its middle letters.

**Evidence:**
- Pre-existing for tier 1, before this branch's fix: `png/airport-light-z16.png`
  — "Denver International Airport" (tier 1) renders as "De…rnational …rport"
  with the airport ground/road over glyphs.
- Newly exposed for tier 3 by the gate fix above: `png-after/elitch-z16.6.png`
  ("Elitch Gar[den]s" struck by a road casing), `png-after/westhigh-z16.6.png`
  ("Wes[t] High / Sc[h]ool" struck). Crops in report.
- Mechanism (verified in the built style): `withLandmarks` splices
  `landmark-1/2/3` before every other symbol layer (index ~25 of 337) so
  MapLibre *places* them last; but MapLibre also *paints* in layer order, so
  every ground/sheet line layer after them paints over the glyphs. Station
  names avoid this by sitting last (`style.js` name layer, #550 note).
- `queryRenderedFeatures` returns the landmark (probe: Elitch Gardens present
  in `landmark-3`), so placement-based checks count it as drawn — pixels say
  otherwise. This is the exact trap the job brief warns about.

**Does a check catch it?** No. `qa/screen` detectors read rendered-label
records (placement), not glyph pixels over line layers; `label-covered` covers
lines over *station* names (pins p01), not landmarks. The airport and Elitch
strikes are invisible to it.

**Done when:** at zooms 15–16.6 in both themes, no landmark glyph is struck by
a road/line crossing it (sample: Denver International Airport at z16, Elitch
Gardens + West High School at z16.6, plus a held-out seed), with a pixel-level
detector control (planted strike detected; clean control passes). Design
choice needed: paint landmarks after ground lines but keep placement-last
behaviour (e.g. duplicate layer after ground, or accept/reject explicitly).

---

## Issue 2 — Aurora Metro Center's bus stack never reaches the pixels at 16+

**Title:** Sheet-4 bus stacks at hubs are placed nowhere (Aurora Metro exhibit)

**Priority:** P2 (Principle 1/3: which buses, how often — the rider at the
station cannot see that 3, 3L, 6, 11, 15L, 21, 130 serve here without tapping).

**Evidence:**
- `png/aurora-light-z16.6.png` and `png/aurora-dark-z16.png`: the bus loop east
  of the R line shows stop rings but **no route numbers at all**. The build
  *did* place a stack: sheet-4 feature `3, 3L, 6, 11,\n15L, 21, 130` at
  (-104.81841, 39.707805) — on screen at CSS (294,594) in that shot.
- Probe (`probe2.json`, aurora z16/z16.6): the stack is in the tile source
  (querySourceFeatures returns it) but `queryRenderedFeatures` on
  `bus-stack-4` returns **0**. Same at Civic Center z16.6 (stack
  `0, 1, 6, 8, …15, 15L…` in source at (112,158), 0 rendered) and Union z16.6.
  At z14 (sheet 3) the same machinery renders (`1,\n16, RX` at Civic).
- The sheet-4 stacks are new in this drawing (Aurora exists only on sheet 4;
  sheets 3/3.5 have no Aurora stack), and `bus-stack` has collision on with no
  `text-allow-overlap` — so on the crowded sheet-4 hub they lose placement to
  stops/streets and vanish. Whether a *qualified* stack (build-verified clear,
  cf. `homeless` lists at `style.js:888`) should force placement like station
  names/chips do is the design question.

**Does a check catch it?** No. `name-missing` covers station names, not bus
lists; `steady-presence` checks lines/stations, not per-sheet stacks. A
source-vs-rendered reconciliation for bus lists at sheet 4 would catch it.

**Done when:** at Aurora Metro Center, Civic Center and Union Station at
z16–16.6 (both themes), every sheet-4 `bus-stack`/`bus-label` the build placed
either renders in pixels or is explicitly dropped by a stated rule (not by
silent collision loss); detector = source features vs rendered features on
those views, plus the z14 controls still rendering.

---

## Issue 3 — Union Station shows two platform names; from the commuter end the seven lines read as four

**Title:** Union Station chip row depends on which end you are centred on

**Priority:** P3, possibly by-design — needs Chris/product call, not a bug fix
by stealth. (Principle 1 if read as "only these lines serve Union"; Principle 4
if the split reads as two stations.)

**Evidence:**
- `png/union-light-z16.6.png` ( centred on stations.geojson point): bar +
  "Union Station" + chips **A B G N** only. The four bus/rail colours of
  C/E/W run into the same bar from the north-east but C/E/W chips are absent;
  a rider must pan ~270 m NW to find them.
- `png/probe-union-nw-z16.6.png` (centred on the NW mark): chips **C E W** only.
- Data: sheet-4 has two `shape:name` features for station 89 — nid `0.0`
  (mark at -105.000544,39.75376; letters A B G N) and nid `1.0` (mark at
  -105.003437,39.754886; letters C E W) — i.e. commuter-rail and light-rail
  platform groups, each with its own name+row (#523/#536/#547 fixes). Both
  names read "Union Station". At z15.5–15.9 (`png/union-light-z15.5.png`) the
  drawing-3.5 pair shows the same split, so this is not a 16+ regression; the
  handover 15→16 itself is clean (identical chips/bar across
  z15.5/15.9/16/16.3/16.6, no flicker, no jump).
- Probe confirms rendered features match pixels (nid 0.0 only in SE view,
  nid 1.0 only in NW view) — placement is doing what the build asked.

**Does a check catch it?** No — `name-missing` passes (a name *is* beside each
mark). No check asserts a hub's full line set is readable from one view.

**Done when (if Chris wants one row):** from any centre within the Union
Station hall at z15–16.6, both themes, the seven lines A B C E G N W are
readable at a glance (one combined row, or a held row that follows the name),
without covering the "Union Station" text (#547) — or the split is documented
in DESIGN.md as intended with the two-platform reason.

---

## Issue 4 — Handover-side defects at 15→16 already visible in this band's frames

**Title:** Drawing 3.5→4 handover: bus numbers appear/vanish asymmetrically at hubs

**Priority:** P3 (Principle 5 calm / Principle 2 continuity during zoom).
Rider consequence: while pinching into a hub, route lists pop in/out instead
of settling — minor at rest, distracting in motion (still frames here cannot
measure motion; flagging for the motion pass).

**Evidence:**
- Union z15.5 vs z15.9 vs z16 (`png/union-light-z15.5.png`,
  `union-light-z15.9.png`, `union-light-z16.png`): at 15.5 the left edge shows
  a cut station bar + "120X, FF, LD1, LX2" stack; by 15.9 that stack's street
  has left the frame (expected pan-by-zoom), but the FF shield rows and the
  `15, 19, 28, 32, 44` list on 16th St persist across the handover while the
  `15, 19` rail-side list drops at 16.6 — lists crossing the handover do not
  all survive it (partly Issue 2's placement loss, partly frame exit).
- Boulder z16 vs z16.6 (`png/boulder-light-z16.png` → `boulder-light-z16.6.png`):
  "225, AB, DASH, SKIP", "204, 208, AB, DASH, NB", "225, JUMP" all present at
  16.0 and **all gone** at 16.6, leaving dashed/hourly streets with stop rings
  but no numbers. Same drawing (sheet 4) both times — so this is overzoom
  placement loss between 16.0 and 16.6, not a handover swap. (16.0→16.6 is
  inside drawing 4; labels sized for 16 are placed at 16.6 camera.)
- No errors, no blank frames, no wrong colours in either theme at any step;
  zoom-in button correctly disabled at 16.6 (`main.js:416`).

**Does a check catch it?** Partially. `qa/screen` grid samples drawing tops
(16.0-ish) but the 16.6 overzoom tail is the last band's `top` sample only
where budget reaches; `cross-zoom` compares 15↔16 geometry, not label
survival 16.0→16.6. `check:recall` pins are Classic-era.

**Done when:** at Downtown Boulder Station and Aurora Metro Center, route
lists visible at z16.0 remain visible (or step aside by a stated rule) at
z16.6 in both themes; a 16.0-vs-16.6 rendered-list reconciliation check covers
the deepest drawing's tail.

---

## Checked and clean in this band (no issue)

- Terminals/ends at deepest zoom: Denver Airport (`png/airport-*-z16.6.png`),
  RidgeGate Parkway E/R bar, Littleton/Mineral C, Wheat Ridge/Ward Road G +
  72 loop, Westminster B (dark) — each shows station/dot, name, and line
  letter(s), legible in both themes; lines end *at* the mark, no overshoot.
- Selected rail A (`png/union-railA-*-z16.6.png`): A full-strength, others
  faded but present; card correct ("Union Station – Denver Airport · Every
  15 min"); no line drawn over the station name.
- Selected bus 15L (`png/union-bus15L-light-z16.6.png`,
  `png/civic-bus15L-dark-z16.6.png`): picked street full ink (black/white),
  stops ringed with direction arrows, name legible; card correct. Note the
  picked 15L street at Union runs as a thick black diagonal *beside* the rail
  bundle — it follows the street, not the rails; check on a wider view before
  calling it wrong (not filed: needs a z14 frame to judge, out of band).
- Civic Center hall (underground bus station) at 16/16.6, both themes: hall
  polygon, "Wade Blank Civic Center" label, EV stub into the hall, stop rings
  with direction arrows all read; Broadway/20/1,16,RX lists present at 16.0.
- Dark theme throughout: no white-on-light, no invisible hall (Union/Civic
  halls read as dark blue-grey rooms with pale edge), R-line lime and A-line
  cyan remain distinct; faded (picked-off) lines in dark railA keep ≥ readable
  silhouettes.
- No page errors in any of the 29+8 probe shots; tiles settle at every step;
  `areTilesLoaded()` true at screenshot time in all manifest rows.

## Method / coverage honesty

- 29 manifest shots + 8 probe views + 2 after-fix shots, all read by me
  (pixels, not queryRenderedFeatures — probes only to explain pixels).
- Places: Union (SE + NW marks), Civic Center, Downtown Boulder, Aurora Metro,
  Denver Airport, RidgeGate, Littleton/Mineral, Wheat Ridge, Westminster;
  tier-3 landmarks Elitch Gardens, West High School (after fix).
- Zooms: 15.5, 15.9, 16, 16.3, 16.6 (both sides of the 15→16 handover and the
  16.0→16.6 tail). Themes: light+dark at hubs/terminals; light-only at
  Mineral/Wheat Ridge/RidgeGate-light (dark RidgeGate + Westminster covered).
- Not covered: Live/Go modes (job scoped to the map band; Live off throughout),
  motion smoothness (stills only), physical phone. Selected-route judgement
  limited to the two picks above.
- `fetch` of issue #160 body failed in this job (gh blocked, HTTP 401) — brief
  text used as the method source.
