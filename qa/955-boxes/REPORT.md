# #955 — boxy bus jogs, hooks and U-loops (z14–z16)

Design-review scorecard of 2026-12-19 (`qa/scorecard-1219/`, views 9–32),
build `a732fdbe` live. Judged on this branch (`a35ef1e8` + this change) from
RTD's built data.

**Problem:** a rider reading a bus loop or hook at z14–z16 could read the
wrong block: the FreeRide loop at Union Station was drawn up to 30.8 px
(28 m) off the street its bus runs on. Principle 1 (nothing a rider acts on
is wrong), then Principle 6 (looks designed). **Priority:** accuracy first;
the rest of the list is drawing polish.

## Each listed place, judged against the street it runs on

"Off-guide" is the worst distance from a sampled drawn point to the guide of
the routes that street carries (RTD's `routes.geojson`, the best truth for
where the bus goes), in drawing pixels at that zoom: 3.67 m/px at z14,
0.92 m/px at z16. A place on its guide is on its street.

| Scorecard views | Place (zoom) | Off-guide, worst | Judgment |
|---|---|---:|---|
| v09/v10 | Union Station / FreeRide (16) | 30.8 → 6.9 px | **Artifact, fixed.** The loop is real (the guide goes round a block), but a loose-end bridge cut it across the block; see below. |
| v11/v12 | I-25/Broadway (14) | 3.2 px | Real. The square is blocks bounded by streets the buses run on. |
| v13/v14 | Eastlake / 124th (14) | 3.0 px | Real. The hook is the street's own shape, which the 120 runs. |
| v19/v20 | Nine Mile (14) | 7.6 px | Real. The hook is the terminal loop; the dashes are the AT airport line's marked dash, not a break. The 7.6 px is the AT line, unchanged by this fix. |
| v21/v22 | University of Denver (14) | 7.6 → 3.0 px | Real step (route 11 follows its guide's step). The bridge fix also closed a 7.6 px cut here. |
| v25/v26 | Belleview (14) | 10.1 px | Real. The rectangle is a block bounded by bus streets; the 10.1 px is the AT airport line, unchanged. |
| v29/v30 | Federal Center (14) | 3.5 px | Real. The rectangle is the street grid the buses run on. |
| v31/v32 | Perry / 10th Ave (14) | 3.1 px | Real. The narrow U is the route 9 turnaround loop, closed at the top under 10th Ave. |

Left unfixed and recorded here: the AT airport line runs 7.6 px (Nine Mile)
and 10.1 px (Belleview) off its guide. It is drawn as a paired/dashed line
beside the express spine, and this change does not move it.

## The fix

`busStreets` (`scripts/lib/sheets.mjs`) bridges a short break between two
loose ends that share a route, and can lead a loose end to a nearby street of
its routes. Neither checked RTD's guide, so at Union Station one side of the
FreeRide loop was bridged straight across to the other and drawn 30.8 px
(28 m) off where the bus runs, its casing doubled on the other side. Both now
draw only where the guide of a shared route runs along the join, within
2.5 px (the same distance the drawing already uses to say a line is off its
guide). Routes without a guide are not judged, so made-up networks and the
tests that pin the older strip behavior keep it. Rule: DESIGN.md, "A short
break … is bridged"; decision:
`docs/decisions/2026-12-20-955-bus-bridge-on-guide.md`.

Red/green test: `test/sheets.test.mjs`, "a loose end is bridged only where its
route guide runs between". Without the fix the guided case fails (the loop is
bridged across); with it, it passes, and the unguided case still bridges.

## Captures

`capture.mjs` takes 390x844 Chromium, light and dark, at the scorecard's own
cameras, and asserts transit drew in every view (counts in
`after/manifest.json`).

- `after/` (this branch): the eight cameras in both themes, 16 PNGs.
- `before/`: the scorecard's own views of the same cameras
  (`qa/scorecard-1219/views/v09`–`v32`), copied and renamed to match
  (`before/README.md`). They are the live map of 2026-12-19, not this
  branch's parent, so they also show other fixes made since.
- `geometry-before.png` / `geometry-after.png`: the Union Station FreeRide
  loop as drawn, bus geometry only, before and after (each colour is one
  drawn street).

The scorecard captures read loose tiles (`?tiles=loose`); the z13-16 pass
below read the packed archives through `npm run dev`, which served them with
byte ranges.

### z13-16 pass (2026-12-20)

`capture-zooms.mjs` takes the eight places at z13, z14, z15 and z16 and the
six #1003 bus-direction cameras, both themes, 76 views a pass, from the same
seeded live build in a before job (main) and an after job (the fix). Every
view asserted transit drew (minimum 8 features, no page errors).
`diff-zooms.mjs` compared the pairs: every view is pixel-identical except
Union Station (all zooms, the fix), I-25/Broadway and Federal Center (a
street name or a station chip moves; no bus line changes), and the two #1003
downtown 1.5 views (a one-pixel rail edge; no bus line lost). The downtown
drawing 1 view is unchanged. Numbers and the reading: `zooms/REPORT.md`,
`zooms/diff.json`, pairs in `zooms/pairs/`.

## Checks

- `node --test test/sheets.test.mjs`: 150 pass, 0 fail.
- `npm run check:recall`: nothing worse than baseline (`EXIT 0`; job 2359).
- `npm run build:sheets`: `EXIT 0` (job 2359).
- `npm test` (job 2359): 2178 pass, 1 fail. The failure is the pre-existing,
  data-dependent `report includes the two known street name losses`
  (`qa/860-baseline-metrics`): the report is regenerated from the current
  build in the test before it, and the Table Mesa Dr loss is gone. It fails on
  main too and is unrelated to this change (also recorded on #1023).
- The earlier run on the Mac result branch had 2102 pass, 3 fail before its
  baseline report was regenerated; the two contrast failures it saw (the
  basemap-label and BUS CONCOURSE tests, #948) now pass on this merged tree.
- Bus regression files (`bus-truth-310`, `chambers-strip`,
  `chambers-widest-strip`, `monaco-strip`, `route11-monaco-strip`,
  `route483-strip`, `knot-bounds`): 23 pass, 0 fail.

## Limits

- In the scorecard set, the before views are the scorecard's live build
  (`a732fdbe`), not this branch's parent, so they also show other fixes made
  since (the Union Station walk dots and kept letters, #953). The z13-16
  pass's before is main's exact tree, from the same seeded data build.
- Off-guide is measured against RTD's guide, itself a simplified shape; a
  drawn line within ~2.5 px is treated as on it.
- Phone-size Chromium at 1x software rendering, not a physical phone.
- The AT airport line's 7.6–10.1 px guide offset remains, recorded above.
