# The weekly model run, as a Mac job

This is the brief for one Mac job. Follow it word for word. Do not change any file in the repository, do not
improvise, and do not use Claude for any step: the model steps run on the model the repository names
(`look.model` in `qa/screen/config.mjs`) through `npm run check:screen:weekly`, nothing else.

The job: capture the map on the Mac, run the rules and the weekly model step, and open GitHub issues for
what the model found and a second call agreed on. Everything else is the nightly run's job (on GitHub); this
job never touches the nightly's issues or the standing list.

## Before you start

1. You must be in the repository's root. Run `git status --short`; it must print nothing. If it prints
   anything, stop and report it.
2. Run `npm ci`.
3. Run `gh auth status`. If it says you are not logged in, stop and report "gh is not logged in". Do not log in.

## Steps

Run each command exactly as written. After each, write down whether it worked.

1. The run (captures, rules and the weekly model step; about 10 minutes):

   `npm run check:screen:weekly -- --url https://rtd-system-map.pages.dev --set pins --theme both --out qa/.scratch/screen/weekly`

   It ends with a line starting `weekly model step:` giving the calls, tokens and cost. Copy that line.
   If the command prints an error and `qa/.scratch/screen/weekly/model-report.json` does not exist, stop and
   report the error's first 10 lines. Do not retry more than once.

2. Make the confirmed faults into a file (this reads the run's `model-report.json`; it calls no model):

   `node qa/screen/weekly-groups.mjs qa/.scratch/screen/weekly --out qa/.scratch/screen/weekly/weekly.json`

   It prints how many confirmed model faults there are and whether `trace-wrong` was held back. Copy that line.
   `trace-wrong` is held back until `qa/screen/look/models.md` has a line starting `Journey questions: trusted`.
   Do not edit that file, and do not file a `trace-wrong` issue by hand.

3. Say what it would do first (nothing is filed):

   `node qa/screen/issues.mjs --weekly --nightly qa/.scratch/screen/weekly/weekly.json --repo datapolitical/rtd-system-map --dry-run`

   Copy its output.

4. File them, but only if this job was submitted with `--base main` (the job's title line says so; a job
   based on any other branch is a trial run: skip this step and say "not filed: trial run"):

   `node qa/screen/issues.mjs --weekly --nightly qa/.scratch/screen/weekly/weekly.json --repo datapolitical/rtd-system-map`

   It opens at most 5 issues, labelled `found by checks`. It never reopens or refiles an issue a person
   closed or labelled `not a fault`. Copy its output.

## What to report back

Report exactly these lines, with the numbers filled in, and nothing else:

- model calls: N
- tokens: N (input N, output N)
- cost: the cost figure from the `weekly model step:` line
- confirmed model faults: N
- trace-wrong held back: N
- issues filed: N, with their numbers, or "none" or "not filed: trial run"
- anything that failed: the step and the first 10 lines of its error, or "nothing"

If a step failed, say which, and stop. Do not try to fix it.
