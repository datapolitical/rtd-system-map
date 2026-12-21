# Shape checks: is each drawing an accurate simplification?

Built 2026-12-11 (two-size direction and triage added the same day). Run: `node qa/screen/shape.mjs [--drawings 1,1.5] [--out DIR] [--no-pictures] [--at LAT,LON]`.
No browser. Reads `public/data` (every `sheet-<id>.geojson`, `routes.geojson`, `stations.geojson`,
`route-stops.geojson`) and RTD's feed shapes (`RTD_GTFS_ZIP`, else the published zip; without a feed
it uses RTD's route lines alone). Writes `findings.json`, `windows.json`, `summary.json`, the worst-12
sheets and pair pictures to `qa/.scratch/screen/shape/`.

Cost: the whole run, pictures included, took 118 s wall on one core and 1.8 GB at the peak (one
drawing is held at a time). Run it as `scripts/qa-heavy.sh node qa/screen/shape.mjs` (lock plus a 3 GB
scope). `--at` adds about 20 s; use `--drawings 1,1.5,2` with it. A partial `--drawings` run overwrites
`findings.json`/`summary.json`, so rerun in full afterwards.

## What it asks

A drawing may leave things out. It may not show what is not so. For each drawing, at the top of
its zoom band (the next drawing's zoom less 0.1: drawing 1.5 is judged at zoom 11.9; the last at
the page's highest zoom, 16.6), in windows of two sizes, stepped by half a window: 201 css px (half of a 402 px phone screen) and, for
direction only, 100 px (a quarter screen), over every window with drawn bus or rail line:

| kind | fires when | class |
| --- | --- | --- |
| `shape-direction` | more than 20% of a half-screen window's straight drawn bus line (at least 600 px of it), or more than 26% of a quarter-screen window's (at least 300 px), runs over 15 degrees off the nearest real street of its own routes. A place carries the worse of the two (its ratio to the threshold) | fault |
| `shape-off` | 24 px or more of drawn bus line lies farther than 5 px (never under 12 m) from every street of its routes | note, until fixed (Triage) |
| `shape-join` | drawn lines meet where no routes of theirs meet in fact; real crossings of two routes drawn apart (both drawn near, not together); a bus a station really has drawn apart from it; a line touching a station its routes do not serve | note, until fixed (Triage) |
| `shape-side` | a station or stop mark drawn on the other side of its route's line from where it really is | fault |
| `shape-jump` | at the zoom where drawing A hands to B, a route's line sits more than 5 px from B's line for the same route (within 40 px: farther is "B left it out", allowed; one merged road that B draws as its two carriageways, one on each side of A's line, is allowed too) | note, until fixed (Triage) |
| `shape-rail` | drawn rail 3 px (never under 12 m) or more from the nearest real rail line for 16 px or more, or two or more bends where the real track is straighter by 20 degrees or more | note, until fixed (Triage) |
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

`shape-direction`'s numbers come from the data. Half screen: of windows with at least 600 px of judged
line, drawings 2.5 and 3 have none over 15%, drawing 4 none over 20%; so 20%. Quarter screen (100 px,
at least 300 px of line, because a small window has less line to judge): the finest drawings are the
control, and the highest share any of them gives over 300 px is 25% (drawing 3.5 downtown, a bend and a
ramp), so the threshold is 26%, the lowest round value above the control. That is also the lowest value
that keeps downtown at 1.5 times the threshold in drawings 1 and 1.5, so it is partly set by that
target, not by the control alone. Under the minimum a window has too little line to show a pattern. The
other kinds' numbers are the brief's "a few px" plus the floor; they were not tuned to a result.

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

All 9 pass: a street grid with lines drawn at 30 degrees across it (found; drawn along the streets,
not found, and the best resemblance is lower for the slanted lines than for the lines along the streets); a line 400 m from its street (found; 10 m
off, not); a junction of two routes 2 km apart (found; drawn apart, not); a real crossing drawn 90 m
short of joining (found; drawn crossing, not); a stop drawn on the wrong side (found; right side, not,
and it was judged); a route 10 px from where the next drawing has it (found; 1 px, not; left out, not);
a wobbling rail line, and one 120 m off its track (found; straight, not); a frequent street left out
beside a kept quiet one (note; both kept, not); a small patch of streets drawn at wrong angles inside a
large correct area (found by the quarter window, missed by the half window alone); a route drawn as one
line that the next drawing draws as two carriageways (not a jump). The suite's finding shape is checked too.

## 2. The known fault: downtown

The downtown window (Union Station to Colfax to Broadway, centred 39.7469, -104.994), judged at
its drawing's top zoom. Best judged window inside the area, by size (ratio = measure over its
threshold; 1.5 or more is the bar):

| drawing | half screen: share (ratio) | quarter screen: share (ratio) | the place carries | fires |
| --- | --- | --- | --- | --- |
| 1 (10.9) | 21% (1.03) | 41% (**1.56**) | 1.56 | yes |
| 1.5 (11.9) | 28% (1.39) | 40% (**1.53**; 43% / 1.66 a little west) | 1.53 to 1.66 | yes |
| 2 (12.9) | 17% (0.83) | 21% (0.79) | 0.83 | no |
| 2.5 | 8% (0.40) | 10% (0.39) | 0.40 | no |
| 3 | 10% (0.52) | 17% (0.64) | 0.64 | no |
| 3.5 | 11% (0.53) | 25% (0.96) | 0.96 | no, close: a bend and a ramp |
| 4 (16.6) | 6% (0.30) | 9% (0.36) | 0.36 | no |

**The known fault fires in drawings 1 and 1.5, at 1.56 and 1.53 to 1.66 times the threshold, and drawings
2 and finer are quiet over downtown.** The half screen alone gave only 1.03 and 1.39 (the surroundings
dilute it); the quarter screen is what separates it. The nearest finding in drawing 2 is 1.8 km from
downtown (half screen, ratio 1.01, outside it), and drawings 2.5 and 3 raise none anywhere. Drawing
3.5 has one quarter-screen finding 5 km south (ratio 1.32) and drawing 4 one 6 km south-east (1.25):
over the 26% threshold with no known fault behind them, so the control's margin is thin at those two
(not looked at one by one).

Measured on the downtown box alone (nearest real street, before the straight-stretch filter): 36 to
38% off-direction at drawing 1.5, 52 to 59% at drawing 1, 5 to 7% at drawing 2, 1 to 3% at 3. The
picture `shape-downtown.jpg` shows drawings 1, 1.5 and 2 at the same place: the real downtown is a
diagonal grid; drawing 1.5 draws a few lines at other angles and a fork and a junction that are not
there; drawing 2 draws the grid.

![downtown](shape-downtown.jpg)

### Fixed 2026-12-19: the pins are controls now

#1001 (`fix(927): bound the bus street tidies on the ground`) found that on
drawings 1 and 1.5 the bus street graph's fold, weld and reach came to most of
a downtown block: diagonal streets a block apart were folded into one and
corners that are not there were welded. It bounded each on the ground (30 m).

The fault this section recorded is therefore gone from the current drawing,
and a pin that still demanded it turned the data check permanently red (it was
`missed` on every pull request). d01 and d02 now say `expect: "absent"`, like
d03: no direction fault at downtown in drawings 1 or 1.5. They are not
loosened. The match is unchanged, so a fault coming back at downtown raises
them. The check was shown red and green on real runs: scored against the
2026-12-17 shape findings (before #1001's drawing) d01 had 1 and d02 had 2
findings (raised); against the 2026-12-20 run they are clean. The detector's
planted direction case (`test/screen-shape.test.mjs`, a street grid with lines
drawn across it) still passes, and d25 is a new planted pin that turns one
route's real street directions 25 degrees on drawing 1 and requires the
finding (matched by `evidence.plant`, so it proves the detector fires without
resting on a real place).

## 3. Per drawing (all windows over the district, top of each band)

| drawing | top zoom | half windows judged | quarter windows judged | direction (half / quarter) | off | join | rail | jump (to next) | kept | resemblance worst | median |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 9.9 | 52 | 106 | 7 / 4 | 10 | 9 | 6 | 9 | 4 | 0.70 | 0.84 |
| 1 | 10.9 | 127 | 239 | 6 / 3 | 13 | 18 | 18 | 9 | 5 | 0.66 | 0.83 |
| 1.5 | 11.9 | 265 | 217 | 2 / 2 | 32 | 37 | 39 | 15 | 12 | 0.59 | 0.81 |
| 2 | 12.9 | 279 | 117 | 1 / 1 | 66 | 42 | 75 | 52 | 25 | 0.55 | 0.81 |
| 2.5 | 13.9 | 193 | 128 | 0 / 0 | 156 | 84 | 127 | 111 | 47 | 0.48 | 0.79 |
| 3 | 14.9 | 241 | 139 | 0 / 0 | 148 | 103 | 143 | 135 | 100 | 0.46 | 0.81 |
| 3.5 | 15.9 | 181 | 72 | 0 / 1 | 255 | 70 | 63 | 530 | 60 | 0.45 | 0.79 |
| 4 | 16.6 | 273 | 104 | 0 / 1 | 11 | 29 | 1 | n/a | 16 | 0.43 | 0.82 |

"Windows judged" are those with enough straight drawn bus line to read (600 px half, 300 px quarter);
the other kinds look at every window with line. Findings are one per place: 2,713 in all, 2,685 of them
notes and 28 faults, all 28 of them `shape-direction`. The direction faults outside downtown were not
looked at one by one. `shape-side` found nothing in any drawing: of 6,966 marks judged at drawing 4 (and
74 to 180 in the others), none is drawn on the other side of its line by more than 1.5 px, because stops
and stations are drawn on the line.

The finest drawing as control: 11 `shape-off`, 29 `shape-join`, 1 `shape-rail`, 2 direction (both
quarter screen), no side. Drawings 2.5 to 3.5 raise far more `shape-off` and `shape-rail` than 4 does.

## Triage of the other four kinds (the judging is mine)

For `shape-off`, `shape-join`, `shape-rail` and `shape-jump` I took 12 findings each, a seeded pick
spread over the drawings (not the worst 12; `qa/screen/shape-triage.mjs`), drew each as a pair (drawn,
and the streets or rails the routes really use), looked at every one, and asked: **does the drawing show
something that is not so?** Yes or no is my judgement from the picture, not a measurement. Sheets:
`shape-triage-<kind>-1.jpg`, `-2.jpg` (6 pairs each, numbered as below).

| kind | real (yes) | rate | judgement in brief | severity |
| --- | --- | --- | --- | --- |
| `shape-off` | 2 of 12 | 17% | Most are a drawn line smoothed or straightened a few px from a street, or a merged divided road: shows nothing false. Yes: #8 (drawing 3.5, drawn road about 16 px from the real one) and #11 (drawing 2, a diagonal across a real bend). | note |
| `shape-join` | 0 of 12 | 0% | Every one is a divided road or a cluster of parallel streets drawn as one, so the real carriageways' junction is where the drawn lines meet; or a crossing drawn near but not touching. None shows a junction that is not there. | note |
| `shape-rail` | 2 of 12 | 17% | Most are rail a few px off, or a track left out beside others. Yes: #3 (drawing 2, a real S-bend drawn as a diagonal, 10 px) and #11 (drawing 2, a real bend straightened, 8.5 px). | note |
| `shape-jump` | 4 of 12 | 33% | After the fix below. Yes: #7 (3.5 to 4, 8 px), #8 (0 to 1, 17 px), #9 (1 to 1.5, 10 px), #12 (1.5 to 2, 16 px): the line visibly moves at the hand-over, so one drawing is off. The rest are shifts of 5 to 7 px that are hard to see. | note |

A kind under 70% real becomes a note until fixed; all four are under, so all four are notes
(`SHAPE_CONFIG.severity` in `lib/shape-config.mjs`, with the reason beside it). They still appear in
`findings.json` and the sheets; they do not count as faults. What a fix would be: `shape-off` and
`shape-rail` need to allow for the build's smoothing (a drawn line that is a simplification of a real
bend); `shape-join` needs to treat parallel real streets within a drawn line's width as one street. I
did not make those, only the cheap `shape-jump` one.

![off 1](shape-triage-off-1.jpg) ![off 2](shape-triage-off-2.jpg)
![join 1](shape-triage-join-1.jpg) ![join 2](shape-triage-join-2.jpg)
![rail 1](shape-triage-rail-1.jpg) ![rail 2](shape-triage-rail-2.jpg)
![jump 1](shape-triage-jump-1.jpg) ![jump 2](shape-triage-jump-2.jpg)

### What was behind the 1,364 `shape-jump` findings at 3.5 to 4

The first triage of 12 `shape-jump` findings had 8 real of 12 (67%) after I counted by the old rule,
and the first look at the 3.5 to 4 pairs showed the cause: where drawing 3.5 draws one line for a
divided road, drawing 4 draws its two carriageways, one each side, about 11 px either way. That is the
design (DESIGN.md: divided roads split into two carriageways at zoom 16), not a fault. The rule now
allows it: no jump is raised when the next drawing has the same route on both sides of the drawn
line. That removed 834 of the 1,364 (about 61%); 530 remain at 3.5 to 4. I did not show those 530 are
real, only that this cause is gone; the 12-pick sample after the fix is 33% real, so the kind stays a
note.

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
- Hand-over from 3.5 to 4: 1,364 jumps, of which 834 were a merged road becoming two carriageways
  (now allowed, see Triage); 530 remain and are not shown to be real.
- `shape-side` has nothing to find while stops and stations are drawn on their line; the real side of a
  stop is lost at every zoom. Whether that matters is a product question.
- Feed used for the notes' run: a local copy dated 2026-10-30, so shapes may be a little behind the live feed.

## Wiring still to do (files I was told not to edit)

- `package.json`: `"check:shape": "node qa/screen/shape.mjs"`.
- `qa/screen/README.md`: a stage entry for `shape.mjs` (inputs, outputs, the kinds above).
- `qa/screen/pins.json`: pin the downtown fault, kind `shape-direction`, drawing 1.5, target
  near 39.7459,-105.0054 (and drawing 1 near 39.7601,-104.9869), expected detector `shape-direction`.
- `qa/screen/run.mjs`: call `runShape()` (exported) and merge its findings into the run's report.
- `qa/screen/config.mjs`: if the suite wants the thresholds there, move `lib/shape-config.mjs` into it.
