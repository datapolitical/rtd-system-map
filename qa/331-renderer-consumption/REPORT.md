# #331 next stage: renderer consumption of the common lettering plan (#158)

Scoped 2026-12-15 on main `94fe54a9`. This is a scoping report, not a
behaviour change: the smallest consumable slice is named, sized and
blocked on one build-side choice (below). No code in this PR changes
what the page draws.

## Principles in play (docs/principles.md)

1. **Nothing a rider acts on is wrong** — a name on the wrong side of
   its hall/street, or dropped at one viewport size and shown at
   another, is a fact the rider reads wrongly.
4. **Every label clearly belongs to one thing** — a label that can't be
   tied to its line or place at a glance is dropped, not nudged.
5. **The map is calm, not crowded.**
6. **The map looks designed by a person** — sides chosen once, by a
   person-like rule, not re-decided per tile/viewport by the renderer.

## What the renderer already consumes (since PR #726)

The build (`scripts/sheets.mjs`) already chooses sides jointly across
all eight drawings and bakes them into the sheet features the page
draws from tiles. At draw time the page does **not** re-pick sides for:

| Kind | Baked property | Renderer use (`public/js/sheets/style.js`) |
| --- | --- | --- |
| station-name | `anchor`, `offset`, `justify`, `side` | `name` layer: `text-anchor: ['get','anchor']` etc. |
| route-list (`bus-label`/`bus-stack`) | `side` (-1 = below; absent = above) | `liftBeside()`: `['case', ['==',['get','side'],-1], side(-1), side(1)]` in `text-offset` |
| street-name (`bus-street`) | `side` | `besideStreet()`: same case in `text-offset` |
| line-letter (held) | `px`, `em` offsets | `letter-chip` layer reads them |

## What it does not consume — the remaining slice

**`hall-label` is the one side-bearing kind the renderer still
re-decides.** The build emits only `{kind:'hall-label', text, r}` at
the hall's middle (`scripts/lib/sheets.mjs:5351`), and the style layer
uses `text-variable-anchor` over all eight anchors with a radial
offset, so MapLibre picks the side per viewport/tile at draw time.
The plan already assumes a fixed place — to the right of the hall
(`scripts/lib/lettering-plan.mjs:388-398`: centre =
`at + r + size/2 + width/2`, comment: "the page will no longer choose
a variable anchor (#158)") — but the drawing fed to the plan drops
that place, and `check:plan` cannot audit a side the feature never
recorded. This is exactly the #158 gap PR #726 left: "places still
come from each drawing; page doesn't consume the plan".

Deliberate constraint: `test/labels-vs-vehicles.test.mjs` pins the
current any-side behaviour for Civic Center at z16, where vehicles
hold all four sides and the name stands at a corner. A renderer-only
pin to one side would regress that case (name dropped or over
vehicles), so the side must be **chosen at build time**, where the
ink around each hall is known — not hardcoded in the style.

## Smallest consumable slice (next PR)

1. **Build** (`scripts/lib/sheets.mjs`, in `drawSheet` after the hall
   features are placed and the bus/rail ink grids exist): for each
   `hall-label`, try the eight anchors around the hall's reach `r`,
   score the name's box (rows via the same wrapping the plan uses)
   against bus/rail ink and other lettering already placed, and emit
   the winning anchor as a property — mirroring how station names
   emit `anchor`/`px`. Fallback when nothing is clear: emit no
   anchor (today's behaviour), so a hall name is never lost by the
   bake alone; the plan records the played side instead.
2. **Plan** (`scripts/lib/lettering-plan.mjs` `planEntries`): read the
   emitted anchor so `hall-label` stops record `side`, and
   `sideFaults` audits it like the other kinds.
3. **Renderer** (`public/js/sheets/style.js` `hall-label` layer):
   `text-anchor: ['coalesce', ['get','anchor'], 'left']` with the
   existing radial offset, replacing `text-variable-anchor` only for
   features carrying the baked anchor. Features without one keep
   today's variable list — the fallback is per-feature, so old tiles
   and the Civic Center corner case keep working.
4. **Tests**: unit test that a hall surrounded on four sides bakes a
   corner anchor and one with clear right room bakes `left`; style
   test that the layer reads `anchor` with the variable fallback;
   update the `labels-vs-vehicles` source-grep test to the new shape.
5. **Evidence**: `npm run build:sheets`, `npm run check:plan`, then
   before/after captures (downtown Civic Center z15/z16, DIA z15 as
   unchanged control, light+dark, 390px) via a `mac-job` command job,
   read by the implementer — the capture recipe from PR #726 was
   session-local and is not committed, so step 5 includes committing
   it under `qa/` with the slice.

Estimated size: ~120 lines across the three files plus tests;
build-side scoring is the only novel logic. Risk is contained by the
per-feature fallback: worst case is today's behaviour.

## Later stages (not this slice)

- **Places, not just sides, for line lettering at fractional zooms**
  (#158 core): `bus-label`/`bus-street` instances are still spaced by
  MapLibre along each tile's line (`symbol-spacing`), so at fractional
  zooms instances shift with the viewport instead of sitting at the
  plan's recorded centres. Consuming plan centres means emitting
  point features at the plan place (like `bus-stack` already is) —
  a tile-format change, sized separately.
- **Ground/place names (#235)** and **route-end labels**
  (`routeEndLayers`, still `text-variable-anchor`): same bake-then-read
  pattern once their places are planned.
- **Endpoint bands** z8.15/z16.6 were closed in #757; no consumption
  work remains there.

## Blocker for doing the slice in this session

The slice needs a full `build:sheets` + tile cut + screenshot cycle
to verify (steps 5). That cycle runs as a queue job, and the result
must be read back before the PR can honestly claim "verified" — it
cannot be completed inside this scoping session. It is ready to pick
up as the first PR of the staged plan above.
