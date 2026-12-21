# 2026-12-21: completed PMTiles ranges are kept in memory, so a recreated tile is not re-downloaded

Issue #1090. During a slow-4G zoom the drawing handoff drops a drawing's
tiles as the camera leaves its band; when the tile is asked for again, the
loader read the same archive range from the network a second time
(`ground-street-sw`'s 52,562-byte range twice, `ground-overview`'s 12,970-byte
range twice: ~65 KB light / ~85 KB dark, 10-12% of the sweep's PMTiles bytes).
The in-flight read was already shared (the loader's `inflight` map); a
*completed* range was not kept anywhere in the page. The service worker's range
cache answers repeat visits, but a first visit has no controller yet, and the
sweep that found this blocks service workers.

Decision (`public/js/sheets/pmtiles.js`): `warmedFetchSource` keeps every
completed range in a `RangeCache`, and `createLoaderFromManifest` shares one
cache across all of a page's archives. Entries are keyed by archive URL plus
range - the header range `bytes=0-16383` exists in every archive, so a key
without the URL hands one archive another's bytes (caught in review by the
two-archive test). The cache is bounded by bytes (16 MiB) and evicts least
recently used first: a phone cannot hold every range a session reads. A
whole-file answer still supersedes it (`whole`), and a warmed opening range is
kept too.

Evidence: `test/pmtiles-range-reuse.test.mjs` (the recreated tile reads no
range again; concurrent reads share one; two archives never cross; the budget
evicts), and `qa/1090-range-reuse/REPORT.md` (the slow-4G sweep, both themes:
duplicate range downloads 11/17 before, 0/0 after; landing time unchanged).
