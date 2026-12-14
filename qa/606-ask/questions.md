# #606 — label the 20 held-out rubric views

Prepared for Chris. Nothing here is labelled: every cell is blank for you to fill.

The 20 pictures in this folder are the **held-out** half of the frozen 40-view
set in `qa/606-rubric/set.json` (`split.heldOut`), captured from the real built
data at 390 × 844 CSS px in the view's own theme, zoom and place. The pictures
are numbered here for convenience; each line also gives the report's view id.
The held-out half must not be used to tune a prompt, a threshold or a model.

Two things are needed from you:

1. A label for **every one of the ten rubric rows on every view** — `0`, `1`,
   `2`, `3` or `"cannot tell"`. Blank means unmeasured, never a `2`.
2. Confirmation of the acceptance floors below, or a different bar.

The same empty sheet is in `labels.template.json`, keyed by the report's view
id, for `node qa/screen/look/rubric.mjs score --labels …` once filled.

## The floors to confirm

`qa/594-judgment/PLAN.md` section 4 proposes these acceptance floors. They are
adopted in `qa/screen/look/rubric.mjs` but are **not a result**; no row is
trusted until it clears every one of them on every run, on the held-out views
only.

> **Acceptance floors (proposed project choices, mirroring the drift floors
> in `qa/screen/config.mjs:92`).** A pin's model-judge step is *accepted* only
> if held-out: κ ≥ 0.6 (substantial agreement), recall ≥ 17/20-equivalent
> (≥ 0.85 of gold faults), false-alarm ≤ 3/20-equivalent, cannot-tell ≤ 25%.

In plain words, a rubric row may be scored by the judge only if all of these
hold on the held-out views:

- **Agreement, κ ≥ 0.6** — the judge and your labels agree substantially,
  beyond what chance would produce (not just on the easy views).
- **Recall ≥ 0.85** — it catches at least 17 of every 20 views you call a fault
  (a score below 2) on that row.
- **False alarm ≤ 0.15** — it calls a fault on no more than 3 of every 20 views
  you call good (2 or 3) on that row.
- **Cannot tell ≤ 0.25** — it says "cannot tell" (or gives no answer) on no more
  than 5 of every 20 held-out views; "cannot tell" is never counted as right.
- **At least 3 runs and at least 20 held-out views** — one reading is not
  enough, and the held-out half is the minimum sample size.
- **Below any floor, the row stays unmeasured** and human-sampled. Floors are
  not loosened to make a run pass.

Please confirm these five floors, or say what different bar you want.

## How to score each row

Each cell is one of:

- **0** — broken or wrong.
- **1** — works, but looks careless or accidental.
- **2** — good; nothing a rider would notice as wrong.
- **3** — poster quality; it would hold up printed beside the best hand-drawn
  transit maps.
- **"cannot tell"** — this picture does not let you judge that row.

The rubric's own line is **no row below 2**; a row below 2 is the "fault" the
judge is scored against. Judge the whole view, not a crop. A checking program
already measures overlaps, cut-off text and distances, so do not report those
here.

## The ten rows, in plain words

| Row id | Row | What it asks, plainly |
|---|---|---|
| `useful` | Useful | Can a rider answer the question this view is for from the view alone, without a tap? |
| `hierarchy` | Hierarchy | Squint: rail first, then frequent buses, then stations, then the rest. Does anything outrank what should be stronger? |
| `association` | Association | Is every label and mark tied at a glance to one thing? Is anything ambiguous? |
| `calm` | Calm | Room to breathe: nothing crowded, nothing repeated nearby, no wall of lines or words, no crowded area next to an empty one. |
| `across-zooms` | Across zooms | Are changes between zooms calm rather than a jump; does the same thing look the same everywhere and as the Key draws it? |
| `phone` | Phone | Is anything a rider needs hidden under the cards or buttons? Does it work in one hand? |
| `drawn-on-purpose` | Drawn on purpose | Even packs, concentric corners, clean branches, flush ends, straight calm line paths: no stubs, knots, jogs, beads or wobble. |
| `coherence` | Coherence | Do the overall shape and organization of the network read clearly? |
| `topographicity` | Topographicity | Is the map faithful enough to geography to orient by? |
| `gorgeous` | Gorgeous | Is it appealing to look at? Would Chris screenshot it to show someone? Beside the Denver poster, does it hold its own? |

## The 20 held-out views

Each line is one view. Fill every row after it with `0`, `1`, `2`, `3` or
`"cannot tell"`. "Picture" is the `view-NN.png` in this folder; the report's
own id follows it. The plain question for each row is the ten-row table above;
the options are the same for every row. A blank stays unmeasured.

