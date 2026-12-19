# 2026-12-18: low-zoom names keep off rail; two no-text passes for the checks (#890)

## The fault

The whole-district drawing serves down to z8.15 (`LOWEST`). Its text stays one
size while the ground shrinks, so a name placed clear at the drawing's own
zoom can sweep across a rail line at the zoom a phone rests at. In the phone
views of `qa/checks/lowzoom-names.spec.mjs` (regional z8.9, district z8.37)
`Lincoln`, `Littleton / Mineral` and `Union Station` were drawn over rail
cores. A name over its line cannot be read as belonging to it (Principle 4),
and the line is the map's fact (Principle 1).

The hard rail test in `scripts/lib/sheets.mjs` (`names`) applied only to
pointing names; a name beside its station paid rail ink as a soft cost only.

## What changed

1. **Station names are scored against rail as a hard first key.** The box
   actually drawn, with air for the halo, must stay off rail, station marks
   and letters. The same box, scaled to the phone's rested whole-district view
   (issue #682: z8.3738), is scored too: at that view the fixed-size text
   stands farther from its pin than at the drawing's own zoom. A pointing name
   still excepts its own line (#579). Association costs and the across-zoom
   side preference stay in the score, so a hub's name is not sent away from
   its mark; Union Station stays within the spec's 48 px and clears the rail.

2. **Two no-text passes for the screen checks** (`qa/screen/inpage.mjs`,
   `capture.mjs`, `measure.mjs`). The spec file itself is unchanged.
   - `T` keeps every label but station/place names. The rail-core assertion
     compares the map with `T`, and a rail letter sits on its line by design
     ("Only what names a line sits on it: a rail letter or a bus number").
     Hiding it made each letter's glyph read as a covered core (144 px
     regional, 162 px district, exactly the badges).
   - `T2` hides every label text. It is the ground the glyph-coverage measure
     reads, so a letter's own glyph over its badge is not counted as covered
     text.

## Evidence

- mac-job 1880 (repro on main 5fe967e5e): aggregate 360 light regional,
  526 light district; the dark runs the same names.
- mac-job 1888: all station-name occlusion gone; 144/162 left, the badges.
- mac-job 1919: `B`/`R` coverage passes; 1 px left at Union Station's name.
- mac-job 1970: after #931 (issue #925), `W` is drawn at the regional view.
- mac-job 2013: full `lowzoom-names.spec` on the branch merged with main
  ae9cde351, both themes: **10 passed**.
- mac-job 2015: `npm test`: **exit 0**.

The Union Station 1 px was the name's halo over an R core at the rested view.
Scoring the rested-view box makes the two-row `Union\nStation` placement win
(it clears rail there); the halo stays 2 px, as designed.

## Pictures

The district and regional phone captures in both themes show `Lincoln`,
`Littleton / Mineral`, `Union Stn`, `W` and the other pinned names, with the
rail line continuous beside them.
