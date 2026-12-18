# Why the `extra-mark` plants are caught 0 of 5

**Verdict.** Each plant is a second `stations` feature 15 m from the first.
The only detector that could catch it, the `duplicate` rule in
`qa/drawn/marks.mjs`, flags two marks of one station only when their centres
are **under 3 px** apart (`qa/drawn/marks.mjs:39`). At the zooms where mark
checks actually run, 16 and 17, 15 m is **16.3 px and 32.7 px**, so the rule
never fires. At zoom 12, where 15 m is 1.0 px and the rule *does* fire, mark
checks are not run at all: `qa/checks/run.mjs:49` sets `DETAIL_FROM = 16` and
`qa/checks/run.mjs:128` calls `markFaults` only when the zoom is at least
that. The other kind the plant lists, `extra-mark`, is emitted by no detector.

## How this was checked

- Branch `jobs/1873`, checkout at `4b0d987`. Node 22 and the repo's packages
  were already installed; `npm ci` was **not** run (the job's instructions say
  not to, and `node_modules` is present).
- The `430ea4a` fixture (the `plant_on` build) was downloaded by
  `ensureFixture` from the `checks-fixtures` release and checked against its
  sha256.
- The real harness, one fixture:
  `node qa/recall/recall.mjs --fixtures 430ea4a --plant-on 430ea4a`.
  It prints `extra-mark 0 of 5 | 0 of 5` (report / pointed there). Its exit
  code is **1**, but only because a one-fixture run has no scores for the
  other four fixtures, which the ratchet reports as "no longer scored"; the
  `extra-mark` score is the same 0/0 as `baseline.json` already records
  (`qa/recall/baseline.json:148`). Log: `qa/.scratch/extra-mark-diag/harness.log`.
- A targeted reproduction of the harness child for this kind only:
  same fixture, seed 1, 5 of each, the same `plant_avoid` list and
  `drawnKeys`, `plant(data, { ..., kinds: ['extra-mark'] })`, then
  `runChecks` in the dark theme at zooms 16 and 17 with the planted points as
  extra places at `[17, 16, 14]` (the harness's zooms for a plant,
  `qa/recall/recall.mjs:119`). Restricting the run to 16/17 cannot hide a mark
  finding: mark checks are only called at those zooms. Script:
  `qa/.scratch/extra-mark-diag.mjs`; output `qa/.scratch/extra-mark-diag/diag.txt`.
- `markFaults` run directly on the planted and clean frames at z12, 14, 16 and
  17 (`qa/.scratch/extra-mark-marks.mjs`,
  `qa/.scratch/extra-mark-diag/marks.log`).
- The candidate index-based rule measured on clean places and plants
  (`qa/.scratch/extra-mark-index.mjs`,
  `qa/.scratch/extra-mark-diag/index.log`).

All scripts and logs are under the git-ignored `qa/.scratch/`; only this
report is committed.

## What was planted

All five are the same shape (`qa/recall/plant.mjs:257-265`): pick a drawn,
served station and push a clone of its feature, same properties and `id`,
15 m away in a random direction. Kind definition: `qa/recall/plant.mjs:89`
(`caught_by: ['duplicate', 'extra-mark']`, `from: 12`, `radius: 30` px at
z17).

| Plant | Station id | 15 m separation in px at z12 / z14 / z16 / z17 | Marks in the model at z16 / z17 |
|---|---|---|---|
| extra-mark-1 | 178 | 1.02 / 4.08 / 16.33 / 32.66 | `stations` #65 and #77 |
| extra-mark-2 | 119 | 1.02 / 4.10 / 16.39 / 32.79 | `stations` #57 and #78 |
| extra-mark-3 | 43 | 1.02 / 4.08 / 16.31 / 32.62 | `stations` #31 and #79 |
| extra-mark-4 | 230 | 1.03 / 4.11 / 16.43 / 32.86 | `stations` #74 and #80 |
| extra-mark-5 | 248 | 1.02 / 4.07 / 16.29 / 32.58 | `stations` #33 and #81 |

At this latitude one px is 14.70 m at z12, 3.67 m at z14, 0.92 m at z16 and
0.46 m at z17. The separation is always 15.0 m in the data.

