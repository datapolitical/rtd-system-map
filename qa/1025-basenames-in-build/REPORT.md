# #1025: the place-name plan now reaches the drawn map

`build:basenames` was a standalone script, so the deploy build
(`npm run build:data`, also `build:sheets`) cut the ground tiles with no
`public/data/basenames.json` to bake: every place drew at its centre and the
planned centres and sides never reached riders. Both builds now run
`scripts/basenames.mjs` before `scripts/tiles.mjs`, and the publish check
requires the plan, with names, planned on the ground `basemap/` holds.

Reproduce with `qa/1025-basenames-in-build/run.sh`. It serves this
worktree's real build (mini's live `public/data`, the committed basemap) in
Chromium at 390x844:

- **before**: `node scripts/tiles.mjs` with no `basenames.json` (what the
  deploy build made until now).
- **after**: `npm run build:basenames && node scripts/tiles.mjs`.

Each label has `index.json`: the place names MapLibre actually rendered and
the transit line features drawn, read back from the page.

| view | before | after | transit features |
|---|---|---|---|
| Denver, z8.75, light | LAKEWOOD, PARKER | AURORA, BROOMFIELD, DENVER, LAKEWOOD, LONGMONT, PARKER, THORNTON | 2647 both |
| Aurora, z8.75, light | PARKER | AURORA, DENVER, LAKEWOOD, PARKER, THORNTON | 2355 both |
| Denver, z8.75, dark | LAKEWOOD, PARKER | AURORA, BROOMFIELD, DENVER, LAKEWOOD, LONGMONT, PARKER, THORNTON | 2509 both |
| Aurora, z8.75, dark | PARKER | AURORA, DENVER, LAKEWOOD, PARKER, THORNTON | 2217 both |

Read by eye in the PNGs: before, DENVER and AURORA are absent from their own
views; after, both are lettered where they belong (DENVER across its
downtown, AURORA to the east), in light and dark, with no transit line lost
and no label struck through. The tile build bakes 8,721 ground place
features from the plan (`tiles: baked centre+side into ...`).

The page's 404s for `/deploy-manifest.json` and `/faults` in this local
capture are expected: neither is part of a worktree build.
