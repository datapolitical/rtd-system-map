# One full no-browser data-checks run (job 1215b, 2026-12-15)

A single `qa/screen/data-checks.mjs` run over all families on the worktree base
commit `2f2e32aa5945a212ea58a6cac4ec87ada358b8e2` (branch `mac/screen-1215b`,
the current `origin/main` tip at job creation), to a log file in the background
and polled by exact PID to exit. No code, threshold, pin or baseline changes.
job-prepare reused the build on disk (`public/data`, `public/tiles`);
dependencies were not reinstalled; no server was started (no-browser run, so
the assigned ports `PORT=8790` / `LIVE_PORT=8791` were not used).

```
$ npm run job:prepare   # see prepare.log; fingerprint 6a65626519731f8e
$ node qa/screen/data-checks.mjs --out qa/.scratch/screen/data-full-1215b --against baseline \
    > qa/screen-1215b/data-checks.log 2>&1
```

PID 8830, run time 298.2 s (`summary.json` made 2026-12-15T17:42:24.820Z).
Every family reported ok and the pin score is `ok: true`. The exit code itself
was not captured (the nohup child was reparented to init, so there was no
`wait`); data-checks.mjs's own rules (exit 2 if a family failed, else 1 if a
pin was missed/raised, else 0) turn that state into exit 0. One polling shell
was interrupted mid-run; PID 8830 itself kept running to completion (log and
scratch outputs are continuous) and no second run was launched — this was the
only full invocation.

Commit-early: `2e7e3e9a` (prepare evidence) and `f88f62ce` (run start, PID 8830)
landed before the run finished.

## Family table

| family | status | faults | notes (findings) | time | peak memory |
|---|---|--:|--:|--:|--:|
| truth | ok | 0 | 2 | 4 s | 465 MB |
| colour | ok | 36 | 235 (271) | 8.3 s | 1049 MB |
| shape | ok | 38 | 1644 (1682) | 74.5 s | 2851 MB |
| relations | ok | 0 | 556 | 184.6 s | 926 MB |
| steady | ok | 0 | 192 | 5.2 s | 680 MB |
| plants | ok | 0 | 0 | 21.7 s | 1871 MB |

Total **2703 findings** (74 fault, 2629 note). Peak family: shape at 2851 MB.
No family failed.

## Data pins (24, qa/screen/pins-data.json)

**20 found, 4 clean, 0 missed, 0 raised where a pin says "not here", 0 not run**
(`ok: true`). The four clean pins: d03-downtown-direction-not-in-finer,
d04-line-d-not-drawn, d05-express-colour-changes-1.5-to-2,
d06-rail-lines-under-3-to-1-light. Against job1207's saved score
(`qa/screen-1215/score.json`) the only row difference is
d02-downtown-direction-1.5: count 2 here, 1 there (still `found` either way).

## Compared with the job1207 baseline (2832 findings, 18 new / 10 gone vs old)

