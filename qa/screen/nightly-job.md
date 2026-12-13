# The nightly screen run, as a Mac job

This is the brief for one Mac job. Follow it word for word. Do not change any file that is already in the
repository, do not improvise, and call no model: the nightly is rules only.

The job runs the screen checks on the live map and its data, and commits a small result folder to the job's
own branch. Nothing is pushed anywhere. The server that started you reads the branch afterwards.

## Before you start

1. Run `git status --short`. It must print nothing. If it prints anything, stop and report it.
2. Run `npm ci`.
3. If a later step says the browser is missing, run `npx playwright install chromium` once and rerun that step.

## Steps

Run each command exactly as written.

1. The run (the no-browser checks, then the browser checks; about 20 minutes, so give it time and do not stop it):

   `npm run check:nightly -- --out qa/.scratch/screen/nightly`

   It ends with a line starting `nightly:` giving the number of groups, its seconds and its peak memory, and a line
   starting `pack:` giving a folder and its size in MB. Copy both lines.
   - If it prints `FAILED:` with a name after the `nightly:` line, one check failed; the other still reported. Go on and
     report it in the last step.
   - If the command stops with an error and `qa/.scratch/screen/nightly/pack/nightly.json` does not exist, stop and
     report the error's first 10 lines. Do not run it again more than once.

2. If the `pack:` size is more than 15 MB, stop and report "pack too big" with the size. Do not commit.

3. Commit the result folder to this job's branch (it is ignored by git unless forced, so the `-f` is needed):

   `mkdir -p nightly-results && cp -R qa/.scratch/screen/nightly/pack/. nightly-results/`

   `git add -f nightly-results`

   `git -c user.name=nightly -c user.email=nightly@example.invalid commit -m "Nightly screen run" -- nightly-results`

   The folder holds exactly: `nightly.json`, `summary.json`, `report.html` and `crops/` (one picture, the worst
   instance, for each fault group that has one). It is about 1 to 10 MB. Add nothing else. Do not push.

4. Check it: run `git show --stat HEAD | tail -3`. It must say only files under `nightly-results/` changed.

## What to report back

Report exactly one line, with the numbers filled in, then anything that failed:

`groups N, new-to-baseline N, seconds N, peak MB N, pack MB N, branch NAME`

Then, only if something went wrong: the step number and the first 10 lines of its error, or the name after `FAILED:`.
If nothing went wrong, write nothing more. Do not try to fix anything.
