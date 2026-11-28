# Cross-zoom bus claim checks (work in progress)

This is a preliminary offline check, not an exhaustive list of false claims.
It reports **candidates** for corridor, terminal, route-label, branch and loop
discrepancies, plus routes for which needed evidence is missing. The topology
pass is experimental: source shapes may not share noded vertices, and a
geometric intersection does not establish a transfer. It does not yet check
connections between routes, shared-street topology or actual on-screen label
placement. Corridor intervals are compared along the whole line, including
short deviations between vertices. A
discrepancy is not by itself proof that the coarse drawing is wrong: the
closer drawing and GTFS can disagree with each other. Do not use the count as
a count of verified faults.

`corridors` examines ordinary bus strokes by their built route memberships;
wide drawings may not visibly label those memberships. `pickedCorridors`
separately examines the route-line overlay drawn when a rider selects a route.
Treat the former as a visible route claim only where a label, connection or
other displayed context establishes it.

Run against a build directory and the exact GTFS zip used for that build:

```sh
npm run --silent check:cross-zoom -- /path/to/built/data /path/to/gtfs.zip
```

For drawings made by a different checkout, pass the absolute path to that
checkout's `public/js/sheets/style.js` as a third argument. The checkout must
contain the build scripts, so the check can verify their fingerprint against
`sheets.json`. It checks the GTFS archive against the SHA-256 in `meta.json`.
The `RTD_GTFS_ZIP` environment variable can supply the archive when no second
argument is passed. The output is JSON; distances and tolerances are ground
metres and the nearby stop is a reference, not an assertion that the fault is
at that stop. Corridor tolerance is two CSS pixels at the coarse zoom; the
terminal, label and topology candidate tolerance is eight. The wider corridor
tolerance of eight pixels missed the screenshot's route 135 detour on the
widest drawing. For
a branch or loop, the distances are to the nearest graph branch or loop center,
not to the nearest route stroke; null means none was found in that graph.

The screenshots have no recorded camera positions or exact zooms. The three
small extracts in `fixtures/` preserve the recovered marks, strokes and
matching-feed evidence for the circle and two corridor detours, without the
private screenshots. Their screenshot-to-ground matches are approximate.
Each scan verifies all pins listed in `fixtures/known.json` before processing
the requested build, and fails if a cross-zoom pin has no control or is missed.
Run the focused controls alone with:

```sh
node --test test/cross-zoom-geometry.test.mjs
```

The historical `check:recall` suite only scores its frozen Classic builds; it
does not score this current-map fixture or establish zoom-map acceptance.
