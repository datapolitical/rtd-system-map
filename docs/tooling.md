# Tooling reference

This page lists the commands and tools a contributor uses. It is a reference
to search, not a tutorial. Start with [CONTRIBUTING.md](../CONTRIBUTING.md)
for the first-change path.

## Everyday commands

| Command | What it does | When to run |
|---|---|---|
| `npm install` | Installs dependencies, copies MapLibre and the font into `public/vendor/` | Once per fresh clone |
| `npx playwright install chromium` | Installs the browser the checks use | Once per fresh clone |
| `npm test` | Unit tests, plain Node, no browser | Before every commit |
| `npm run build:data` | Downloads RTD's public data into `public/data/` | When you need fresh data to test a drawing change |
| `npm run dev` | Serves the site at `http://127.0.0.1:8788` | While developing; keep running in one terminal |
| `npm run dev:live` | Starts the Live relay on 8789; the site finds it automatically | When testing Live features |
| `npm run check` | Current sheet map: health, interactions, old-link redirects (Chromium, light and dark) | Before opening a pull request that changes the map |
| `npm run check:a11y` | Accessibility checks | When your change affects the interface |
| `npm run check:sheets` | Longer sheet-map regression checks | For drawing changes that need deeper regression |

## Build tooling (`scripts/`)

The build runs on the maintainer's machine. A contributor runs only the
parts needed to test a change.

| Script | Purpose | Contributor use |
|---|---|---|
| `scripts/build-data.mjs` | Discovers RTD's ArcGIS layers, downloads GTFS, writes `public/data/` | Run via `npm run build:data` |
| `scripts/lib/sheets.mjs` | Draws the five sheets (scales 8.75, 10, 12, 14, 16) | Edit for drawing changes, then `npm run build:sheets` |
| `scripts/sheets.mjs` | Writes `public/data/sheet-*.geojson` from the drawn sheets | Run via `npm run build:sheets` |
| `scripts/tiles.mjs` | Cuts sheets, routes and basemap into `public/tiles/` | Run via `npm run build:sheets` or `npm run build:data` |
| `scripts/pack-tiles.mjs` | Packs tiles into PMTiles archives | Run via `npm run build:sheets` |
| `scripts/poster-build.mjs` | Records the opening view for the first paint | Run via `npm run build:sheets` |
| `scripts/live-tiles.mjs` | Writes the Live relay's tile grid | Run via `npm run build:data` |
| `scripts/vendor.mjs` | Copies MapLibre and the font into `public/vendor/` | Runs automatically via `postinstall` |
| `scripts/basemap.mjs` | Prepares the committed OpenFreeMap basemap | `npm run build:basemap` if basemap changes |
| `scripts/basenames.mjs` | Plans the ground's place names (`public/data/basenames.json`), which `scripts/tiles.mjs` bakes into the ground tiles | Runs in `npm run build:data` and `npm run build:sheets` before the tiles; `npm run build:basenames` alone to replan |
| `scripts/decisions.mjs` | Builds `docs/decision-log.md` from `docs/decisions/` | `npm run decisions` after adding a decision file |
| `scripts/dev.mjs` | Runs the dev server (`site`) or Live relay (`live`) | `npm run dev` or `npm run dev:live` |
| `scripts/deploy.mjs` | Runs the publish check and uploads to Cloudflare Pages | Maintainer only (`npm run deploy`) |
| `scripts/publish-check.mjs` | Verifies the built data matches the code that produced it | Runs inside `npm run build` |
| `scripts/qa-heavy.sh` | Wrapper that serializes heavy QA scripts under a memory cap | Prefixes heavy check commands |

## Check tooling (`qa/`)

| Command | What it checks | Notes |
|---|---|---|
| `npm run check` | Browser health, route selection, theme switch, reload, Escape, old links | Needs `npm run dev` running |
| `npm run check:a11y` | Accessibility (axe-core) | Needs `npm run dev` |
| `npm run check:sheets` | Sheet regression (no browser) | Compares built sheets to committed expectations |
| `npm run check:recall` | Detector recall against known and planted faults | Heavy; runs via `qa-heavy.sh` |
| `npm run check:frequency` | Drawn frequency tiers against GTFS | No browser |
| `npm run check:accuracy` | Route geometry against RTD lines and GTFS shapes | Heavy; runs via `qa-heavy.sh` |
| `npm run check:screen` | Screen suite: captures, colour, shape, relations, steady | Heavy; runs via `qa-heavy.sh` |
| `npm run check:evidence` | Fingerprinted evidence for evaluation | Heavy; runs via `qa-heavy.sh` |
| `npm run check:cross-zoom` | Cross-zoom corridor claims | |
| `npm run check:journeys` | Rider journey tests | |
| `npm run check:wide-zoom` | Wide-zoom place names | |
| `npm run check:health` | Sheet health only (subset of `check`) | |
| `npm run check:interaction` | Interaction performance | |
| `npm run check:plan` | Builds the check plan for the current change | |
| `npm run evaluate` | Runs checks and prints one verdict (Accurate/Legible/Smooth) | |

