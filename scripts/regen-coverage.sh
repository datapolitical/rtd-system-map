#!/usr/bin/env bash
# Regenerate the derived qa/operate pages from the committed evidence files.
# Run this after merging main, or after resolving a COVERAGE.md conflict:
# report.mjs rewrites both pages whole, so it also clears conflict markers and
# duplicate lines left by an unsafe union merge. Then --check proves the
# written pages match the merged sources.
set -euo pipefail
cd "$(dirname "$0")/.."
node qa/operate/report.mjs --write
node qa/operate/report.mjs --check
