# QA checks

Start with [operate/README.md](operate/README.md): the runbook names each
command's tier, prerequisites, cost, gate and limits. Its generated
[coverage matrix](operate/COVERAGE.md) maps every registered rule and the A-K
fault classes to the check and pin/plant that exercise them, and lists the
classes no current evidence measures. The #314 research catalogue of 39
rider-visible fault classes, with recall evidence and ranked gaps, is
[314-coverage/REPORT.md](314-coverage/REPORT.md).

The browser checks are Playwright suites (`npm run check`); this folder also
holds the no-browser, data-level checks. Each script's header says what it
reads, what it reports, and how it exits.

## Where things are

Start with the check that matches your change. The list below is the map of
the folder, not a requirement to run everything.

| Folder or file | What it is |
|---|---|
| `checks/` | The current sheet map's browser checks (`npm run check`). See its README. |
| `evaluation/` | Fingerprinted evidence, the rubric verdict and `npm run evaluate`. |
| `screen/` | The screen suite: browser captures plus no-browser truth, colour, shape, relations and steady checks. |
| `recall/` | Detector recall against known and planted faults (`npm run check:recall`). |
| `frequency.mjs`, `accuracy.mjs`, `departures.mjs` | Data checks: drawn weight against GTFS, route geometry, and stop timetables. |
| `search.mjs`, `panel-route.mjs`, `theme.mjs`, `a11y.mjs`, `labels.mjs`, `wholecheck.mjs`, `sheets.mjs` | Current page checks for search, route panels, themes, accessibility and labels. |
| `cross-zoom/`, `journeys/` | Current evaluation work: cross-zoom claims and rider journeys. |
| `perf/` | Page-speed measurements. Not checks; nothing here runs in CI. |
| `lib/` | Shared helpers for the checks above. |
| `classic/`, `drawn/` | Historical Classic renderer and frozen-build regression fixtures. |
| `BRIEF.md`, `FINDINGS.md`, `rules/`, `sweep/` | Classic-era agent brief, findings and historical coverage notes. |
| `round/`, `devicefarm/`, `fade-review/` | Maintainer and one-off tooling, not part of a normal pre-merge check. |
| `160-z14-16/`, `579-airport/`, `586-lincoln-end/`, and other issue-named folders | Evidence captured for one issue. They are a record of that work, not live checks. |

The everyday commands, in the order a pull request needs them, are in
[CONTRIBUTING.md](../CONTRIBUTING.md). `npm run check` is the current map's
browser check; `classic:*` and `classic:sweep` need the archived
application and never substitute for it.

## Frequency: do the drawn weights match GTFS headways? (#590)

```sh
npm run check:frequency                 # the check
npm run check:frequency -- --plant      # recall proof (below)
node qa/frequency.mjs --data DIR --gtfs ZIP
```

`qa/frequency.mjs` re-measures the GTFS feed with the build's own passes
(`routeFrequency`/`tierOf`, `busStretches`, `buildStreets`, `classOf` — the
rules are imported, never copied) at the build's representative dates
(`meta.json`), and compares the result with what the built data carries, in
four levels: whole-route `route_tier`/`route_wk` (exact), each bus stretch's
`tier`, each street's class/`n`/`tier`, and each sheet bus line's class/tier
(including `bus-pair` side lines). It exits 1 on any mismatch, and 2 when the
feed on disk is not the feed the build used (rebuild first).

Tolerances, stated in the script header: a class one step out is not a fault
(measured departures merged at a street's middle, and `bph` written rounded,
both move a borderline street one class); two or more classes out is. The
drawing's own licences are not judged: streets and sheet pieces too short
for re-measured run boundaries to land on them (counted as skipped), pieces
shorter than the drawing's blip taking a neighbour's class, and sheet pieces
whose class/tier any overlapping street at the same place explains (folded,
cut or gathered pieces).

Recall (`--plant`, needs the live build in `public/data`): the clean build
must pass, then three faults are planted in copies of it — a frequent route's
stretch drawn hourly, an hourly street drawn frequent on a sheet, a
part-time street drawn all-day on a sheet (targets picked on the finest
sheet by length and class, never by route number) — and each must be caught.
Unit tests on a synthetic feed are in `test/frequency-check.test.mjs`.

Other no-browser checks here: `qa/accuracy.mjs` (`check:accuracy`, geometry
against RTD's lines and GTFS shapes), `qa/departures.mjs data` (departure
tables recounted from raw `stop_times`), `qa/screen/data-checks.mjs`
(`check:screen:data`, the five data families), and `qa/recall/` (detector
recall against known and planted faults, see its README).

