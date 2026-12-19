#!/usr/bin/env bash
# #924 recall guard: the fixtures live on a GitHub release, and node's fetch
# could not reach it from the runner, so pull them with gh (which can) first.
set -uo pipefail
set +e
cd "${GITHUB_WORKSPACE:-$PWD}"
mkdir -p qa/recall/fixtures /tmp/fx
gh release download checks-fixtures -p '*.tar.gz' -D /tmp/fx --clobber
echo "download rc=$?"
for t in /tmp/fx/*.tar.gz; do tar -xzf "$t" -C qa/recall/fixtures; done
ls qa/recall/fixtures
npm run check:recall
echo "recall rc=$?"
