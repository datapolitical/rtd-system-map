# Every rule the map is checked against

The current sheet map's rules, in plain words, one row per rule: whether it is
hard or soft, the check that enforces it (or "no check yet"), the pin or plant
that exercises it, and the rider consequence by DESIGN.md Principle.

It is derived, not invented: each row describes a check that exists in
`qa/screen/` or a rule DESIGN.md states and no check covers yet. The machine-
readable source is [`registry.mjs`](registry.mjs); the table below is rendered
from it, and `test/rules-registry.test.mjs` fails when they drift apart, when a
finding kind the checks can raise has no row, or when a row names a check that
does not raise its kind. A report can read the registry alone to list every rule
as no-check-yet, live or failing (`ruleStates`).

This file does not repeat the other inventories: [`fault-classes.md`](fault-classes.md)
is the full taxonomy of what a transit map can get wrong, [`literature.md`](literature.md)
is the published practice behind the thresholds, and [`design-invariants.md`](design-invariants.md)
is the 2026-11-11 audit of DESIGN.md's rules against Classic (historical; its
checked/not counts are not current). Current gaps are in
[`qa/evaluation/README.md`](../evaluation/README.md).

## Hard and soft

- **Hard** is a fault. The suite reports it as one, and the version fails
  until it is fixed or explicitly accepted: a hard rule is one the map must
  not break, and a new one is listed against the baseline for a person to
  read.
- **Soft** is a note. It is one number, counted and compared with the last
  version's, and it must not get worse. A kind becomes hard (its findings
  faults) only after a hand-judged sample of at least 12 shows 70% or more
  real; until then it is capped at a note, with the reason in the row.

The same mapping is what the suite already enforces as `fault` and `note`
(the two-threshold scheme of `qa/screen/lib/relation-config.mjs` is its
partial, implicit version). The nightly screen run reports rather than blocks;
the pin score and the recall ratchet are the parts that fail a run.

A check that raises a fault above a threshold and a note below it has two
rows: one hard, one soft.

## How to read a row

| Column | Means |
|---|---|
| Rule | The stable id: the finding kind, with `:fault` or `:note` when a kind has both arms, or a short name for a rule with no check yet. |
| In plain words | The rule, not the implementation. Italic text after it is a note: why the level is what it is, or what the check does not cover. |
| Level | `hard` or `soft`, as above. |
| Check | The file that raises the finding, linked from this folder, or `no check yet`. |
| Pin or plant | Known faults from `qa/screen/pins.json` and `pins-data.json`, and planted faults from `qa/screen/plant.mjs`; `none` when nothing exercises it. |
| Principle: rider consequence | DESIGN.md's Principle number and what the rider loses when the rule breaks. |

## The rules

<!-- rules:begin (generated from registry.mjs; node qa/rules/render.mjs --write rewrites it) -->
### Truth: the map shows the network RTD runs

| Rule | In plain words | Level | Check | Pin or plant | Principle: rider consequence |
|---|---|---|---|---|---|
| `truth-feed` | The map is built from the feed RTD publishes now, and that feed covers today. *The built feed is compared with the published one by checksum, or by version when no checksum was kept.* | hard | [truth.mjs](../screen/truth.mjs) | none | 1: The map could show a weekday service that is not running, or a rider cannot tell which RTD service it shows. |
| `truth-line` | Every line RTD runs trips for is drawn, and every drawn line has trips. *A one-way line that stops only where other lines stop is positioning, not drawn (a settled decision); d04 is the D line, now a control.* | hard | [truth.mjs](../screen/truth.mjs) | d04-line-d-not-drawn | 1: A rider could look for a line that is not there, or trust one that no longer runs. |
| `truth-station` | Each line stops at exactly the stations its trips serve. *A station name differing from the feed's beyond abbreviation is a softer finding of the same kind: counted, not failed.* | hard | [truth.mjs](../screen/truth.mjs) | none | 1: A rider could be sent to a station the line does not stop at, or miss one it does. |
| `truth-order` | On each line, in each direction, the stations are in the feed's order, and the line ends where its most common trips end. *An end name the check could not match to a feed station is a note, not a fault.* | hard | [truth.mjs](../screen/truth.mjs) | none | 1: A rider reading a line end to end could go the wrong way, or expect a stop that is not next. |
| `truth-drawn` | A drawing shows every station of the lines it draws. *A station dropped from a middle drawing is a note; from the finest drawing, or an end station, a fault.* | hard | [truth.mjs](../screen/truth.mjs) | none | 1: A rider zooming in could lose a station the line really stops at. |
| `truth-bus` | Every bus route with trips is in the finest drawing, and every drawn bus route has trips. *A family of routes drawn under one code is matched through the feed names the build records.* | hard | [truth.mjs](../screen/truth.mjs) | none | 1: A rider could wait for a route that is not drawn, or trust one that stopped running. |

