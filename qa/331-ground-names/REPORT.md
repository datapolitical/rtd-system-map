# Ground-name adapter contract (#235 <-> #331)

Inventory row 7800388133 (issue #331 done-when inventory, 2026-12-17):
**"Ground lettering integrated via #235's adapter (ground names must not steal
reserved transit room)"** - NOT-STARTED, smallest next slice: *"Adapter
contract only: expose ground-name candidates/obstacles to the common planner,
no placement change. ~60 min design + stub."*

## What this slice is

The contract, not an integration. `scripts/lib/basenames.mjs` now exports:

- `GROUND_NAME_CONTRACT` (record shape version) and `GROUND_NAME_PRIORITY`
  (ground names come after every transit kind).
- `groundNameCandidates(basenames)` - one candidate per placed ground name:
  stable id, class, text, one ground point, side, active range, priority, and
  the exact ink box (`sideBox`) it takes on each drawing that letters its
  class.
- `groundNameObstacles(plan, zoom)` - one obstacle per stop of a non-place,
  non-`partOf` label in the common plan: owner id, kind, zoom, rotated ink box.
- `groundNameAdapter(basenames, plan, zooms?)` - both lists together, read-only.

`roomOfPlan` now reserves exactly `groundNameObstacles`, so the adapter is the
existing reservation rule rather than a second one.

## Principles (docs/principles.md, quoted)

4. **Every label clearly belongs to one thing.** "A label that can't be tied
   to its line or place at a glance is dropped, not nudged."
5. **The map is calm, not crowded.** "A mark is there because someone looking
   at that much of the city needs it."

## Evidence

Unit (`test/basenames.test.mjs`, 25 pass): candidates carry the reserved ink
box and only the drawings that letter their class; obstacles exclude place
names, compound parts and other drawings; `roomOfPlan`'s boxes are identical;
the adapter mutates neither plan and `placeBaseNames` gives the same result
before and after it runs.

Numeric reading at the brief's z10 and z12, from the real built plan
(`node qa/331-ground-names/check.mjs`):

```
contract 1; plan version 2; 9688 labels
z10: 49 obstacles (line-letter 23, station-name 26); roomOfPlan identical: true; digest 3204bc6297d4bcc4
z12: 355 obstacles (line-letter 80, route-list 208, station-name 67); roomOfPlan identical: true; digest cd1e0a7c91705086
```

No rendered captures are committed: the adapter is not wired into placement,
so no pixel can differ. The numeric reading above is the capture, at the two
requested drawings.

## Risks / follow-ups

- `groundNameCandidates` needs a built `basenames.json`; this checkout has no
  `public/data/basenames.json`, so the candidates side is unit-tested on plans
  and the obstacles side is read from the real plan.
- The planner that consumes the contract (joint placement with ground names as
  the lowest priority) is the remaining #331 work; this slice deliberately
  does not touch placement.
