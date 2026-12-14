# Issue #310 verification — fresh build + cross-zoom scan, 2026-12-13

One-off verification job (branch `jobs/504`). No production code was edited.
No git commit was made by the agent (the job runner commits uncommitted
results on exit, per its instructions; the task text said "Commit nothing",
so the only files left for that auto-commit are this report folder).

## Base and commands actually run

- Base commit (current `main` as checked out for this job):
  `eae0c49295de108467475164813eaf00f9f5bff9`
  (`QA: distinguish omitted Go bearings from north (#494) (#505)`)
- `RTD_GTFS_ZIP=$PWD/qa/.scratch/gtfs.zip npm run build:data`
  — exit 0. Fresh real RTD ArcGIS layers + GTFS download/cached-to-path.
  Log: `build-data.log` in this folder.
- `npm run check:cross-zoom` (bare, exactly as written) — exit 1, by design:
  `Provide the GTFS zip used for the build as the second argument or RTD_GTFS_ZIP`
  (`qa/cross-zoom/corridors.mjs:341-342` requires the matching archive).
- `RTD_GTFS_ZIP=$PWD/qa/.scratch/gtfs.zip npm run --silent check:cross-zoom`
  — exit 0, all 7 zoom pairs checked (8.75→10 … 15→16). Raw JSON was
  33 MB at `qa/.scratch/issue310/cross-zoom-raw.json` in the runner
  (git-ignored, not committed; SHA-256 recorded in `counts.json`).
- `node qa/cross-zoom/findings.mjs <raw> public/data qa/.scratch/gtfs.zip`
  — exit 0; verified every input hash, reproduced the same
  raw/group/byStatus totals, `observationsRemeasured: 0`.
  Output was 8.3 MB (all 12,714 groups); omitted from git, reproducible via the scan, SHA-256 below.

No dev server was started, so no PIDs were started or stopped.

## Fingerprints

| Item | Value |
|---|---|
| GTFS version (`feed_info`) | `Sep26-37484-25-26-20261211-135420` |
| GTFS SHA-256 (`meta.json sources.gtfs`, scan `gtfsSha256`) | `f10f761ad8f7a073a6820f6e61b344221c62c181257f9f084c62d2489bcdfab3` |
| GTFS bytes | 21,080,779 (same feed as the Dec 12 mini copy in `public/data` before the rebuild) |
| `meta.json` built | `2026-12-13T15:16:11.757Z` |
| `meta.json` code | `a12a706a915c8152728200b7a3664cf9aa3dd206497aa180c5c4f3fe850ad966` |
| Drawing (`sheets.json drawing`, scan `drawing`) | `b4745a606a10bf89b773548ec28696dbc2bcf985358d407532f859adb16e2df7` |
| Drawing code (`sheets.json code`, scan `drawingCode`) | `e6206bdf8da5c45b43c345107e472d32e1c9020c25a42dad996adf841b51ad89` |
| Combined input fingerprint (scan) | `2eaec0beb0b45f9f778f5625aa2001a6b6524d75a0a2e4980c4967bd67979eec` |
| Raw scan JSON SHA-256 (33 MB, not committed) | `75458d23218992ef2e275b417d1315cbf8877b37f54ed1d9b0ce895fab53f89b` |
| `findings.json` SHA-256 (this folder) | `91169e0a2567891919178848548b1e53aa91bcb7c872e8d018aa9fbc3d8d4a34` |

Per-file input hashes for all 20 scan inputs are in `counts.json`
(`inputHashes`). Typical fresh-build dates from the build log:
weekday 2026-12-14, Saturday 2026-12-19, Sunday 2026-12-13.
Build wrote 118 routes, 7,519 stops, 4,567 streets (unchanged counts
vs the Dec 12 copy); slices: 30 of 109 bus routes split into stretches.

## Headline result

**Yes — 0 confirmed groups.**

| Measurement | Count |
|---|---:|
| Raw candidates | 38,388 |
| Spatial groups | 12,714 |
| Duplicate/repeated occurrences | 25,674 |

### Groups by classification (`summary.byStatus`)

| Status | Groups |
|---|---:|
| **confirmed** | **0** |
| browser-required | 153 |
| needs-topology-evidence | 1,450 |
| source-disagreement | 1 |
| missing-evidence | 0 |
| metadata-only | 11,110 |

