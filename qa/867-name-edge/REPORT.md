# #867 station names at the screen edge: what happens, and the options

Nightly name-missing groups (issue #867): three station marks on screen with no
name, all in drawing 1.5. Chris's two comments on the issue traced the active
copy to the page's own edge keepout (`keepout.js` `edgeLabels`, the `!in nid`
clause `namesOffChrome` adds) and left the placement question open: *which side
the name should take, or whether it should move instead of being dropped*.

This is that decision's evidence. **No production code is changed here.**
Everything below is measured on this checkout's real RTD data, Chromium,
390x844, service worker blocked, dark and light (the issue's own numbers were
taken at 402x874; wider only helps).

## What reproduces

At `#11.9/39.7543/-105.0018` (the reported camera for groups 43020daf8dc4 and
5ab2a1f26277), drawing 1.5:

| name (nid) | anchor | box on screen | cut | set by page |
|---|---|---|---|---|
| Empower Field at Mile High (14.0) | right | -28.5 .. 117.2 | 28.5 px | no |
| Ball Arena / Elitch Gardens (15.0) | bottom-right | -22.9 .. 122.3 | 22.9 px | no |

Both are dropped whole by the edge clause; the boxes are the tiles' own `bx`
(the lettering does not grow in this band: the name size is 11.5 at drawings 1.5
and 2). The same camera at z11 already cuts them slightly (Empower -1.7,
Ball -3.2) - at 402 px they fit by a few px - and the cut grows with zoom:

| zoom | d1.5 Empower | d1.5 Ball | d2 Empower | d2 Ball |
|---|---|---|---|---|
| 11 | -1.7..144 no | -3.2..142 no | - | - |
| 11.5 | -14.5..131 no | -12.6..132.6 no | - | - |
| 11.9 | -28.5..117.2 no | -22.9..122.3 no | 29.1..108.6 **yes** | -4.7..140.5 **yes** |
| 12 | -32.6..113.1 yes | -26..119.2 yes | 24.9..104.4 **yes** | -7.8..137.4 no |
| 12.5 | - | - | -1.3..78.2 no | -26.9..118.3 no |

"yes" = the page's name layer set it. At z11.9 the incoming drawing 2 already
names both stations - Empower whole, Ball cut by 4.7 px - so the rider sees a
name for Empower and a cut one for Ball even though drawing 1.5's copies are
missing. At z12.5 both copies are dropped again: the fault is not only the
1.5/2 crossfade.

The 48th Ave/Brighton Blvd group (3b557209d969) does **not** reproduce at its
reported camera (`#11.1/39.745/-104.99`, dark): the station's name draws whole
at 20.9..248.5 (`48th-11.1-dark-current.png`). Its two alternate placements on
the right side are off screen (276..504 and 269..403), but they are alternates,
not the station's name. On current main this group is a stale open finding.

## Options at z11.9 (dark = light; boxes in screen px)

Pictures: `<view>-<option>.png`, every option drawn by MapLibre's own text
renderer from copies of the tile's name features with only anchor/offset
changed (except *cut*, which is the page's own name with the clause removed).
`options.json` holds the numbers.

| option | Empower 14.0 | Ball Arena 15.0 | what it costs |
|---|---|---|---|
| **A. drop (today)** | not set | not set | no name beside the mark; the fading next drawing may name it |
| **B. cut** (`-kept.png`) | -28.5..117.2 | -22.9..122.3 | name always there, first 1-3 letters lost; PR709 kept whole names on purpose |
| **C. flip side** (`-flipped.png`) | 157.6..303.3 | 182.7..327.9 | whole, but the side changes mid-band (the F1 concern); Empower hits Auraria West Campus, Ball hits Union Station |
| **D. slide to fit** (`-moved.png`) | 4..149.7 (shift 32.5) | 4..149.2 (shift 26.9) | whole, same side; the text runs 12 px past Empower's mark and up to Ball's mark, and Ball overlaps Union Station |
| **E. clear side** (`-clear-side.png`) | bottom-left, 157.6..303.3 x 483..496 | left, 182.7..327.9 x 456..469 | no station-name box hit, but in the picture Ball sits on Union Station's letter chips and Empower on the rail lines |

All of these are at one camera; the side question is the same at every zoom
because the station's screen x moves 30 px across the band while the name is
146 px long and the plan's side does not change.

## Why the plan passed it

The plan places a name against its mark at the drawing's own zoom (z11 here)
and scores ink, other names and straying - not the screen edge, which depends
on the camera the rider chooses. At 390 px the z11 box is already 2-3 px off.
`edgeLabels` then enforces keep-whole-or-drop at runtime; `namesOffChrome`
re-runs on every `moveend`/`idle` and re-adds the clause.

## The decision

1. **Behaviour**: keep dropping (A), allow a cut name (B), or re-place it -
   mirrored side (C), slid (D), or the nearest clear side (E)? Each has a
   picture above.
2. **Where**: at runtime in the page (the only place that knows the screen;
   A-E are all runtime-able), or in the plan's side choice across drawings
   (which fixes the whole band but must then weigh collisions at every
   drawing, not one camera).

No option is free: C and E move a name to the other side of its mark (and C
reverses the across-zooms side), D overlaps the mark, B loses letters, A loses
the name. This file is the evidence for Chris to choose; nothing is implemented.

## Evidence in this folder

- `probe.mjs`, `options.mjs`, `zoom-table.mjs`, `lib.mjs` - re-runnable probes
  (serve with `npm run dev`, port 8788, then `node qa/867-name-edge/<script>`).
- `measurements.json` (per-view boxes, dropped list, kept render),
  `options.json` (option boxes, shifts, overlaps, best clear side),
  `zoom-table.json` (the band table).
- 28 PNGs: `{empower-ball-11.9,48th-11.1}-{dark,light}-{current,kept-cut,kept,flipped,moved,clear-side}.png`.

## Tests

No production file changed, so no new test. `npm test` on this branch (base
5fe967e5): **2056 tests, 2053 pass, 0 fail, 3 skipped** (52 s).
