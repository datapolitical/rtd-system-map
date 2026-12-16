# #331: bus route lists and station names crossfade at band edges

Refs #331. Next slice from PR #806's unmet list (letter/letter-chip crossfade
landed there; bus-number and station-name fades remained).

## Diagnosis

In the continuous camera each drawing's layers serve only its own band
(`sheetStyle`, public/js/sheets/style.js), and `smoothLayer` interpolates only
sizes. PR #806 eased `letter`/`letter-chip` over ±0.5 zoom at each edge, but
the other placed labels — `bus-number`, `bus-stack`, their picked and homeless
variants, and the station-name layers `name`, `hall-label`, `hall-label-var` —
still appear/vanish at full opacity at z11/z13 (captures at z10.75/11.25 and
z12.75/13.25, before-job 1451 counts per layer in
`qa/331-fractional-letters/captures/before-info.json`).

## Chosen slice

Renderer-only: extend `fadeLetterLayer` (renamed in purpose, kept in name) to
the bus-list and station-name bases, same ±0.5 zoom pattern: outgoing opacity
1→0, incoming 0→1, product when both apply, bands extended into the overlap.
A pre-existing opacity on the layer is multiplied, not replaced. No build
change, no other layer kind touched. Non-continuous style unchanged.

The first own-build captures (job 1452) were pixel-identical to the before
captures: the drawing handoff (`drawing-handoff.js`) gates every non-active
drawing's layers to `minzoom 24`, so no fading layer of a neighbouring
drawing ever renders (this also meant PR #806's letter fade was inert in the
live map). `show()` now keeps a neighbouring drawing's fading layers
(`fadesAtEdge`) at their style gates inside the ±0.5 window around the shared
edge — MapLibre hides them outside it — and the handoff requests the
neighbour's tiles inside the window. All other layers stay gated to the one
active drawing, as before.

## Principles

- 4: "Every label clearly belongs to one thing. A label that can't be tied to
  its line or place at a glance is dropped, not nudged." A fading bus list
  stays beside its street and a fading station name at its built anchor; the
  fade only softens arrival/departure — nothing is nudged, and no copy gains
  a place it was not built at.
- 5: "The map is calm, not crowded." The pop at z11/z13 is the crowding the
  eye catches mid-pinch; easing lists and names over a full zoom of travel
  removes it without adding or removing any label.
- 6: "The map looks designed by a person." Numbers and names dissolving
  between drawings reads as one drawing becoming the next, not a redraw.

## Not in this slice

Shared-copy place-snapping for bus lists/names (the build-side half of #331,
à la letterPriors for letters): copies baked at different places in two
drawings still crossfade between those places over ±0.5 zoom. If captures
show doubled/ghosted lists in the overlap, the fallback is build-side
snapping or fading only single-drawing copies.

## Follow-up: the handoff's best drawing inside the window

The first own-build dump (job 1583) reached the fade window with
`{atEdge: true, active: 1, target: 1, zoom: 10.75, needed: [1, 1.5], best: null}`:
the neighbour was needed and gated, but the handoff's fallback choice only
considered drawings at or below the target's zoom, so with drawing 1's tiles
missing it had nothing to show. `best` now also admits the adjacent drawing
while `atEdge` is true (the fade-window neighbour), keeping the target ceiling
everywhere else so a warmed drawing far ahead can never become active. The
same run also rebuilt the committed first-frame bundle, which the page loads.

Principles 4 and 5: the neighbour's fading names belong to their stations and
show only inside the window; showing them instead of nothing keeps the edge
calm rather than blank.
