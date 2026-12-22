# The nightly screen run and its findings list (stage 6)

Every night the screen checks run by themselves on the Mac, and what they find goes to the project coordinator as a
message. There is no GitHub in it: no workflow, no issue, no `gh`. The coordinator works from the message and the
findings list.

It reports; it does not gate. The old nightly map checks were stopped on 2026-11-13 because they failed every night
without finding faults the owner hadn't, and slowed work down. So this run never fails for a map fault, blocks nothing,
and reports only what is new.

## The flow

1. **The timer on the server** (`qa/screen/systemd/rtd-screen-nightly.timer`, 01:20 Denver) runs
   `qa/screen/nightly-start.sh`. It first brings the checkout up to date (`git pull --ff-only`), then submits the Mac
   job (`mac-job submit` with `--session none`, so the job's own result message goes to nobody; the engine `opencode`
   with no `--model`, so mac-job picks the first healthy free route from its route list; base the commit it just pulled)
   whose brief is `qa/screen/nightly-job.md`. It
   takes the job number from the submit output and checks `mac-job status N` every 5 minutes, up to the job's limit
   (60 minutes) plus 15 minutes.
2. **The Mac job** follows `nightly-job.md` word for word: `npm ci`, `npm run check:nightly`, then commits the small
   result folder (`nightly-results/`: `nightly.json`, `summary.json`, `report.html` and the worst-instance crop of each
   fault group, `crops/<id>.png`) to the job's own branch. Nothing is pushed anywhere.
3. **When the job is done**, the script runs `qa/screen/nightly-after.sh BRANCH`: it reads that branch from the results
   repository, re-summarises the pack with the findings store (`nightly.mjs --from-pack ... --store ...`, since the store
   lives on the server, not the Mac, so `summary.json` counts quiet groups apart from new ones), runs the findings list on
   `nightly.json`, and prints `N new, N gone, N standing`. **Only when N new is not 0**
   it messages the coordinator, once, with where `new.md` is. A night with nothing new says nothing.
4. **If the job failed, was cancelled or timed out**, or the list step failed, or the pull or the submit failed, the
   coordinator gets one message that says so, with the job number.
5. The coordinator reads `new.md` (each new group complete, with its picture's file name) and acts. `standing.md` is
   the rest of the open groups.

Settings live outside the repository, in `~/.config/rtd-screen.env`, read by the unit: `RTD_COORDINATOR` (the session
told) and `RTD_MAC_RESULTS` (the results repository `mac-job` copies into) are required and have no default; the scripts
exit with a message if they are unset. `RTD_SCREEN_STORE`, `RTD_REPO` and `RTD_JOB_LIMIT_MIN` are optional. Installing
the timer is a separate step (copy the two units to the user's systemd directory, write that file, and
`systemctl --user enable --now rtd-screen-nightly.timer`); it is not installed by this change.

No model is called and no Claude: the checks are rules only. `nightly.test.mjs` walks every file the nightly path loads
and fails if one is in `look/` or is `model.mjs`, and fails if the nightly or its brief mention the weekly step. The Mac
job's agent is a free model (mac-job's first healthy free route); it only types the commands in the brief.

## A group, and its key

A group is one kind, rule and target, with every drawing, theme and place where it shows, its worst instance (drawing,
theme, place, the measure against the threshold), a count, the decision it cites (`citeDecision`) and a key. The key is
`kind|rule|target`; it holds no drawing, theme or view, so it does not move while the fault stays. A test runs the
grouping twice over the same input, in two orders, and compares the keys. The id is a 12-letter hash of the key.

If one check fails (a family, or the browser), the others still report; the summary says what failed, and a group of
the failed check is neither new nor gone that night.

