# The nightly screen run and its GitHub issues (stage 6)

Every night the screen checks run by themselves, on GitHub's runners, and turn what they find into a few good issues.
The coordinator works from the issues labelled `found by checks`.

It reports; it does not gate. The old nightly map checks were stopped on 2026-11-13 because they failed every night
without finding faults the owner hadn't, and slowed work down. So this run never fails for a map fault, never blocks a
pull request, and opens an issue only for something new. It fails only if the run itself crashes (neither check
produced anything).

## What runs

`screen`, the second job of `.github/workflows/checks-nightly.yml`, after the page health job (which it does not wait
on for a pass). Ubuntu 24.04, 01:20 Denver in winter, and on `workflow_dispatch`.

1. `npm run check:nightly` (`qa/screen/nightly.mjs`)
   - fetches the live site's data files into `public/data/` (the way the weekly round does);
   - `check:screen:data` (the five no-browser families, one child process each) against the baseline;
   - `check:screen` rules only (`--set pins --theme both --software`; a runner has no GPU) against the live site;
   - writes `nightly.json`: fault groups (notes left out), the summary (time, peak memory, which check failed).
2. `npm run check:nightly:issues` (`qa/screen/issues.mjs`): on `main` it files issues; on any other branch it is a dry
   run and writes what it would do to the job summary.
3. Uploads `nightly.json`, `issues-summary.md`, the browser report and crops, and the data report as the artifact
   `screen-nightly-<run id>`.

No model is called: `test` in `qa/screen/nightly.test.mjs` walks every file the nightly path loads and fails if one is
in `look/` or is `model.mjs`, and fails if the nightly or the workflow mention `--weekly`. The model run is separate
(`weekly-job.md`).

## A group, and its key

A group is one kind, rule and target, with every drawing, theme and place where it shows, its worst instance (the
drawing, theme, place, the measure against the threshold), a count, the decision it cites (`citeDecision`) and a key.
The key is `kind|rule|target`; it holds no drawing, theme or view, so it does not move while the fault stays. A
test runs the grouping twice over the same input, in two orders, and compares the keys. In issues the key is a 12-letter
hash in a hidden marker.

If one check fails (a family, or the browser), the others still report; the summary says what failed, and a group of
the failed check is neither new nor gone that night.

## The issues

- Each group's issue carries `<!-- screen-check key=… family=… count=… rank=… gone=… night=… -->`. The open issue is
  found by that marker, never by its title (a retitled issue is still the group's issue).
- A new group (not in the baseline, not already in the standing list): one issue, labelled `found by checks`. Title
  says what is wrong where, e.g. "A name covered: Union Stn". Body: the worst instance with the measure against the
  threshold, how many places, the decision it cites or "No decision covers this", and a link to the run. At most 5 a
  night (`NIGHTLY.maxNew`, worst first); the rest go in the standing list.
- The one rolling issue "Screen checks: standing faults" is a checklist of every open group without an issue of its
  own: the baseline's groups, and new groups past the night's limit. It is edited in place, not commented on. The
  baseline is `baseline-data.json` (the no-browser faults on main's data, 2026-12-12); the browser run has no baseline
  of its own, so its groups are new the first night.
- A group still there: no comment unless its count moved by 25% and 3 places, or its worst measure by 25%
  (`nightly-config.mjs`). The marker keeps the numbers last reported, so a slow drift still reaches the margin.
- A group gone: one comment, "Not seen in tonight's run". Gone two nights running: the issue is closed (`closed=auto`
  and the last count stay in the marker). A group that comes back after that is a new issue. Two runs the same night
  count once.
- Never reopened or refiled for the same key: an issue a person closed, or any issue labelled `not a fault`; a
  standing-list line a person ticked.
- The issue text is about the map only, as `qa/checks/github.mjs` says. A test checks the words.

## Rerun by hand

- On GitHub: `gh workflow run checks-nightly.yml --ref BRANCH`. From a branch it is a dry run. The input
  `compare_with` (an earlier run's id) plays that run's issues first, in memory, and shows what tonight would do after
  them: it should open nothing and change nothing.
- Anywhere, from files: `npm run check:nightly -- --from-data DIR --from-browser DIR` (an earlier run's folders)
  rebuilds `nightly.json` with no checking; `npm run check:nightly:issues -- --nightly FILE --dry-run` says what it would
  file. `--update-baseline` is the data checks' own (`check:screen:data -- --update-baseline`).
- To use it from a shell with the real run: `npm run check:nightly -- --out DIR` (about 20 minutes, about 4 GB).

## To quiet a group

Put the label `not a fault` on its issue (and close it). For a group in the standing list, tick its line. Then add a
row to `docs/decision-log.md` saying why, so the check can be changed to model it (`decision-kinds.mjs` outcome
`modelled`, with a test); until it is, the group stays quiet but the check still finds it.

## What it costs

GitHub Actions minutes only, on a public repository's runners: no model, no other machine. Measured on the first runs
from `mini/screen-nightly`: see below.

## First runs (dry, from the branch, 2026-12-12)

Dry runs from `mini/screen-nightly` (nothing was filed). The first run's data step failed for `shape` and `relations`
(the fetch list lacked `route-stops.geojson`; fixed, and the summary named both as failed while the rest reported).

| run | job time | peak memory (whole runner) | groups | new | would open | standing list |
|---|--:|--:|--:|--:|--:|--:|
| [first, 2 families missing](https://github.com/datapolitical/rtd-system-map/actions/runs/48994354824) | 17 min | 2.2 GB | 74 | 27 | 5 | 69 |
| [second, all checks](https://github.com/datapolitical/rtd-system-map/actions/runs/48996297189) | 21 min (check 1200 s: data 429 s, browser 771 s) | 3.9 GB | 107 | 27 | 5 | 102 |
| [third, with `compare_with` the second](https://github.com/datapolitical/rtd-system-map/actions/runs/48998607641) | 20 min (check 1112 s) | 4.0 GB | 107 | 0 | 0 | 102 |

The second and third runs gave the same 107 keys (none new, none gone), and the third, played after the second's
issues, would open 0 new issues and only edit the standing list. Breakdown of the 107: 80 in the baseline (`colour-ground`
40, `shape-direction` 26, `colour-close` 7, `shape-off` 7), 27 new, all from the browser run (`label-under-control` 17,
`label-covered` 7, `name-missing` 3). The job's time limit is 40 minutes (twice the measured run).

The 5 issues the first real run would open (worst first):

1. A name covered: B (drawing 0, dark and light, 71% of its pixels hit)
2. A name covered: R (68%)
3. A name covered: W (59%)
4. A name covered: Union Stn (41%)
5. A name covered: Denver Airport

The other 22 new groups go in the standing list, with the 80 already in the baseline: 102 open.

Two things seen on the way, not fixed here: the page health job failed on all three runs with a console error on the
live site (`The layer 'rail-0' does not exist in the map's style and cannot be queried for features`), which is its job;
and the browser step runs in software rendering on a runner, so its pixel measures can differ a little from the owner's
GPU captures (the same labels came out the same on the second and third runs).
