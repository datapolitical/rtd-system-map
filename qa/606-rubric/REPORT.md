# #606 — the whole-view rubric judge: frozen, and not trusted (unmeasured)

Part of the #248 evaluator plan, draft G. Read for this job: issue #606 and
#248 from the public GitHub API (no `GH_TOKEN` here), `DESIGN.md`
("Design review rubric" and Principles), `qa/594-judgment/PLAN.md` section 4,
`qa/screen/look/judge.mjs`, `audit.mjs`, `weekly.mjs`, `models.md`, and the
latest cards in `scorecards.md`. Base commit `ba2224b`.

**Outcome: the judge may score no rubric row.** This is the issue's second
branch, *record with evidence that it is not trusted*. It is not a
calibration: the Done-when needs per-row human labels on a whole-view gold
set, no such labels exist in the repo or on this machine, and this job was
told not to invent them. Everything a calibration needs except the labels is
frozen and committed; the label sheet is empty, so every recall, false-alarm,
kappa and cannot-tell number is **unmeasured**, not zero and not agreed.

## What is in this folder

| Path | What it is |
|---|---|
| `set.json` | The frozen 40 whole views (cameras, themes, kind, settled drawing) and the seeded 20/20 train / held-out split. |
| `views/*.png` | The 40 rider screenshots at 390 × 844 CSS px, light and dark, Chromium software rendering, real live-build data. |
| `captures.json` | The settled camera and drawing each picture was taken at. |
| `capture.mjs` | Re-captures the set from a local server; the cameras come from `set.json`, nothing about RTD is written here. |
| `labels.template.json` | 40 views × 10 rows, every cell empty. Fill a row `0`–`3` or `"cannot tell"`; a blank stays unmeasured. |
| `rubric-status.json` | What the weekly step reads: `trusted: []`, `calibrated: false`. |
| `../../qa/screen/look/rubric.mjs` | `build` / `run` / `score` / `status`; Cohen's kappa, recall, false alarm and cannot-tell, held-out only. |
| `../../test/screen-rubric.test.mjs` | 10 tests: kappa, held-out-only scoring, cannot-tell never right, the floors, the split, the set. |

The weekly model step now states the same outcome. `look/weekly.mjs` puts
`report.rubric` (from `rubric-status.json`) into `model-report.json`, and the
report's model table shows “Rubric rows this judge may score: none:
uncalibrated…”. No code was changed to make the judge look calibrated.

## Why it is not trusted (the evidence)

1. **There are no human per-row labels.** The Done-when asks for a labelled
   set of ≥40 whole views with per-row human labels and a held-out part. This
   job froze the views and the split but does not own the labels; the job's
   instruction is explicit: do not invent them. With no labels, recall, false
   alarms and kappa cannot be computed, and a model's self-agreement is not a
   substitute.
2. **The existing judge key is a different instrument.** `notes/look/judge-*`
   scores a crop pair against a true/false fault sentence; it has never scored
   a 0–3 whole-view rubric row, and the issue records that no kappa has been
   computed anywhere in `qa/`.
3. **The measured whole-view record is below the project's own bar.** The
   journey questions are explicitly not trusted (best model 17 of 24, bar 20;
   `models.md` “Journey questions: not trusted”). The configured model, Muse
   Ember, answered 22 of 24 on the first corrected pass but its second look
   never completed. On the 40-item judge key Opus and Astra say “cannot tell”
   on 5 and 9 items, and on the audit Astra says it on 27 of 40; cannot-tell
   is never counted right. The weekly critique's second-call agreement is a
   consistency check, not a held-out calibration.
4. **The configured model was not reachable on this runner.** `opencode
   models` lists `opencode/muse-ember-1.1-free`, while `config.mjs` names
   `opencode-go/muse-ember-1.1-free`; the run path was exercised and produced
   no answers here, so no even provisional model numbers exist. A calibration
   run needs the Mac environment the weekly step uses.
5. **The floors are the proposal, not a result.** `qa/screen/look/rubric.mjs`
   adopts section 4's floors — held-out kappa ≥ 0.6, recall ≥ 0.85, false
   alarm ≤ 0.15, cannot-tell ≤ 0.25, at least 3 runs and 20 held-out views.
   Nothing is trusted until every one is met on every run.

## The frozen set

Twenty cameras × both themes = 40 views: the five `DESIGN.md` scales at the
data's hub, the busiest non-hub served station and one line end, and 13 seeded
served stations at scale 14. `set.json` marks each view train or held-out.
The split was made once from the frozen seed `rubric-606-5` and must not be
tuned on.

