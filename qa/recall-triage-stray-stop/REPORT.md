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

## Decision needed

Pick one, and the district pass can be written to it:

1. **Accept the pass with its findings.** Add the district stop pass and
   treat the 145 as leads to work through (they look like real stop/line
   mismatches: e.g. "Ward Rd & W 60th Ave" (52) is 623-669 m from the nearest
   52 line at every zoom). This does not meet "zero new unexplained" now;
   it meets it as the stops are fixed or pinned in follow-up issues. It is
   the only option that raises stray-stop recall.
2. **Keep the sampled scan.** Do not add the pass; stray-stop stays 0/5 by
   the report and 5/5 when pointed there. No new findings, no recall gain.
3. **Triage first as its own job.** Confirm the 145 one by one (captures at
   their places) and fix the stop or line data they expose, then add the pass
   to a clean build. This is a large separate task, not a session's tail.

Recommendation: option 1, with the 68 persistent stops filed as map issues and
the 77 marginal ones checked first (many may be curb/bay offsets). It is the
only route to the recall gain the brief asks for, and it does not hide a real
mismatch.

## Limits

- One fixture, seed 1, dark theme, as the recall suite always is.
- The stops were classified by geometry, not looked at one by one; the
  examples are from the data, not captures.
- The classification scripts are under `qa/.scratch/recall-triage/`
  (git-ignored).
