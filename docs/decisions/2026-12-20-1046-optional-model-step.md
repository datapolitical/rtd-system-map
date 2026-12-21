# 2026-12-20: the weekly screen check's model step is optional

Issue #1046. `npm run check:screen:weekly` runs the weekly model step after the
captures and the rules. A command job has no `opencode` command installed
(`.github/workflows/job.yml` installs it only for the `opencode` engine), so
`spawn('opencode', ...)` in `qa/screen/look/model.mjs` failed with ENOENT and the
whole run rejected: no report, a failed job, and the captures already paid for
were unusable. The same can happen on a Mac job whose environment lacks the
binary, or when the model route is gone.

Decision: the model step cannot fail the run. `runWeeklyOptional` in
`qa/screen/look/weekly.mjs` catches the step's error, writes
`model-report.json` with `skipped: REASON`, `stats: null` and no faults, and
returns it; `run.mjs` prints one line (`weeklyLine`) either way and still builds
`report.html`. Downstream steps read the report as before: `weekly-groups.mjs`
files no model faults and puts the reason in `weekly.json`
(`summary.model.skipped`), so the findings list says "0 new" instead of
crashing. `qa/screen/weekly-job.md` tells the weekly job to go on with steps 2
to 4 after a skip.

Not changed: a direct `node qa/screen/look/weekly.mjs` run still throws, since
there the model step is the point. No detector, threshold or finding changes.

Evidence: `test/screen-ember.test.mjs` (an ENOENT command yields a skipped
report, a working command yields the normal report, the line for each, and the
groups file carrying the skip).
