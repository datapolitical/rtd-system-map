Run the paired opening-window measurement and commit its result. Do not change source.

1. In the repo root, run exactly this command and wait for it to finish:
   `BASE_REF=d1309623055c7e7e7651a10acac8f9cb2b26bfb8 RUNS=5 bash qa/return-compute/job.sh`
   It may install packages and build the map data first; that is expected and can take a while.
2. When it finishes, commit the result file:
   `git add qa/return-compute/ab-result.json`
   `git commit -m "qa(return-compute): paired A/B result"`
3. In your final message, paste the `SUMMARY` and `PIXELS` lines from the log. If it failed,
   paste the last 40 lines of the log instead.

Do not edit public/js, qa/return-compute/ab.mjs, qa/return-compute/job.sh or any other source file.
