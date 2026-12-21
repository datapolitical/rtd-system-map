# 2026-12-21: the weekly report lists pins that got worse

Issue #1046, the done-when item "The weekly report compares this run's pin results
with the previous weekly and lists any pin that got worse."

The weekly run captures the pinned views, so `run.mjs` already writes `score.json`
(found / found (partly) / missed / clean / false alarm per pin) beside
`model-report.json`. Nothing carried that forward, so a pin that used to be found and
is now missed left no trace in the weekly report.

Decision: `qa/screen/lib/pin-weeks.mjs` ranks a pin result (found or clean 0,
found (partly) or not reproduced 1, missed or false alarm 2; not this stage's kind
and no record say nothing) and returns the pins whose rank is higher than the same
pin's in the previous weekly. `weekly-groups.mjs` reads this run's `score.json` into
`weekly.json` (`summary.pins.rows`) and, when given `--previous` (the previous
weekly's `weekly.json`), adds `summary.pins.worse`. `weekly-after.sh` finds the newest
earlier `mac/screen-weekly-*` branch in the results repository, takes its
`weekly-results/weekly.json`, prints the comparison and messages the coordinator
when a pin got worse. A pin that improved, stayed the same, or is new is not listed.

Not changed: the detectors, thresholds, pin list, score summary, or the model step.
A skipped model step still writes a report, and the pin comparison does not depend
on it.

Evidence: `test/screen-ember.test.mjs` with two fixture weeklies (found -> missed
and clean -> false alarm listed; improved, unchanged, new and unjudged pins not),
and the CLI line on the same fixtures. Without the change the test fails: the module
does not exist and `weekly.json` has no `pins`.
