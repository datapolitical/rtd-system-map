# Screen data checks: first full run

`npm run check:screen:data` on 2026-12-12 (America/Denver), on the Mac, against
the checkout's `public/data` (built 2026-12-12) and RTD's current feed. One
child process per family, run one at a time, so peak memory is the largest
family's alone: **shape, about 2.0 GB**. Total wall time 296.7 s.

| family | status | findings | seconds | peak MB |
|---|---|---:|---:|---:|
| truth | ok | 3 | 2.6 | 409 |
| colour | ok | 225 | 11.2 | 1035 |
| shape | ok | 1704 | 90.4 | 1952 |
| relations | ok | 674 | 187.5 | 870 |
| steady | ok | 1807 | 5 | 683 |

4413 findings in all: 634 faults, 3779 notes. No family failed.

Data pins: 8 of 8 real pins as expected after one correction. The first run
scored 7/8: `downtown-direction-1.5` missed within its 1 km radius. A
shape-only rerun showed the nearest drawing-1.5 `shape-direction` window
centre is 1.32 km from the downtown centre (39.75287,-105.00731); the pin now
reaches 1.5 km. The drawing-2 absent pin is comfortable: its nearest
`shape-direction` finding anywhere is 23.6 km from downtown on this run
(notes/shape.md recorded 1.8 km on an earlier data build). Found: downtown
in drawings 1 and 1.5, the feed line not drawn, the express colour change
1.5 to 2 (both classes), a rail line under 3:1 on the light ground. Clean:
downtown absent in drawings 2 and 2.5. No pin was raised where a pin says
"not here".

Baseline: `qa/screen/baseline-data.json` holds the 626 fault keys from this
run (notes excluded). A second run `--against baseline` on the same data
reported 0 new and 0 gone.

Tests: `test/screen-data.test.mjs` passes 6/6 on the Mac. Full `npm test`
there passed everything except three `test/deploy-extras.test.mjs` cases
about `public/poster/`; the same three fail identically on the base commit
fb1166157 in a clean worktree on that machine (its worktree copy carries a
built `public/poster/`), so they are a machine artefact, not this change.

Weekly round: a dry run (`--dry-run --no-look`, scratch state) completed and
its report includes: "Screen data checks: 4413 findings (634 faults); pins
7/8 as expected." (7/8 on that day's run, before the pin-radius correction
above.) The data step is one step inside the round's try block; a failure
there becomes one report line and cannot stop the round.

CI timing: with `public/data` present the job is the 297 s above plus
checkout and `npm ci` — about 6 minutes, under the ten-minute bar. When the
checkout has no built data the workflow builds it first (`npm run build:data`,
not timed here); to stay under ten minutes it also runs only the families
whose inputs changed (see `.github/workflows/screen-data.yml`).
