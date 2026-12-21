# 2026-12-21: held names are feature-state, not a filter per layer

Issue #1076, from the #1065 measurement (44 ms of names work per pan on the Mac GPU, ~9
`setFilter` calls). Each `map.setFilter` marks the drawing's source for reload and calls
`_update()` at once, so it re-parses tiles and forces a placement pass.

## Decision

Keep names off the controls and the screen edge through **feature-state in a paint
property**, not through each layer's filter:

- `promoteId: 'nid'` gives a station's name, letters, chips and arrow one feature id.
- The name/letter/chip/square/pointer layers read `offName`/`offLetter`/`offChip`/
  `offPointer` in their ink and halo colours (style.js). Colour, not opacity, leaves the
  drawing handoff's crossfade alone.
- The page sends only changed states, all drawings in one frame (main.js).

The directions in the issue were weighed: one shared clause still needs one `setFilter`
per layer and so one reload each; batching filters into one task only makes one long task
(and on a phone #979 measured 30-56 ms per filter); feature-state removes the reload
itself.

## Also

`edgeLabels` now judges only names that reach the screen. A name wholly outside is not
cut and not under a control, and dropping it changed every layer's filter on every pan.

## Result

Mac GPU, 390x844, both themes, 20 pans + 10 zooms: names work 44 -> 6.6/7.0 ms median,
9 filter calls -> 1 state step (0.1 ms), extra placement passes +14 -> +1, frames over
50 ms 2 -> 0. The pin screen check shows no station name under a control and no name
missing. The remaining ~5 ms is the source-feature query, not the off-chrome application.