### Shape: each drawing is a truthful simplification

| Rule | In plain words | Level | Check | Pin or plant | Principle: rider consequence |
|---|---|---|---|---|---|
| `shape-direction` | A bus line runs along the direction of the streets its routes really take. *Judged in half-screen and quarter-screen windows; d03 is the control, the same place drawn true at drawing 2 and finer.* | hard | [detect/shape-direction.mjs](../screen/detect/shape-direction.mjs) | d01-downtown-direction-1, d02-downtown-direction-1.5 | 1: A rider could think a route turns when it does not. |
| `shape-off` | A bus line is drawn near a street its route really uses. *A fault again after its repair: 6 of 7 findings judged real.* | hard | [detect/shape-direction.mjs](../screen/detect/shape-direction.mjs) | none | 1: A rider could look for a bus on a street it does not run on. |
| `shape-side` | A station or stop is drawn on the side of its line where it really is. | hard | [detect/shape-join.mjs](../screen/detect/shape-join.mjs) | none | 1: A rider could cross the street for a stop that is on the other side. |
| `shape-join` | Lines meet on the drawing only where their routes really meet, and routes that meet are drawn meeting. *Capped at a note: at most 3 of 12 findings were judged real after the repair.* | soft | [detect/shape-join.mjs](../screen/detect/shape-join.mjs) | none | 1: A rider could read a connection that does not exist, or miss one that does. |
| `shape-jump` | At a hand-over between drawings, a route's line stays where the next drawing has it. *A route the next drawing leaves out near here is allowed and not counted.* | soft | [detect/shape-jump.mjs](../screen/detect/shape-jump.mjs) | none | 1: A line could jump sideways as the rider crosses a zoom step. |
| `shape-rail` | A rail line follows its true track: no sideways drift, and no bend the track does not have. *Capped at a note.* | soft | [detect/shape-rail.mjs](../screen/detect/shape-rail.mjs) | none | 1: A rider could read a rail line as running down the wrong street. |
| `shape-kept` | A busier street is not left out while a quieter one is drawn. | soft | [detect/shape-kept.mjs](../screen/detect/shape-kept.mjs) | none | 3: A rider could see a thin line where the frequent service is, and none where it is not. |

### Relations: the drawn lines keep the real ones