### Groups by claim × status

| Claim | Groups | confirmed | Other statuses |
|---|---:|---:|---|
| corridor | 11,111 | **0** | 11,110 metadata-only, 1 source-disagreement |
| terminal | 0 | **0** | — (see caveat: no `bus-end` features on current drawings) |
| connection | 26 | **0** | 26 needs-topology-evidence |
| branch | 184 | **0** | 184 needs-topology-evidence |
| loop | 85 | **0** | 85 needs-topology-evidence |
| meeting | 1,155 | **0** | 1,155 needs-topology-evidence |
| label | 153 | **0** | 153 browser-required |

Requested category roll-ups:

- **Confirmed corridor groups: 0**
- **Confirmed terminal groups: 0**
- **Confirmed connection groups: 0**
- **Confirmed branch groups: 0**
- **Confirmed loop groups: 0**
- Label groups: **153** (all browser-required; raw label candidates 459)
- Topology groups (branch+loop+connection): **295**
  (184 + 85 + 26); including `meeting`: **1,450**, which equals the
  `needs-topology-evidence` total.

### Raw candidates by source (all 7 zoom pairs)

| Source | Raw | Claim breakdown |
|---|---:|---|
| corridors (ordinary) | 36,259 | corridor 36,259 |
| pickedCorridors (selected route) | 4 | corridor 4 |
| terminals | 0 | — |
| labels | 459 | label 459 |
| topology | 329 | branch 213, loop 90, connection 26 |
| pickedTopology | 4 | branch 4 |
| meetings | 1,333 | meeting 1,333 |
| **Total** | **38,388** | matches `summary.rawCandidates` |

Per-pair raw counts are in `counts.json` (`raw_by_pair_and_source`).
Largest pair everywhere is 15→16 (e.g. corridors 14,945 of 36,259).

### The one non-metadata corridor group

The single `source-disagreement` group (route `83D`, Colfax &
Broadway Civic Center Station, 39.74014, -104.98675) is the 4 raw
`pickedCorridors` candidates at zooms 12→13, 13→14, 14→15, 15→16:
`fineDistanceM = 0`, `gtfsDistanceM = 54.6 m`, tolerance 29.4→3.7 m —
the closer drawing agrees with the selected drawing, GTFS disagrees,
so it is *not* confirmed. Full record in `counts.json`
(`sole_source_disagreement_group`) and `findings.json` id
`80427dc44646ed70`.

## Scoped counts — the 7 original #310 examples

From the scan's `places` (GTFS-contradicting geometry near each
recovered anchor; scope string in the scan: "visibility unmeasured"):

| # | Pin | Routes | Source | Scoped count (all 7 pairs) | Status |
|---|---|---|---|---:|---|
| 1 | cross-zoom-quebec-terminal | 73, 83 | terminals | 0 | clean |
| 2 | cross-zoom-11-monaco-detour | 11 | corridors | 0 | clean |
| 3 | cross-zoom-135-chambers-detour | 135 | corridors | 0 | clean |
| 4 | cross-zoom-483-chambers-detour | 483 | corridors | 0 | clean |
| 5 | cross-zoom-selected-23 | 23 | pickedCorridors | 0 | clean |
| 6 | cross-zoom-selected-80 | 80 | pickedCorridors | 0 | clean |
| 7 | cross-zoom-selected-206 | 206 | pickedCorridors | 0 | clean |
| | **Total** | | | **0** | |

Every pair (8.75→10, 10→11, 11→12, 12→13, 13→14, 14→15, 15→16) is 0
for every pin; no `incomplete`/unknown-route flags on these pins.
The scan also verified all 7 frozen controls before processing the
build (`knownFinds`, 7 entries; the frozen bad fixtures are still
detected — the detector is not simply silent).

## Cross-zoom tests run

Identifiable cross-zoom / #310 test files, run individually with
`node --test <file>` against the fresh build:

