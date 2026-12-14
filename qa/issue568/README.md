# #568: Boulder Transit Center unmarked below zoom 14

DESIGN.md, "By zoom level" (line 2188):

> | 11.5–13 | Names keep off every bus line, not only the frequent ones. Main
> street names from 12, beside the street, where no line crosses them.
> Park-n-Rides and transit centers from 12.5. No bus numbers (see
> "Numbers"). | |

## Why it was missing

RTD's facilities layer names this place "Downtown Boulder Station"
(class `BUS`, id 96); it is one of the three bus-station facilities the
build draws as a hall (`terminals.geojson`), the others being Union
Station Transit Center (89, `STN`) and Wade Blank Civic Center Station
(82, `BUS`). The other two `BUS`/`STN` facilities (Florida, Denver
Airport stations) have no bus hall in RTD's data and draw as rail
stations. Nine `TS` facilities are transfer points with no hall; they
draw only as the bus streets and stops that serve them, at every zoom.

A hall was drawn only where it was at least five pixels wide in its
drawing's pixels (`halls` in `scripts/lib/sheets.mjs`). Widths
(area over longest reach, px at the drawing's zoom):

| hall | z12 | z13 | z14 |
|---|---|---|---|
| Union Station Transit Center | 2.8 | 5.5 | 11.1 |
| Wade Blank Civic Center Station | 1.3 | 2.6 | 5.2 |
| Downtown Boulder Station | 2.3 | 4.6 | 9.2 |

Camera 12.5 uses the zoom-12 drawing, 13 and 13.5 the zoom-13 one, so
before the fix: at 12.5 no hall drew; at 13 and 13.5 Union's alone;
Boulder's and Civic Center's marks (and their names, from sheet 3)
appeared only at 14. Not a classification or collision drop: the
five-pixel filter, applied at the drawing a zoom band starts with.

## Fix

From the zoom-12 drawing (the first that serves 12.5), a hall at
least ten metres across on the ground is drawn however few pixels
wide it is there (Boulder 34 m, Civic Center 19 m, Union 41 m across).
Narrower halls still wait for five pixels; nothing draws before the
zoom-12 drawing; a hall's name beside it stays from sheet 3 (z14).
All three halls now draw at 12.5, 13 and 13.5.

## Pictures

Real data, 390x844 (deviceScaleFactor 2), `capture.mjs` against a
local server over the rebuilt sheets (`npm run build:sheets`):

- `boulder-{light,dark}-z{12.5,13,13.5}.png`: the hall at Boulder at
  each zoom; `before-boulder-light-z{12.5,13.5}.png` before.
- `crop-*.png`: centre crops enlarged (Boulder light 12.5/13, Boulder
  dark 13.5, Civic Center light 12.5).
- `civic-light-z12.5.png`, `union-light-z12.5.png`: the other two
  transit centers at 12.5 (their halls: the small grey room where the
  streets end at Civic Center; under the rail lines at Union).

I read these: at 12.5 the hall is a small grey rectangle where the
bus streets now end on its wall, clearest in the crops; clearer at
13 and 13.5. It covers no name (Boulder's town name and route lists
stay readable in both themes).