## Which detector is supposed to catch it

`duplicate`, from `qa/drawn/marks.mjs:27-43`. `extra-mark`, the other kind in
`caught_by`, is a finding kind no rule emits: a grep of `qa/` finds it only in
`plant.mjs`, `finds.json`, `baseline.json` and prose documents
(`qa/rules/design-invariants.md:50` lists it among kinds no detector emits).
So the only possible catch is `duplicate`.

## What that detector reported at each plant

| Plant | markFaults at z12 | z14 | z16 | z17 | Harness score (z16/17 places) |
|---|---|---|---|---|---|
| extra-mark-1 | `duplicate` | none | none | none | nothing |
| extra-mark-2 | `duplicate` | none | none | none | nothing |
| extra-mark-3 | `duplicate` | none | none | none | nothing |
| extra-mark-4 | `duplicate` | none | none | none | nothing |
| extra-mark-5 | `duplicate` | none | none | none | nothing |

(The z12 runs also see several plants at once, because a z12 frame covers
kilometres; the `duplicate` rows above are the planted station ids.) No
finding of another kind lands within the harness's 30 px radius at z17
(`diag.txt`), and no `duplicate` is filtered out by the clean-build comparison:
the clean build has no `duplicate` finding at any zoom over the report's 22
places (`marks.log`), so there is nothing for `qa/recall/recall.mjs:47-52`
to subtract.

## The exact code path that lets each plant through

All five take the same path:

1. `qa/recall/plant.mjs:257-265` adds a second station feature with the same
   `id` and properties, 15 m from the first.
2. `qa/drawn/marks.mjs:36-43` groups the frame's station marks by `id`, but
   line 39 only reports a pair when
   `Math.hypot(b.at - a.at) < 3` px. At z16/z17 the pair is 16.3/32.7 px apart,
   so line 40 is never reached.
3. `qa/checks/run.mjs:49` (`DETAIL_FROM = 16`), `:118`
   (`detail = zoom >= DETAIL_FROM`) and `:128` (marks only under `if
   (detail)`) mean z12, the one zoom where 15 m is under 3 px, is never
   examined. z14 is skipped for the same reason. `qa/recall/recall.mjs:119`
   also asks only for zooms 17, 16 and 14 at a plant, never 12.
4. `qa/recall/recall.mjs:47-52` counts a finding only if its kind is in
   `caught_by` and it is within the plant's radius. With no finding, every
   plant scores `pipeline: false, looking: false`
   (`qa/recall/recall.mjs:125-128`, `:135-139`).

A detail for any fix: at z17 the 15 m separation (32.7 px) is just outside the
plant's own 30 px radius. A finding at the original mark would be 32.7 px from
the planted point, while one at the second (clone) mark is on it. At z16
(16.3 px) and z14 (4.1 px) either mark is inside. Reporting the second mark,
or both marks, keeps the score robust; the current 3 px rule would have
reported the second mark.

## What change would catch it without new false alarms

**Proposal (not made): in `qa/drawn/marks.mjs`, treat two station marks with
the same `id` as a duplicate when they come from different source feature
indices (`m.index`), whatever their centre distance** (optionally with a
generous ground-distance cap, e.g. 200 m, so a reused id far away is not
paired). A station feature drawn by several layers is the same index and
stays a lead, not a fault; a second feature with the same id is the fault
that was planted.

Measured evidence:

- The clean `430ea4a` build has 77 station features and 77 distinct ids, so
  no id is legitimately drawn from two features.
- At the report's 22 places and z12/14/16/17, no station id is drawn from
  more than one feature index (`index.log`): 0 findings on the clean
  controls, the same as the current rule's 0 `duplicate` findings.
- On the planted build, every plant's id is drawn from exactly two indices at
  every zoom: 5 of 5 caught at z16 and z17, where marks run, with no change to
  `DETAIL_FROM` or to the recall place zooms.

The alternative of keeping a px threshold does not scale: catching 15 m at
z17 needs at least 33 px, which would be about 480 m at z12; and lowering the
mark checks to z12 would surface the 11 other mark findings the clean z12
frames already have (`marks.log`), a broader change than this fault needs.

No detector code was changed; only this report is committed.