| Rule | In plain words | Level | Check | Pin or plant | Principle: rider consequence |
|---|---|---|---|---|---|
| `shape-loop` | The drawn lines do not close a small loop that the real streets or track do not have. *Capped at a note: 0 of 12 judged real.* | soft | [detect/shape-loop.mjs](../screen/detect/shape-loop.mjs) | none | 1: A rider could read a one-way loop or a connection that is not there. |
| `relation-position` | A station is drawn in the direction it really is from its neighbours, and its nearest drawn neighbour is one of its real nearest. *Capped at a note: only 2 findings existed, 1 judged real.* | soft | [detect/relation-position.mjs](../screen/detect/relation-position.mjs) | none | 1: A rider could think a station is on the way when it is the other way. |
| `relation-crossing` | Lines cross on the drawing where the tracks really cross, and not where they do not. *Capped at a note until its findings are de-duplicated.* | soft | [detect/relation-crossing.mjs](../screen/detect/relation-crossing.mjs) | none | 1: A rider could read an interchange or a shared track that is not there. |
| `bundle-flip:fault` | Lines sharing track keep their order across the bundle, except where a line joins or leaves. | hard | [detect/bundle.mjs](../screen/detect/bundle.mjs) | none | 1: A rider following one line through a shared corridor could end up on another. |
| `bundle-flip:note` | A small order change in a bundle is counted, at a number that must not grow. *Between the accept and refuse thresholds of qa/screen/lib/relation-config.mjs.* | soft | [detect/bundle.mjs](../screen/detect/bundle.mjs) | none | 1: A rider could lose which line is which in a bundle. |
| `bundle-join:fault` | A line leaving or entering a bundle sits on the side it leaves toward, so it does not cross the lines that stay. | hard | [detect/bundle.mjs](../screen/detect/bundle.mjs) | none | 6: The bundle reads as tangled and the rider loses which line is which. |
| `bundle-join:note` | A few crossings at a bundle join are counted, at a number that must not grow. *Between the accept and refuse thresholds of qa/screen/lib/relation-config.mjs.* | soft | [detect/bundle.mjs](../screen/detect/bundle.mjs) | none | 6: The join looks less clean than it is. |
| `bundle-gap:fault` | Lines sharing track keep the designed clear gap: their centres stay a full pitch apart, so the ink never touches over a long shared stretch. | hard | [detect/bundle.mjs](../screen/detect/bundle.mjs) | none | 2: A rider cannot count how many lines run together where their ink merges. |
| `bundle-gap:note` | A pair run closer than one pitch is counted, at a number that must not grow. *Between the accept and refuse thresholds of qa/screen/lib/relation-config.mjs.* | soft | [detect/bundle.mjs](../screen/detect/bundle.mjs) | none | 2: Two lines in a bundle read as one where they run closest. |
| `transfer-false` | The drawing does not read as an interchange where there is none: no line passes a station it does not serve, and no through service is drawn broken. *Capped at a note: about 2 of 12 judged real.* | soft | [detect/transfer-false.mjs](../screen/detect/transfer-false.mjs) | none | 1: A rider could change trains where no change is possible. |
| `spacing-off:fault` | Station spacing along a line keeps that line's own proportion between drawn and real distance. | hard | [detect/spacing-off.mjs](../screen/detect/spacing-off.mjs) | none | 6: The line reads as bunched or stretched, and the map as careless. |
| `spacing-off:note` | A spacing a little off the line's own proportion is counted, at a number that must not grow. *Between the accept and refuse thresholds of qa/screen/lib/relation-config.mjs.* | soft | [detect/spacing-off.mjs](../screen/detect/spacing-off.mjs) | none | 6: Bunched or spread stops make the map read as careless. |

### Colour: lines can be told apart, and read on their ground

| Rule | In plain words | Level | Check | Pin or plant | Principle: rider consequence |
|---|---|---|---|---|---|
| `colour-close:fault` | Two lines that meet in a drawing are far enough apart in colour to be told apart in normal vision. *d09 is a fault planted into the real data, scored with the pins.* | hard | [detect/colour-close.mjs](../screen/detect/colour-close.mjs) | p08-NE, p08-GC, d07-e-and-n-too-close, d09-planted-two-rail-lines-one-colour | 2: A rider could follow the wrong line through a station. |
| `colour-close:note` | Two lines too close only under a colour-vision simulation, or that never meet, are counted at a number that must not grow. | soft | [detect/colour-close.mjs](../screen/detect/colour-close.mjs) | none | 2: Two lines look alike to some riders, even where they meet. |
| `colour-ground:fault` | A rail line, station mark, badge or stop dot stands at least 3:1 against the ground it is drawn on. *A line passes on its fill or its casing, a mark on its fill or outline.* | hard | [detect/colour-ground.mjs](../screen/detect/colour-ground.mjs) | d06-rail-lines-under-3-to-1-light | 2: On a phone in daylight a rider could lose a line or a station against the map. |
| `colour-ground:note` | A bus line under 3:1 is counted, not failed: the bus steps are faint on purpose, by frequency. | soft | [detect/colour-ground.mjs](../screen/detect/colour-ground.mjs) | none | 2: A quiet bus line is hard to see, which also says it is quiet. |
| `truth-colour` | A rail line is drawn in the colour the ink rule gives its feed colour, and not nearer another line's colour. *Soft today though the detector has a fault arm (the drawn colour nearer another route's): the triage cap turns every truth-colour finding into a note until it is cleared. The ink rule darkens a colour only so far, then cases it instead.* | soft | [detect/truth-colour.mjs](../screen/detect/truth-colour.mjs) | none | 2: A line drifts from RTD's own colour, so it is harder to match with the rest of RTD's information, and two lines could be confused. |

### Steady: the same thing looks the same at every drawing and theme

