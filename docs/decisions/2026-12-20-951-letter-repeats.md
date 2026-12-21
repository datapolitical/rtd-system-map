# 2026-12-20: a line's letter repeats at most once in a phone view (#951)

The 2026-12-19 design-review scorecard found the same rail letter three to five
times on one line inside a single 390 x 844 phone view (E five times, T five
times and R five times at zoom 14; E four times at zoom 10). The drawings'
letter discs were placed path by path: each path of a line put a disc near both
of its ends and one every `letterEvery` px between (190 at the zoom-10 drawing,
260 at 12, 340 at 14), and across paths only a 32 px letter-to-letter clearance
held. Two paths that meet therefore put two copies of the same letter a few px
apart at the join, and a long path repeated its letter every few hundred px.

The repeat distance is now 930 px at the drawing's own zoom
(`SIZES.letterRepeat`): the diagonal of the 390 x 844 phone view, so two copies
of one line's letter can never share one view. It is one distance on the
screen, not a value per drawing, because the page shows a drawing from its own
zoom in: at its own zoom the same pixels are the fewest they ever are, so this
is the closest two copies come on screen. One line's letters keep that distance
across all of its paths (one grid per line), and the line repeats at it. Nothing
is dropped from a long line: the clearest-point pass now runs for a stretch with
no letter however short, and a line shorter than one repeat keeps one letter.

Evidence: `test/sheets.test.mjs`, "one line never repeats its letter within a
phone view (#951)" (red before the per-line grid: copies 58 px apart at a path
join; green after), with the #445, #507 and #331 letter tests retargeted to the
new distance rather than loosened. `qa/951-letter-repeat/` captures the
scorecard's ten named views, both themes, 390 x 844, on real data, and counts
each line's letters per view (0 is a failure, more than one is the fault).

Not covered: during the half-zoom crossfade between two drawings both sets are
on screen at partial opacity, and at the far end of a drawing's band the letters
are up to twice as far apart on screen, so a view can fall between two of them
(the line is still lettered within the drawing, and the scorecard views are at
the drawings' own zooms). A repeat distance that guaranteed a letter in every
view at the band's far end would have to be half this one, which puts two copies
back in one view at the near end; the two cannot both hold for one drawing, so
the one the issue names (no repeat in a view) is kept.
