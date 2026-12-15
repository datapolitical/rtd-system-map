# One full no-browser data-checks run (job 1215, 2026-12-15)

A single `qa/screen/data-checks.mjs` run over all families on current main
(`2ea17727`, branch `mac/screen-1215`), to a log file in the background and
polled by exact PID to exit. No code, threshold or pin changes. job-prepare
reused the build on disk (`public/data`, `public/tiles`); dependencies were not
reinstalled; no server was started (no-browser run, so the assigned ports
8792/8793 were not used).

```
$ node qa/screen/data-checks.mjs --out qa/.scratch/screen/data-full-1215 --against baseline \
    > qa/screen-1215/data-checks.log 2>&1
```

PID 59690, run time 281.6 s (`summary.json` made 2026-12-15T08:47:58Z). Every
family reported ok and the pin score is `ok: true`. The exit code itself was
not captured (the nohup child was reparented to init, so there was no `wait`);
data-checks.mjs's own rules turn that state into exit 0.

## Family table

| family | status | faults | notes (findings) | time | peak memory |
|---|---|--:|--:|--:|--:|
| truth | ok | 0 | 2 | 2.5 s | 459 MB |
| colour | ok | 35 | 234 (269) | 8.7 s | 803 MB |
| shape | ok | 40 | 1661 (1701) | 63.8 s | 2826 MB |
| relations | ok | 0 | 559 | 180.2 s | 861 MB |
| steady | ok | 0 | 301 | 5 s | 665 MB |
| plants | ok | 0 | 0 | 21.3 s | 1195 MB |

Total **2832 findings** (75 fault, 2757 note). Peak family: shape at 2826 MB.
No family failed.

## Data pins (24, qa/screen/pins-data.json)

**20 found, 4 clean, 0 missed, 0 raised where a pin says "not here", 0 not run**
(`ok: true`). The four clean pins: d03-downtown-direction-not-in-finer,
d04-line-d-not-drawn, d05-express-colour-changes-1.5-to-2,
d06-rail-lines-under-3-to-1-light.

## Compared with the job1141 baseline (2832 findings, pins 20/4/0)

- **Findings:** 2832 here, 2832 in the baseline; the split is 75 fault, 2757
  note.
- **Pins:** 20 found / 4 clean / 0 missed here, the same 20/4/0.
- **Per family and per kind:** identical to the saved full-run summaries
  (`qa/screen/notes/full159/summary.json`, `qa/screen-nightly-1214/summary.json`),
  which report the same 2832 total and the same pins: truth 2, colour 269,
  shape 1701, relations 559, steady 301, plants 0; byKind, byDrawing and
  bySeverity also match exactly.
- **New/gone fault keys:** `--against baseline` (against the committed
  `qa/screen/baseline-data.json`, 67 keys) gives **18 new, 10 gone, 0 not
  compared**. The key sets are exactly job 1214's saved `changes.json` sets
  (same 18 keys, same 10 keys). 67 - 10 + 18 = 75 fault findings, matching this
  run's fault count.

Job1141's own finding keys are not saved in this repo, so a key-level diff
directly against that run is not possible; only its totals are known. Given
identical totals, identical per-kind counts and the identical key-level diff
against the shared baseline, its fault key set is the same as these runs would
have, so new/gone against job1141 would be 0/0 - an inference from counts, not
a measured key diff.

## Files here

- `data-checks.log` - the run's full stdout/stderr
- `summary.json`, `score.json`, `changes.json`, `plants.json` - run outputs
- `report-run.md` - the run's own report
- `head.txt` - command, commit, prepare output and provenance
- `prepare.log`, `run.pid` - job-prepare output and the run's exact PID
- `report.md` - this file
