# #331 shared bus-list copies: one place across adjacent drawings

This is one slice of #331 (inventory comment 7800388133), not the whole issue. Bus
route lists now keep the wider drawing's place across a band edge, as line letters
already do (`letterPriors`, #792) and station names do for their side
(`namePriors`, #156). Street names keep their existing `carryNames` path.

## Change

- `listPriors(wider, zoom)` (scripts/lib/sheets.mjs) reads the wider drawing's
  `bus-label` and `bus-stack` anchors at this zoom, keyed by list identity
  (`priorKey`: tokens in `inOrder`, so "0, 1" and "0,\n1" are one list).
- `labelRuns(..., { prior })` tries the wider anchor first for each copy when it
  lies on the run, within half the drawing's spacing, and inside the block the
  drawing already chose. It passes every existing clearance, tile, stop, repeat
  and spacing check; where any fails, the drawing's free choice is the fallback.
- `drawSheet` passes the prior to the bus-list call. The widest drawing has no
  `wider`, so it is unchanged.

The same-block limit came from an attribution run: a route-list-only variant lost
`street-name:Broadway#17` at z15 (base had 0 gave-way faults on the same data). A
list may adjust its chainage along its block, never relocate to another block and
take a street name's room.

## Principles (docs/principles.md)

- 4. **Every label clearly belongs to one thing.** "A label that can't be tied to
  its line or place at a glance is dropped, not nudged." The snapped copy stays on
  the same street and list identity, and a snap that costs another label is refused.
- 5. **The map is calm, not crowded.** "A mark is there because someone looking at
  that much of the city needs it." Holding a shared copy in place removes a jump
  without adding or removing a mark.
- 6. **The map looks designed by a person:** even packs, clean branches, lines that
  end together. A list that holds its place through a pinch reads as drawn once.

## Evidence

Own-build queue job 1734 (npm ci, build:data, check:plan, tests, dump):

- `npm run check:plan`: passes (the plan is whole and consistent; two street names
  the drawings themselves gave up are listed with their reasons).
- `node --test test/sheets.test.mjs`: 146 pass, 0 fail.
- Numeric capture (`captures/dump-final.json`): of consecutive-drawing copies,
  route-list 4112/4122 held within the plan's 2 px move limit (99.8%, max 53.0),
  street-name 2214/2362 (93.7%), station-name 2/368 (they track their bars),
  line-letter 1095/1095 (100%).

## What remains

The rest of #331: the common all-lettering plan, ground names through #235's
adapter, route-end labels in the plan, the Mac/Safari matrix, and the
baseline-metrics artefact.
