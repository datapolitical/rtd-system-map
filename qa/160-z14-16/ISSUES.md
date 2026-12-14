# Issue #160 — zoom 14–16 visual review: follow-up issues for the orchestrator to file

Base: `527bbfac` (current main at job start). Evidence pictures are in
`shots-before/` (this job) and `shots-after/` (after the one fix on this
branch). All captures: `/` page, real built RTD data (`public/data`, built
2026-12-12), 390x844 Chromium, Live off, light and dark. Capture script:
`capture.mjs`; probe: `probe.mjs`. In each item: rider consequence,
priority (P1 = rider acts on something wrong/unreadable at a place they
need; P2 = a needed name/number is missing or unreadable; P3 = clutter or
cosmetic), picture, and whether a check catches it.

## I1. Landmark names are sliced by roads and bus lines at zoom 15–16

- Pictures: `shots-before/civic-z15-light.png`,
  `shots-before/aurora-z15-light.png`, `shots-before/aurora-z16-light.png`,
  `shots-before/airport-z16-light.png`, `shots-before/airport-z16-dark.png`,
  `shots-before/boulder-z15-busAB-light.png`.
- What is seen: "Denver Art Museum" has Broadway's line striking through
  both lines ("De|ver Art / Mus|um"); Aurora's "Town Center" second line is
  cut by the R line/road; at Denver Airport "Denver International Airport"
  reads "De ver nternational / rport" with a stray "IA" fragment at the
  right edge; "Boulder High School" is sliced the same way.
- Rider consequence: a rider orienting by a landmark (museum, airport,
  campus) gets a broken name — in the airport case the name is effectively
  unreadable. Principle 2 (everything can be read).
- Priority: P2.
- Root cause (verified in code): `withLandmarks`
  (`public/js/sheets/zoomin.js:62`) inserts the landmark symbol layers
  before the first symbol layer of the whole style — that is drawing 0's
  block. Drawings 3.5 (z15) and 4 (z16) put their road and bus-line layers
  after that point, so at z15+ roads/lines paint over landmark glyphs.
  Placement intent (landmarks give way to every other name) is right; the
  paint order is wrong for the later drawings. The per-drawing
  `keep-off-landmark-3.5` / `-4` layers already show the pattern to follow.
- Suggested fix shape: banded per-drawing landmark copies inserted before
  drawings 3.5's and 4's first symbol layers (tier minzoom ∩ drawing band),
  without `rtd:drawing` metadata so the handoff gate does not override the
  tier zooms; check the opening-only style and `installDrawingLayers`
  anchoring. This is bigger than a one-liner — needs its own issue.
- Check coverage: none. `test/zoomin.test.mjs` asserts placement intent
  ("landmarks come before every other symbol layer") but nothing checks
  that a landmark glyph survives the lines of drawings 3.5/4.

## I2. No bus route numbers render at Aurora Metro Center at zoom 16 (or 15.5)

- Pictures: `shots-before/aurora-z16-light.png`,
  `shots-before/aurora-z16-dark.png`, `shots-before/aurora-z15-light.png`
  (contrast z14, where "6, 133, 153" and "21, 130" show).
- What is seen: at z16 the station's bus loop (east of the R line, with
  stop dots and a direction arrow) and the Sable Blvd line carry no route
  numbers at all; the frame has zero bus numbers. The station serves nine
  bus routes (`stations.geojson`: 3 3L 6 11 15L 21 130 133 153).
- Rider consequence: a rider standing at Aurora Metro zoomed in cannot
  tell which line in the loop is which bus without zooming back out or
  tapping every line. Principle 3 (how often/which line at a glance) and
  Principle 4 (every label belongs to one thing — here the label is absent).
- Priority: P1/P2 (a major rail–bus interchange loses all bus identity at
  the closest zoom).
