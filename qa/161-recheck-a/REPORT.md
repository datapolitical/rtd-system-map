# #161 recheck A — parked faults on the current sheets map

Date: 2026-12-14. Served tree: `527bbfac32f06d32901c3938dd51015afa93346c`
(2026-12-13). Build data: `2026-12-12T20:18:04.038Z` (GTFS rebuild `45417fa`).
Branch: `jobs/699`. No map code changed; this directory is the only addition.

## What was checked

The four visual faults that #161's roadmap moved out of “Parked” and into
Fixes: #6, #7, #34, #100, plus the `/zoom/` path named in #161's history.

- Current map: `/` (the sheets map), plus `/zoom/`, which Pages answers with
  the same `index.html` through its SPA fallback. The smooth-zoom trial is
  retired (`docs/development.md`), so `/zoom/` is the same page, not a second
  drawing. Verdict: **NOT APPLICABLE** as a separate map.
- Viewport: 390 × 844 CSS px, device scale factor 2, touch/mobile, light and
  dark (`?theme=light|dark`), service workers blocked.
- Places and zooms: every issue-named place, plus the actual terminal, ramp
  split and shared corridor the issue text describes, and the three places
  in #42's six phone-review findings. 27 shots × 2 themes = 54 current PNGs;
  `manifest.json` records the requested hash and the actual centre/zoom
  (`#17` clamps to the map maximum **16.6**).
- Readiness: `sheetsReady && sheetsAll && sheetsMap`, not moving, style and
  tiles loaded, two animation frames and 500 ms. No page errors in any shot.
- Local serving: `wrangler pages dev public --port 8788` (PID 17653), real
  build data. The tiles on disk were stale at first (`routes-1` stopped at
  z9); `node scripts/tiles.mjs` recut them once, then the shots were taken.
  That was a local-serving fix, not a map fault.
