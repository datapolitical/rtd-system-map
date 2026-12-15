# 2026-12-15: five headline NEW shape-direction faults adjudicated on live evidence (fresh nightly job 1492)

Groups 9e4139634c94 (near 39.87303,-104.97971, 39%), 6e29025e2c18
(near 39.98614,-105.23728, 32%), e7a3b594f083 (near 39.63266,-104.90612,
29%), 766f65129e0b (near 39.84475,-104.97971, 26%) and dab3b78dbddd
(near 40.01555,-105.31971, 30%) are the five headline NEW
shape-direction groups from fresh nightly job 1492 (evidence pack
`nightly-fresh1492/new.md`), at most five a night. 27 further truly-new
groups sit beyond the cap (shape-direction x6 total, label-under-control
x10 with crops in the pack, colour-ground x9, shape-off x2) and are not
touched here.

Shape-direction has no crop picture kind ("Picture: none (no picture
for this kind)"), so live evidence was captured at each finding's exact
worst-place view: mac-job 1499 (command job on GitHub/Linux, base
`ao/shape-faults-adjudicatio/headline5-1492` 3f9a594ec) captured the
live site in dark and light at 402x874 dsf2 with transit features
rendered (transitFeats 1598/1736, 284/285, 735/767, 1163/1272,
130/130 — all > 0). Captures and `info.json` are under
`qa/faults-headline5-1492-capture/`; the capture script is
`qa/capture-faults-headline5-1492.mjs`. All ten PNGs were read
directly. A drawn-vs-real pair-picture job (mac-job 1501) failed
because the uncommitted `public/data` is absent on the GitHub runner;
adjudication rests on the live captures read above. All five groups
are quieted in the findings store on this evidence (seeded into the
mini store at `~/rtd-screen/findings.json` from the pack's
`changes.json`, then quieted with `findings-list.mjs --quiet`).
No threshold was loosened and no detector was changed (so no recall
run was needed).

Principle 1 applies to all five: "Nothing a rider acts on is wrong"
(docs/principles.md). Decisions 2026-11-15 ("no route is drawn on a
street it does not take") and 2026-12-06 ("bus strokes are not moved
off a route's own RTD guide") were quoted in each finding. In each
live view the flagged bus lines follow their own streets, so both
decisions are satisfied and no rider-facing fact is wrong. The
detector (`qa/screen/detect/shape-direction.mjs`) scores each drawn
segment against the nearest real street among the routes that line
carries, with only 5 m of slack beyond the nearest candidate
(`slackM` in `lib/shape-config.mjs`); where a drawing merges a
diagonal route's street with the surrounding grid streets, the
nearest candidate at a sampled point can be a grid street and the
diagonal reads as off-direction. That is the mechanism in each case
below: a diagonal-vs-grid detector artifact, not a line off its own
street. Shares sit just over the 0.26 quarter-screen bar (ratios
1.01–1.48; dab3b78dbddd 1.48 against its 0.20 half-screen bar) with
resemblance 0.68–0.89, unlike the known downtown fault (drawings 1/1.5,
ratio ≥1.5, resemblance ~0.6; `qa/screen/notes/shape.md`).

## 9e4139634c94 — shape-direction (drawing 0, z9.9, 39%)

Dark and light captures at z9.9 centred 39.87303,-104.97971 show the
FF bus line (maroon) running NW–SE through Thornton on its own pale
diagonal street (US-36/104th Ave) across the N–S/E–W grid; in light
the drawn diagonal sits on the street beneath it. Quieted; no code
change.

## 6e29025e2c18 — shape-direction (drawing 0, z9.9, 32%)

Dark and light captures at z9.9 centred 39.98614,-105.23728 show the
FF bus line running NW–SE on its own pale diagonal street (US-36)
through the Wheat Ridge grid window; in light the drawn diagonal
sits on the highway street beneath it. Quieted; no code change.

## e7a3b594f083 — shape-direction (drawing 1, z10.9, 29%)

Dark and light captures at z10.9 centred 39.63266,-104.90612 show the
flagged drawn bus line running NW–SE on its own pale diagonal street
through the N–S/E–W grid south of Dayton/Yale; in light the diagonal
bus line sits on the street beneath it. The centre of the window is
the E/T/R rail diagonal, which this bus-only kind does not judge.
Quieted; no code change.

## 766f65129e0b — shape-direction (drawing 1, z10.9, 26%)

Dark and light captures at z10.9 centred 39.84475,-104.97971 show the
FF bus line at the I-270/Thornton junction running NW–SE on its own
pale diagonal street (US-36 toward Thornton) and E–W along I-270; in
light each drawn segment sits on the street beneath it. Quieted; no
code change.

## dab3b78dbddd — shape-direction (drawing 0, z9.9, 30%, half screen)

Dark and light captures at z9.9 centred 40.01555,-105.31971 show the
FF bus line running NW–SE into Boulder on its own pale diagonal
street (the US-36 highway), with the Boulder loop bus lines following
their loop streets south of FF; in light the drawn diagonal sits on
the highway street beneath it. Quieted; no code change.