A group is `baselined` when one of its instances is in `baseline-data.json`, and `quiet` when the findings store
holds a quiet entry for it (the same id, key or place and control). The pack reads the store with `--store FILE` or
`RTD_SCREEN_STORE`; `summary.json` counts `baselined`, `quiet` and `notBaselined`, and `notBaselined` counts only
the groups that are neither, so a quiet group is not reported as new again (issue #1179).

## The findings list (`qa/screen/findings-list.mjs`)

One JSON file, `--store FILE`, kept outside the repository (the scripts use `~/rtd-screen/findings.json`). Per group:
key, state (`open`, `closed`, `quiet`), gone count, first and last night seen, title and text.

- A new group (not in the list, not in the baseline): reported in `new.md`, at most 5 a night (`nightly-config.mjs`),
  worst first. The rest of the new groups, and every group `baseline-data.json` already holds (the no-browser faults on
  main's data, 2026-12-12), go on the standing list at once. The browser run has no baseline of its own, so on the first
  night its groups are new.
- A group still there: no change unless its count moved by 25% and 3 places, or its worst measure by 25%
  (`changes.json` says so). The numbers last reported are kept until they move by the margin.
- A group gone: noted the first night; closed when it is gone two nights running. Back after that, it is new again.
  Two runs the same night count once.
- A quiet group is never reported again.
- Each run writes `new.md` (up to 5 groups, each complete: what, where, the worst instance against its threshold, how
  many places, the decision it cites or "No decision covers this", the picture's file name), `standing.md` and
  `changes.json`, and prints `N new, N gone, N standing`. `--dry-run` writes them and leaves the list as it was.
  A kind with a triage record prints its measured rate beside its count ("judged 50% real (6 of 12)", or
  "unrated: ..." when the sample is under the minimum), in both `new.md` and `standing.md`.
- `--list` prints every group. `--weekly` reads the weekly model run's file instead (model faults only, no standing
  list; only `model` groups can go gone).

## To quiet a group

`node qa/screen/findings-list.mjs --store FILE --quiet ID --reason TEXT` (the id or the full key; both are in `new.md`
and `standing.md`). Then add a file in `docs/decisions/` saying why, so the check can be changed to model it
(`decision-kinds.mjs`, outcome `modelled`, with a test). Until then the group stays quiet but the check still finds it.

## Rerun by hand

On the Mac (about 20 minutes): `npm run check:nightly -- --out DIR`; `DIR/pack/` is what the job commits. From earlier
output with no checking: `npm run check:nightly -- --out DIR --from-data DATADIR --from-browser BROWSERDIR`. The list:
`npm run check:nightly:list -- --input DIR/pack/nightly.json --store FILE`.

With the findings store on this machine, add `--store FILE` (or set `RTD_SCREEN_STORE`) to mark its quiet groups:
`npm run check:nightly -- --out DIR --store FILE`. To re-summarise a pack already made, without running any check:
`npm run check:nightly -- --from-pack DIR/pack --store FILE --out OUT`; `OUT/pack/summary.json` then counts the
quiet groups apart from the new ones.

## What it costs

No model, no Claude, no GitHub minutes. About 20 minutes of the Mac, a few MB on the server a night, and one free-model
agent turn to run the brief.

## The proof run (2026-12-12)

Mac job 360 followed `nightly-job.md` from this branch, word for word, on the Ember model (`mac/screen-nightly-run1`;
nothing pushed). Mac job 361 then ran the findings list on its output twice, and the tests.

| measure | value |
|---|---|
| run time | 527 s (8.8 min): no-browser checks 264 s (shape 69 s, relations 178 s, colour 9 s, steady 5 s, truth 3 s), browser 263 s over 35 views |
| peak memory | 2645 MB (this process and everything it started; the largest family, `shape`, 2660 MB on its own) |
| result folder | 4.1 MB (30 files: `nightly.json`, `summary.json`, `report.html` 1.9 MB, 27 crops) |
| groups | 107 fault groups, 471 instances: 80 in the baseline, 27 new |
| failed | nothing (every family and the browser run reported) |
| findings list, first run | `5 new, 0 gone, 102 standing` |
| findings list, second run, same input | `0 new, 0 gone, 107 standing` |
| tests | `nightly.test.mjs` 21 of 21; `npm test` 1356 passed, 0 failed, 3 skipped |

The 5 new titles (worst first); each is complete in `new.md` and its picture file exists:

1. A name covered: B
2. A name covered: R
3. A name covered: W
4. A name covered: Union Stn
5. A name covered: Denver Airport

The other 22 new groups (17 `label-under-control`, 2 more `label-covered`, 3 `name-missing`) are on the standing list with
the 80 baselined ones: 102. The second run's 107 standing is those 102 plus these 5, now reported.

The same 107 keys came out of three earlier runs on GitHub's runners (software rendering) and of this one on the Mac
(GPU), so the keys do not depend on where the run is.

Side finding, not fixed here: the live page logs `The layer 'rail-0' does not exist in the map's style and cannot be
queried for features` (the page health check's job).

## The weekly model run

`qa/screen/weekly-start.sh` is the nightly's twin for the weekly model step (timer: `systemd/rtd-screen-weekly.timer`, Sunday 03:10
Denver, `Persistent=true`; installed the same way, with `rtd-screen-weekly.service`). It checks the usage guard, pulls, submits the Mac job of
`weekly-job.md` as `mac/screen-weekly-YYYYMMDD` (no session; the agent following the brief stays on the free model, and only the model step inside
`check:screen:weekly` uses `look.model`), waits as the nightly does, then `weekly-after.sh` archives `weekly-results/` from the result branch and runs
`findings-list.mjs --weekly`. The coordinator hears only about new faults, a failed or timed-out job, or a skipped run, with one message each.

Usage guard (`usage-guard.mjs`): when `RTD_USAGE_URL` is set (and `RTD_USAGE_HOST`, sent as the Host header, if the snapshot needs one), the
snapshot is fetched first. If the Codex plan's weekly use is 90% or more, no job is started and the coordinator gets one line. If the variables are
unset, the fetch fails or the snapshot has no Codex entry, the run goes ahead. `RTD_JOB_LIMIT_MIN` (default 90) is the job's limit.

Stage 4e, trusting the free weekly model (the model stays the free one; `look/models.md` has the measurements):

- **Unreadable second look.** When the second look's answer is not the JSON asked for (after the model layer's own retry), the batch is asked once
  more with a short reminder to answer only in that JSON (`askOrNull` in `look/weekly.mjs`). If that fails too there is no second answer, which is
  never agreement, so no `trace-wrong`. `model-report.json` carries `parseFailures`, `retries` and `secondLook` (asked, retried, unparsed).
- **OpenCode rules.** The child runs with `PWD` set to its scratch folder (OpenCode finds `opencode.json` through `$PWD`), and `opencodeCommand`
  refuses any model whose name does not end in `-free`. `look/judge.mjs` obeys the rules of `model.mjs`: a premium name runs only when
  `look.premium` lists it, and naming a model on its command line allows nothing.
- **Optional model step.** A command job has no `opencode`, so the model step can fail with `spawn opencode ENOENT`. It is optional:
  `runWeeklyOptional` writes `model-report.json` with `skipped` and no faults instead of failing, the run still writes its report, and
  `weekly-groups.mjs` carries the reason into `weekly.json` (`summary.model.skipped`). The brief says to go on with the later steps.
- **Drift check.** When `look.model` is free, the weekly job also runs the frozen 40-item answer key on it (`node qa/screen/look/drift.mjs run`,
  4 model calls) and commits `drift.json`, the scores and the answers in `weekly-results/`. When `look.model` is premium it skips and says so.
  `weekly-after.sh` appends one line per run to `$HOME/rtd-screen/judge-history.jsonl` (date, model, right, wrong, cannot tell, caught, rejected)
  and messages the coordinator one line only when right is under 34 of 40 or caught under 17 of 20 (`look.drift` in `config.mjs`); the line names
  the score, the floor, and that `look.premium` lists the fallback (Opus 5.5: `claude-opus-5-5`; with it the weekly job runs the model step with `LOOK_CLAUDE_TOKEN_FILE`, see `weekly-job.md`, and the drift check skips).