- Evidence only: a visual pass over the actual captures. Not a build, not a
  deploy, not a network-wide sweep (see the #7 limit below).

## Before evidence

The previous recheck ran at commit `23c0910` on the `mini/classic-recheck`
branch (report at `qa/classic-recheck/REPORT.md` there, not on `main`). Its 18
PNGs are copied under `before/` here; they were taken at 402 × 874 CSS px on
the 2026-12-10 build. That review found #34 and #100 still present, and #6 and
#7 unclear because the frames missed the named places or lacked the needed
view. Those findings are the baseline, not rebuilt here.

## Verdicts

| Issue | Verdict on the current map | What is left |
|---|---|---|
| #6 | **FIXED** for the named round-four faults and the six #42 places | Separate part-time strand is N/A to the sheets; #131 owns shared-street frequency. |
| #7 | **FIXED on the map** | `DESIGN.md` “Numbers” still says the map carries no bus numbers; docs follow-up. |
| #34 | **STILL PRESENT** | Quiet tier is still a faint slate line; measured below 3:1 against the road. New issue against the sheets. |
| #100 | **STILL PRESENT** | Curl is gone, but the line still ends about 20 m short of Gate B. New issue or a snap-to-stop fix. |

The prior review's #34 and #100 verdicts hold. Its #6 “unclear” was a
capture-location problem: the Civic Center frame was 70 m west of the hall,
the ramp frame was west of the express strands, and the 17+GS frame was at
the mall, where the shared corridor is not. Its #7 “partial” was the stale
documentation plus the missing z12 frame; the numbers were already visible at
z14. The new frames below are at the actual places.

---

## #6 — Fix what's left after the round-two review

**Current evidence**

- Civic Center, z14/z16, both themes:
  `f6-civiccenter-z14-39.7411_-104.9868-*.png`,
  `f6-civiccenter-z16-39.7411_-104.9868-*.png`
- I-25 38th/Fox ramps, z14–z16: `f6-i25-38thfox-ramps-z1*-39.7760_-104.9880-*.png`
- I-25 31st, z15/z16: `f6-i25-31st-z1*-39.7640_-104.9920-*.png`
- 17+GS shared corridor, z14–z16:
  `f6-coloradomills-17gs-z1*-39.7463_-105.2090-*.png`
  (crops in `crops/f6-coloradomills-17gs-z16-*.png`)
- I-25 triangle, z14: `f6-i25triangle-z14-39.6800_-104.9400-*.png`
- The six phone-review findings' places (#42): 15th/Comedy Works at z17
  (actual 16.6) `f6-15th-comedy-z17-39.7480_-104.9985-*.png`, Nine Mile z16
  `f6-ninemile-z16-39.6590_-104.8446-*.png`, Union Station z16
  `f6-union-z16-39.7530_-105.0005-*.png`
- Before: `before/f6-civiccenter-z16-39.7540_-104.9860-*.png`,
  `before/f6-coloradomills-z15-39.7440_-105.2220-*.png`,
  `before/f6-i25-38thfox-z15-39.7760_-105.0040-*.png`,
  `before/f6-i25triangle-z14-39.6800_-104.9400-*.png`; for the six
  phone findings the prior state is #42's 2026-11-08 known-fault text,
  with no PNG in the prior recheck.

**Observed**

- **Civic Center:** no disk. The terminal is a diagonal hall polygon with the
  stops and their arrows on it; the streets run around it. The hall footprint
  in `terminals.geojson` is the diagonal building polygon, so the symbol is
  the real room, not a circle. Fixed by the terminal-hall drawing
  (`c0a42d3`, `9881da0`) and the zoom-12 real-room rule (`6b651ea`).
- **I-25 38th/Fox:** the rose FF band and its white dashes split cleanly
  through the interchange at z14–z16; no wobble, no crossed strands. The 31st
  Street bend is clean. Fixed by the street-graph/ramp work (`d7abe35`,
  `4fad977`, `60c895d`) and the later sheet merges (`532c06c`, `17add14`).
- **17+GS by Colorado Mills:** the shared corridor is one combined band
  labelled `17, GS`; no separate dashed strand rides its edge. The sheets
  draw one band per street, so the edge-riding fault cannot occur. Separate
  part-time strands are not drawn; shared-street frequency is #131.
- **I-25 triangle:** rail is continuous and the bus joins are clean; no stray
  crossing in the frame.
- **The six phone-review findings (#42 places):** 15th/Comedy Works has no
  short/stray stop or hook at the corner; the line continues through it and
  the single stop arrow is on the line. At Nine Mile the 35 loop carries its
  stops on the line, ends in a round end (not a dotted stub), the line is
  smooth west of the terminal, and the rail station has one R mark, not three.
  Union Station's bus concourse is a solid hall (not a translucent slab), the
  “Union Station” name is clear of the wide bus lines, the rail lines meet the
  platform tick, and there is no wandering dashed strand. The six named
  Classic faults do not show on the sheets.
- The “strand for every route (part-time dashed)” bullet is Classic-drawing
  styling; the sheets draw one band per street. It is N/A here; shared-street
  frequency is #131. Steady widths through the terminal and the key rows are
  present in the current drawing.

**Verdict: FIXED** for the named round-four faults. No rider-visible fault
at the named places.

**Ready-to-post comment**

> Rechecked on the current sheets map at `527bbfac` (data built 2026-12-12),
> 390×844, light and dark. Civic Center is a diagonal hall with its stops on
> it, no disk (z14/z16 at 39.7411,-104.9868). The I-25 38th/Fox ramps split
> cleanly at z14–16 and 31st is clean; the I-25 triangle is clean. 17+GS at
> Colorado Mills is one combined band labelled `17, GS`, with no dashed strand
> on its edge (shared-street frequency is #131). The six #42 places are clean
> too: 15th/Comedy Works has no short/stray stop or hook, Nine Mile's loop
> carries its stops and has one R mark, and Union Station's concourse is a
> solid hall with its name clear of the lines. Separate dashed strands are N/A
> to the sheets. Evidence: `qa/161-recheck-a/f6-*.png`, before in
> `qa/161-recheck-a/before/`. Closing as fixed on the current map.

---

## #7 — Route numbers, once a scheme meets the bar

**Current evidence**

- Opening, light/dark: `a-opening-*.png`, `a-zoom-path-opening-*.png`
- Downtown z12: `g7-downtown-z12-39.7500_-104.9900-*.png`
- Downtown z14: `g7-downtown-z14-39.7500_-104.9900-*.png`
- Before: `before/g7-downtown-z14-39.7500_-104.9900-*.png`

**Observed**

- At z14 the numbers are present and tie to one street: `19, 52`,
  `120X, FF, LD1, LX2, RX`, `ART`, `38, 43`, the 15TH & 17TH ST X/Y/Z list.
- At z12 the numbers appear and are still attached to their streets. At the
  z10 opening there are rail letters and FF tags but no numeric bus numbers;
  that is the sheets' design — numbers start at the z12 sheet, not before.
- The issue's requirement (which route is which without a tap, at the
  appropriate zoom) is met in the captured views. Fixed by the sheets' number
  placement in `3da7ef3` and `1e6a989`.
- Limit: this is a downtown/opening check, not a network-wide sweep. It does
  not test every number at every zoom; it tests the issue's named bar where
  the scheme is drawn.
- The prior review's documentation objection stands: `DESIGN.md` “Numbers”
  (around line 2142) still says the map carries no bus route numbers. That is
  stale, not a map fault. Fix that paragraph before closing.

**Verdict: FIXED on the map**, with a docs follow-up.

**Ready-to-post comment**

> Numbers are on the current map from z12 and tie to their streets at z14
> (`19, 52`; `120X, FF, LD1, LX2, RX`; `38, 43`; the 15TH & 17TH ST X/Y/Z
> list). The z10 opening intentionally has rail letters/FF only. The old
> “no numbers” fault is gone; fixed by the sheets' number placement
> (`3da7ef3`, `1e6a989`). One follow-up before closing: `DESIGN.md` “Numbers”
> still says the map carries no bus numbers; I'll correct that paragraph.
> Evidence: `qa/161-recheck-a/g7-downtown-z1*.png` and `a-opening-*.png`.

---

## #34 — Dark mode: hourly buses look like arterial roads

**Current evidence**

- 120 at z13, both themes: `c34-z13-39.9146_-105.020-*.png`
  (crops in `crops/c34-z13-39.9146_-105.020-*-crop.png`)
- 120 at z14, both themes: `c34-z14-39.9146_-105.020-*.png`
- Central Denver z14, both themes: `c34-z14-39.7400_-104.9700-*.png`
- Before: `before/c34-z13-39.9146_-105.020-*.png`,
  `before/c34-z14-39.9146_-105.020-*.png`,
  `before/c34-z14-39.7400_-104.9700-*.png`

**Observed**

- The attempted fix (`caf8a86`, 2026-11-15) is in: the quiet tier is the blue
  slate `#505d7a` in dark, `#8d9fc1` in light, about 2 px wide at z13 and 2.2
  at z14. It is no longer the old grey `#667493` at 1 px.
- It still reads as a faint road-like stroke at z13. The measured contrast is
  **2.81:1** against the dark ground and **2.65:1** against the dark road;
  **2.41:1** and **2.14:1** in light. That is below the Quality floor's 3:1
  for an essential line, and the line's identity still comes from the “120”
  text more than from the stroke.
- The quiet-tier ink is unchanged since `caf8a86` and the prior 2026-12-10
  recheck; the sheet styling that changed since then did not touch it, so the
  earlier “still reads as an arterial” finding stands. This is a sheets fault,
  so per #161 it becomes a new issue against the new drawing. The “new
  colour's contrast” the issue asks for is the measurement above; the contrast
  figures in `DESIGN.md` “Dark mode” are still the Classic ones.

**Rider consequence / urgency:** at z13 a rider scanning for the hourly 120
sees a thin slate line that does not stand out as a bus; the number label does
the work. Medium urgency: the quietest tier is the least frequent and is
labelled, but the issue's bar (“point to the bus line and the road without
hesitating”) is not met. Not a launch blocker under the 2026-12-05 owner
decision, but it should be fixed in the sheets palette/width.

**Check that catches it:** a palette assertion that the quiet bus ink meets
3:1 against both the ground and the road in each theme (or an explicit,
documented exception for the quietest tier), plus the named z13 capture in
both themes. The current detector set does not assert this.

**Verdict: STILL PRESENT.**

**Ready-to-post comment**

> Rechecked at `#13/39.9146/-105.020` and `#14`, both themes, on `527bbfac`
> (data built 2026-12-12), 390×844. The attempt in `caf8a86` is in, but the
> hourly 120 is still a thin slate stroke: `#505d7a` is 2.81:1 against the
> dark ground and 2.65:1 against the dark road (light: 2.41:1 / 2.14:1),
> below the 3:1 floor. The quiet-tier ink is unchanged since the 2026-12-10
> recheck, so the earlier “reads as an arterial” finding stands. This is a sheets
> fault: open a new issue against the current drawing to raise the quiet
> tier's contrast/width (or document a labelled-only exception), and update
> the stale Classic contrast figures in `DESIGN.md` “Dark mode”. Evidence:
> `qa/161-recheck-a/c34-z1*-*.png` and the crops; before in
> `qa/161-recheck-a/before/`. Keep #34 open until that new issue is filed.

---

## #100 — Route 483's line curls and stops short of Lincoln Station

**Current evidence**

- Lincoln at z16 and z17 (actual 16.6), both themes:
  `d100-483-z16-39.5448_-104.8698-*.png`,
  `d100-483-z17-39.5448_-104.8698-*.png`
  (crops in `crops/d100-483-z17-39.5448_-104.8698-*-crop.png`)
- Before: `before/d100-483-z17-39.5448_-104.8698-*.png`

**Observed**

- The tight curl south of Lincoln is gone; the line now runs up the station
  approach and bends northeast at its end.
- It still ends west of the Lincoln Station capsule and west of the Gate B
  stop. The route data's end is `-104.86988,39.54486`; Gate B is
  `-104.86965,39.54494` — about **21 m** (roughly 17 CSS px at z16.6), and the
  white capsule is further east. The gap is plainly visible in both themes,
  exactly the “stops short” half of the issue that the prior recheck found.
- No commit in the current tree closes this end: the short-end rules allow a
  terminus at a station, and the 2026-12-12 build still leaves the 21 m gap.
  The end is a short end, not a stop at the platform-side stop.
- The current `qa/drawn/routes.mjs` detector treats a short end at a station
  or facility as a valid terminus, so it does not catch this; the named
  capture is the control.

**Rider consequence / urgency:** the 483's line visibly stops about 20 m short
of the stop beside the Lincoln platform, so the bus-to-rail transfer looks
disconnected at the station. Medium-high urgency: it is a terminal transfer
to the E/R/T lines, and the route is hourly; the gap is the issue's central
fault.

**Check that catches it:** a build assertion that each bus route's drawn end
at its final stop is within a few metres of that stop (not 20 m), or the
named z17 capture in both themes. If the line is meant to end at the station
approach rather than the stop, say so explicitly and close with that reason;
the current pictures do not show that.

**Verdict: STILL PRESENT.**

**Ready-to-post comment**

> Rechecked at `#17/39.5448/-104.8698` (actual 16.6), both themes, on
> `527bbfac` (data built 2026-12-12), 390×844. The tight curl is gone, but the
> 483 still ends about 21 m west of the Gate B stop and short of the Lincoln
> capsule; the gap is plainly visible. No commit closes it. This is a sheets
> fault: open a new issue against the current drawing to snap the end to the
> stop (or state that the end is intentionally at the approach). Evidence:
> `qa/161-recheck-a/d100-483-z1*-*.png` and the crops; before in
> `qa/161-recheck-a/before/`. Keep #100 open until that new issue is filed.

---

## #161 — what this recheck means for the milestone

- `/zoom/` is **NOT APPLICABLE** as a separate map: it serves the same
  `index.html` and the trial is retired. Do not recheck it as a second
  drawing.
- #6 and #7 are fixed on the current map. #7 needs the stale `DESIGN.md`
  “Numbers” paragraph corrected before it closes.
- #34 and #100 survive. Per #161's rule, each becomes a new issue against the
  sheets drawing; they do not close here.
- The 2026-12-05 owner decision still governs launch scope; this report does
  not change the milestone's Done-when or tag anything.

## Evidence index

- `manifest.json` — 54 shots, requested and actual centre/zoom, theme,
  viewport, served commit, data build, page errors (none).
- `*.png` — current captures (54).
- `before/*.png` — 18 PNGs copied from `23c0910` / `qa/classic-recheck`.
- `crops/*.png` — enlarged #34, #100 and 17+GS details (8).
- `capture.mjs` — the capture that made the current PNGs and manifest.
- `qa/161-recheck-a/` is the only change; no `public/` or map code changed.

## Limits

- Visual inspection only; no automated acceptance criteria were changed.
- The #7 check is downtown/opening, not every route at every zoom.
- The Civic Center hall is checked as the drawn building polygon and stops,
  not overlaid on satellite imagery.
- The 17+GS shared-street frequency is not re-derived; #131 owns it. The check
  here is only that no dashed strand rides the solid band's edge.
- The prior 402 × 874 frames were not retaken at that width; current shots
  use the requested 390 × 844 phone viewport. The size difference does not
  change the #34 or #100 readings.
