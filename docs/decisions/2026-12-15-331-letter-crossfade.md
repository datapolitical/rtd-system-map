# #331: single-drawing line letters crossfade at band edges

Refs #331. Next slice from PR #792's unmet list (copies existing in only one drawing
still appear/vanish abruptly at band edges; renderer crossfade candidate).

## Diagnosis

In the continuous camera each drawing's layers serve only its own band
(`sheetStyle`, public/js/sheets/style.js), and `smoothLayer` interpolates only
sizes. PR #792 snapped shared copies to the wider drawing's places, but a copy
baked into only one drawing (counts differ per drawing: letterEvery 190/260/340/420)
pops in at z11/z13 at full size while its neighbours are mid-interpolation.

## Chosen slice

Renderer-only, letter layers only: `fadeLetterLayer` extends the outgoing
`letter`/`letter-chip` layers half a zoom past the next drawing's zoom and the
incoming ones half a zoom before their own, with icon/text opacity ramping
0->1 (incoming) and 1->0 (outgoing) across the same span (product when both
apply). Shared copies crossfade in place on their snapped place; single-drawing
copies ease in/out over ±0.5 zoom. No build change, no new tiles (each source's
tile zooms already cover the overlap), no other layer kind touched. Non-continuous
style unchanged.

## Principles

- 4: "Every label clearly belongs to one thing. A label that can't be tied to its
  line or place at a glance is dropped, not nudged." A fading copy stays on its own
  line at its built place; the fade only softens its arrival/departure — nothing is
  nudged, and no copy gains a place it was not built at.
- 5: "The map is calm, not crowded." The pop at z11/z13 is the crowding the eye
  catches mid-pinch; easing single-drawing copies over a full zoom of travel
  removes it without adding or removing any letter.
- 6: "The map looks designed by a person." A letter easing in as its line's disc
  spacing changes reads as one drawing dissolving into the next, not a redraw.

## Not in this slice

Bus route-number crossfades, station-name handover, and the rest of PR #781's
unmet list. If captures show double-disc ghosting of shared copies, the fallback
is to fade only copies flagged single-drawing by the build; captures at
10.75/11.25/12.75/13.25 (light) and 11/13 (dark) adjudicate.

Note (merge fix): the fade runs as stops on a single zoom interpolate (MapLibre allows one zoom subexpression per expression), and landmark copies skip line-less fade sub-bands.