- Evidence it is placement, not missing data: `sheet-4.geojson` holds 44
  `bus-label` features within ~1 km of the station (e.g. "3, 3L, 6, 15L"
  on S Sable Blvd at the station's latitude, "6, 133, 153" on Alameda).
  Probe (`probe.mjs`, this folder): `queryRenderedFeatures` for
  `bus-number-4` at Aurora z16 = 0; `bus-number-3.5` at z15 = 1 ("153"),
  at z15.5 = 0. Suspects: very short label stretches and long
  street-prefixed labels failing line placement (`text-max-angle: 25`,
  spacing 320 at sheet 4), or collision with the R corridor. Needs a
  lettering-plan investigation (`scripts/lib/lettering-plan.mjs`,
  `scripts/lib/sheets.mjs` label runs for sheet 4 near stations).
- Check coverage: none known. `zoom-handoff.spec.mjs` (@deep) checks
  labels exist in Alameda/Boulder handoff views, not Aurora z16 numbers.

## I3. Airport plane glyphs repeat per line piece and crowd the airport terminal area

- Pictures: `shots-before/airport-z14-light.png` (about eleven ✈ marks on
  the terminal loops), `shots-before/airport-z16-light.png` (four planes
  plus ⇄ arrows squeezed between stop dots along the top line),
  `shots-before/boulder-z14-light.png` (planes on the hall corners).
- Rider consequence: the repeated planes are the loudest marks at Denver
  Airport — exactly where a rider needs the stop dots, arrows and the
  A-line terminal dot to read cleanly. Principle 5 (calm map; every mark
  earns its place) and "nothing overpowers the view".
- Priority: P3.
- Root cause: `airport-plane` / `pair-plane` layers
  (`public/js/sheets/style.js`, `along` = symbol-placement line, spacing
  260px at sheet 3 / 320px at sheet 4) restart at every bus feature piece,
  so segmented loops get a plane per piece/bend.
- Suggested fix shape: one plane per route stretch (dedupe by route at
  build, or spacing keyed to the whole route), and keep planes off bends
  where they sit on junctions.
- Check coverage: none (visual only).

## I4. Route number "72" is squeezed onto the bend at Westminster (z16)

- Picture: `shots-before/westminster-z16-light.png` (top centre: a tiny
  rotated "72" wrapped round the curve of the line).
- Rider consequence: the only number on that street is near-unreadable.
  Principle 2. Priority: P3.
- Check coverage: none.

## I5. Route number "1" sits on the Civic Center hall itself (z15)

- Picture: `shots-before/civic-z15-light.png` / `shots-after/civic-z15-light.png`
  (small "1" printed on the grey hall rectangle's south edge).
- Rider consequence: minor — reads as if the hall were labelled "1";
  the number belongs to the street passing the hall. Principles 2/4.
  Priority: P3.
- Check coverage: none.

## I6. (Question, not counted as a defect) Union Station shows two "Union Station" labels at z15

- Pictures: `shots-before/union-z14-light.png` (one name, letters
  A B G N C E W) vs `shots-before/union-z15-light.png` (east label
  "Union Station / A B G N" and the west platform's label clipped at the
  left edge, "…Station / C E W").
- This appears to be the two-platform drawing working as designed; when
  centred on the east platform the west label is half off-screen. Worth a
  look only if Chris finds the clipped duplicate confusing. Priority: P3
  question for the orchestrator.

## Fixed on this branch (not for filing)

"Downtown Boulder" lost its station name when bus AB was picked at z15
(the picked loop's keep-off corridor covered every anchor side of the
hall name). Fixed by moving `hall-label` after `keep-off-pick` in
`public/js/sheets/style.js` (picked numbers still come first); new test in
`test/sheets-pick.test.mjs` fails without the fix. Before/after:
`shots-before/boulder-z15-busAB-light.png`,
`shots-after/boulder-z15-busAB-light.png`. Known trade-off, accepted and
noted in the code comment: a plain route list at a hall mouth may now give
way to the hall name (observed: "EV" at Civic Center z16) — confined to
the three halls; the list remains set along the rest of its street.

## Checked and found good (no issue)

- Drawing handovers at z14, 15 and 16 are clean in stepped captures at
  Union (13.9/14/14.5/14.9/15/15.5/15.9/16): exactly one sheet drawing per
  side (`shots-before/index.json` records the source per shot), no blank
  or doubled transit frames seen.
- Terminals read clearly: Denver Airport A-line end dot, Westminster B,
  RidgeGate E/R bar, Jefferson CO Government-Golden W.
- Selected rail A (z14.5/15/15.5/16, light and dark) and selected bus 15L
  (z15/z16) highlight correctly with other lines faded.
- Dark mode contrast held up at Union, Civic Center, Boulder, Aurora and
  the airport (spot-checked `*-dark.png`).
- The "15TH & 17TH ST" card seen in downtown frames is the stop-group key
  (`placeKey`, `public/js/sheets/main.js:1247`): shown only while that
  group's lettered stops are in view, in a free corner. Working as
  designed, not a stray overlay.