## Capture guards: a picture must show transit

A capture is evidence only if the map's own transit drew in it. Two capture
jobs on 12-17 saved visual before/after pictures with no transit at all, and
nothing refused them.

- `qa/lib/transit-guard.mjs` counts rendered features from the map's transit
  sources (never ground or the keep-off-controls layer) and
  `assertTransitRendered(page, { label })` throws when the count is 0, before
  a picture is saved. `qa/lib/page.mjs` runs it for every opened page,
  `qa/screen/capture.mjs` runs it in `openPage` (every `qa/checks` spec) and
  again before the rider picture in `captureView`. A view that is
  deliberately not the map passes `{ transit: false }`.
- `scripts/lib/page-stamp.mjs` checks `#poster`'s build stamp
  (`data-archives`, `data-ranges`, `data-early`) against
  `public/tiles/archives.json`. `public/index.html` is tracked with a stamp
  from an older build, while `public/tiles` can be the current build, so the
  page asked for archives that were not on disk (PMTiles "wrong magic") and
  only controls drew. `qa/perf/serve.mjs`, `qa/perf/serve-range.mjs`, the
  poster build server and `scripts/lib/serve-page.mjs` (the dev server's
  serving copy) strip a mismatched stamp (the page then reads this build's
  `archives.json`) without editing tracked `public/index.html` (#1070);
  `prepareStamp(..., { mode: 'fail' })` throws instead, for a build that must
  not ship a stale stamp.
- `node qa/capture-guard-proof.mjs` proves both: the transit gate passes at
  z13 Union and refuses the same page with transit blocked, and a stale stamp
  fails loudly while a fresh one passes. Unit tests are
  `test/transit-guard.test.mjs`, `test/page-stamp.test.mjs` and
  `test/prepare-page.test.mjs`.

## A job preamble that reliably serves a map with transit

Copy this into a command job that runs checks or captures. It builds the
gitignored data and tiles when they are missing, keeps the served `#poster`
stamp in step with them, and serves through `node scripts/dev.mjs` (which also
recuts tiles cut by older code) instead of calling `npx wrangler pages dev`
directly.

```sh
set -euo pipefail
[ -d node_modules ] || npm ci --ignore-scripts --no-audit --no-fund
bash scripts/job-prepare.sh          # public/data + public/tiles when missing
NODE_OPTIONS=--max-old-space-size=4096 node scripts/dev.mjs > /tmp/dev.log 2>&1 &   # wrangler pages dev on 8788
DEV_PID=$!
trap 'kill -TERM $DEV_PID 2>/dev/null || true; wait $DEV_PID 2>/dev/null || true' EXIT
ready() {
  curl -sf http://127.0.0.1:8788/ >/dev/null &&
  curl -sf http://127.0.0.1:8788/tiles/archives.json | node -e 'let s="";process.stdin.on("data",(d)=>s+=d).on("end",()=>{const m=JSON.parse(s);if(!m.archives?.length)process.exit(1)})'
}
for i in $(seq 1 90); do ready && break; sleep 1; done
ready || { tail -30 /tmp/dev.log; curl -sS -D - http://127.0.0.1:8788/tiles/archives.json | head -c 300; exit 1; }
```

Start `node scripts/dev.mjs` directly, not `npm run dev`: killing the `npm`
PID leaves `wrangler` holding port 8788, so the next attempt's `curl /` gets
the old server's answer while its own recut rewrites the tiles. The trap sends
TERM to that node process, which forwards it to its wrangler child, and waits
for it to exit cleanly. Wait for
`/tiles/archives.json` to parse with archives, not just `/`: Pages answers a
missing file with the front page and HTTP 200, so an HTML manifest passes a
plain `curl -sf /`.

`scripts/dev.mjs` serves a copy of `public/` from `.wrangler/serve`: every
entry is linked, and `index.html` is a copy with a stale `#poster` stamp
stripped. The preamble therefore never edits tracked `public/index.html`, so a
later `npm test` in the same job sees the committed page (#1070).

Run `npm run build:sheets` first only when the job changes drawing code; it
redraws the sheets and rewrites the stamp to match the new build. Do not run
`npm run build` alone and then serve: it recuts tiles without re-stamping, and
do not bypass `npm run dev` with a bare `wrangler pages dev`, which skips both
the stale-tile recut and the stamp check. Every capture asserts rendered
transit features > 0, so an empty map fails the job instead of being saved.
