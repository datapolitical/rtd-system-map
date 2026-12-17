# #331 shared-copy bus-list and street-name snapping

This is one slice of #331 (the inventory comment 7800388133), not the whole issue:
shared bus-list/street-name copies keep the wider drawing's place across a band
edge, as line letters already do (`letterPriors`, #792) and station names do for
their side (`namePriors`, #156).

## Change

- `listPriors(wider, zoom)` (scripts/lib/sheets.mjs) reads the wider drawing's
  `bus-label`, `bus-stack` and `bus-street` anchors at this zoom, keyed by list
  identity (`priorKey`: tokens in `inOrder`, so rows/commas do not split a list).
- `labelRuns(..., { prior })` tries the wider anchor first for each copy when it
  lies on the run and within half the drawing's spacing. It goes through every
  existing clearance, tile, stop, repeat and spacing check; when any fails the
  drawing's own free choice is the fallback.
- `drawSheet` passes the prior to both the bus-list and street-name calls. The
  widest drawing has no wider neighbour, so it is unchanged.

Principles (docs/principles.md):
- 4. Every label clearly belongs to one thing. "A label that can't be tied to its
  line or place at a glance is dropped, not nudged."
- 5. The map is calm, not crowded. "A mark is there because someone looking at
  that much of the city needs it."
- 6. The map looks designed by a person: even packs, clean branches, lines that
  end together.

## Evidence

Filled from the mac-job own-build below.

## What remains

The rest of #331: the common all-lettering plan, ground names through #235's
adapter, route-end labels in the plan, the Mac/Safari matrix, and the
baseline-metrics artefact.
