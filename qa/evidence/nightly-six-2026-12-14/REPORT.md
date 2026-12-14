# Nightly six findings — 2026-12-14

Checked on `jobs/683` at `6b651ea` (current `main`) and on the live site
(`https://rtd-system-map.pages.dev`, built `2026-12-14T04:25:16.583Z`, code
`9ab6d34659f0e1761f14b281c9ae42e230f541c37b0a659e66b0205aa584253a`).
Phone viewport 390x844 at DPR 3, light and dark, at the findings' cameras.

**Current result:** the detector reports **no `name-missing` and no
`label-covered`** at the three cameras, and none in the four relevant pins.
One group — RidgeGate Parkway — was a real covered-name fault on an earlier
build and is fixed. The three name-missing groups are the whole-district
drawing's deliberate near-hub no-name rule. No map or detector change is
needed.

## Verdicts

| Finding | Group | Verdict |
|---|---|---|
| `0fbc4ddd0ca2` Alameda | name-missing | **Not a fault.** It is the near end of T; drawing 0 names the hub and each line's farthest end only. Lincoln (T's far end) is named; Alameda is first named on sheet 1 at zoom 10. |
| `4def38f12cb7` Peoria | name-missing | **Not a fault.** It is the near end of R; RidgeGate Parkway (R's far end) is named. Peoria is first named at zoom 10. |
| `87d01f27dd2e` Westminster | name-missing | **Not a fault.** It is B's end beside the hub (inside `nameHubClear`); the hub's name carries the B. Westminster is first named at zoom 10. |
| `14c00e68c87f` RidgeGate Parkway | label-covered | **Fixed.** The pre-`#473` build draws the rail line and T/R badges over the name; current `main` and live draw it clear. `#473` moved the name; `#550` paints names above lines. |
| `a950f2a7aa76` Eastlake / 124th Ave | label-covered | **Was real, now fixed.** The calibration records it lost at `coveredPx` 0.208. Current `main` and live read clear; current `coveredPx` 0.001–0.006. |
| `6b6c75a20f36` Denver Airport | label-covered | **Not a current fault.** It was a note-level strike (`coveredPx` 0.074) that reads. Current `main` is 0.001 at the district and 0.033 at the airport camera, below the 0.05 strike threshold. |

The exact nightly data is not committed (DESIGN.md, Rule 2), so the original
pictures cannot be remade. The oldest reconstructable pre-fix build is
`4a4d5e5` (`8bcc132^`, immediately before `#473`); its sheets were rebuilt
from the current raw RTD data and served with the old placement code. That
build reproduces the RidgeGate strike. It does not reproduce the Eastlake or
Denver Airport strikes at their cameras, because the old data differed; the
current and live builds are the acceptance evidence.

## What the pictures show

### RidgeGate Parkway (`14c00e68c87f`)

At the district zoom the yellow/green rail line and the T and R badges sat on
the words "RidgeGate Parkway":

- Before, dark: `crops/before-ridgegate-dark.png`
- Before, light: `crops/before-ridgegate-light.png`
- After, dark: `crops/after-ridgegate-dark.png`
- After, light: `crops/after-ridgegate-light.png`

The current name is moved to the right and below the line; the letters read.
Measured `coveredPx` on current `main`: 0.002–0.007 (struck is 0.05, lost is
0.20). `#473` changed the placement and drawing handoff; `#550` paints station
names and letters above lines.

### Eastlake / 124th Ave (`a950f2a7aa76`)

The name reads at both themes at the reported camera and at zoom 8.75 in the
oldest reconstructable pre-fix build and in current `main`. Measured
`coveredPx` on current `main`: 0.001–0.006. The historical calibration in
`qa/screen/config.mjs` records 0.208 as lost, so the nightly finding was real
on the older data/build; it is not current.

### Denver Airport (`6b6c75a20f36`)

The name reads at the district. At the airport camera, `coveredPx` is 0.033
and 10.1% of its letter pixels are hit (52% bus, 48% rail): under the 0.05
strike threshold. The historical calibration records 0.074 as struck, a level
that still reads. No current fault.

## Why the three names are absent at the district

DESIGN.md, "The whole district" (#152, #158), says sheet 0 "names the hub and
each line's far end only: of the stations a line ends at, the one farthest
from the hub (`nameFar`)." A far end within `nameHubClear` (60 px) of the hub
is left unnamed, and the line's letter goes on the hub's name (the B). See
also decision log 2026-11-24 (#168).

The current lettering plan names eight stations on drawing 0 (zoom 8.75):

- Lincoln, Jefferson CO / Government-Golden, Denver Airport, Wheat Ridge /
  Ward Road, RidgeGate Parkway, Eastlake / 124th Ave, Littleton / Mineral,
  Union Station.

Alameda, Peoria and Westminster first appear on sheet 1 (zoom 10). Their
marks and line letters are visible at the district; their names arrive one
step in. That is the design, not a missing label:

- T: Lincoln is the far end and is named; Alameda is the near end.
- R: RidgeGate Parkway is the far end and is named; Peoria is the near end.
- B: Westminster is the end beside the hub; the hub's name carries B.

`#550` changed `qa/screen/detect/name-missing.mjs` so a mark the lettering
plan does not name in a drawing it covers is a settled no-name, not a missing
one. That is why the current run reports none.

## Out of scope

The same run reports these, not among the six and not changed here:

- `label-cut` on Denver Airport at the right edge at the RidgeGate camera.
- `label-far` on Denver Airport and RidgeGate Parkway at the RidgeGate camera.
- `names-uneven` for Alameda and Peoria at the district (note level).

## Checks run

- `node qa/screen/run.mjs --url http://127.0.0.1:8788 --set pins --theme both
  --only p01-8.9,p01-9.7-s,p01-9.7-ne,p01-9.7-w --out qa/.scratch/screen/repro`
  — all relevant `label-covered` pins missed or not reproduced; no
  `name-missing`.
- `node qa/.scratch/screen/manual/repro390.mjs` — no `name-missing` and no
  `label-covered` at the three cameras; measurements in `measurements.json`.
- Current main and live pictures at the three cameras, both themes.
- No code changed, so no new test and no `npm run build:sheets`; the drawing
  is unchanged.

## Files

- `before/district-{dark,light}.png` — pre-`#473` build at zoom 8.9.
- `before/z875-dark.png` — pre-`#473` build at the drawing's zoom 8.75.
- `after/district-{dark,light}.png` — current `main` at zoom 8.9.
- `after/z875-dark.png` — current `main` at zoom 8.75.
- `after/live-district-dark.png` — live site at zoom 8.9.
- `crops/*-ridgegate-*.png` — RidgeGate before/after at 3x, both themes.
- `measurements.json` — current covered-pixel measurements and thresholds.
- `plan-excerpt.json` — drawing 0 names and first sheet for the three near ends.
