# Issue #597 — route numbers on a bend or a hall

## What was wrong

- Westminster z16: "72" was set round the curve of its street, a tiny rotated
  number, nearly unreadable (`shots-before/westminster-z16-light.png`).
- Civic Center z15: "1" sat on the hall rectangle's south edge, so it read as
  the hall's label (`shots-before/civic-z15-light.png`).

## The rule that now drops or moves a number

In `drawSheet` (`scripts/lib/sheets.mjs`), the `ok` test given to `labelRuns`
for route numbers now also requires:

- `straightEnough(path)`: every segment of the stretch the figures are set on
  stays within 25° of the stretch's chord. 25° is the page's own
  `text-max-angle` (public/js/sheets/style.js), so past it the figures would
  start to fan round the bend.
- `onHall(path, rows)`: none of the glyph-side sample points of the stretch
  (`beside`, i.e. the offset where the figures sit) is inside a drawn hall's
  ring. The street centreline itself is skipped, so a street that merely
  touches or ends on a hall wall still keeps its number.

`labelRuns` still tries every other stretch it has for that list; a number
moves to a straight stretch of its own street when one is offered, and drops
when none is.

## Pictures

- `capture.mjs` — 390x844 Chromium, light and dark, real built RTD data on
  disk, Live off, z15 and z16. Places: Civic Center, Westminster (the two
  reported), Union Station and Downtown Boulder (the two held out).
- `shots-before/` and `shots-after/` — 16 PNGs each, plus `index.json` with
  the zoom actually reached.
- Read after: Civic z15/z16 light+dark, Westminster z15/z16 light+dark,
  Union z15/z16 light and z16 dark, Boulder z15/z16 light and z16 dark.
  The two faults are gone in both themes; the held-out places keep their
  route numbers, and none stands on a hall.
- Both sets are the same dev server with `?tiles=loose` (tiles cut from the
  build on disk). The local `wrangler pages dev` does not answer HTTP byte
  ranges, so packed PMTiles abort with "Server returned no content-length
  header or content-length exceeding request"; the loose tiles avoid it.

## Test

`test/sheets.test.mjs`: "a route number is not set on a tight bend, and one on
a hall is not the hall's label (#597)" builds an L-shaped street with route
72 (0 labels), a straight street beside a hall with route 1 (0 labels), and
the same street on open ground (1 label).

- Without the new gate: 125 pass, 1 fail (the new test).
- With it: `node --test test/sheets.test.mjs test/no-map-serialize.test.mjs`
  — 128 pass, 0 fail.

## Full unit run

`npm test` — 1626 tests, 1620 pass, 3 fail, 3 skipped. None of the three is
this change:

- `lettering-plan.test.mjs` #585 and `pages.test.mjs` #848 read the local
  `public/data`, built 2026-11-22. #585's place was pinned in `9fbc244`
  (2026-11-28), after that data build; #848 compares the committed
  `index.html` drawing against the same older data. Both are data age.
- `pmtiles-startup.test.mjs` #924 fails with `offline`, the same local
  packed-tile limitation noted above.

## Servers and build

- Base `ba2224b`, branch `jobs/755`. `npm run build:sheets` on this machine
  (real RTD data on disk); `public/data` and tiles are ignored by git, and the
  tracked build products it touched (`public/index.html`, icons, `og.png`)
  were restored to HEAD so no local-build stamp or archive name is committed.
- Dev server `PORT=8788` (PID 40051) was stopped by exact PID; port 8788 is
  free. `dev:live` was not started. No `npm ci`/`npm install`, no PR, no
  deploy.
