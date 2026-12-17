# #331: shared bus-list copies keep the wider drawing's place

Refs #331. Next slice from the 2026-12-17 inventory (comment 7800388133): shared-copy
place-snapping for bus lists, after the line-letter prior (#792) and the
station-name side prior (#156 `namePriors`).

## Diagnosis

The continuous camera interpolates sizes between drawings, but each drawing's bus
lists (`bus-label`, `bus-stack`) and bus street names are placed independently by
`labelRuns()` in scripts/lib/sheets.mjs. A list that exists on both sides of a band
edge can therefore be set at a fresh chainage in the closer drawing and jump during
the pinch. Line letters already solve this with `letterPriors()`: the wider
drawing's disc places are read per route and a free choice within half a spacing
snaps back to one when it still fits. Station names already have `namePriors()` for
their side, and street names are carried by `carryNames()`. Bus route lists had no
equivalent.

## Chosen slice

Build-side only:

- `listPriors(wider, zoom)` collects the wider drawing's `bus-label` and
  `bus-stack` anchors in the pixels of `zoom`, keyed by list identity (tokens in
  `inOrder`, so "0, 1" and "0,\n1" are one list).
- `labelRuns()` takes an optional `prior` map. For each copy it computes the free
  choice as before, then, if a wider anchor projects onto that run within 2 px and
  lies within half the drawing's spacing, it tries that place first. The snapped
  try goes through every existing check (clearance, tile edge, stop rings, repeats,
  spacing); where any fails, the free choice is the fallback. Coverage is unchanged
  by construction because the snap never reaches beyond half a spacing.
- `drawSheet()` passes `listPriors(wider, sheet.zoom)` to the bus-list
  `labelRuns()` call. The widest drawing has no `wider`, so its output is
  unchanged. Street names are left to `carryNames()`, which already keeps them near
  their wider place.

## Principles

- 4. **Every label clearly belongs to one thing.** "A label that can't be tied to
  its line or place at a glance is dropped, not nudged." The snapped copy is on the
  same street and the same list identity as the wider one; it is never moved to
  another feature, and a failed snap leaves the drawing's own choice.
- 5. **The map is calm, not crowded.** "A mark is there because someone looking at
  that much of the city needs it." Keeping a shared copy in place across a band
  edge removes a jump without adding or removing a mark.
- 6. **The map looks designed by a person:** even packs, clean branches, lines that
  end together. A list that holds its place through a pinch reads as drawn once.

## Not in this slice

Renderer changes, station names beyond their existing side prior, street names
beyond `carryNames`, the rest of the joint all-lettering plan, and any change to
RTD network facts.
