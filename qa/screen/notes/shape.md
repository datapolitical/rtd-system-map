# Shape checks: is each drawing an accurate simplification?

Built 2026-12-11. Run: `node qa/screen/shape.mjs [--drawings 1,1.5] [--out DIR] [--no-pictures] [--at LAT,LON]`.
No browser. Reads `public/data` (every `sheet-<id>.geojson`, `routes.geojson`, `stations.geojson`,
`route-stops.geojson`) and RTD's feed shapes (`RTD_GTFS_ZIP`, else the published zip; without a feed
it uses RTD's route lines alone). Writes `findings.json`, `windows.json`, `summary.json`, the worst-12
sheets and pair pictures to `qa/.scratch/screen/shape/`.

Cost: the whole run, pictures included, took 104 s wall on one core and 3.0 GB at the peak
(84 s without pictures; the finest drawing is most of it). `--at` adds about 20 s.

## What it asks

A drawing may leave things out. It may not show what is not so. For each drawing, at the top of
its zoom band (the next drawing's zoom less 0.1: drawing 1.5 is judged at zoom 11.9; the last at
the page's highest zoom, 16.6), in windows 201 css px wide (half of a 402 px phone screen) stepped by
half a window, over every window with drawn bus or rail line:

| kind | fires when | class |
| --- | --- | --- |
| `shape-direction` | more than 20% of the window's straight drawn bus line runs over 15 degrees off the nearest real street of its own routes (windows with at least 600 px of such line) | fault |
| `shape-off` | 24 px or more of drawn bus line lies farther than 5 px (never under 12 m) from every street of its routes | fault |
| `shape-join` | drawn lines meet where no routes of theirs meet in fact; real crossings of two routes drawn apart (both drawn near, not together); a bus a station really has drawn apart from it; a line touching a station its routes do not serve | fault |
| `shape-side` | a station or stop mark drawn on the other side of its route's line from where it really is | fault |
| `shape-jump` | at the zoom where drawing A hands to B, a route's line sits more than 5 px from B's line for the same route (within 40 px: farther is "B left it out", allowed) | fault |
| `shape-rail` | drawn rail 3 px (never under 12 m) or more from the nearest real rail line for 16 px or more, or two or more bends where the real track is straighter by 20 degrees or more | fault |
| `shape-kept` | a street with a bus every 15 minutes or better has no drawn line within 6 px while a street with a bus every 30 minutes or less often is drawn, in one window | note |

The numbers are in `qa/screen/lib/shape-config.mjs`, each with where it came from. Two things
shaped them:

- **A floor of 12 m.** RTD's own lines and the drawn streets never agree better than that: at
  drawing 4 (about 0.6 m per px) 95% of drawn bus line is within 8.4 m of the real line and 99%
  within 10 to 15 m. A pixel tolerance at the finest zooms would be inside the data's noise, so
  every comparison with RTD's lines uses `max(px, 12 m)`. Drawing against drawing (`shape-jump`,
  and the drawn-apart test) is exact.
- **Corner rounding is allowed.** Direction is read only on stretches where the drawn line turns
  under 20 degrees over its chord (8 px): the build rounds corners, and that is not a wrong direction.
  The first run counted rounded corners and the finest drawing came out noisy; this fixed it.

`shape-direction`'s 20% and 600 px come from the data: of windows with at least 600 px of judged
line, drawings 2.5 and 3 have none over 15%, drawing 4 none over 20%, drawing 2 one, drawing 3.5
one; drawing 1.5 has 5 over 20%, drawing 1 has 13. Under 600 px a window has too little line to
show a pattern, and the finest drawings' high shares there are small loops and ramps. The other
kinds' numbers are the brief's "a few px" plus the floor; they were not tuned to a result.

### Resemblance (0 to 1, per window)

One minus the total-variation distance between two mixes of direction: the drawn straight bus line
by heading, and the real streets of the routes drawn in that window by heading (24 bins over 180
degrees, smoothed one bin each way, each normalised to 1). 1 means the drawn pattern points the same
ways as the real one; 0 means nothing in common. It reads "does this look like the same kind of
street pattern" (a square grid with two diagonals against lines at angles no street has) and ignores how
much was left out. Weakness found: two parallel streets drawn as one halve that direction's weight, so
a merged divided road scores 0.43 to 0.5 with no direction fault at all. The share of line more than
15 degrees off is the better fault signal; resemblance is for ranking places to look.

## 1. Planted faults (`npm test`, `test/screen-shape.test.mjs`, made-up streets)

