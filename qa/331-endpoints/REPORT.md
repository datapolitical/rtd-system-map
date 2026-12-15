# #331 endpoint bands (z8.15 / z16.6): separate evaluation

PR726 (#331 all-lettering sides) noted the endpoint bands were "served by the
same eight drawings and were not separately evaluated". This note evaluates
them separately. No code fix was needed; the evidence is below.

## How the endpoints map to drawings

The lettering plan's eight drawings are at zooms 8.75, 10, 11, 12, 13, 14, 15,
16 (`endpoint-diagnostics.json`). The renderer's allowed range is z8.15–16.6,
so:

- **z8.15** (bottom endpoint) is served by the first drawing (z8.75) scaled
  down — extrapolation below the drawing.
- **z16.6** (top endpoint) is served by the last drawing (z16) scaled up —
  extrapolation above the drawing.

(PR726's wording "same eight drawings" holds; neither endpoint has its own
drawing, which is exactly why they needed separate evaluation.)

## Plan diagnostics at the endpoints

`npm run check:plan` passes on this build: "The plan is whole and consistent:
unique ids, ink on every stop, no overlaps, every zoom change explained, and
every side change has its own reason" (12,740 labels, 24,911 placements;
`check-plan.txt`).

Endpoint-scoped transitions (`endpoint-diagnostics.json`):

| Transition | Before → after | Moved | Handovers | Gave way |
| --- | --- | --- | --- | --- |
| 8.75 → 10 (first, serves z8.15 band) | 16 → 67 | 0 | 0 | 0 |
| 15 → 16 (last, serves z16.6 band) | 6,363 → 12,673 | 136 | 25 | 2 |

- Whole plan: **0 overlapping pairs, 0 unexplained side changes, 0 structural
  faults.**
- The 2 gave-way losses at 15→16 are the already-recorded ones, each with its
  reason in the plan: "Colfax Ave" and "Table Mesa Dr" street names, lost
  because every nearby stretch is taken by a route list, tile edge or stop
  ring and no blocking list has another legible spot. These are losses *into*
  the z16 drawing, so they are equally absent at z16.6; they are not new
  endpoint behaviour.
- Nothing is lost, moved, handed over or side-changed between the first
  drawing and its neighbour (0/0/0), so the z8.15 extrapolation starts from
  the plan's most stable transition.

## Pictures (read myself)

Chromium, 390×844, device scale factor 2, light and dark, served locally from
this build (`capture.mjs`, `manifest.json`; actual zooms verified in the
manifest: 8.15 / 16 / 16.6, 0 page errors). macOS GitHub runner — the two
earlier Linux-runner attempts (jobs 1262/1263) returned blank canvases despite
tile requests returning 200, a runner GL limitation, and are not used here.

Read myself: `network-z8.15-light`, `downtown-z8.15-light` (the downtown
centre at z8.15 shows the whole network, same as the network-wide shot),
`union-z16.6-light`, `union-z16-light`, `civic-z16.6-light`,
`civic-z16.6-dark`.

- **z8.15**: station names sit beside their termini/bars (Eastlake/124th Ave,
  Wheat Ridge/Ward Road, Jefferson CO Govt-Golden, Littleton/Mineral,
  Lincoln, Union Stn, airport pointer), line letters on their lines, nothing
  crossing streets or floating. Labels shrink with the drawing's scale but
  stay associated and legible as overview lettering.
- **z16.6 at Union Station**: "Union Station" with its A/B/G/N chips at the
  terminal, the repeat N on the trunk, "15, 19" on Wewatta St and the
  FreeRide list all clear of their lines. Side-by-side with z16 it is the
  same drawing scaled: no new collisions appear in the extrapolation band.
- **z16.6 at Civic Center**: route lists and street names ("Broadway",
  "1, 16, RX", the Broadway corridor list) read clearly in both themes.

One pre-existing, **non-endpoint** blemish seen at Civic Center: a short
route-list copy approaching the hall stop from the north-east is partly
covered by the terminal footprint polygon (a ground-layer shape), in both
themes. It is identical at the z16 drawing zoom, so it is not created by the
16→16.6 extrapolation; sheet-vs-ground layering is the open common-plan /
#235 scope of #331, not this endpoint evaluation. Flagged here, not fixed
here.

## Verdict against Principles 4/5/6

- **Principle 4 — "Every label clearly belongs to one thing."** At both
  endpoints every label in the views read still ties to its line, station or
  street at a glance; none is orphaned by the extrapolation. The one clipped
  copy at Civic Center fails this at the drawing zoom too (see above) and was
  not introduced by the endpoint bands.
- **Principle 5 — "The map is calm, not crowded."** The z8.15 overview is
  sparse (16 placements on the first drawing); z16.6 adds no labels beyond
  the z16 drawing's, so density at the top endpoint is the already-accepted
  z16 density, in both themes.
- **Principle 6 — "The map looks designed by a person."** Same-side placement
  and wording carry through both endpoint bands (0 unexplained side changes
  plan-wide; first transition 0 moves/handovers), so zooming into 8.15 or out
  to 16.6 does not reshuffle lettering.

**Endpoints OK.** No smallest-defect fix arises from the endpoint bands; no
code changed. Still open in #331 (unchanged): the common all-lettering plan
beyond sides, ground names (#235), renderer consumption (#158),
Safari/physical-device evidence.
