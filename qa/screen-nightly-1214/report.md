# One full no-browser data-checks run (job 1214, 2026-12-14)

A single `qa/screen/data-checks.mjs` run over all families on current main
(`bd61e459`, branch `mac/screen-1214`), to a log file in the background, polled
to exit. No code, threshold or pin changes. job-prepare reused the build on
disk (`public/data`, `public/tiles`); dependencies were not reinstalled.

```
$ node qa/screen/data-checks.mjs --out qa/.scratch/screen/data-full-1214 --against baseline \
    > qa/screen-nightly-1214/data-checks.log 2>&1
```

PID 60145, run time 288 s. The background job's exit code was not captured by
this session; every family reported ok and the pin score is `ok: true`, which
data-checks.mjs's own rules turn into exit 0.

## Family table

| family | status | faults | notes (findings) | time | peak memory |
|---|---|--:|--:|--:|--:|
| truth | ok | 0 | 2 | 2.7 s | 455 MB |
| colour | ok | 35 | 234 (269) | 8.4 s | 894 MB |
| shape | ok | 40 | 1661 (1701) | 64.7 s | 2694 MB |
| relations | ok | 0 | 559 | 183.4 s | 989 MB |
| steady | ok | 0 | 301 | 6.4 s | 684 MB |
| plants | ok | 0 | 0 | 22.4 s | 1594 MB |

Total **2832 findings** (75 fault, 2757 note). Peak family: shape at 2694 MB.
No family failed.

## Data pins (24, qa/screen/pins-data.json)

**20 found, 4 clean, 0 missed, 0 raised where a pin says "not here", 0 not run.**
Same rows as job 1094 (all 24 judged, `ok: true` in `score.json`).

## Compared with job 1094's run (2832 findings)

Job 1094's saved evidence (`qa/screen/notes/full159/summary.json`) has the same
totals: total 2832, fault 75, note 2757, the same per-family findings, the same
per-kind counts (colour-close 269, shape-direction 31, shape-off 9, shape-jump
845, shape-loop 495, shape-rail 474, shape-kept 298, shape-join 44,
transfer-false 56, colour-ground 294, feed-doubt 7, truth-drawn 2,
relation-crossing 6, relation-position 2) and the same pin score.
**No new faults versus job 1094.** Times differ only by run (288 s vs 314.8 s)
and shape's peak memory is higher this run (2694 MB vs 2324 MB).

## Against the committed baseline (qa/screen/baseline-data.json, 67 fault keys)

`--against baseline`: **18 new, 10 gone, 0 not compared** (keys in
`changes.json`; no notes in either list):

- New: colour|colour-close 1 (E~bus-c15-airport, drawing 2.5, dark),
  shape|shape-direction 15, shape|shape-off 2.
- Gone: shape|shape-direction 10.

67 - 10 + 18 = 75 fault findings, matching this run's fault count. This
baseline predates job 1094's run (made 2026-12-14T07:37Z) and is not job 1094's
finding set; the count-level comparison above is the one against job 1094.

## Files here

- `data-checks.log` - the run's full stdout/stderr
- `summary.json`, `score.json`, `changes.json`, `plants.json` - run outputs
- `report-run.md` - the run's own report
- `head.txt` - command, commit, prepare output and provenance
- `report.md` - this file
