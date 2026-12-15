#!/usr/bin/env bash
# Job brief for the #114 residuals captures. Runs in the job worktree.
# job-prepare first (reuse the Mac runner's live-build copy; build only if
# absent), then the capture harness. No npm ci/install.
set -euo pipefail
cd "$(dirname "$0")/../.."
bash scripts/job-prepare.sh
export CHECK_COMMIT="$(git rev-parse HEAD)"
node qa/114-residuals/capture.mjs
