# Screen checks stage 4b: truthful sentences, reading at rider scale, a second audit, and the report

Run 2026-12-12 on a Linux server, headless Chromium, base `origin/main` after stage 4a (PR #454) and the test fix of PR #456.
Everything below went through `look/model.mjs` and the real the former command line command (the first real use; it worked as built, no change
needed). Answers and samples: `qa/screen/notes/look/` (`audit-b-*`, `rider-1x-rows.json`, `audit-rates.json`). Raw run folders are in
the ignored scratch.

## What did not go to plan (first)

- **Audit sample is 12 per kind, not 25.** About 285 calls at 82k input tokens each, a few per minute, did not fit the time. The first
  12 of each kind's seeded random 25 were audited (a prefix of a random draw is a random draw); kinds with fewer findings are all audited.
  Rates rest on n = 12, so one finding is 8 points. Kinds with fewer than 10 audited are not rated into a severity.
- **Grid is 60 views per theme (120), not 100.** A first grid of 200 views was captured without `--keep`, so no full-resolution
  map-only pictures existed for crops; it was thrown away and the grid redone with `--keep` at a smaller size. The pins and five shots
  (35 views over both themes) were captured at `phone-bars`, not each pin's own viewport.
- **No smoke-set arrival run.** The link-versus-move comparison is the pins set run both ways (35 views): 717 differences, 92 with crops;
  25 findings were drawn from the 92.
- **Rider-scale test does not agree with all four pinned names**, so no level was changed (b below).
- **Pin score on pins' own views read 12 found, 5 missed in the combined run; the cause was the viewport.** I had captured the pins at `phone-bars`, not each pin's own
  viewport. Rerun of the pins set alone at each pin's own viewport (20 views, no model calls, `--set pins` with no `--viewport`): **17 found, 1 partly, 0 missed**, 1 not reproduced,
  7 not this stage's kind; the phone-screenshot cameras 14 found, 4 partly, 1 missed. That is stage 4a's score exactly.
- Two kinds not from this job (`ink-thin`, `gap-thin`) arrived with `origin/main`; they are in the report and not audited.
- `npm test`: 1314 pass, 0 fail (the three `deploy-extras` failures of stage 4a no longer occur in this checkout).

## a. Sentences (step 1)

New sentences in the detectors (finding `key`s unchanged); tests in `test/screen-sentences.test.mjs`.

| kind | sentence now |
|---|---|
| label-covered | `21% of the pixels of "Eastlake" have something drawn over them (bus over 62% of those pixels), and 60% of its letters are hit.` A cause only when over half of the covered pixels are one class; no "strike it but it reads". |
| label-overlap (merged) | `"Garrison" and "Federal Ctr" sit 2.5 px apart and read as one name.` (`edge to edge` at 0; `close together` when no gap was recorded). `measure.mjs` now records the gap. |
| mark-covered | `A badge (G) shows 74% of its pixels on the map alone, and a control covers 60% of its box on the rider's screen.` (the control part only at 10% or more) |
| end-detached | where the badge's centre lies within its radius of the line's end: `ink stops N px short of the end badge drawn at its end`; otherwise `ink ends N px before its end point; the end badge is drawn M px from the ink, off the line's end.` |
| label-far | `has its box 31 px from its own mark (the usual gap in this view is 20 px)`, adding the other station's distance when nearer; no "sits". |
| label-faint | `N% of the text pixels of "X" measure under 3:1 against what is around them.` |
| line-gap | `The traced C line has 3 px with no ink between two stations.` |
| arrival-differs | new: `The label "X" is drawn when the camera is moved to this view, and is not drawn when this view's address is loaded fresh.` (and the reverse) |

The wording column (sentences the model said misdescribe, of those audited), 4a's old sentences against the new:

| kind | 4a | now |
|---|---|---|
| end-detached | 23 of 25 | 7 of 12 |
| label-covered | 11 of 25 | 5 of 12 |
| mark-covered | 8 of 25 | 2 of 12 |
| label-far | 3 of 25 | 1 of 12 |
| label-faint | 4 of 25 | 2 of 12 |
| label-overlap | 1 of 1 | 1 of 1 (the model calls "sit edge to edge" false again; I call it true: the crop shows the two names stacked with no gap) |
| line-gap | 3 of 3 | 4 of 4 (the crop shows an unbroken stroke) |

Fewer sentences misdescribe on every kind with a larger sample; end-detached and label-covered are still the worst, and for both the remaining
problem is no longer the wording but the claim: the model says the finding itself is not what the picture shows.

## b. Reading at rider scale (step 2)

Each crop is cut at 3x, shrunk to css pixels (68 by 39 px for Eastlake) and shown to Sonnet, ten to a call, "read it as it appears, do not
guess", the file names carrying no text (a first run had the label text in the file name; it was redone). 154 labels: the 4 pinned, 120 spread over coveredPx
(grid, comparable classes only), 30 clean controls (pins). 18 calls.

| pinned name | coveredPx | a person on a phone | model at 1x | model at 3x |
|---|---|---|---|---|
| Eastlake / 124th Ave | 0.208 | lost | `Eastlake / 14th Ave` (one digit off) | exact |
| RidgeGate Parkway | 0.242 | lost | `RidgeGate Parkway` (exact) | exact |
| Denver Airport | 0.074 | read | exact | exact |
| Wheat Ridge / Ward Road | 0.060 | read | exact | exact |

**The test does not agree with the four pinned names.** At 1x the model still reads RidgeGate exactly and Eastlake to one digit; the two
that the person lost, the model does not lose. So it is not valid as a replacement for the person's judgment, and **no level in
`config.mjs` was changed** (`lost` 0.20, `shortLost` 0.40 stay).

Spread over coveredPx at 1x (n = 120; not exact = one off, wrong or cannot read):

| coveredPx | n | exact | one off | wrong | cannot read | not exact |
|---|---|---|---|---|---|---|
| 0 to 0.02 | 68 | 52 | 1 | 0 | 15 | 24% |
| 0.02 to 0.05 | 10 | 10 | 0 | 0 | 0 | 0% |
| 0.05 to 0.1 | 11 | 10 | 0 | 0 | 1 | 9% |
| 0.1 to 0.15 | 13 | 13 | 0 | 0 | 0 | 0% |
| 0.15 to 0.2 | 3 | 3 | 0 | 0 | 0 | 0% |
| 0.2 to 0.3 | 3 | 3 | 0 | 0 | 0 | 0% |
| 0.3 to 0.5 | 8 | 3 | 2 | 1 | 2 | 63% |
| 0.5 to 1 | 4 | 0 | 0 | 0 | 4 | 100% |

Clean controls: 21 of 30 read exactly at 1x. The lowest band (nothing covering) has 24% not exact, so at 1x the model's reading is limited by the
text's size before anything covers it; the 3x test of stage 4a did not show that (3% in that band). The two tests agree on one thing: the
name stays readable up to about coveredPx 0.30 and fails from 0.30 to 0.50.

What the test would support if it were valid (**not applied**): `struck` at 0.30 (from 0.05) and `lost` at 0.50 (from 0.20 / 0.40).
Of the 120 sample labels that would move: 28 `struck` to nothing, 2 `lost` to nothing, 3 `lost` to `struck`; 5 `struck` and 4 `lost` stay. In this run's 40
label-covered findings, 8 stay lost, 3 `lost` become `struck`, 5 `lost` and 21 `struck` become nothing. Whether a rider loses a name at 0.2 to 0.3 is
a question for a real phone; the model cannot answer it.

## c. Second audit (step 3)

Fresh run, new seed `audit-W50-d`: 120 grid views (both themes) plus the pins and five shots, 155 views, 705 findings. Sonnet, one finding per call, the crop
pair and the sentence; `real` is a true sentence **and** a fault seen. 4a's `real` in the last column.

| kind | in run | audited | true | false | cannot tell | real | misdescribes | my check | severity by rule | 4a real |
|---|---|---|---|---|---|---|---|---|---|---|
| chrome-covers | 8 | 8 | 0 | 6 | 2 | 0 (0%) | 6 of 8 | 0/1 | note | 0% |
| chrome-faint | 5 | 5 | 1 | 0 | 4 | 1 (20%) | 0 of 5 | 1/1 | note | 0% |
| end-detached | 28 | 12 | 4 | 5 | 3 | 4 (33%) | 7 of 12 | 1/1 | note | 12% |
| label-covered | 40 | 12 | 4 | 4 | 4 | 3 (25%) | 5 of 12 | 1/1 | note by the rule; **not capped** (see below) | 32% |
| label-cut | 46 | 12 | 8 | 1 | 3 | 8 (67%) | 2 of 12 | 1/1 | note by the rule; left as the detector sets it | 96% |
| label-faint | 17 | 12 | 6 | 1 | 5 | 6 (50%) | 2 of 12 | - | note | 56% |
| label-far | 30 | 12 | 3 | 0 | 9 | 2 (17%) | 1 of 12 | - | note | 4% |
| label-overlap | 1 | 1 | 0 | 1 | 0 | 0 | 1 of 1 | 0/1 | note | 0% |
| label-under-control | 166 | 12 | 9 | 1 | 2 | 9 (75%) | 1 of 12 | 0/1 | **fault** | 40% |
| line-gap | 4 | 4 | 0 | 4 | 0 | 0 | 4 of 4 | 1/1 | note | 0% |
| line-wobble | 3 | 3 | 3 | 0 | 0 | 3 (100%) | 0 of 3 | 0/1 | note (3 is too few) | 67% |
| mark-covered | 139 | 12 | 4 | 2 | 6 | 1 (8%) | 2 of 12 | - | note | 44% |
| mark-off-line | 2 | 2 | 1 | 0 | 1 | 1 | 0 of 2 | 0/1 | note | 50% |
| name-missing | 3 | 3 | 2 | 0 | 1 | 2 | 0 of 3 | 1/1 | as the detector sets it | 75% |
| names-uneven | 24 | 12 | 1 | 1 | 10 | 0 (0%) | 2 of 12 | 0/1 | note | 40% |
| number-rotated | 80 | 12 | 11 | 0 | 1 | 2 (17%) | 1 of 12 | 1/1 | note | 16% |
| number-sparse | 17 | 12 | 4 | 4 | 4 | 0 (0%) | 4 of 12 | 1/1 | note | 0% |
| arrival-differs | 92 | 12 | 5 | 7 | 0 | 5 (42%) | 7 of 12 | - | note | not audited |

Severity set in `config.mjs` by the 70% rule on `real` (kinds of at least 10 audited), the rate beside each. Only `label-under-control` meets it
(75%; its station-name findings are faults, decorations notes). Faults in the run: 49 (39 `label-under-control`, 7 `label-covered`, 3 `name-missing`); 4a's run had 52.
`label-covered` is **not capped** though its rate (25% real, 3 of 12) is under the rule: the owner's phone screenshots are the ground truth for whether a covered name can be read, and the model agreed with me on only 12 of 20, so a model rate on 12 findings does not overrule them. The detector keeps `struck` a note and `lost` a fault.
`arrival-differs` is capped to a note. The caveat: with n = 12 a kind near the line (`label-cut` 67% and `label-faint` 50%) is within one or two findings of moving.

**My check of the checker.** 20 findings (one per kind, then extras from the three largest; seed `mine-W50-d`; the model's answers hidden;
6 of them outside the model's first 12, for which I asked the model separately and kept those answers out of the table), sentence true, false or cannot tell.
**I agree with the model on 12 of 20 (60%)**, against 19 of 25 (76%) in 4a. Of the eight differences, three are my "cannot tell" against the
model's "true" (line-wobble#3, mark-off-line#2, names-uneven#11: a 1.5 px ripple, a 14 px distance, a neighbour count; none can be seen on a crop), one is my "cannot tell" against its "false"
(chrome-covers#8), and four are firm against firm: label-covered#18 ("6% of the pixels have something drawn over them": I saw nothing covering the name, the model calls the
sentence false), label-overlap#1, mark-covered#25 and label-under-control#3 (I call true, the model false; I did not find out why it differs). Firm against firm: 4 of my 11 firm calls. The model is **not a reliable judge of a sentence about a number
the crop cannot show**, and over-calls "false" on sentences with two numbers. Its `fault seen` is steadier than its `sentence` answers.

## d. The report (step 4)

`qa/screen/report.mjs RUN_DIR` (`npm run report:screen -- RUN_DIR`): `report.html` (1.7 MB; crops shrunk and inlined, no outside resources) and `review.json` (one item per kind, 19 here).
A run with no captures is an error page and a nonzero exit. Opened at 402 by 874 in headless Chromium: `qa/screen/notes/look-b-report.jpg` (40 KB).
Per kind: the first 5 faults and first 5 notes carry a crop; the rest are listed in `findings.json` and `review.json`. The link's origin comes from `RTD_SITE_URL` (empty here: the links
are paths). The audit's rate per kind is read from `qa/screen/notes/look/audit-rates.json`.

![the report at 402 by 874](look-b-report.jpg)

## e. Cost

From `look/model.mjs`'s log: **185 calls**, 15.8 million input tokens (almost all of it the command's own cached context; 82,000 per call), 112,000 output.
By use: 1 smoke call, 20 reading calls (18 at 1x of which 2 were the pinned set, 2 at 3x), 158 audit calls, 6 for my own 20.
A real call costs a few cents of the plan; reading 154 labels at ten per call is 16 calls; the audit is 1 call per finding.