| Rule | In plain words | Level | Check | Pin or plant | Principle: rider consequence |
|---|---|---|---|---|---|
| `steady-presence` | A thing drawn at one drawing stays drawn at every finer one, in both themes. *Capped at a note: no findings on the real data yet; d08 is a plant scored with the pins.* | soft | [detect/steady-presence.mjs](../screen/detect/steady-presence.mjs) | d08-planted-rail-gone-from-a-drawing | 2: A mark, line or name could come and go as the rider zooms, and they could not tell what is really there. |
| `steady-style` | The same line looks the same at the next drawing, and in the other theme, unless a settled decision changes it. *d05 is the express class change, settled by the overview's rules; a change anywhere else is still a fault.* | hard | [detect/steady-style.mjs](../screen/detect/steady-style.mjs) | d05-express-colour-changes-1.5-to-2 | 2: A line changing colour or width as the rider zooms reads as another line. |
| `feed-doubt` | RTD's feed follows the published GTFS rules: stops on their shapes, stops apart, times a vehicle can keep, short names within their limit. *Always a note: the feed is RTD's, not the map's. The place is kept so another finding there can cite it.* | soft | [detect/feed-doubt.mjs](../screen/detect/feed-doubt.mjs) | none | 1: The map can repeat RTD's own error, so a rider sees a stop or a time that cannot be right. |

### Labels: every name can be read and belongs to one thing

| Rule | In plain words | Level | Check | Pin or plant | Principle: rider consequence |
|---|---|---|---|---|---|
| `label-covered:fault` | A station name is never covered so far that a rider has to guess its letters. | hard | [detect/label-covered.mjs](../screen/detect/label-covered.mjs) | p01-8.9, p01-9.7-ne, p01-9.7-w, p01-9.7-s, plant line-across-name | 2: A rider cannot read where they are, or which station a line stops at. |
| `label-covered:note` | Ink on a name that still reads is counted, at a number that must not grow. *Short names are read from fewer letters, so they are lost only above a higher share.* | soft | [detect/label-covered.mjs](../screen/detect/label-covered.mjs) | none | 2: A name is a little harder to read than a clean one. |
| `label-cut:fault` | On a view the page chose, no station name is cut by the screen edge. | hard | [detect/label-cut.mjs](../screen/detect/label-cut.mjs) | p06-12.85, p06-11.9, plant name-cut | 2: A rider following a search result sees half a name. |
| `label-cut:note` | On a view the rider panned to, a cut name is counted, at a number that must not grow. *The decision log says names are cropped at the edge when panning.* | soft | [detect/label-cut.mjs](../screen/detect/label-cut.mjs) | none | 2: At the edge of a panned view a name is half seen. |
| `label-faint` | A name's text is at least 3:1 against what is around it. *Capped at a note; basemap names that are grey by design are one finding per class.* | soft | [detect/label-faint.mjs](../screen/detect/label-faint.mjs) | plant name-faint | 2: A name is there but cannot be read on a busy background. |
| `label-far` | A station's name is nearer its own mark than any other station's, and not far from it. *Capped at a note: 2 of 12 judged real, most cannot be judged from a crop.* | soft | [detect/label-far.mjs](../screen/detect/label-far.mjs) | p02, p11-yale, plant name-far | 4: A rider could tie a name to the wrong station. |
| `label-jump` | A name keeps its place against its own mark between neighbouring zooms. *Capped at a note: a jump is a placement change, not a wrong fact, and the grid samples only part of each band.* | soft | [detect/label-jump.mjs](../screen/detect/label-jump.mjs) | p16-name-jump-12 | 2: A name that jumps across its mark reads as a different station, and the rider loses their place. |
| `label-overlap` | Two labels' text does not touch, and two names are not drawn as one piece. *Capped at a note: too few findings to rate.* | soft | [detect/label-overlap.mjs](../screen/detect/label-overlap.mjs) | plant names-overlap | 4: Two names could read as one, and a rider lose which is which. |
| `label-under-control:fault` | A control does not cover a station name. | hard | [detect/label-under-control.mjs](../screen/detect/label-under-control.mjs) | p05-cc, p05-eng, p05-wm, p05-9.7, p05-osage, plant control-over-name | 2: The name under the search bar or the key is lost. |
| `label-under-control:note` | A control over any other label is counted, at a number that must not grow. | soft | [detect/label-under-control.mjs](../screen/detect/label-under-control.mjs) | none | 2: A decoration or a bus number is hidden; the rider loses less. |
| `name-missing` | A station whose mark is in clear view is named, when the drawing's plan names it, or it is an end station or the hub. | hard | [detect/name-missing.mjs](../screen/detect/name-missing.mjs) | plant name-removed | 2: A rider sees a station mark with no way to know what it is. |
| `names-uneven` | Along one rail line, a named station is not outranked by an unnamed neighbour. *Capped at a note: 0 of 12 judged real.* | soft | [detect/names-uneven.mjs](../screen/detect/names-uneven.mjs) | p07, plant higher-rank-removed | 2: A lesser station keeps its name while a bigger one loses it, and the rider's sense of place is wrong. |

