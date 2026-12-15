# PR #814 rail-margin halo — before/after evidence

Change: `bridge-under` halo in `public/js/sheets/style.js`, bus-width **+5 → +1.6**
(PR #814, merged `824268e7`). Before = pre-fix checkout `824268e7^` (+5, verified in
the served file and in-page layer paint); after = main (`824268e7` + capture scripts, +1.6).
Same built data/tiles (`scripts/job-prepare.sh` reuse + `node scripts/tiles.mjs` recut,
`?tiles=loose`), iPhone 14 Chromium, light + dark. Jobs 1487 (after) / 1488 (before),
two separate checkouts — in-job file swaps (1475/1478/1481) produced byte-identical
pairs and were discarded.

Framings (from Chris's screenshots):
- Empower: `14/39.742/-105.0215` — Empower Field upper right, Decatur–Federal where
  Federal Blvd passes under the W line centre-bottom (Knox just off the left edge).
- Union: `14.8/39.758/-104.996` — Union/A corridor, 52/FF/RX bus passing under A/G/N.

Transit present in every shot (`qa/814-halo/count.py`, saturated px): 100k–170k per view.

| pair | before md5 | after md5 | diff px |
|---|---|---|---|
| empower-dark | 16e7cc094fb0c6edf0413dd7cddfb87c | 8f6785ec5382b636a513cee515787e9e | 609 |
| empower-light | 707c37be96a8cc8628f8482ff6251fa6 | addc622cc0c5c9113aeacdf7bb8913b3 | 611 |
| union-dark | 9b06265aa49cfcf85800029354e009a3 | 78ce9e960149a7aa6571f05228432630 | 3300 |
| union-light | 70ccb5ec40ef9182316d29ab3a3f6a9c | 1e6b7a60c5795983f50cfc195629459e | 3386 |

Saturated px also rise slightly after (less bus ink erased by the halo):
empower-dark 100036→100405, empower-light 101577→101942,
union-dark 146682→146806, union-light 170011→170135.

## Reading (all 8 PNGs read by the agent)

- **Margin gap reduced.** Before, a wide break of bare ground surrounds the rail
  wherever a bus passes under: Federal Blvd's blue line is cut well clear of the teal
  W line at Decatur–Federal, and the pink 52/FF line stops well short of the
  A/G/N corridor at Union. After, the bus line runs up close to the rail ink on both
  sides — only the rail's own rim separates them.
- **Rail rim still legible.** The parallel rail lines (W alone at Decatur; G/N/A fan
  at Union) stay apart and readable in both themes; the fix removed only the halo's
  extra ground, not the rim.
- **No bus line hidden.** Every crossing bus (Federal 31, 52, FF, RX) remains
  continuous to the rail edge on both sides in the after shots, light and dark.

Principles (docs/principles.md):
5. "The map is calm, not crowded. A mark is there because someone looking at that
   much of the city needs it" — the +5 halo was a mark earning nothing; +1.6 (the bus
   street's own rim) is the minimum that reads as passing under.
6. "The map looks designed by a person: even packs, clean branches, lines that end
   together" — crossings now read as one designed junction instead of a padded gap.