All 8 pass: a street grid with lines drawn at 30 degrees across it (found; drawn along the streets,
not found, and the best resemblance is lower for the slanted lines than for the lines along the streets); a line 400 m from its street (found; 10 m
off, not); a junction of two routes 2 km apart (found; drawn apart, not); a real crossing drawn 90 m
short of joining (found; drawn crossing, not); a stop drawn on the wrong side (found; right side, not,
and it was judged); a route 10 px from where the next drawing has it (found; 1 px, not; left out, not);
a wobbling rail line, and one 120 m off its track (found; straight, not); a frequent street left out
beside a kept quiet one (note; both kept, not). The suite's finding shape is checked too.

## 2. The known fault: downtown

The downtown window (Union Station to Colfax to Broadway, centred 39.7469, -104.994), judged at
its drawing's top zoom: `shape-direction` **fires in drawings 1 and 1.5, and not in 2 or finer.**

| drawing | nearest judged window (centre to downtown) | off-direction share | resemblance | fires |
| --- | --- | --- | --- | --- |
| 1 (10.9) | 1.6 km | 21% | 0.80 | yes (margin thin: threshold 20%) |
| 1.5 (11.9) | 0.6 km / 1.0 km | 21% / 28% | 0.74 / 0.73 | yes |
| 2 (12.9) | 0.2 km | 4% | 0.77 | no |
| 2.5, 3, 3.5, 4 | 0.0 to 0.6 km | 0% to 3% | 0.64 to 0.84 | no |

Why the numbers look smaller than the brief's "a third": a window at drawing 1.5 is 3.2 km wide and
downtown is 1.8 km, so the surroundings (drawn along real streets) dilute it. Measured on the
downtown box alone (nearest real street, 0 to 6 m slack, before the straight-stretch filter was added):
36 to 38% off-direction at drawing 1.5, 52 to 59% at drawing 1, 5 to 7% at drawing 2, 1 to 3% at 3. The
picture `shape-downtown.jpg` shows drawings 1, 1.5 and 2 at the same place: the real downtown is a
diagonal grid; drawing 1.5 draws a few lines at other angles and a fork and a junction that
are not there; drawing 2 draws the grid.

![downtown](shape-downtown.jpg)

## 3. Per drawing (all windows over the district, top of each band)

| drawing | top zoom | windows judged | direction | off | join | rail | jump (to next) | kept (note) | resemblance worst | median |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 9.9 | 52 | 10 | 10 | 9 | 6 | 12 | 4 | 0.70 | 0.84 |
| 1 | 10.9 | 127 | 8 | 13 | 18 | 18 | 20 | 5 | 0.66 | 0.83 |
| 1.5 | 11.9 | 265 | 2 | 32 | 37 | 39 | 40 | 12 | 0.59 | 0.81 |
| 2 | 12.9 | 279 | 1 | 66 | 42 | 75 | 82 | 25 | 0.55 | 0.81 |
| 2.5 | 13.9 | 193 | 0 | 156 | 84 | 127 | 220 | 47 | 0.48 | 0.79 |
| 3 | 14.9 | 241 | 0 | 148 | 103 | 143 | 182 | 100 | 0.46 | 0.81 |
| 3.5 | 15.9 | 181 | 1 | 255 | 70 | 63 | 1364 | 60 | 0.45 | 0.79 |
| 4 | 16.6 | 273 | 0 | 11 | 29 | 1 | n/a | 16 | 0.43 | 0.82 |

"Windows judged" are those with 600 px or more of straight drawn bus line (direction and resemblance
need a pattern); the other kinds look at every window with line. Findings are one per place (the worst
of windows within one step of each other). 3,766 findings in all, 269 of them notes. `shape-side`
found nothing in any drawing: of 6,966 marks judged at drawing 4 (and 74 to 180 in the others), none is
drawn on the other side of its line by more than 1.5 px, because stops and stations are drawn on the line.
`shape-join` is mostly real crossings drawn apart (2,269 events) and lines meeting where no routes meet
(407); 31 are lines touching a station their routes do not serve.

These counts are raw. Apart from `shape-direction` (set against the control and the known fault) I did
not triage them, so read them as "where to look", not as 3,766 faults. The finest drawing as control:
it raises 11 `shape-off`, 29 `shape-join`, 1 `shape-rail`, no direction, no side. Drawings 2.5 to 3.5 raise
far more `shape-off` and `shape-rail` than 4 does: their lines sit farther from RTD's (see the pictures
and the notes below), so those are mostly real differences from the finest drawing, not noise. I did not
confirm each one is wrong.

