# #1082 Station names at the Ball Arena / Empower Field edge (z11.9)

The two nightly groups in this issue, `43020daf8dc4` (Empower Field at Mile
High, station #86) and `5ab2a1f26277` (Ball Arena / Elitch Gardens, #87), were
re-checked on 2026-12-21 at 390x844, Chromium, service worker blocked, dark and
light, at the reported camera `#11.9/39.7543/-105.0018`. Station numbers are the
stable key; `nid`s change when the sheets are rebuilt.

**Result: on the live build the fault still reproduces, but on current main it
is already fixed at z11.9 by #947. Nothing is left for Chris to decide at this
camera.** The live site just has not been rebuilt with #947 yet. Details below.

## 1. The live build the nightly sees: both names dropped

`shipped/` holds the captures from the build this checkout started with (mini's
live tiles, one-row names, made before the rebuild below). Both names are
right-anchored one-row texts whose measured boxes run past the left screen edge,
so `keepout.js` `edgeLabels` drops them whole (keep-whole-or-drop, PR709):

| station | box on screen (px) | cut |
|---|---|---|
| Empower Field at Mile High (#86) | -28.5 .. 117.2 x 489.5 .. 502.3 | 28.5 |
| Ball Arena / Elitch Gardens (#87) | -22.9 .. 122.3 x 419.8 .. 432.7 | 22.9 |

`shipped/empower-ball-11.9-{dark,light}-current.png` shows the marks with no
names. This is #867's diagnosis unchanged.

The five options prepared for the `stations86-87` ask, re-measured today
(`shipped/options.json`, same boxes as #867):

| option | Empower #86 | Ball #87 | cost |
|---|---|---|---|
| **A. drop (today)** | not set | not set | no name beside the mark |
| **B. cut** | -28.5 .. 117.2 | -22.9 .. 122.3 | 3 letters lost at the edge; reads as cut |
| **C. flip side** | 157.6 .. 303.3 | 182.7 .. 327.9 | hits Auraria West Campus / Union Station names |
| **D. slide to fit** | 4 .. 149.7 | 4 .. 149.2 | runs into its own mark; Ball hits Union Station |
| **E. nearest clear side** | bottom-left, 157.6 .. 303.3 x 483.1 .. 495.9 | left, 182.7 .. 327.9 x 456.5 .. 469.4 | side changes with the camera |
| **two-row form** | none in this build | 44.2 .. 122.3 x 407 .. 432.7 | none |

## 2. Current main, rebuilt: both names whole at z11.9

This checkout is at `7dfcfd91`, which includes #947 (`c7dce1e5`, "keep a station
name by its words' box, not its terminus letters"). `npm run build:sheets`
redrew the same RTD data with that code. At the same camera both stations now
get a two-row form that fits whole on screen, in both themes:

| station | text | box on screen (px) | state |
|---|---|---|---|
| Empower Field at Mile High (#86) | `Empower Field` / `at Mile High` | 43.4 .. 122.9 x 483 .. 508.8 | drawn |
| Ball Arena / Elitch Gardens (#87) | `Ball Arena /` / `Elitch Gardens` | 59.3 .. 137.4 x 422 .. 447.8 | drawn |

`empower-ball-11.9-{dark,light}-current.png` are these captures.
`measurements.json` has the numbers. The reason is #947's reach cost: the
one-row forms reach about 166 / 175 px left of their stations, past
`nameReach` (100 px), so the narrower forms win. The choice between A-E above
no longer arises at z11.9.

## 3. The band above 11.9: one residual, recorded not decided

`band.json` walks the same camera from z11 to z13 on the rebuilt build:

| zoom | drawing | #86 Empower (box, state) | #87 Ball (box, state) |
|---|---|---|---|
| 11 - 11.95 | 1.5 | drawn (e.g. 43.4..122.9 at 11.9) | drawn |
| 12 | 2 | drawn (31..110.5) | drawn |
| 12.25 | 2 | drawn (19..98.5) | drawn |
| 12.5 | 2 | **dropped** (4.8..84.3) | drawn (35.6..113.7) |
| 12.75 | 2 | **dropped** (-12.2..67.3) | drawn (23.2..101.3) |
| 13 | 2.5 | **dropped** (-46.7..38) | drawn (5.3..88.5) |

At z12.5 the drawing-size box still starts at 4.8 px, but the lettering grows
about 6.5% across the 12-13 band (`letteringScale`, name size 11.5 -> 13), so the
left edge crosses 0 and the name is dropped; by 12.75 it is off screen at
drawing size. `empower-ball-12.5-{dark,light}-current.png` show it. This is past
the camera #1082 tracks; if it is worth fixing, the same A-E question applies
there. It is recorded here, not decided.

## What is left

- **z11.9: nothing to decide.** #947 fixes it on main. After the next deploy the
  two groups can be quieted in the findings store with these captures as
  evidence, and #1082 closed. The findings store lives outside this repo, so
  that is not done here.
- The z12.5-13 residual for Empower would be a new issue.

## Files

- `probe.mjs` - z11.9 probe: every form of #86/#87, boxes, exclusions, render.
- `band.mjs` - the z11-13 walk above.
- `options.mjs` - re-runs the A-E option pictures for any camera
  (`node options.mjs 12.5 empower-ball-12.5`).
- `lib.mjs` - shared page opener.
- `shipped/` - live-build captures and the A-E numbers from before the rebuild.
- `measurements.json`, `band.json` - the numbers.

## Tests

No production file changed. `npm test` on this checkout: **2266 tests, 2265
pass, 0 fail, 1 skipped** (128 s).
