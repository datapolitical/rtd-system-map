# The nightly screen run and its findings list (stage 6)

Every night the screen checks run by themselves on the Mac, and what they find goes to the project coordinator as a
message. There is no GitHub in it: no workflow, no issue, no `gh`. The coordinator works from the message and the
findings list.

It reports; it does not gate. The old nightly map checks were stopped on 2026-11-13 because they failed every night
without finding faults the owner hadn't, and slowed work down. So this run never fails for a map fault, blocks nothing,
and reports only what is new.

## The flow

1. **The timer on the server** (`qa/screen/systemd/rtd-screen-nightly.timer`, 01:20 Denver) runs
   `qa/screen/nightly-start.sh`, which submits a Mac job (`mac-job submit`, base `origin/main`, the engine `opencode`
   with `opencode-go/muse-ember-1.1-free`) whose brief is `qa/screen/nightly-job.md`, with the coordinator session as
   the one the result is sent to. Installing the timer is a separate step (copy the two units to the user's systemd
   directory and `systemctl --user enable --now rtd-screen-nightly.timer`); it is not installed by this change.
2. **The Mac job** follows `nightly-job.md` word for word: `npm ci`, `npm run check:nightly`, then commits the small
   result folder (`nightly-results/`: `nightly.json`, `summary.json`, `report.html` and the worst-instance crop of each
   fault group, `crops/<id>.png`) to the job's own branch. Nothing is pushed anywhere.
3. **The result message** reaches the coordinator session: one line of counts, and anything that failed.
4. **`qa/screen/nightly-after.sh BRANCH`** (run by the coordinator, or by hand) reads that branch from the results
   repository, runs the findings list on `nightly.json`, and, when there is anything new, sends the coordinator the
   titles and where `new.md` is. It prints one line: `N new, N gone, N standing`.
5. The coordinator reads `new.md` (each new group complete, with its picture's file name) and acts. `standing.md` is
   the rest of the open groups.

No model is called and no Claude: the checks are rules only. `nightly.test.mjs` walks every file the nightly path loads
and fails if one is in `look/` or is `model.mjs`, and fails if the nightly or its brief mention the weekly step. The Mac
job's agent is Ember (a free model); it only types the commands in the brief.

## A group, and its key

A group is one kind, rule and target, with every drawing, theme and place where it shows, its worst instance (drawing,
theme, place, the measure against the threshold), a count, the decision it cites (`citeDecision`) and a key. The key is
`kind|rule|target`; it holds no drawing, theme or view, so it does not move while the fault stays. A test runs the
grouping twice over the same input, in two orders, and compares the keys. The id is a 12-letter hash of the key.

If one check fails (a family, or the browser), the others still report; the summary says what failed, and a group of
the failed check is neither new nor gone that night.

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
- `--list` prints every group. `--weekly` reads the weekly model run's file instead (model faults only, no standing
  list; only `model` groups can go gone).

## To quiet a group

`node qa/screen/findings-list.mjs --store FILE --quiet ID --reason TEXT` (the id or the full key; both are in `new.md`
and `standing.md`). Then add a row to `docs/decision-log.md` saying why, so the check can be changed to model it
(`decision-kinds.mjs`, outcome `modelled`, with a test). Until then the group stays quiet but the check still finds it.

## Rerun by hand

On the Mac (about 20 minutes): `npm run check:nightly -- --out DIR`; `DIR/pack/` is what the job commits. From earlier
output with no checking: `npm run check:nightly -- --out DIR --from-data DATADIR --from-browser BROWSERDIR`. The list:
`npm run check:nightly:list -- --input DIR/pack/nightly.json --store FILE`.

## What it costs

No model, no Claude, no GitHub minutes. About 20 minutes of the Mac, a few MB on the server a night, and one Ember
agent turn to run the brief.

## The proof run (2026-12-12)

RESULTS
