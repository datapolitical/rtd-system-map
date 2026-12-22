# Smallest map text on a phone (#1140)

Measured 2026-12-21 on `b4cc4b6655ef`, a locally served build of the current map.
A phone profile: 390 x 844 CSS px, device scale 3, Chromium (Playwright), both themes.
Places: **downtown** - downtown (Union Station); **dense-bus** - a dense bus area (Colfax Avenue at Broadway); **suburb** - a suburb (Olde Town Arvada). Zooms 11, 13, 15, 16.

**In short:** the smallest rider-facing text on the phone is a stop letter at 6 px (z16), an express shield at 7 px, a line letter held beside a station name at 8.2 to 10.5 px, and a bus route list at 9.25 px (z13). Station names (apart from the half-zoom fade at a drawing's own zoom), line letters on their discs, landmark names and vehicle labels are at or above 11 px; place names, hall names, stop letters and shields are not. Water names are at the size DESIGN.md names for them. Sizes are the same in both themes.

## What was measured

- **text-size**: every active, visible symbol layer with a text field, its `text-size` evaluated from the style at that zoom (its own expressions, the map's own evaluator), once per feature in view so a feature-dependent size is caught. Keep-off marks (invisible text that only reserves room) are left out.
- **steady**: the same expression half a zoom further in. A label introduced at a drawing's own zoom is drawn at three quarters of its size and grows over the next half zoom (`smoothLayer` in `public/js/sheets/style.js`); at z11, z13, z15 and z16 exactly, that fade is at its smallest.
- **glyph height**: measured in the capture itself. Each view is captured, then the same frame with every text's `text-opacity` set to 0 (opacity does not change placement), and the two are diffed inside the sampled label's placed box. The ink height is the changed rows, in CSS px, with a strong threshold that leaves out most of the halo.

The full per-layer data is in `records/` (one JSON per view), the pictures in `captures/`.

## Smallest per label kind

Each cell is the smallest size found in any of the three places, either theme, with its layer. A value in parentheses is the steady size when it differs (the fade); `*` marks a layer that had no feature in that view (it can still draw elsewhere at that zoom).

| label kind | z11 | z13 | z15 | z16 |
|---|---|---|---|---|
| station names | **8.63** name-1.5 (11.5 steady) | **12.25** name-2.5 (12.63 steady) | **13.75** name-3.5 (14.13 steady) | **14.5** name-4 |
| route numbers | - | **9.25** bus-number-2.5 (9.63 steady) | **10.75** bus-number-3.5 (11.13 steady) | **11.5** bus-number-4 |
| street names | - | - | **12** bus-street-3.5 (12.5 steady) | **13** street-name-4 (13.5 steady) |
| place names | **10.5** place-1.5-planned | **10.25** place-2.5-planned (10.13 steady) | **10.25** place-3.5-planned (10.38 steady) | **10.5** place-4-planned |
| vehicle labels | - | - | - | - |
| letter chips | **8.24** letter-chip-1.5 (8.38 steady) | **8.95** letter-chip-2.5 (9.16 steady) | **9.94** letter-chip-3.5 (10.22 steady) | **10.51** letter-chip-4 |
| line letters | **11.08** letter-1.5 (11.36 steady) | **12.5** letter-2.5 (12.92 steady) | **14.2** letter-3.5 (14.63 steady) | **15.05** letter-4 |
| station hall names | **9.5** hall-name-1.5 * | **9.5** hall-name-2.5 * | **9.5** hall-name-3.5 * | **9.5** hall-name-4 |
| water names | **9.5** water-name-1.5 * | **9.75** water-name-2.5 (9.88 steady) | **10.5** water-name-3.5 (10.75 steady) * | **11** water-name-4 * |
| landmark names | - | - | **11.5** landmark-1-15 | **11.5** landmark-1-16 |
| stop letters | - | - | **8.5** group-stop-3.5 | **6** stop-letter-4 (8 steady) * |
| highway shields | **9** freeway-1.5 | - | - | - |
| express shields | **7** express-shield-1.5 | **7** express-shield-2.5 | **7** express-shield-3.5 | **7** express-shield-4 * |
| route end names | **12** route-ends * | **12** route-ends * | **12** route-ends * | **12** route-ends * |
| other | - | - | - | - |

## Rendered glyph height, sampled from the captures

The ink height of one clean label per kind per view, where a clean one was placed and measured. Cap height plus any descender, so a ratio near 0.7 to 1.0 of the text size is expected; a two-line or overlapped label was rejected rather than measured. A label placed along a line is turned with the street, so its axis-aligned box can be taller than its type; the ratio is a sanity check that the style size is the drawn size, not a cap-height measure.

| kind | samples | text sizes (px) | ink heights (px) | median height / size |
|---|---|---|---|---|
| station names | 14 | 8.63, 12.25, 13.75, 14.5 | 8, 12, 11.67, 11, 8.33, 10.67 | 0.93 |
| route numbers | 2 | 9.25 | 11 | 1.19 |
| place names | 8 | 12.5, 10.5, 10.25 | 11.67, 11, 10, 12 | 1.07 |
| letter chips | 12 | 8.24, 8.95, 9.94, 10.51 | 5.67, 6.33, 6, 9.33, 7.67 | 0.73 |
| line letters | 20 | 11.08, 12.5, 14.2, 15.05 | 7.67, 9, 8.67, 9.67, 11, 10, 10.67 | 0.69 |
| stop letters | 2 | 8.5 | 6 | 0.71 |
| highway shields | 2 | 9 | 7.33 | 0.81 |
| express shields | 8 | 7 | 5 | 0.71 |

Examples (smallest size first):

| view | kind | layer | text | text-size | ink height | height / size |
|---|---|---|---|---|---|---|
| dark dense-bus z13 | express shields | express-shield-2.5 | FF | 7 | 5 | 0.71 |
| dark downtown z13 | express shields | express-shield-2.5 | FF | 7 | 5 | 0.71 |
| dark downtown z15 | express shields | express-shield-3.5 | FF | 7 | 5 | 0.71 |
| dark suburb z11 | express shields | express-shield-1.5 | FF | 7 | 5 | 0.71 |
| light dense-bus z13 | express shields | express-shield-2.5 | FF | 7 | 5 | 0.71 |
| light downtown z13 | express shields | express-shield-2.5 | FF | 7 | 5 | 0.71 |
| light downtown z15 | express shields | express-shield-3.5 | FF | 7 | 5 | 0.71 |
| light suburb z11 | express shields | express-shield-1.5 | FF | 7 | 5 | 0.71 |
| dark dense-bus z11 | letter chips | letter-chip-1.5 | W | 8.24 | 5.67 | 0.69 |
| dark downtown z11 | letter chips | letter-chip-1.5 | W | 8.24 | 6 | 0.73 |
| light dense-bus z11 | letter chips | letter-chip-1.5 | W | 8.24 | 5.67 | 0.69 |
| light downtown z11 | letter chips | letter-chip-1.5 | W | 8.24 | 6 | 0.73 |
| dark dense-bus z15 | stop letters | group-stop-3.5 | 17th St & Glenarm | 8.5 | 6 | 0.71 |
| light dense-bus z15 | stop letters | group-stop-3.5 | 17th St & Glenarm | 8.5 | 6 | 0.71 |
| dark dense-bus z11 | station names | name-1.5 | Knox | 8.63 | 8 | 0.93 |
| dark downtown z11 | station names | name-1.5 | Knox | 8.63 | 8 | 0.93 |
| dark suburb z11 | station names | name-1.5 | Lamar | 8.63 | 8.33 | 0.97 |
| light dense-bus z11 | station names | name-1.5 | Knox | 8.63 | 8 | 0.93 |
| light downtown z11 | station names | name-1.5 | Knox | 8.63 | 8 | 0.93 |
| light suburb z11 | station names | name-1.5 | Lamar | 8.63 | 8.33 | 0.97 |
| dark dense-bus z13 | letter chips | letter-chip-2.5 | C | 8.95 | 6.33 | 0.71 |
| dark downtown z13 | letter chips | letter-chip-2.5 | C | 8.95 | 6.33 | 0.71 |
| light dense-bus z13 | letter chips | letter-chip-2.5 | C | 8.95 | 6.33 | 0.71 |
| light downtown z13 | letter chips | letter-chip-2.5 | C | 8.95 | 6.33 | 0.71 |

## Under 11 px

Every layer seen under 11 px, by the smallest size it was evaluated at; a size lists the layers carrying it (the picked-route and homeless variants are the same type as their base layer).

### station names

- z11: **8.63 px** `name-1.5`

### route numbers

- z13: **9.25 px** `bus-number-2.5`, `bus-number-homeless-2.5`, `bus-stack-2.5`, `bus-stack-homeless-2.5` and 2 more
- z15: **10.75 px** `bus-number-3.5`, `bus-number-homeless-3.5`, `bus-stack-3.5`, `bus-stack-homeless-3.5` and 2 more

### place names

- z11: **10.5 px** `place-1.5`, `place-1.5-planned`
- z13: **10.25 px** `place-2.5`, `place-2.5-planned`
- z15: **10.25 px** `place-3.5`, `place-3.5-planned`
- z16: **10.5 px** `place-4`, `place-4-planned`

### letter chips

- z11: **8.24 px** `letter-chip-1.5`
- z13: **8.95 px** `letter-chip-2.5`
- z15: **9.94 px** `letter-chip-3.5`
- z16: **10.51 px** `letter-chip-4`

### station hall names

- z11: **9.5 px** `hall-name-1.5`
- z13: **9.5 px** `hall-name-2.5`; **10.25 px** `hall-label-2.5`, `hall-label-var-2.5`
- z15: **9.5 px** `hall-name-3.5`
- z16: **9.5 px** `hall-name-4`

### water names

- z11: **9.5 px** `water-lake-1.5`, `water-name-1.5`, `water-point-1.5`
- z13: **9.75 px** `water-lake-2.5`, `water-name-2.5`, `water-point-2.5`
- z15: **10.5 px** `water-lake-3.5`, `water-name-3.5`, `water-point-3.5`

### stop letters

- z15: **8.5 px** `group-stop-3.5`
- z16: **6 px** `pick-letter-4`, `stop-letter-4`; **8.5 px** `group-stop-4`

### highway shields

- z11: **9 px** `freeway-1.5`

### express shields

- z11: **7 px** `express-shield-1.5`
- z13: **7 px** `express-shield-2.5`
- z15: **7 px** `express-shield-3.5`
- z16: **7 px** `express-shield-4`

## Theme

Every layer that draws in both themes has the same text size in light and dark. The two themes differ in ink and placement, not in type size.

## What is not measured here

- **Vehicle labels** are not symbol text: a vehicle's route is drawn into its capsule icon (`public/js/live-markers.js`, `LIVE_TEXT` = 12 px for bus and rail; Go's `MARKER_TEXT` is 12 too). They are above 11 px. Live was off in these captures, so no vehicle appears in them; no glyph height was sampled from the map.
- **The Live alert tag** (the route on an alert badge) is 9 px at z11 and 10.5 at z13, 11 from z14 (`public/js/live.js`). It only draws with Live on and an alert present, so it is not in these captures.
- A route being picked changes which layers draw (`picked-number`, `route-ends`); these captures are the plain map.

## Disposition

What is at or above 11 px, and what is not:

- **Station names**: 12.25 to 14.5 from z13; at z11 the smallest is 8.63 for half a zoom only, because a name introduced at that drawing is drawn at 75% and grows to 11.5 by z11.5. No steady value under 11.
- **Line letters**: 11.08 at z11 and larger after. **Landmark names**: 11.5. **Vehicle labels**: 12 (the capsule icon).
- **Street names**: not drawn before z14; 12 at z15 and 13 at z16, inside the 12 to 14 px DESIGN.md names for street level.
- **Water names**: 9.5 at z11 to 10.5 at z15, 11 at z16. DESIGN.md's 2026-12-15 river-names decision names 9.5 px growing to 11 by zoom 16, so they are at the size DESIGN.md names, not under it. Raising them means changing that decision first.
- **Route numbers**: 9.25 at z13, 10.75 at z15 (11.13 steady), 11.5 at z16.
- **Place names**: 10.25 to 10.5 at every zoom.
- **Letter chips** (the line letter held beside a station name): 8.24 at z11 to 10.51 at z16.
- **Station hall names**: 9.5 at every zoom.
- **Stop letters**: 8.5 at z15, 6 at z16 (the letter in a stop's badge).
- **Highway shields**: 9 at z11 (the freeway layer only exists on the overview drawings). **Express shields**: 7 at every zoom.

The under-11 labels are not one-line changes: a route list's or a stop letter's type is paired with geometry in both the build (`SIZES` in `scripts/lib/sheets.mjs`: `busLabelSize`, `hallLetter`, `letterDisc`, the group badge) and the page (`NUMBER_SIZE`, `NAME_SIZE`, `LETTER_CHIP`, `GROUP` in `public/js/sheets/style.js`), so raising it widens every label and can drop lists the map can no longer place. That is a tradeoff for Chris: bigger type against fewer labels. The numbers he needs are in the table above (how much each kind must grow: x1.19 for z13 route numbers, x1.34 for letter chips at z11, x1.83 for stop letters at z16, x1.57 for express shields).

A size fix must also keep `npm run check:plan` clean. On this build it already exits 1: the plan is whole (0 overlapping label pairs) but one zoom change is carried without a recorded reason (a `gave-way` between drawings). That is the baseline, not something this measurement changed; a fix must not add to it.

No size was changed in this branch: each candidate changes how much the map can say, which is the product call the issue leaves open. Since this job cannot file GitHub issues, the follow-up issue is drafted here, ready to open:

```markdown
Title: Readable: raise the map text under 11 CSS px on a phone (#1140 follow-up)

`#1140` measured every rider-facing label at 390x844, device scale 3, z11/13/15/16,
downtown, a dense bus area and a suburb, both themes (qa/label-size/REPORT.md has the
table and 24 captures). These are under 11 CSS px after the drawing fade finishes:

| label | smallest | where |
|---|---|---|
| route numbers | 9.25 px | z13 (10.75 at z15) |
| place names | 10.25 px | z13, z15 (10.5 at z11, z16) |
| letter chips | 8.24 px | z11 (8.95 z13, 9.94 z15, 10.51 z16) |
| station hall names | 9.5 px | every zoom |
| stop letters | 8.5 px | z15 (6 px at z16) |
| express shields | 7 px | every zoom |
| highway shields | 9 px | z11 only |

Water names (9.5 to 10.5 before z16) are at the size DESIGN.md names for water
(9.5 growing to 11 by z16, decision 2026-12-15-242), not under it.

Done when: each row is at least 11 CSS px on a phone (or DESIGN.md's named size),
with before/after captures and a clean `check:plan`, or Chris decides its size stands.
```

## Reproduce

```sh
PORT=8792 LIVE_PORT=8793 npm run dev   # the site on 8792
node qa/label-size/measure.mjs        # captures + records (about 6 minutes)
node qa/label-size/report.mjs         # this report
```

## Captures

### light

- downtown: [z11](captures/light/downtown-z11.png), [z13](captures/light/downtown-z13.png), [z15](captures/light/downtown-z15.png), [z16](captures/light/downtown-z16.png)
- dense-bus: [z11](captures/light/dense-bus-z11.png), [z13](captures/light/dense-bus-z13.png), [z15](captures/light/dense-bus-z15.png), [z16](captures/light/dense-bus-z16.png)
- suburb: [z11](captures/light/suburb-z11.png), [z13](captures/light/suburb-z13.png), [z15](captures/light/suburb-z15.png), [z16](captures/light/suburb-z16.png)

### dark

- downtown: [z11](captures/dark/downtown-z11.png), [z13](captures/dark/downtown-z13.png), [z15](captures/dark/downtown-z15.png), [z16](captures/dark/downtown-z16.png)
- dense-bus: [z11](captures/dark/dense-bus-z11.png), [z13](captures/dark/dense-bus-z13.png), [z15](captures/dark/dense-bus-z15.png), [z16](captures/dark/dense-bus-z16.png)
- suburb: [z11](captures/dark/suburb-z11.png), [z13](captures/dark/suburb-z13.png), [z15](captures/dark/suburb-z15.png), [z16](captures/dark/suburb-z16.png)
