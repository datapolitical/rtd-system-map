# A station name keeps its chosen side while that side is hard-clear (lettering audit F1)

- 2026-12-15: The side chosen across zooms for a station name (#331) was a strong
  bias carried as a score cost (SIDE_COST, 60), not a hold: a clear opposite side
  won wherever its raw ink score beat the chosen side by more than the cost.
  The lettering audit (F1, HIGH; Principles 4 and 6) found Union Station's name
  right of its mark at zoom 10–11, far left of it at zoom 12–14, and right again
  at zoom 15 — the same place in three positions across five zoom steps, reading
  at zoom 12–14 as a label for the ground west of the hall, not the hall.
  The plan already recorded the cause: the joint choice picked the right-hand
  side (`left` anchor), and zoom 12–14 deviated with "the side chosen across
  zooms (left) is not clear here", on soft ink alone. Measured on the option
  pass, the right-hand side at zoom 12/13/14 was hard-clear (no rail hits, no
  collisions) with raw scores 261/175/137 against the flipped side's
  47/58/61 — gaps of 214/117/76 points of street ink, each beating the
  60-point side cost. After this change a rebuild puts Union Station's name
  on the right-hand side at every drawing, zoom 8.75 to 16.

  The rule is now: the chosen side holds wherever it is hard-clear — no rail
  ink, no name collision, no covered held chip (`railHits`/`hits`/`chipHits`
  all zero, the same hard constraints that already ranked first). Soft ink
  (streets and lines under the halo) no longer flips a name across its mark.
  Only a hard block on the chosen side lets another side win, and then the
  drawing still records why. A picked route's second place may still leave
  the chosen side to clear the pick (#117), unchanged. This supersedes the
  "strong bias, not an absolute" half of the #331 rule; the joint choice
  itself (fewest drawings where the side cannot be set, then calmest) is
  unchanged.