### Lines, marks and numbers

| Rule | In plain words | Level | Check | Pin or plant | Principle: rider consequence |
|---|---|---|---|---|---|
| `end-detached` | A rail line's ink reaches its end badge or end station mark, with no ground showing between. *Capped at a note: the end badge sits beside the name by design at most drawings.* | soft | [detect/lines.mjs](../screen/detect/lines.mjs) | p03-N, p03-G, p03-C, plant line-shortened | 1: A rider could read the line as stopping short of its station. |
| `line-gap` | A rail line is unbroken between two on-screen stations, and does not stop short of its terminal mark. *Capped at a note: 0 of 4 judged real.* | soft | [detect/lines.mjs](../screen/detect/lines.mjs) | plant line-piece-removed | 1: A break reads as a line ending in the middle of its route. |
| `line-wobble` | A rail line does not turn back and forth, and does not stray from a smooth path more than the build's own geometry does. *Capped at a note: 3 of 3 real, too few to rate.* | soft | [detect/lines.mjs](../screen/detect/lines.mjs) | p04, plant line-kinked | 6: The line looks drawn by mistake, and the map less trustworthy. |
| `mark-covered` | A station mark, rail letter or badge is at least 85% visible. *Capped at a note: 1 of 12 judged real.* | soft | [detect/lines.mjs](../screen/detect/lines.mjs) | plant mark-covered | 2: A rider could miss a station, or a line's letter. |
| `mark-off-line` | A station mark sits on its line, within its own radius. *Capped at a note: 1 of 2 judged real.* | soft | [detect/lines.mjs](../screen/detect/lines.mjs) | plant mark-off-line | 4: A rider could tie a mark to a line it does not serve. |
| `number-rotated` | A bus route number is not turned more than 30 degrees from upright. *Capped at a note: 2 of 12 judged real.* | soft | [detect/lines.mjs](../screen/detect/lines.mjs) | p14-rotated | 2: A rider cannot read which route a number belongs to. |
| `number-sparse` | A long street keeps enough route numbers that each route on it is labelled. *Capped at a note; a class is judged only when its line is at least one screen long.* | soft | [detect/lines.mjs](../screen/detect/lines.mjs) | none | 4: A rider has to guess which route runs on that stretch. |

### Controls, and how a view is reached

| Rule | In plain words | Level | Check | Pin or plant | Principle: rider consequence |
|---|---|---|---|---|---|
| `chrome-faint` | Text in a control with no opaque background is at least 4.5:1 against the map behind it. *Capped at a note: the figures cannot be confirmed from a crop.* | soft | [detect/chrome.mjs](../screen/detect/chrome.mjs) | plant control-dimmed | 2: A button's word disappears over a busy part of the map. |
| `chrome-covers` | On a view the page chose, controls stay off rail linework, stations and line ends, cover at most a fifth of the screen, and keep out of its middle third. *Capped at a note: 0 of 8 judged real, the share cannot be seen on a crop.* | soft | [detect/chrome.mjs](../screen/detect/chrome.mjs) | plant control-huge | 2: The map is hidden where the rider just asked to look. |
| `control-unnamed` | Every control the page draws has an accessible name or text. *Never rated against a person's judgement, so a note.* | soft | [detect/controls.mjs](../screen/detect/controls.mjs) | none | 2: A rider and a screen reader both get an unlabelled button. |
| `thumb-reach` | A control a rider must tap is not centred in the top quarter of the screen. *A rule of thumb, not a measured standard, so a note whatever the share.* | soft | [detect/controls.mjs](../screen/detect/controls.mjs) | none | 2: One-handed, the rider has to stretch or use both hands. |
| `arrival-differs` | The same view draws the same whether the rider panned to it or followed a link to it. *Capped at a note: 5 of 12 judged real.* | soft | [arrival.mjs](../screen/arrival.mjs) | none | 2: What the rider sees depends on how they got there, so they cannot trust it. |

### On a phone