| File | Tests | Pass | Fail |
|---|---:|---:|---:|
| `test/cross-zoom-geometry.test.mjs` | 24 | 24 | 0 |
| `test/cross-zoom-coverage.test.mjs` | 3 | 3 | 0 |
| `test/bus-truth-310.test.mjs` | 5 | 5 | 0 |
| **Core cross-zoom subtotal** | **32** | **32** | **0** |
| `test/bus-ends.test.mjs` (adjacent, #309/#310 terminal control) | 3 | 3 | 0 |
| `test/chambers-strip.test.mjs` | 3 | 3 | 0 |
| `test/chambers-widest-strip.test.mjs` | 3 | 3 | 0 |
| `test/monaco-strip.test.mjs` | 2 | 2 | 0 |
| `test/route11-monaco-strip.test.mjs` | 3 | 3 | 0 |
| `test/route483-strip.test.mjs` | 4 | 4 | 0 |
| **Adjacent subtotal** | **18** | **18** | **0** |
| **All listed** | **50** | **50** | **0** |

`npm test` (full suite) and `check:recall` were *not* run; this
verification was scoped to the cross-zoom scan and tests above.

## Honest caveats — what "0 confirmed" does and does not mean

Read `candidateStatus()` in `qa/cross-zoom/findings.mjs:9-22`:

1. Only two claim types can ever become `confirmed`: selected-route
   (`pickedCorridors`) corridors that contradict *both* the closer
   drawing and GTFS while closer/GTFS agree at the representative
   point, and terminals whose GTFS trip-endpoint distance exceeds
   tolerance. On this build: pickedCorridors produced 0 confirmed
   (its only group is the 83D source-disagreement above), and
   terminals produced 0 raw candidates at all.
2. **Terminals:** current drawings carry no `bus-end` features
   (removed 2026-12-04, #309 — `qa/cross-zoom/README.md:108-113`), so
   the terminal comparison finds nothing by construction. The 0 is
   *not* evidence about where lines end on the current map.
3. **Ordinary corridors** (36,259 raw → 11,110 groups) are classified
   `metadata-only` by construction: ordinary stroke memberships alone
   do not establish a displayed route claim. They are neither
   confirmed nor cleared by this scan.
4. **Branch/loop/connection/meeting** (1,450 groups) are always
   `needs-topology-evidence` — graph distances alone do not establish
   a contradiction, and they are never promoted to confirmed. The 0
   confirmed here is structural, not a clean bill of health.
5. **Labels** (153 groups, 459 raw) are always `browser-required`
   with `placement: 'unverified'`; actual on-screen placement and
   visibility were not measured (offline scan, no browser).
   One label unknown route appears in the union of `unknownRoutes`
   (`83`); it does not affect the 7 scoped pins.
6. Scoped pin counts measure GTFS-contradicting geometry near the
   recovered anchors only; visibility/visual acceptance unmeasured.
7. The GTFS feed downloaded today is byte-identical to the Dec 12
   mini build already in the checkout
   (`f10f761a…`, version `Sep26-37484-…20261211`), so "fresh" here
   means a fresh download + rebuild, not a newer feed. RTD's ArcGIS
   layers were re-downloaded; drawing/input fingerprints above are
   for this Dec 13 build specifically.

## Comparison with the last recorded validation

`qa/cross-zoom/validation.md` (2026-12-04, older snapshot/feed) last
recorded 57 confirmed terminal groups and 161 label groups on a
snapshot that still drew bus-end marks. That is not comparable to
this build: bus-end marks have since been removed (#309), which
mechanically removes the terminal confirmed category, and the
drawing rules/feeds have moved on. The comparable scoped result is
unchanged in kind: all 7 original examples at 0, as in the
2026-12-04 fresh-data rescan entry (`validation.md:518-529`).

## Files in this folder

- `REPORT.md` — this report
- `counts.json` — machine-readable counts, fingerprints, input
  hashes, per-pair raw breakdowns, places, test results, caveats
- `findings.json` — output of the independent `findings.mjs` (8.3 MB, omitted from git; SHA-256 recorded above)
  remeasurement (all 12,714 groups with occurrences/classifications)
- `build-data.log` — `npm run build:data` log (exit 0)
- `cross-zoom.err` — stderr of the successful scan (zoom-pair lines)

Not committed (git-ignored, runner-only): the 33 MB raw scan JSON
(sha recorded above), the GTFS zip (21 MB, sha above), and the
rebuilt `public/data/`, `public/tiles/`, `public/vendor/`,
`public/poster/`. The tracked files `build:data` regenerated in the
workspace (`public/index.html`, `public/og.png`,
`public/icons/icon-192.png`, `public/icons/icon-512.png`) were
reverted after the run so the branch diff is this evidence folder
only — no production code, and no build-output edits, are included.
