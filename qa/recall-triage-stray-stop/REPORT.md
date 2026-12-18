# Stray-stop triage: the 145 clean hits cannot be separated from the plants

Follow-up to `qa/recall-diag-stray-stop/REPORT.md` (#908). Diagnosis only: no
detector code was changed. Run 2026-12-18 against fixture `430ea4a`, seed 1,
5 plants of each kind, dark theme, from the merged main.

## Summary

The stop rule is not blind, and the plants are not a separable class. A
district stop pass catches 5/5 plants, but the 145 stops it flags on the
unplanted build are the *same condition* as the plants: a stop more than
50 px from every drawn line of its routes. No threshold, exclusion or rule
variant tested can keep 5/5 plants and reach zero clean hits, because the
ground distances overlap (plants 60-70 m at z16; clean stops start at 46 m).

The brief's bar - add the district pass with zero new unexplained findings -
is therefore not reachable by a detector change alone. It needs a decision
about the pre-existing stops, below.

## What the 145 are

Classified by the same geometry the rule uses, at z17 and z16 (world px from
the drawn model, converted to metres at each stop's latitude):

| group | count | ground distance to its route line | why |
|---|---:|---|---|
| marginal | 77 | 23-45 m (median 26 m) | flagged only at z17; at z16 the 50 px threshold is 46 m, so they fall just under it |
| persistent | 68 | 46-670 m (median 121 m) | flagged at both z16 and z17; the ground distance is the same at every zoom, so it is a real mismatch, not a zoom artifact |

The persistent 68 spread over many routes (the most common, route 52, is 9
stops); no route or line explains a large share. Every one of the 145 is
matched to at least one drawn line of one of its routes somewhere in the
district, so this is not "the route is not drawn".

## Why no rule separates them from the plants

The five plants are stops moved 60 m off every line of their routes. At z16
they are 66-76 px (60-70 m) from their line. The clean stops the pass flags
start at 46 m and run to 670 m, so any threshold that keeps the plants keeps
a large tail of clean stops:

| `maxStray` at z16 | clean | plants |
|---:|---:|---:|
| 50 px | 68 | 5/5 |
| 75 px | 54 | 1/5 |
| 100 px | 44 | 0/5 |
| 125 px | 35 | 0/5 |
| 150 px | 27 | 0/5 |

(Measured in #908.) Raising the threshold to drop clean stops drops the
plants faster than the clean stops. The only difference between a clean hit
and a plant is that one was already there: that is exactly the "report never
looks there" gap, not a detector defect.

## Outcome

The decision was made to add the pass and keep its findings (option 1), with
the marginal hits filtered by a two-zoom rule:

- **The pass is in #914.** `stopFaults` is extracted from `markFaults` and run
  on the whole district at z16 and z17, and a stop is reported only when it is
  stray at **both**. A real ground mismatch keeps its distance across zooms; a
  stop only just over the rule at z17 (the 77 marginal, 23-45 m) does not. The
  five plants are flagged at both zooms, so they stay 5/5: the recall run
  scores stray-stop **5 of 5 by the report (was 0 of 5)** and 5 of 5 pointed
  there, nothing worse than baseline.
- **The 68 persistent stops are filed as one map issue**, with their distances,
  rather than quieted.
- **Picture check.** Sampled live captures (both themes, z16-17, transit
  asserted) show the rule flagging real separations: at "Ward Rd & W 60th Ave"
  no route line is drawn at all, and at "W Oxford" / "Prairie Center Pkwy" the
  stop is tagged to a route drawn well away. Several other sampled stops now
  sit on their lines, because the data was corrected after this fixture was
  frozen; the newest frozen build has 10 such stops, not 68. The captures are on
  a throwaway capture branch, not merged.

No threshold or exclusion was loosened, and nothing was quieted.

## Limits

- One fixture, seed 1, dark theme, as the recall suite always is.
- The stops were classified by geometry, and the picture check sampled 10 of
  the 68 on the live build; the live data is newer than the fixture.
