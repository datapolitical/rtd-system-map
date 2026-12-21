# 2026-12-21: a line's letter is in every phone view, and never three times in one (#951)

The 2026-12-19 design-review scorecard found the same rail letter three to five
times on one line inside a single 390 x 844 phone view (E five times, T five
times and R five times at zoom 14; E four times at zoom 10). The drawings'
letter discs were placed path by path: each path of a line put a disc near both
of its ends and one every `letterEvery` px between (190 at the zoom-10 drawing,
260 at 12, 340 at 14), and across paths only a 32 px letter-to-letter clearance
held. Two paths that meet put two copies of the same letter a few px apart at
the join, and a long path repeated its letter every few hundred px.

## What cannot be done

"At least one copy in every view" and "at most one copy in every view" cannot
both hold for a line longer than a view. Along a line with copies `s` apart, a
view always holds one when `s` is no more than its span, but can hold two unless
`s` is more than that span. That is geometry, not data. So the design takes the
better of the two, in the order of the principles.

## The rule

Chris decided (2026-12-21): **coverage first, capped at two.** Principle 1
(truth: a line drawn in a view with no letter cannot be named) is above
Principle 5 (calm: a repeated letter is only a cost). A view may hold two
copies; it must never hold three.

- **A pair is kept out of a 380 x 422 box** (`SIZES.letterApart`) at the
  drawing's own zoom, just under half the view each way. A gap between copies is
  then narrower than the view in at least one direction, so a view of the line
  always contains a copy: coverage. Two such gaps cannot both fit the 844-tall
  view, so a view holds at most two: the cap.
- **A third copy is refused outright** (`third`, one line's own points): a bend
  can let three points pass the pair rule (an L of (0,0), (0,423), (381,423) has
  every pair outside the box yet all three in one view), so the pair rule alone
  does not prove the cap.
- **The spacing pitch** (`SIZES.letterTry`, 380 px) is the shorter side of the
  view, so a line is tried for a letter often enough wherever it runs.

The recorded repeat distance is therefore the 380 x 422 exclusion box with a
hard cap of two per view, not a single round distance. A round 930 px (the
view's diagonal) was tried first and removed every repeat, but left a line with
no letter in 8 of the ten scorecard views (its nearest copy 6 to 66 px outside
the view), which fails Principle 1.

## Evidence

- `test/sheets.test.mjs`, "one line never shows its letter three times in a
  phone view, and still names itself (#951)" (red before: three copies at a
  knot that three paths meet at; green after), with the #445, #507 and #331
  letter tests retargeted to the new rule rather than loosened.
- `qa/951-letter-repeat/` captures the ten scorecard views and the hub at every
  zoom z10-z14, both themes, 390 x 844, on real data, and records for each view
  every line's copies and its nearest pair (0 lines with no letter is a failure,
  more than two copies is the fault). The before captures are the same views on
  the drawing code from main.

## What the captures measured

On the thirty views (the ten scorecard pairs and the hub at z10-z14, both
themes, 390 x 844, capture job 2464), after the rule: no view holds a line's
letter more than twice (the worst are C 2x, W 2x, R 2x), and most lines are
named. Ten views still hold one line with no letter in the view. Two are a
near miss: R at z10 has its copy 6 px outside the view edge, half a disc
visible. The rest are T at z11 and z12, whose two nearest copies are about 187
px outside the view on either side: any copy inside would be a third in that
view, which the cap refuses. So where naming a line and never showing three
conflict, the cap wins and the line is left unnamed; giving it a letter there
needs a third copy, which the decision does not allow.

## Not covered

During the half-zoom crossfade between two drawings both letter sets are on
screen at partial opacity and the cap is not checked across them. At the far
end of a drawing's band the drawing is shown up to twice as large, so a pair is
further apart on screen than measured (the cap still holds, since the box grows
with it) while the horizontal span a view shows shrinks in drawing px, so
coverage is weaker there; the scorecard views are at the drawings' own zooms.