| view | theme | kind | camera (zoom, lat, lon) | drawing | split |
|---|---|---|---|---|---|
| `v01-dark-hub` | dark | hub | 8.75, 39.754289, -105.001789 | 0 | held-out |
| `v02-light-hub` | light | hub | 8.75, 39.754289, -105.001789 | 0 | train |
| `v03-dark-hub` | dark | hub | 10, 39.754289, -105.001789 | 1 | held-out |
| `v04-light-hub` | light | hub | 10, 39.754289, -105.001789 | 1 | held-out |
| `v05-dark-hub` | dark | hub | 12, 39.754289, -105.001789 | 2 | held-out |
| `v06-light-hub` | light | hub | 12, 39.754289, -105.001789 | 2 | train |
| `v07-dark-hub` | dark | hub | 14, 39.754289, -105.001789 | 3 | train |
| `v08-light-hub` | light | hub | 14, 39.754289, -105.001789 | 3 | train |
| `v09-dark-hub` | dark | hub | 16, 39.754289, -105.001789 | 4 | train |
| `v10-light-hub` | light | hub | 16, 39.754289, -105.001789 | 4 | held-out |
| `v11-dark-shared` | dark | shared | 14, 39.708681, -104.993167 | 3 | held-out |
| `v12-light-shared` | light | shared | 14, 39.708681, -104.993167 | 3 | train |
| `v13-dark-terminal` | dark | terminal | 14, 39.923304, -104.962311 | 3 | train |
| `v14-light-terminal` | light | terminal | 14, 39.923304, -104.962311 | 3 | held-out |
| `v15-dark-sample` | dark | sample | 14, 39.741672, -105.010795 | 3 | held-out |
| `v16-light-sample` | light | sample | 14, 39.741672, -105.010795 | 3 | held-out |
| `v17-dark-sample` | dark | sample | 14, 39.668664, -104.927074 | 3 | train |
| `v18-light-sample` | light | sample | 14, 39.668664, -104.927074 | 3 | train |
| `v19-dark-sample` | dark | sample | 14, 39.657589, -104.845125 | 3 | held-out |
| `v20-light-sample` | light | sample | 14, 39.657589, -104.845125 | 3 | held-out |
| `v21-dark-sample` | dark | sample | 14, 39.685239, -104.964701 | 3 | held-out |
| `v22-light-sample` | light | sample | 14, 39.685239, -104.964701 | 3 | held-out |
| `v23-dark-sample` | dark | sample | 14, 39.798988, -105.080247 | 3 | held-out |
| `v24-light-sample` | light | sample | 14, 39.798988, -105.080247 | 3 | held-out |
| `v25-dark-sample` | dark | sample | 14, 39.62771, -104.904511 | 3 | train |
| `v26-light-sample` | light | sample | 14, 39.62771, -104.904511 | 3 | train |
| `v27-dark-sample` | dark | sample | 14, 39.673385, -104.826907 | 3 | train |
| `v28-light-sample` | light | sample | 14, 39.673385, -104.826907 | 3 | train |
| `v29-dark-sample` | dark | sample | 14, 39.719931, -105.12896 | 3 | train |
| `v30-light-sample` | light | sample | 14, 39.719931, -105.12896 | 3 | train |
| `v31-dark-sample` | dark | sample | 14, 39.73472, -105.039901 | 3 | held-out |
| `v32-light-sample` | light | sample | 14, 39.73472, -105.039901 | 3 | train |
| `v33-dark-sample` | dark | sample | 14, 39.736539, -105.09948 | 3 | held-out |
| `v34-light-sample` | light | sample | 14, 39.736539, -105.09948 | 3 | train |
| `v35-dark-sample` | dark | sample | 14, 39.726729, -105.201847 | 3 | train |
| `v36-light-sample` | light | sample | 14, 39.726729, -105.201847 | 3 | train |
| `v37-dark-sample` | dark | sample | 14, 39.545363, -104.869547 | 3 | held-out |
| `v38-light-sample` | light | sample | 14, 39.545363, -104.869547 | 3 | held-out |
| `v39-dark-sample` | dark | sample | 14, 39.806814, -104.784012 | 3 | train |
| `v40-light-sample` | light | sample | 14, 39.806814, -104.784012 | 3 | held-out |

The ten rows, each scored 0–3 or “cannot tell”, are `DESIGN.md`'s:
Useful, Hierarchy, Association, Calm, Across zooms, Phone, Drawn on purpose,
Coherence, Topographicity, Gorgeous. `rubric.mjs` treats a row below 2 as a
fail, the rubric's own “no row is below 2” line, so a row has a fault/no-fault
answer to score. A missing label is unmeasured, never a 2.

## What is missing, and who owns it

Two Done-when items need Chris and were not invented here:

1. **Per-row human labels.** Fill `labels.template.json` (or a copy) for the
   **20 held-out views** at least — the headline numbers use only those — and
   ideally all 40. Each cell is `0`, `1`, `2`, `3` or `"cannot tell"`.
   A second pair of eyes matters: `docs/evaluation.md` says a second run by
   the author is still self-review.
2. **The approved / planted-bad / borderline classification.** That is an
   approval, not a derived fact, so it is part of the same labeling session.
   The frozen set is `DESIGN.md`'s required views; if you want planted-bad
   whole views as well, say so and they are captured next to these (a plant
   on one label does not reliably change a whole-view row, which is why it
   was not assumed here).
3. **The floors.** Confirm kappa ≥ 0.6, recall ≥ 0.85, false alarm ≤ 0.15,
   cannot-tell ≤ 0.25 over ≥ 3 runs and ≥ 20 held-out views, or set a
   different bar. These are section 4's proposal, adopted in code and not yet
   a result.

The section 7 product calls (does the hidden Key count as explained; the
thumb-cluster share; whether the downtown grid is by-design) are separate
from this issue but can use the same views once labelled.

## Run it once the labels exist

```
node qa/screen/look/rubric.mjs run --runs 3          # configured model, 3 real readings
node qa/screen/look/rubric.mjs score --labels qa/606-rubric/labels.json
```

`score` writes `calibration.json` and `rubric-status.json`; the weekly report
then names the rows that cleared every floor, and no others. Until then, the
weekly report says none, and `scorecards.md` must keep these rows
“Unmeasured” — an unmeasured row prevents an overall pass
(`docs/evaluation.md`, “Calibration”).

## Limits

- The configured `opencode-go/muse-ember-1.1-free` was not in this runner's
  catalog (`opencode models` lists `opencode/muse-ember-1.1-free`), so no
  model answers were produced here. The run path is unit-tested; the
  calibration needs the Mac model step.
- The pictures are 1× (390 × 844, the rider's CSS pixels), not the 3× rider
  captures; whole-view rows are judged at rider scale.
- The set is not drawn from past review picks: the review page's data is not
  in git, so it was not available to this job.
