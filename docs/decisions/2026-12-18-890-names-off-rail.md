# 2026-12-18: low-zoom names keep off rail; two no-text passes for the checks (#890)

## The fault

The whole-district drawing serves down to z8.15 (`LOWEST`). Its text stays one
size while the ground shrinks, so a name placed clear at the drawing's own
zoom can still sweep across a rail line further out. In the phone views of
`qa/checks/lowzoom-names.spec.mjs` (regional z8.9, district z8.37) the station
names `Lincoln`, `Littleton / Mineral` and `Union Station` were drawn over
rail cores. A name over its line cannot be read as belonging to it
(Principle 4), and the line is the map's fact (Principle 1).

The hard swept-rail test in `scripts/lib/sheets.mjs` (`names`) applied only to
pointing names; a name beside its station paid rail ink as a soft cost only,
which a junction's ink could outweighed by a far side.

## What changed

1. **Every whole-district name is scored against rail first.** The hard test
   now applies to station names too, on the box actually drawn plus 4 px of
   air (the halo reaches past the box). A pointing name still excepts its own
   line (#579). The association costs and the across-zoom side preference stay
   in the score, so a hub's name is not sent away from its mark to win this.

2. **Two no-text passes for the screen checks** (`qa/screen/inpage.mjs`,
   `capture.mjs`, `measure.mjs`). The spec file itself is unchanged.
   - `T` keeps every label but station/place names. The rail-core assertion
     compares the map with `T`, and a rail letter sits on its line by design
     ("Only what names a line sits on it: a rail letter or a bus number").
     Hiding it made each letter's glyph read as a covered core (144 px regional,
     162 px district, exactly the badges).
   - `T2` hides every label text. It is the ground the glyph-coverage measure
     reads, so a letter's own glyph over its badge is not counted as covered
     text.

## Evidence

- mac-job 1880 (repro on main 5fe967e5e): aggregate 360 light regional,
  526 light district; the dark runs the same names.
- mac-job 1888 (hard swept test for all names): all station-name occlusion
  gone; 144/162 left, exactly the line letters.
- mac-job 1919 (rail test on the drawn box, `T2` split): aggregate 1 px left
  (Union Stn's name corner on the R line), `B`/`R` coverage passes, `W` still
  absent at the regional view.
- mac-job 1965 (4 px of air): the same 1 px remains; `W` still absent.

## Still open

`W` (station 184, Jefferson CO Government-Golden) is pinned by the regional
view but neither its name nor its badge is drawn there; both are drawn at the
district view. Its built feature is present and `held`, with
`cover: "|EV|"` and nothing picked, so the cause is not yet established. The
1 px Union corner and `W` must both be cleared before the spec passes.