| Rule | In plain words | Level | Check | Pin or plant | Principle: rider consequence |
|---|---|---|---|---|---|
| `target-small:fault` | A thing a rider can tap is at least 24 by 24 css px, or a 24 px circle on it meets no other target. | hard | [phone/targets.mjs](../screen/phone/targets.mjs) | none | 2: A rider misses the button or the stop, and taps the wrong thing. |
| `target-small:note` | A control under Apple's 44 by 44 is counted, at a number that must not grow. *44 is decided for the sun/moon button and the stop hit areas only.* | soft | [phone/targets.mjs](../screen/phone/targets.mjs) | none | 2: The target is smaller than the platform's own default. |
| `ink-thin` | A drawn line is at least 0.2 mm wide, and a mark at least 0.7 mm across (1.25 mm is the good size), on a phone at reading distance. *Published figures are notes, not hard minimums: none was tested as a hard limit.* | soft | [phone/minsize.mjs](../screen/phone/minsize.mjs) | none | 2: A thin line or a small mark disappears on a phone. |
| `gap-thin` | Parallel lines are either visibly separated (0.15 mm) or drawn merged, and at least 0.5 mm apart to be counted. | soft | [phone/minsize.mjs](../screen/phone/minsize.mjs) | none | 2: Two lines read as one, or as a smudge. |
| `clutter` | A view is not so crowded that the rider cannot find the map's features. *A number by view (subband entropy), never a pass or fail.* | soft | [phone/clutter.mjs](../screen/phone/clutter.mjs) | none | 5: The rider has to hunt for a line or a name. |
| `clutter-jump` | Crowding changes gently from one drawing to the next. | soft | [phone/clutter.mjs](../screen/phone/clutter.mjs) | none | 5: A sudden jump at a zoom step reads as a different map. |
| `flicker` | A name, number or letter that appears does not vanish and come back within a short zoom window while its place is still on screen. | soft | [phone/flicker.mjs](../screen/phone/flicker.mjs) | none | 2: The rider sees labels blink as they zoom. |
| `key-mismatch` | The key shows only the letters and routes the map has drawn in this view. | soft | [phone/key.mjs](../screen/phone/key.mjs) | none | 4: The rider looks for a letter that is not there. |
| `select-fit` | After a route is picked, the whole route is inside the clear part of the screen. | soft | [phone/select.mjs](../screen/phone/select.mjs) | none | 2: The rider has to pan to see the route they asked for. |

### The model review

| Rule | In plain words | Level | Check | Pin or plant | Principle: rider consequence |
|---|---|---|---|---|---|
| `trace-wrong` | A journey question put to the model gets the right answer, checked twice. *Only when qa/screen/look/models.md says journey questions are trusted; the same wrong answer twice is one finding.* | hard | [look/weekly.mjs](../screen/look/weekly.mjs) | none | 1: A rider reading the map would take the wrong route. |

### Rules with no check yet

| Rule | In plain words | Level | Check | Pin or plant | Principle: rider consequence |
|---|---|---|---|---|---|
| `key-explains-styles` | Every line style the map draws (colour, dash, width) is explained in the key. *The page's only key is RTD's stop-group table: it has no line colours or styles (owner item 15, qa/screen/notes/decisions.md).* | soft | no check yet | p09-styles | 2: A rider sees a dashed pink line and cannot tell what it means. |
| `bus-numbers-tied` | A bus route's number is tied to one line or one street, so a rider can tell which route is which without a tap. *DESIGN.md says this is not drawn yet: the scheme and its zoom are still to be found (#7). The number checks judge numbers that are drawn, not what they are tied to.* | soft | no check yet | none | 4: A rider has to tap every line to know its route. |
| `live-switch-state` | The Live switch says whether Live is on. *The button has a name (control-unnamed checks that); its state is not checked.* | soft | no check yet | p12-live-switch | 2: A rider cannot tell whether the times are for now or for a typical weekday. |
<!-- rules:end -->

## Keeping it current

- A new finding kind: add rows to `registry.mjs` for the kind (one per arm),
  then run `node qa/rules/render.mjs --write`. The test refuses a kind with no
  row and a row whose check does not raise its kind.
- A new check for a rule that had none: give the row its kind and check, and
  move it out of "Rules with no check yet".
- A rule that changes level (a capped kind clearing its judged sample, say):
  change the row's `level` and note, and rerun the renderer.
- Pins of judgment kinds with no rule yet (the model-review items in
  `qa/screen/pins.json`) are not rows here; the pin file keeps them.
