# #160 zoom 9–12 review — defects needing a decision or a bigger change

Band reviewed: zoom 9–12 on main (`527bbfa`), `/` page, real RTD data,
390×844, light + dark. Method and pictures: `REPORT.md` in this folder.
Each item below names the principle it serves (DESIGN.md order).

## 1. The two bus-only halls are drawn but never named between zoom 12 and 14

- **Pictures:** `term-civic-z12.1x-light.png`, `term-boulder-z12.1x-light.png`,
  `taphall-civic-z12.6-light.png`, `taphall-boulder-z13.1-light.png`.
- **What a rider sees:** at 12.1–13.1 the Civic Center and Downtown Boulder
  halls are visible (since #568) as small rooms where streets end, but nothing
  says what they are. Tapping the hall at its centre opens "Routes on this
  street" (Civic Center) or nothing (Boulder) — never the station. Their names
  appear only from zoom 14 (`hallNameFrom: 14` in `scripts/lib/sheets.mjs`,
  deliberately kept at 14 by #568's decision log: "The hall's name beside it
  stays from sheet 3 (zoom 14)").
- **Rider consequence:** a rider choosing a bus downtown (zoom ~12.5 is where
  bus numbers appear) reaches the main downtown bus hall and cannot tell it is
  where buses board, nor its name, without zooming to street level. Principle 2
  (everything can be read) and Principle 4 (every label belongs to one thing):
  the hall is recognisable only because streets end at it.
- **Priority:** P2 — the map is not wrong, but the main downtown terminals are
  hard to identify at the zoom where riders choose buses.
- **Note:** this contradicts no fact. Union Station's hall is exempt here
  because its rail-station name already labels it.
- **Check coverage:** no check catches it. `test/sheets.test.mjs` asserts the
  hall *shape* from zoom 12 (#568) but nothing asserts the name's zoom; the
  visual checks (`qa/checks/lowzoom-names.spec.mjs`) do not cover hall names.
- **Done when:** at zoom 12.5 and above, each bus-only hall carries its name
  beside it (e.g. "Wade Blank Civic Center", "Downtown Boulder"), placed clear
  of its room (the existing `hall-label` mechanism with reach `r`), in light
  and dark, without covering street names or bus numbers; the name still
  appears exactly once (not doubled with the station name where a rail station
  shares the place); below 12.5 the halls stay unnamed as now. A test pins
  `hall-label` present at zoom 12/12.5 and absent below 12 for a bus-only hall,
  and the change updates DESIGN.md ("By zoom level" / "The hall's name beside
  it stays from sheet 3") and the decision log. Either Chris confirms the
  zoom-14 delay was a deliberate calm-map choice (Principle 5) — in which case
  close this as won't-fix with that reason recorded — or the above is built.

## 2. "Denver Airport" names the A Line's end at zoom 9, past its line's end

- **Picture:** `whole-z9-light.png`.
- **What a rider sees:** at zoom 9 the end-station name "Denver Airport" sits
  *past* the end of the blue A Line, with the line's `A` bullet below it and an
  arrow (`→`) pointing off-screen right. The line runs off the right edge
  before reaching its station, so the name floats beyond the drawn line's end
  in this view. (In `seq-union-z9.75-light.png` the same name is clipped to
  "Denv…" at the right edge.)
- **Rider consequence:** minor — a rider may read it as "the airport is that
  way along this line" (which is true) rather than "the station is here".
  Principle 4: the label must clearly belong to one thing; here it belongs to a
  place off-screen, which the arrow does signal. Not a wrong fact.
- **Priority:** P3.
- **Check coverage:** `qa/checks/lowzoom-names.spec.mjs` checks town names at
  low zoom; it does not check this end-name placement.
- **Done when:** at zoom 9–9.75 on a 390 px phone, the A Line's airport end
  reads unambiguously as a direction (name attached to the line's end/off-screen
  arrow, not floating past the line), or the name is dropped at that zoom where
  its station is off-screen. No other end names change behaviour.

## Not defects (checked and cleared)

- Handovers at 10, 11 and 12 in stepwise frames (`seq-union-*`, `seq-boulder-*`,
  light; `seq-union-z9.90/10.00/10.10-dark`): no blank, doubled or torn frames;
  lines, letters and names persist across each boundary.
- Union Station hub at 9.9–12.1 (both themes): the seven-line letter row
  `A B G N C E W` stays tied to the station, clear of the track pack.
- Aurora Metro at 9.9–12.1: `R` bullets and station name stay with the line;
  bus numbers appear only from 12, as designed.
- Selected rail A Line (`hashsel-railA-z10.5/11.5`, light+dark): the line is
  emphasised end to end, other lines faded, card visible, station dots on the
  line. Selected bus 0 Broadway (`hashsel-bus0-z10.5/11.5`): whole route
  highlighted with its stops; in dark the selected line is white-on-black and
  fully readable. Nothing overpowers the view.
- Dark theme throughout: station/place names, bus numbers and lines stay
  legible at every zoom sampled; no missing-ink frames observed.