- **One nightly run** (as `run.mjs` is wired: no model calls): 0. With `downgradeLost` wired in (not done), one call per `lost` finding at one per call, or one per ten
  at ten: this run has 16 `lost` findings, so 2 to 16 calls.
- **One weekly run** with the reading check and a fresh 12-per-kind audit of the kinds that change: 16 reading + about 160 audit = about 180 calls. The audit is only needed when a
  detector's sentence or rule changes, not every week; a weekly run without it is the reading check alone.

## Side problems noticed (not fixed)

- `arrival.mjs` overwrites its own `kind` (`arrival-differs`) with what differs (`label` or `mark`): the spread of the difference comes last. The audit remaps it; the file's output is unchanged.
- `arrival.mjs` names its crop files without the theme, so the dark and light crops of one view overwrite each other (its new `files` include the theme).
- `run.mjs --from` writes no summary of its own; the combined run folder's `summary.json` had to be assembled by hand to give the report its views and minutes.
- The label box for a wide-spaced place name still stops before its last letter ("DENVE"); unchanged from 4a.
- The first label-covered pin on screen `p01-9.7-s` is still "not reproduced" at this size.
- The model command is slow (about a minute a call here with six in parallel) and each call carries about 82,000 cached input tokens; the number of calls, not the picture, is the cost.
