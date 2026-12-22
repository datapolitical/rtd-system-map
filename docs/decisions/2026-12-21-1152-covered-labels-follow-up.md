# 2026-12-21: covered labels follow-up

Issue #1152, the follow-up to #1137's covered-names measurement (PR #1151, not in this
checkout: this work was made on main, and each item was fixed where it applies there).

## What the measurement found

- The "map alone" pass (A) hid the page's controls. Hiding them also released the
  map's keep-out marks, so MapLibre was free to place basemap labels the rider never
  sees (a freeway name under the search bar). A later pass drew them, and the report
  counted them as covered by the control they had only been drawn because of.
- The keep-out wrapper `#live-controls` spans the full phone width, but it paints
  nothing: its mode pill and status line do. Every label in the wrapper's empty area
  was reported under a control.
- A name drawn under the zoom button at the rider's picture could be held by the page
  a few frames later, when the control-free picture was taken. The pixel "hidden"
  measure compared the two pictures, so it read 0 for exactly the case it was meant
  to catch.
- The held states were applied only from the settling queue (idle callbacks), so a
  covered name could show for the first frames after a pan.

## Decision

- The control-free pass ghosts the controls (their paint made transparent, their boxes
  kept) instead of hiding them, so the keep-out marks stay and basemap labels are not
  drawn only in that pass.
- A control's recorded box is what it paints: its own box when it has a ground, border,
  shadow or text of its own, and for a see-through wrapper the union of its painting
  children. `#live-controls` is recorded as its mode pill, not as the full-width strip.
- The pixel "hidden" measure judges the rider's picture: a label counts only when it is
  drawn there (a pixel outside the controls that the no-text pass does not have, with A
  agreeing it is the same label, or a pixel A has and the control changed under it).
- Station names are judged against the controls in the moveend/idle task itself, from
  one source query (6-7 ms at a dense phone view), before the settling queue runs; the
  settling pass reuses that read when no tile data arrived since.

Nothing is moved: only text is held. Lines, stations and vehicles stay where the data
puts them.

## Evidence

qa/1152-covered-labels-follow-up/REPORT.md: the 14 pin views at 390 x 844 in both
themes before and after, the before/after captures, per-pan long-task counts, and the
unit tests that fail without each fix.