Job1207 is the worktree whose evidence is saved in this repo as
`qa/screen-1215/` (base `2ea17727`, log path `mac-jobs.noindex/1207/wt`):
2832 findings (75 fault, 2757 note), pins 20 found / 4 clean / 0 missed, and
`--against baseline` against the then-committed 67-key
`qa/screen/baseline-data.json` gave **18 new, 10 gone** (67 − 10 + 18 = 75,
verified from its saved `changes.json`). The committed baseline has since been
regenerated (#776) to 72 keys; this run was compared against that current file
and no baseline update was made.

- **Totals:** 2703 here vs 2832 in job1207 (**−129**): faults 74 vs 75 (−1),
  notes 2629 vs 2757 (−128). Pins identical: 20 found / 4 clean / 0 missed.
- **Per family (delta vs job1207):** truth 2 → 2 (0 fault, 0 note);
  colour 269 → 271 (+1 fault, +1 note); shape 1701 → 1682 (−2 fault, −17 note);
  relations 559 → 556 (−3 note); steady 301 → 192 (−109 note, all of it
  `colour-ground` 294 → 185); plants 0 → 0. Other kind deltas: shape-direction
  fault −1, shape-off fault −1, colour-close +1 fault/+1 note, shape-join −1,
  shape-kept −28, shape-jump +11, shape-loop −3, shape-rail +1 (all notes
  unless marked fault). Times/memory differ as expected between machines/runs
  (this run: shape peak 2851 MB; job1207's was 2826 MB).
- **Fault keys vs the current committed baseline (72 keys), measured by this
  run's `--against baseline`:** **8 new, 6 gone, 0 not compared**
  (72 − 6 + 8 = 74 faults). The 8 new / 6 gone keys are listed in `changes.json`
  and `report-run.md`. Most are the same windows seen in the regenerated
  baseline with coordinates shifted by 0.00001–0.00003° (e.g. new
  `shape|shape-off|4|-|39.70137,-104.98972` vs gone `...|39.70136,-104.98972`).
- **Fault keys vs job1207's own fault set (75 keys), reconstructed measuredly**
  from the pre-regeneration 67-key baseline in git history plus job1207's saved
  `changes.json` (18 new / 10 gone): exact-key **39 new, 40 gone**. That raw
  count overstates rider-visible change: 23 of the pairs are the same
  family/kind/drawing with target coordinates differing by only
  0.00002–0.00003° (window-grid jitter between the two bases), leaving
  16 new / 17 gone unpaired at a <0.0002° same-kind/drawing criterion. Of the
  unpaired new keys, one is `colour|colour-close|0|dark|E~bus-c15-airport` —
  job1207 had the same E / bus-c15-airport pair as a fault at drawing 2.5, not
  drawing 0. The bases differ (`2ea17727` then, `2f2e32aa` now, with the
  intermediate lettering-plan and baseline-regeneration work), so small
  movements of which window crosses a threshold are expected; the fault count
  itself barely moves (75 → 74).

## Fingerprints (SHA-256)

Coverage/job-prepare fingerprint (from `prepare.log`): `6a65626519731f8e`
(70 rules; 67 checked; 36 proven; 3 quiet-only; 28 unproven; 3 no-check-yet).

| file | bytes | SHA-256 |
|---|--:|---|
| summary.json | 2688 | 8032286944bf6a24e30048acece21ac3778b79f2e6728e17c6f2660b6db38294 |
| score.json | 3668 | 8a0fae8b57b0600fa3116d8bdd18465a56f67ee7c2ec3208997c253e84c3dcfb |
| changes.json | 1985 | 8e37bff1e834539df0427643d717b9fe73c3c0f0e21bed94b6dd07782dda75f6 |
| plants.json | 124034 | edc7caf9ad810b53f3a5d4fe9598178a297440c9b6546e6b38c0f4acafda24a2 |
| report-run.md | 2224 | 9b9b69227d316b0bb4ff3d457b04d310f82cdf5840cf98a31440e9161ee89766 |
| data-checks.log (at report writing) | 3678 | afe2932bf303dc951731c76122710a744ae597703ea98bea4164d8a7128c55b5 |
| scratch findings.json (not committed, as in job1207) | 2944521 | acddd0aeaf442490d6493a5d8be26c908ea4a17ba41623ed5805bda7a0cd3768 |
| qa/screen/baseline-data.json (unchanged, 72 keys) | 3518 | eca1717b36ef1d14acdfacb48d2cde2a789ccd34063386f8086d742657445a85 |
| qa/screen-1215/summary.json (job1207 comparator) | 2688 | 1d601fcad4eba340ece44e68027c39463aa92717de9037b7ea1e80b6214b9364 |

## Files here

- `data-checks.log` - the run's full stdout/stderr
- `summary.json`, `score.json`, `changes.json`, `plants.json` - run outputs
- `report-run.md` - the run's own report
- `head.txt` - command, commit, prepare output and provenance
- `prepare.log`, `run.pid` - job-prepare output and the run's exact PID (8830)
- `report.md` - this file

No threshold, baseline, pin or code files were changed: the only modified or
new paths are under `qa/screen-1215b/` (plus the gitignored scratch output).