## 4. The 12 worst windows by resemblance

Ranked over all drawings (windows with at least 100 px of judged line; neighbours thinned), three sheets of
four. The judging is mine, from looking at each pair, and is a judgment, not a measurement:
"false" means the drawing shows something that is not so.

![worst 1](shape-worst-1.jpg) ![worst 2](shape-worst-2.jpg) ![worst 3](shape-worst-3.jpg)

| # | drawing, place | says something false? |
| --- | --- | --- |
| 1 | 4, 39.7771 -104.8830 | No: a divided road drawn as one line; the rest matches. |
| 2 | 3.5, same place | No: same merge. |
| 3 | 3, same place | No: same merge, one corner rounded. |
| 4 | 3.5, 39.7459 -104.9950 (downtown) | No: three of the four diagonals drawn where they are; one left out. |
| 5 | 3, 39.7388 -104.9730 | No: parallel streets pairs drawn as one. |
| 6 | 2.5, 39.7423 -104.9961 | No, borderline: the real street's S-bend is drawn as a straight diagonal and its class differs. |
| 7 | 3, 39.9590 -105.0886 | No: two streets of three drawn; a different bend. |
| 8 | 3, 39.8187 -104.9823 | Yes, mildly: the left street ends in a hook that joins the straight one; the real streets are not joined there. |
| 9 | 3.5, 39.7468 -104.9927 (downtown) | No: right pattern, one street left out. |
| 10 | 4, 39.7410 -105.0246 | No: the loop and the diagonal both match. |
| 11 | 4, 39.8280 -104.9819 | No: matches. |
| 12 | 4, 39.7257 -105.1299 | No: two close parallel diagonals drawn as one. |

One in twelve says something false. Resemblance on its own ranks merged parallel streets first, not
faults; the downtown windows at drawings 1 and 1.5 (0.73 to 0.80) are not among its worst. The direction
share is the fault signal; resemblance only points at places.

## 5. What `qa/accuracy.mjs` already covers and what this adds

- It asks whether each bus route is drawn near where it runs, and which stretches are missing or off, with a
  tolerance from the build's own merge distance, so it accepts whatever the build merged.
- This asks in screen pixels at the top of each drawing's band, with a floor from RTD's own data noise, never the build's distances.
- It does not look at direction or pattern (`shape-direction`, resemblance), connections (`shape-join`),
  the side a mark sits on (`shape-side`), the hand-over between drawings (`shape-jump`), or rail (`shape-rail`).
- It checks routes, not importance: `shape-kept` notes a frequent street dropped for a quiet one.
- It is per route over the whole district; this is per window of a phone screen, with a picture of the place.

## Faults and side problems seen (not fixed)

- Downtown at drawings 1 and 1.5 (the known one): see above.
- Rail at drawings 1 to 3.5 is drawn 7 to 17 px from the real track at its worst stretches (it cuts
  curves: for example drawing 3 at 39.799, -104.998, 11.6 px); drawing 4 matches.
- Where two real streets run side by side, drawings 3 to 4 draw one line midway between them, off both
  by half the gap (39.785, -104.883, drawing 3.5: 13 px). Fine when the streets are a divided road, a false
  position when they are separate streets 27 px apart.
- Hand-over from 3.5 to 4 jumps a median 11 px over 1,364 places. Probably the divided roads
  splitting into two carriageways at 16 (DESIGN.md says so); not separated here from real jumps.
- `shape-side` has nothing to find while stops and stations are drawn on their line; the real side of a
  stop is lost at every zoom. Whether that matters is a product question.
- Feed used for the notes' run: the 2026-10-30 copy on mini, so shapes may be a little behind the live feed.

## Wiring still to do (files I was told not to edit)

- `package.json`: `"check:shape": "node qa/screen/shape.mjs"`.
- `qa/screen/README.md`: a stage entry for `shape.mjs` (inputs, outputs, the kinds above).
- `qa/screen/pins.json`: pin the downtown fault, kind `shape-direction`, drawing 1.5, target
  near 39.7459,-105.0054 (and drawing 1 near 39.7601,-104.9869), expected detector `shape-direction`.
- `qa/screen/run.mjs`: call `runShape()` (exported) and merge its findings into the run's report.
- `qa/screen/config.mjs`: if the suite wants the thresholds there, move `lib/shape-config.mjs` into it.
