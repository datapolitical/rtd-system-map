# #331: line letters keep the wider drawing's place across fractional zooms

Refs #331. Next slice from PR #781's unmet list (fractional-zoom line-letter places),
after edge letters (#737) and planned place sides.

## Diagnosis

In the continuous camera, `smoothLayer` (public/js/sheets/style.js) interpolates only
sizes between drawings: "Offsets, wording, alignment and placement remain those of the
active drawing." Line-letter disc places are baked per drawing by `letters()` in
scripts/lib/sheets.mjs, independently per sheet (letterEvery 190/260/340/420 px at
sheets 1–4; disc counts in the built data 27/78/223/685). So across a band edge
(z11, z13) sizes are mid-interpolation while places jump to a fresh chainage and
copies appear or vanish at once — the between-drawings half of #331's problem.

## Chosen slice

Build-side, mirroring the existing station-name prior (`namePriors(wider, zoom)`):
`letterPriors(wider, zoom)` collects the wider drawing's disc places per route, and
`letters()` snaps each free choice (first, last, spaced) to the nearest prior place
within half a spacing when it still fits that drawing's own clearance/alone rules.
The snap never reaches further than half a spacing, so coverage (every screen the
letter served) is unchanged; only the chainage is inherited. Sizes, the continuous
camera, and all other lettering kinds are untouched. A prior point off the line or
no longer clear is ignored.

## Principles

- 4: "Every label clearly belongs to one thing. A label that can't be tied to its
  line or place at a glance is dropped, not nudged." The disc stays on its own line,
  snapped only to a place measured on that line in the wider drawing; nothing is
  nudged off it.
- 5: "The map is calm, not crowded." Removing the at-edge jump/pop of discs calms the
  fractional zoom; letter count is unchanged by construction.
- 6: "The map looks designed by a person." A disc holding its place through a pinch
  reads as drawn once, plan-consistent across the gap (#331: choose the placement
  function of zoom once).

## Not in this slice

Renderer crossfades at band edges, copies that exist in only one drawing, bus line
letters (none are drawn as discs), and the rest of PR #781's unmet list.
