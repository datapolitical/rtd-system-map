# #606 held-out label ask — capture report

This folder prepares Chris's labelling of the 20 held-out rubric views from
`qa/606-rubric/REPORT.md` and the floor confirmation from
`qa/594-judgment/PLAN.md` section 4. **No label was filled here.** The empty
sheet for Chris is in `questions.md` (one line per view) and
`labels.template.json` (the same cells, keyed by the report's view id).

## What was captured

- Source: `qa/606-rubric/set.json`, `split.heldOut` (20 views), frozen before
  any model call. Nothing about RTD is written in `capture.mjs`; each theme,
  zoom, place and drawing comes from the frozen set.
- Method: `node qa/606-ask/capture.mjs` against `npm run dev` on
  `PORT=8788`, Chromium software rendering, 390 × 844 CSS px,
  `deviceScaleFactor: 1`, the view's own `colorScheme`, real built data. Captures
  ran in batches of five; the settled camera matched the report's camera and
  none timed out (`views.json`).
- Build: branch `jobs/846`, base commit `a324607`; `public/{data,tiles,…}` was
  the provided live build copy, and no data was rebuilt.
- Files: `view-01.png` … `view-20.png`, `views.json` (view number → report id,
  theme, kind, camera, drawing), `capture.mjs` (reproducible).

## What each picture shows (read at full size)

Every picture is the rider's whole phone screen, not a crop. Each was read and
checked against the question its frozen view defines.

| File | Report id | View | What the picture shows |
|---|---|---|---|
| `view-01.png` | `v01-dark-hub` | dark, hub, z8.75 | Whole Denver region on dark: Union Station hub, airport and branch ends, all labels legible. |
| `view-02.png` | `v03-dark-hub` | dark, hub, z10 | Denver core around Union Station, rail letters and bus circles at the hub. |
| `view-03.png` | `v04-light-hub` | light, hub, z10 | Same core in light; rail first, then bus marks and station names. |
| `view-04.png` | `v05-dark-hub` | dark, hub, z12 | Downtown near Union Station, Auraria West, 10th/Osage; rail branches and station names. |
| `view-05.png` | `v10-light-hub` | light, hub, z16 | Close downtown: Union Station, bus concourse, FreeRide and street grid in light. |
| `view-06.png` | `v11-dark-shared` | dark, shared, z14 | Shared-track corridor by Alameda and 52nd Ave, several lines packed together. |
| `view-07.png` | `v14-light-terminal` | light, terminal, z14 | Eastlake / 124th Ave line end in light; the N line stops at the terminal. |
| `view-08.png` | `v15-dark-sample` | dark, sample, z14 | Ball Arena / Elitch Gardens, Empower Field, Auraria West in dark. |
| `view-09.png` | `v16-light-sample` | light, sample, z14 | The same sample view in light with the station marks and names. |
| `view-10.png` | `v19-dark-sample` | dark, sample, z14 | Nine Mile station and its R badge in dark, with the line bending through. |
| `view-11.png` | `v20-light-sample` | light, sample, z14 | The same Nine Mile view in light. |
| `view-12.png` | `v21-dark-sample` | dark, sample, z14 | University of Denver station on the E/H corridor in dark. |
| `view-13.png` | `v22-light-sample` | light, sample, z14 | The same University of Denver view in light. |
| `view-14.png` | `v23-dark-sample` | dark, sample, z14 | Olde Town Arvada and its G badge in dark, with the street grid. |
| `view-15.png` | `v24-light-sample` | light, sample, z14 | The same Olde Town Arvada view in light. |
| `view-16.png` | `v31-dark-sample` | dark, sample, z14 | Perry and Knox on the W line in dark. |
| `view-17.png` | `v33-dark-sample` | dark, sample, z14 | Garrison on the W line in dark. |
| `view-18.png` | `v37-dark-sample` | dark, sample, z14 | Lincoln and Sky Ridge on the R/E/H corridor in dark. |
| `view-19.png` | `v38-light-sample` | light, sample, z14 | The same Lincoln / Sky Ridge view in light. |
| `view-20.png` | `v40-light-sample` | light, sample, z14 | 61st / Pena on the A line in light, near the line end. |

All twenty are non-blank map views, at the frozen theme and camera; the view
number only orders this ask (`view-01` is report `v01-dark-hub`, not report
`v02`, etc.).

## What is left for Chris

`questions.md` lists the ten rows in plain words, the answer options, all 20
view lines with a blank per row, and the floor section to confirm (κ ≥ 0.6,
recall ≥ 0.85, false alarm ≤ 0.15, cannot tell ≤ 0.25, ≥ 3 runs and ≥ 20
held-out views). No label is filled and no row is called trusted.
