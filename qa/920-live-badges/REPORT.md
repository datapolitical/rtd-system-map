# #920: Live vehicle badges pile on one another at Union Station

**Issue:** #920, "Scorecard: Live vehicle badges pile on one another at Union
Station". The issue body could not be read in this job (`gh` has no valid
token here, and GitHub access is blocked), so the work follows the finding it
names: `qa/scorecard-1218/scorecard.md`, item 2 ("Live badge pile at Union
Station": several FR badges, "52" and "38" over the A and B chips,
"6"/"43"/"83L" overlapping; breaks Calm and Association, and readability).

## What changed

- `public/js/live-markers.js`: `decorateVehicles` records the capsule's half
  size and the measured text box on each vehicle; new pure `chooseTexts`
  decides which capsules in a pile keep their route text (topmost first, a
  text is kept only when it meets no higher capsule body and no kept text).
- `public/js/live-places.js`: `settleText` projects the vehicles and applies
  that choice as a `plain` flag. It runs as each new position set arrives (no
  extra `setData`) and again on idle after a pan or zoom.
- `public/js/live.js`: the capsule layers read `plain`: the same vehicle draws
  as its round heading dot instead of the capsule, and a plain badge keeps no
  separate pointer that would float off its dot. One merged zoom expression
  picks the dot's size or the capsule's, because MapLibre allows a single
  zoom subexpression per expression.
- `DESIGN.md` (Live, "Vehicles" area) and
  `docs/decisions/2026-12-18-920-live-badge-pile.md`: the rule and its reasons.
- Tests: `test/live-markers.test.mjs` (4 for `chooseTexts`),
  `test/live-places.test.mjs` (2 for `settleText`),
  `test/labels-vs-vehicles.test.mjs` (the capsule layer's one zoom expression),
  `test/live-map.test.mjs` (the capsule layers' new image/rotate contract).

Every vehicle is still drawn at every zoom at its reported point. No vehicle
moves, merges or disappears; only the route text of a redundant badge drops,
and the body it leaves is the same round dot the map already uses below the
capsule zooms.

## Evidence

**Pictures.** `pile-before-{light,dark}.png` and `pile-after-{light,dark}.png`
are the same recorded real snapshot (`qa/fade-review/real-snapshot.json`)
injected through the page's own draw path (`pile.mjs`, `qa.drawSnapshot`), so
both runs draw identical vehicles at identical places. Read at 390x844,
Chromium, light and dark. `before-12_39p7543_-105p0018-{light,dark}.png` is a
fresh real feed at Union Station (z12) before the change;
`after-zooms-14_...` and `after-zooms-16_...` are the after code at z14 and
z16. All pictures are real RTD positions from the local relay or the recorded
real feed; no synthetic vehicle.

**Numbers (same snapshot, 236 unique vehicles, light and dark identical):**

| | before | after |
|---|---:|---:|
| vehicles drawn | 236 | 236 |
| badges keeping route text | 236 | 163 |
| badges drawn as their round dot | 0 | 73 |
| overlapping text-box pairs (approximate text box) | 202 | 38 |
| largest connected text cluster | 28 | 4 |

The approximate box in that count is the route text's length at the capsule's
type size; the real measured boxes are what `chooseTexts` uses, and it keeps
no two of them overlapping by construction.

**Interaction (#471), `interaction-live.json`:** live at z12, CPU x4, 583
recorded vehicles: refresh median 11.9 ms, p90 13.9 ms, max 36.4 ms (budget:
p90 under 16 ms), 3 redraws per update, 0 of our long tasks, 583/583 vehicles
moved during a pan, 0/176 off-screen vehicles missing. **PASSED: every budget
holds.** A direct worst-case call of `chooseTexts` on 1,000 all-overlapping
items takes 1.6 ms on this Mac.

**Tests:** `npm test`, final run: 2071 tests, 2068 pass, 0 fail, 3 skipped.
The first run had two failures: the capsule-layer assertions in
`test/live-map.test.mjs` that pinned the old "text can never be separated from
its body" contract (updated to the new one), and `qa/operate/COVERAGE.md`
being stale on this checkout before this change started (its committed
fingerprint `d660d331…` did not match the render, `80e6565b…`); it was
regenerated with `npm run check:operate -- --write` and is included here as
generated output. Without the production change the new tests fail (3
failures: `chooseTexts` and `settleText` are missing, and the capsule layer
has no `plain` branch).

## Limits

- The issue body was not readable, so an acceptance criterion beyond the
  named scorecard finding may be unmet; nothing in the title's defect is.
- A plain badge is smaller than a capsule: the vehicle is visible but less
  prominent. Plain trains also lose the separate heading pointer (buses keep
  their joined heading nose).
- One reviewer; the snapshot is real but from the recorded feed, and the pile
  changes minute by minute on the live site.