1. **view-01** — `view-01.png` (`v01-dark-hub`; dark, hub, zoom 8.75). Useful ___, Hierarchy ___, Association ___, Calm ___, Across zooms ___, Phone ___, Drawn on purpose ___, Coherence ___, Topographicity ___, Gorgeous ___.
2. **view-02** — `view-02.png` (`v03-dark-hub`; dark, hub, zoom 10). Useful ___, Hierarchy ___, Association ___, Calm ___, Across zooms ___, Phone ___, Drawn on purpose ___, Coherence ___, Topographicity ___, Gorgeous ___.
3. **view-03** — `view-03.png` (`v04-light-hub`; light, hub, zoom 10). Useful ___, Hierarchy ___, Association ___, Calm ___, Across zooms ___, Phone ___, Drawn on purpose ___, Coherence ___, Topographicity ___, Gorgeous ___.
4. **view-04** — `view-04.png` (`v05-dark-hub`; dark, hub, zoom 12). Useful ___, Hierarchy ___, Association ___, Calm ___, Across zooms ___, Phone ___, Drawn on purpose ___, Coherence ___, Topographicity ___, Gorgeous ___.
5. **view-05** — `view-05.png` (`v10-light-hub`; light, hub, zoom 16). Useful ___, Hierarchy ___, Association ___, Calm ___, Across zooms ___, Phone ___, Drawn on purpose ___, Coherence ___, Topographicity ___, Gorgeous ___.
6. **view-06** — `view-06.png` (`v11-dark-shared`; dark, busiest non-hub shared track, zoom 14). Useful ___, Hierarchy ___, Association ___, Calm ___, Across zooms ___, Phone ___, Drawn on purpose ___, Coherence ___, Topographicity ___, Gorgeous ___.
7. **view-07** — `view-07.png` (`v14-light-terminal`; light, line end, zoom 14). Useful ___, Hierarchy ___, Association ___, Calm ___, Across zooms ___, Phone ___, Drawn on purpose ___, Coherence ___, Topographicity ___, Gorgeous ___.
8. **view-08** — `view-08.png` (`v15-dark-sample`; dark, seeded served station, zoom 14). Useful ___, Hierarchy ___, Association ___, Calm ___, Across zooms ___, Phone ___, Drawn on purpose ___, Coherence ___, Topographicity ___, Gorgeous ___.
9. **view-09** — `view-09.png` (`v16-light-sample`; light, seeded served station, zoom 14). Useful ___, Hierarchy ___, Association ___, Calm ___, Across zooms ___, Phone ___, Drawn on purpose ___, Coherence ___, Topographicity ___, Gorgeous ___.
10. **view-10** — `view-10.png` (`v19-dark-sample`; dark, seeded served station, zoom 14). Useful ___, Hierarchy ___, Association ___, Calm ___, Across zooms ___, Phone ___, Drawn on purpose ___, Coherence ___, Topographicity ___, Gorgeous ___.
11. **view-11** — `view-11.png` (`v20-light-sample`; light, seeded served station, zoom 14). Useful ___, Hierarchy ___, Association ___, Calm ___, Across zooms ___, Phone ___, Drawn on purpose ___, Coherence ___, Topographicity ___, Gorgeous ___.
12. **view-12** — `view-12.png` (`v21-dark-sample`; dark, seeded served station, zoom 14). Useful ___, Hierarchy ___, Association ___, Calm ___, Across zooms ___, Phone ___, Drawn on purpose ___, Coherence ___, Topographicity ___, Gorgeous ___.
13. **view-13** — `view-13.png` (`v22-light-sample`; light, seeded served station, zoom 14). Useful ___, Hierarchy ___, Association ___, Calm ___, Across zooms ___, Phone ___, Drawn on purpose ___, Coherence ___, Topographicity ___, Gorgeous ___.
14. **view-14** — `view-14.png` (`v23-dark-sample`; dark, seeded served station, zoom 14). Useful ___, Hierarchy ___, Association ___, Calm ___, Across zooms ___, Phone ___, Drawn on purpose ___, Coherence ___, Topographicity ___, Gorgeous ___.
15. **view-15** — `view-15.png` (`v24-light-sample`; light, seeded served station, zoom 14). Useful ___, Hierarchy ___, Association ___, Calm ___, Across zooms ___, Phone ___, Drawn on purpose ___, Coherence ___, Topographicity ___, Gorgeous ___.
16. **view-16** — `view-16.png` (`v31-dark-sample`; dark, seeded served station, zoom 14). Useful ___, Hierarchy ___, Association ___, Calm ___, Across zooms ___, Phone ___, Drawn on purpose ___, Coherence ___, Topographicity ___, Gorgeous ___.
17. **view-17** — `view-17.png` (`v33-dark-sample`; dark, seeded served station, zoom 14). Useful ___, Hierarchy ___, Association ___, Calm ___, Across zooms ___, Phone ___, Drawn on purpose ___, Coherence ___, Topographicity ___, Gorgeous ___.
18. **view-18** — `view-18.png` (`v37-dark-sample`; dark, seeded served station, zoom 14). Useful ___, Hierarchy ___, Association ___, Calm ___, Across zooms ___, Phone ___, Drawn on purpose ___, Coherence ___, Topographicity ___, Gorgeous ___.
19. **view-19** — `view-19.png` (`v38-light-sample`; light, seeded served station, zoom 14). Useful ___, Hierarchy ___, Association ___, Calm ___, Across zooms ___, Phone ___, Drawn on purpose ___, Coherence ___, Topographicity ___, Gorgeous ___.
20. **view-20** — `view-20.png` (`v40-light-sample`; light, seeded served station, zoom 14). Useful ___, Hierarchy ___, Association ___, Calm ___, Across zooms ___, Phone ___, Drawn on purpose ___, Coherence ___, Topographicity ___, Gorgeous ___.

## After your labels are in

`node qa/screen/look/rubric.mjs score --labels qa/606-ask/labels.json` scores
the held-out views only and writes `calibration.json` and
`rubric-status.json`. A row appears as trusted only when it clears every floor
on every run; otherwise it stays unmeasured.
