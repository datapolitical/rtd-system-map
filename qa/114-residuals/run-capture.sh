#!/usr/bin/env bash
# Job brief for the #114 residuals captures. Runs in the job worktree (the
# runner cd's there before running this), but resolve the root explicitly so a
# copied brief in the job folder still finds the repo.
set -euo pipefail
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"
bash scripts/job-prepare.sh
export CHECK_COMMIT="$(git rev-parse HEAD)"
node qa/114-residuals/capture.mjs
