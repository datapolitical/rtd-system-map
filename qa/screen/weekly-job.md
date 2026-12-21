# The weekly model run, as a Mac job

This is the brief for one Mac job. Follow it word for word. Do not change any file that is already in the
repository, do not improvise, and do not use Claude for any step: the model steps run on the model the repository
names (`look.model` in `qa/screen/config.mjs`) through `npm run check:screen:weekly`, nothing else. Nothing is pushed
anywhere; there is no GitHub step.

The job: capture the map on the Mac, run the rules and the weekly model step, and commit the model's confirmed
faults to the job's own branch. The server that started you adds them to the findings list afterwards
(`findings-list.mjs --weekly`).

## When `look.model` is a Claude model

If `look.model` in `qa/screen/config.mjs` is a `claude-*` name (the fallback, `claude-opus-5-5`), the model step runs through Claude Code and
needs the token file. Put `LOOK_CLAUDE_TOKEN_FILE="$HOME/.claude-oauth-token"` in front of the command in step 1, for example
`LOOK_CLAUDE_TOKEN_FILE="$HOME/.claude-oauth-token" npm run check:screen:weekly -- ...`. The code reads the file and hands its text to the
model command only; never print, log, copy or commit the token, and do not read the file yourself. With a free `look.model` leave it out.
The drift check (step 3) skips itself for a Claude model, because it would spend a plan.

## Before you start

1. Run `git status --short`. It must print nothing. If it prints anything, stop and report it.
2. Run `npm ci`.

## Steps

Run each command exactly as written. After each, write down whether it worked.

1. The run (captures, rules and the weekly model step; about 10 minutes):

   `npm run check:screen:weekly -- --url https://rtd-system-map.pages.dev --set pins --theme both --out qa/.scratch/screen/weekly`

   It ends with a line starting `weekly model step:` giving the calls, tokens and cost, or with
   `weekly model step skipped: REASON` when the model could not run (for example `spawn opencode ENOENT` in a job
   that has no OpenCode command). Copy that line. A skipped model step is not a failed job: `model-report.json`
   exists with the reason and no faults, so go on with steps 2 to 4 and report the skip in the last step.
   If the command prints an error and `qa/.scratch/screen/weekly/model-report.json` does not exist, stop and
   report the error's first 10 lines. Do not retry more than once.

2. Make the confirmed faults into a file (it reads `model-report.json`; it calls no model):

   `node qa/screen/weekly-groups.mjs qa/.scratch/screen/weekly --out qa/.scratch/screen/weekly/weekly.json`

   It prints how many confirmed model faults there are and whether `trace-wrong` was held back. Copy that line.
   `trace-wrong` is held back until `qa/screen/look/models.md` has a line starting `Journey questions: trusted`.
   Do not edit that file, and do not add a `trace-wrong` fault by hand.

3. The drift check (about 4 model calls; it does nothing when `look.model` is a premium model, and says so):

   `node qa/screen/look/drift.mjs run --out qa/.scratch/screen/drift`

   It prints `drift check: N of 40 right, caught N, rejected N`, or `drift check skipped: ...`. Copy that line. If it fails, report the
   first 10 lines of its error and carry on with step 4 (the weekly faults are still worth keeping).

4. Commit the files to this job's branch:

   `mkdir -p weekly-results && cp qa/.scratch/screen/weekly/weekly.json qa/.scratch/screen/weekly/model-report.json weekly-results/`

   `cp qa/.scratch/screen/drift/drift.json qa/.scratch/screen/drift/judge-scores.json qa/.scratch/screen/drift/judge-answers-*.json weekly-results/ 2>/dev/null || true`

   `git add -f weekly-results`

   `git -c user.name=weekly -c user.email=weekly@example.invalid commit -m "Weekly model run" -- weekly-results`

   Add nothing else. Do not push.

## What to report back

Report exactly these lines, with the numbers filled in, and nothing else:

- model calls: N
- tokens: N (input N, output N)
- cost: the cost figure from the `weekly model step:` line
- second look: asked N, retried N, unparsed N (from `secondLook` in `model-report.json`); parse failures N
- confirmed model faults: N
- drift check: the line from step 3
- trace-wrong held back: N
- branch: NAME
- anything that failed: the step and the first 10 lines of its error, or "nothing"

If a step failed, say which, and stop. Do not try to fix it.