### Classic and historical checks

All carry a `classic:` prefix so they stand apart from the current map's
checks. They require an explicitly selected archive server via `CHECK_URL`.

| Command | Purpose |
|---|---|
| `npm run classic:check` | Classic browser checks |
| `npm run classic:check:deep` | Classic deep checks |
| `npm run classic:baselines` | Update Classic visual baselines |
| `npm run classic:map` | Old check report |
| `npm run classic:report` | Open the Classic report |
| `npm run classic:sweep` | Old district sweep |

## Development tooling

### Parallel worktrees

Each worktree needs its own ports. Set `PORT` and `LIVE_PORT` in both
terminals:

```sh
PORT=8790 LIVE_PORT=8791 npm run dev
PORT=8790 LIVE_PORT=8791 npm run dev:live
```

`npm run check` and other check commands respect `PORT`. Explicit URL
arguments and `CHECK_URL` take precedence.

### Node version

The repository requires Node 22. This is pinned in:
- `.nvmrc` (for nvm/fnm users)
- `package.json` `engines.node` (so `npm` warns on an older major)
- CI workflows (`node-version: 22`)

### Heavy QA scripts

`check:recall`, `check:accuracy`, `check:screen`, `check:evidence`,
`check:cross-zoom`, and `check:journeys` run through `scripts/qa-heavy.sh`,
which serializes them under a machine-wide lock and a 3 GB memory cap
(`systemd-run --user --scope`). On macOS the lock and cap are skipped.

## Folder map

```
scripts/           Build tooling (run on maintainer's machine)
  lib/             Shared build logic (sheets.mjs draws the sheets)
  dev.mjs          Dev server and Live relay entry points
qa/                Check tooling
  checks/          Current map browser checks (npm run check)
  screen/          Screen suite (captures, truth, colour, shape)
  recall/          Detector recall (npm run check:recall)
  frequency.mjs    Frequency data check
  accuracy.mjs     Geometry data check
  evaluation/      Evidence and verdict (npm run evaluate)
  classic/         Archived Classic checks (classic:* prefix)
  operate/         Runbook and coverage matrix
live/              Live relay (Cloudflare Durable Object)
functions/         Pages Functions connecting site to relay
refresh/           Hourly watcher (maintainer's machine)
public/js/sheets/  Client-side map code (plain ES modules)
public/js/panel/   Route/stop/place panels
public/js/live*.js Live client code
test/              Unit tests (npm test)
```

## Quick reference: which command for which change

| Change type | Commands to run |
|---|---|
| Drawing rule or label | Edit `scripts/lib/sheets.mjs`, then `npm run build:sheets`, `npm run dev`, `npm run check` |
| Interface or panel | Edit `public/js/sheets/` or `public/js/panel/`, then `npm run dev`, `npm run check`, `npm run check:a11y` |
| Live vehicles or relay | Edit `public/js/live*.js` or `live/src/`, then `npm run dev`, `npm run dev:live`, `npm run check` |
| RTD data fetching | Edit `scripts/build-data.mjs` or `scripts/lib/`, then `npm run build:data`, `npm run dev`, `npm run check` |
| Browser or data check | Edit `qa/`, then `npm run check` (or the specific check) |
| What the map should show | Search [DESIGN.md](../DESIGN.md) |

## Related documents

- [CONTRIBUTING.md](../CONTRIBUTING.md) — First-change path and required checks
- [README.md](../README.md) — Run it, layout, automation
- [docs/architecture.md](architecture.md) — Build pipeline stages and where to change what
- [docs/development.md](development.md) — Branches, worktrees, heavy QA, job runner pitfalls
- [qa/README.md](../qa/README.md) — QA folder map and frequency check details
- [DESIGN.md](../DESIGN.md) — Full specification (search for the part you're changing)