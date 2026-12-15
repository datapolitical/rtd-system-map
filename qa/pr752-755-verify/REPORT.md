# PRs #752, #753, #755 — ready-to-merge verification (2026-12-15)

Branch: `mac/pr752-755-verify`, base `main` = `8cc68083e43c` (#751).
Local Node `v22.23.5`, npm `10.9.9`. No dependencies installed
(`npm ci`/`npm install` not run), no merges, comments, pushes or `gh`
writes. PR heads were fetched read-only (`refs/pull/<n>/head`) and each
was checked out detached to run its tests, then the verify branch was
restored. Assigned servers (`PORT=8790`, `LIVE_PORT=8791`) were not needed
— every test below is node-only (no browser/network) — so no server was
started and there is no PID to stop.

## Verdicts

| PR | Head | Scope vs `main` | Tests run on the PR head | Verdict |
|---|---|---|---|---|
| #752 (#313) | `97cf8e13` | 9 files, all `qa/313-loop-peoria/` (192 insertions, 0 deletions) | `test/operate.test.mjs`: **8 pass, 0 fail** | **PASS** |
| #753 (#357) | `c53fcf1c` | 13 files: `refresh/check.mjs`, `test/refresh.test.mjs`, `qa/357-january-1256/` (603 insertions, 3 deletions) | `test/refresh.test.mjs` + `test/tiers.test.mjs`: **28 pass, 0 fail** (supplementary `operate`: 8 pass) | **PASS** |
| #755 (#229) | `98f5f124` | 11 files: `.nvmrc`, `package.json`, `README.md`, `CONTRIBUTING.md`, `docs/decisions/2026-12-15-229-node-pin.md`, `test/contributor-docs.test.mjs`, `qa/229-contributor-docs/`, `qa/operate/COVERAGE.md` (56 insertions, 11 deletions) | `test/contributor-docs.test.mjs` + `test/operate.test.mjs`: **18 pass, 0 fail** | **PASS** |

All three merge-bases equal current `main` (`8cc68083`); each is
0 behind / 1–2 ahead. File sets are pairwise disjoint. A temporary
combined merge of all three onto `8cc68083` merged cleanly with no
conflicts, and the combined scoped suite
(`contributor-docs` + `operate` + `refresh` + `tiers`) passed
**46/46**; the temporary merge commits were then reset away, so this
branch contains only this report. Logs are in `logs/` beside this file.

## Per-PR detail

### #752 — #313 evidence refresh: PASS

- Expected scope (qa/313 only) matches exactly: 6 new PNG captures +
  `2026-12-15-loop-peoria-rail-check.txt` + `REPORT-2026-12-15.md`
  under `qa/313-loop-peoria/`, plus a 6-line pointer added at the top of
  the existing `REPORT.md`. No code, data or test changes.
- `node --test test/operate.test.mjs` → 8/8 pass (`logs/pr752-operate.log`).
- All 6 PNGs verified as valid PNGs (780×1688, 228–423 KB).

### #753 — #357 `scheduleDue` fix + evidence: PASS

- Expected scope matches: `refresh/check.mjs` changes `scheduleDue` to
  report the *latest* start that has taken effect (previously the first
  `from > built`, which masked a second, later start from the watcher
  dedup); `test/refresh.test.mjs` adds the regression test
  "a second published schedule taking effect later is not masked by
  the first (#357)"; 11 new evidence files under `qa/357-january-1256/`
  (report, probe script + output, watcher dry-run log, capture script/log,
  dev log, 4 current-map PNGs).
- `node --test test/refresh.test.mjs test/tiers.test.mjs` → 28/28 pass,
  including the new second-schedule test as refresh test 7
  (`logs/pr753-refresh-tiers.log`).
- Supplementary: `test/operate.test.mjs` also passes on this head (8/8,
  `logs/pr753-operate-supplementary.log`), so the added test does not
  stale the operate coverage page. All 4 PNGs valid (780×1688).

### #755 — #229 Node 22 pin: PASS

- Expected scope matches: new `.nvmrc` (`22`), `package.json`
  `engines.node >=22`, the "You need Node 22" lines in `README.md` /
  `CONTRIBUTING.md` now name the pin, a one-line decision record in
  `docs/decisions/2026-12-15-229-node-pin.md`, a new `phase 5` pin test in
  `test/contributor-docs.test.mjs`, an updated `qa/229-contributor-docs/REPORT.md`
  with 3 new captures, and the regenerated `qa/operate/COVERAGE.md`
  fingerprint (`9d9d84cd34a2d976` → `4a83fc99394e9a11`).
- `node --test test/contributor-docs.test.mjs test/operate.test.mjs` →
  18/18 pass, including the new pin test (contributor-docs test 4)
  (`logs/pr755-contributor-operate.log`). Local Node v22.23.5 satisfies
  both pins. All 3 PNGs valid (780×1688).
- Note: #755's own report records an earlier full `npm run check` on its
  authoring scratch at 66 passed / 16 failed in clusters unrelated to this
  docs-only diff. Per the task, this verification ran the scoped tests
  above, not the full browser suite; the 16 failures were not re-run or
  re-adjudicated here.

## Caveats

- Verification is scoped as instructed: the named test files per PR, PNG
  validity, diff-vs-main scope, base/behind counts, and one combined-tree
  run. Full `npm test` / `npm run check` were not run on any head.
- Conclusions hold as of the fetch above; if `main` moves before merging,
  re-check the merge-base/conflict state (file sets are disjoint, so
  sequential merges should stay clean).
