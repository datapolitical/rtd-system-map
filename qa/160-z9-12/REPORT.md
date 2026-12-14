# Issue #160 — agent visual review, zoom 9–12 band

**Commit reviewed:** `527bbfa` (current `main` at job start; branch `jobs/696`).
**Page:** `/`, real RTD data as built on disk (no rebuild). **Viewport:** 390×844,
touch, Chromium headed on the real GPU (Apple Paravirtual). **Themes:** light + dark.
**Method:** `capture.mjs` (hubs at 9.9/10.1/11/11.9/12.1, whole-network at 9/10,
downtown at 10.5/11.5, Union mid zooms), `capture2.mjs` (stepwise 9.75→12.25
frames across the 10/11/12 handovers at Union, Boulder, Civic Center + dark
Union at 9.9–10.1, plus real-tap selection attempts), `capture3.mjs` (hash
selections verified to register the pick before screenshotting), `taphall.mjs`
(real taps on the two bus halls at 12.1/12.6/13.1). Every PNG below was read by
me. Drawings in this band: sheet 1 (zoom 10), sheet 1.5 (11), sheet 2 (12).

## What was checked

- **Handovers:** stepwise zoom 9.75→12.25 at Union Station and Downtown Boulder
  (`seq-*`): no blank or doubled frame; rail, bus streets, letters and names
  persist across 10, 11 and 12. Dark Union at 9.9/10.0/10.1 likewise clean.
- **Crowded hubs:** Union Station (7 rail lines) at 9.9–12.1 both themes;
  Civic Center (downtown bus hall) at 9.9–12.1 + stepwise 11.5→12.75;
  Downtown Boulder at 9.9–12.1 + stepwise; Aurora Metro (R Line + buses) at
  9.9–12.1.
- **Terminals:** the three RTD bus halls (`terminals.geojson`) at 12.1 centred:
  Union (named by its rail station), Civic Center and Downtown Boulder.
- **Selected rail / bus:** A Line selected at 10.5 and 11.5, bus 0 (Broadway)
  selected at 10.5 and 11.5, light + dark (`hashsel-*`). Both highlight end to
  end with the card on screen; nothing dominates the view.
- **Selection by real tap:** first tap attempts targeted points projected from
  `routes.geojson` centre-lines; the A Line points fell off-screen (slot-0
  geometry ends before Union) and the bus-0 points landed on crossings, so
  those runs are *not* evidence of a selection defect — the hash-selection runs
  (verified `sheetsPick`) are the selection evidence. `README` in the job
  transcript records this honestly rather than claiming a tap result.

## Defects

### D1 — Bus-only halls drawn but unnamed, zoom 12–14 (P2)

At 12.1–13.1 the Wade Blank Civic Center and Downtown Boulder halls are drawn
(#568) but carry no name, and tapping a hall opens a street panel, not the
station (`taphall-*`). Names start at zoom 14 (`hallNameFrom: 14`), a delay
#568 recorded deliberately. Full issue text in `ISSUES.md` §1. No check catches
it (the #568 unit test pins the shape, not the name).

### D2 — "Denver Airport" end name floats past the A Line at zoom 9 (P3)

In `whole-z9-light.png` the end-station name sits beyond the drawn end of the
line with an off-screen arrow; at 9.75 it clips to "Denv…". The facts are
right, but the label's belonging is ambiguous (Principle 4). Issue text in
`ISSUES.md` §2. No check covers end-name placement at low zoom.

## Cleared (no defect)

- Both sides of every handover in 9–12, both themes sampled: no flicker,
  blank band, doubled drawing or torn letters.
- Union hub letter row stays with the station; Aurora Metro `R` bullets stay
  on the line; bus numbers appear from zoom 12 only, beside their streets.
- Selected A Line and selected Broadway: whole-route highlight, readable dark
  and light, card never hides the route.
- Dark theme: names, numbers and lines legible at every zoom sampled.

## Pictures

All in this folder (`qa/160-z9-12/`): hub matrix `union-*`, `civic-*`,
`boulder-*`, `aurora-*` (light+dark); `whole-z9/z10-*`, `downtown-z10.5/11.5-*`;
stepwise `seq-*`; selections `hashsel-*`; hall taps `taphall-*`; terminal
centres `term-*-z12.1x-*`. Scripts: `capture.mjs`, `capture2.mjs`,
`capture3.mjs`, `taphall.mjs`.

**No code change.** D1 needs Chris's call on the recorded zoom-14 delay;
D2 is a label-placement judgement. Bigger items are written up in `ISSUES.md`
for the orchestrator to file.
