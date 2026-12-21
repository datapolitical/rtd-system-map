# 2026-12-20: The downtown direction pins are controls

## Context

The no-browser data check (`qa/screen/data-checks.mjs`) has two pins, d01 and
d02, that required a `shape-direction` fault at downtown in drawings 1 and
1.5. They were recorded on 2026-12-11 from a person looking at the live map:
the downtown bus grid was drawn at angles the streets do not have.

On 2026-12-19, #1001 (`fix(927): bound the bus street tidies on the ground`)
found the cause. The bus street graph is tidied at a drawing's scale with
pixel sizes tuned on the close drawings; on drawings 1 and 1.5 the fold
distance, weld snap and gap reach came to most of a downtown block, so
diagonal streets a block apart were folded into one and corners that are not
there were welded. Each is now bounded at 30 m on the ground.

Since then the shape check finds no direction fault at downtown, so both pins
were `missed` on every pull request and the data job was permanently red. A
check that is always red cannot tell a real failure from drift.

## Decision

d01 and d02 become `expect: "absent"` controls with the same match (kind,
drawing, severity, and the 1.5 km box at downtown), like d03 already is for
drawings 2 and finer. They fail if a direction fault at downtown comes back.

The check is not loosened. The pins keep the same place and severity, so a
regression raises them. Because a control proves only quiet, d25 is added: a
planted `shape-direction` fault (one bus route's real street directions turned
25 degrees on drawing 1, on the real sheets, marked `evidence.plant`). It keeps
the rule proven to fire; the pin's match uses that mark, so a real fault of the
same kind cannot satisfy it. Red and green were shown on real runs: scored
against the 2026-12-17 shape findings (before the fix's drawing), d01 had 1
and d02 had 2 matching faults; against the 2026-12-20 run both are clean.

## Consequences

- The data job can be green again, so a red one means something.
- If the downtown drawing regresses, the data job fails with d01 or d02
  raised instead of silently passing.
- The shape baseline (`qa/screen/baseline-data.json`) is unchanged by this
  decision; its new and gone fault lists are reported, not enforced.
