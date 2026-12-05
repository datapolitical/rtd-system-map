# Cross-zoom bus claim checks (work in progress)

See [the dated validation](validation.md) for the captured scan's deduplicated
counts, independently remeasured confirmations, controls and evidence gaps.
Fresh reports include `summary.findings`, ranked groups with all raw
source/zoom/index references and separate confirmation classifications.

This is a preliminary offline check, not an exhaustive list of false claims.
It reports **candidates** for corridor, terminal, route-label, connection,
meeting, branch and loop discrepancies, plus routes for which needed evidence is missing. The topology
pass is experimental: source shapes may not share noded vertices, and a
geometric intersection does not establish a transfer. It does not yet check
all possible connections between routes, shared-street topology or actual on-screen label
placement. `meetings` compares routes at shared drawn endpoints; it cannot
infer a transfer, and geometric crossings without a shared endpoint are not
covered. Corridor intervals are compared along the whole line, including
short deviations between vertices. A
discrepancy is not by itself proof that the coarse drawing is wrong: the
closer drawing and GTFS can disagree with each other. Do not use the count as
a count of verified faults.

`ranking` is a suggested review order for the candidates, not a verdict. It
places visible end marks first, followed by selected-route corridor candidates
that disagree with both sources where the closer drawing and GTFS agree, then selected-route topology, other selected
routes, labels, and ordinary-stroke candidates. Within a tier it sorts by the
largest reported span or source distance. A long distance is only a proxy for
potential rider impact; verify the actual claim and placement before filing it
as a confirmed fault. Each entry points back to its detailed candidate by
source, zoom pair and index.

For a corridor, `fineGtfsDistanceM` measures from the nearest point on the
closer drawing to GTFS. A small value supports the closer drawing locally; a
large value means the two sources disagree and needs separate investigation.

For a same-route connection, the topology check searches for both endpoints
in connected components of the finer and GTFS graphs. It reports a candidate
when the endpoints are present but have no common component, and separately
records endpoint evidence it cannot locate. Its `claimSpanM` is the distance
between the asserted endpoints, not a measured gap between graph components.

`corridors` examines ordinary bus strokes by their built route memberships;
wide drawings may not visibly label those memberships. `pickedCorridors`
separately examines the route-line overlay drawn when a rider selects a route.
Treat the former as a visible route claim only where a label, connection or
other displayed context establishes it. The corresponding topology results
are `topology` and `pickedTopology`.

Run against a build directory and the exact GTFS zip used for that build:

```sh
npm run --silent check:cross-zoom -- /path/to/built/data /path/to/gtfs.zip
```

For drawings made by a different checkout, pass the absolute path to that
checkout's `public/js/sheets/style.js` as a third argument. The checkout must
contain the build scripts, so the check can verify their fingerprint against
`sheets.json`. It checks the GTFS archive against the SHA-256 in `meta.json`.
The report records a hash for each input file and a combined fingerprint; the
existing `sheets.json` drawing fingerprint covers only the opening drawing.
The `RTD_GTFS_ZIP` environment variable can supply the archive when no second
argument is passed. The output is JSON; distances and tolerances are ground
metres and the nearby stop is a reference, not an assertion that the fault is
at that stop. Corridor tolerance is two CSS pixels at the coarse zoom; the
terminal, label and topology candidate tolerance is eight. The wider corridor
tolerance of eight pixels missed the screenshot's route 135 detour on the
widest drawing. For
a branch or loop, the distances are to the nearest graph branch or loop center,
not to the nearest route stroke; null means none was found in that graph.

The screenshots have no recorded camera positions or exact zooms. The four
small extracts in `fixtures/` preserve the recovered marks, strokes and
matching-feed evidence for the circle and three corridor detours, without the
private screenshots. Their screenshot-to-ground matches are approximate.
The three additional selected-route controls bring coverage to all seven
verified examples in #310. Each scan verifies all pins listed in `fixtures/known.json` before processing
the requested build, and fails if a cross-zoom pin has no control or is missed.
Run the focused controls alone with:

```sh
node --test test/cross-zoom-geometry.test.mjs
```

The historical `check:recall` suite only scores its frozen Classic builds; it
does not score this current-map fixture or establish zoom-map acceptance.

## Coverage regression check

Compare two complete builds made from the same source and GTFS archive:

```sh
node qa/cross-zoom/coverage.mjs /path/to/before/data /path/to/after/data /path/to/matching-gtfs.zip
```

The command verifies the route-source bytes and the GTFS archive hash against
both builds before checking every available drawing. It samples the built RTD
route geometry at up to 150 projected metres and compares each point with the
same route's ordinary bus strokes within two screen pixels. For each route it
reports the missing samples before and after, newly missing samples, and
recovered samples. Inspect newly missing samples even when the total improves:
recoveries elsewhere can hide a loss. The frozen route 76 test captures one
such loss from the rejected distance-cap trial.

This is a sampled coverage control, not a test of labels, terminal marks,
frequency weights, topology or appearance. The route geometry is the source
being sampled; the matching GTFS hash establishes build provenance, not an
independent measurement of every sample against GTFS.

## Bus end marks (removed 2026-12-04, #309)

Drawings no longer carry `bus-end` features, so the terminal comparison finds
nothing on them and its zero is not evidence about where lines end. It is kept
to score drawings made before the removal. `test/bus-ends.test.mjs` fails if a
drawing or a style layer puts a mark on a bus line's end again.
