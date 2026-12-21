# 2026-12-21: A clean built checkout has a clean build stamp (#1045)

A GitHub Actions run of the live deploy built `main`, then `scripts/deploy.mjs`
stamped `public/deploy-manifest.json` with `dirty:true`, though the runner's
checkout was clean. `npm run build:data` rewrites tracked generated files
before `deploy.mjs` reads `git status --porcelain`: the opening view and its
stamps in `public/index.html`, the sharing image `public/og.png`, the icons
and manifest, the printable card and slide in `public/share`, and the relay's
`live/src/tiles.json`. Eight of them had different bytes on that runner
(`public/icons/icon-maskable-512.png`, `public/index.html`, `public/og.png`
and the five files in `public/share/`); the others can differ on another
Chromium or data build. Separately, `scripts/bundle-first.mjs` ran its CLI
footer on import, so the publish check inside `deploy.mjs` rewrote
`public/js/sheets/first.js` before comparing its committed bytes.

`scripts/deploy.mjs` now exports `BUILD_GENERATED` (those tracked files the
build rewrites) and `uncommittedChanges()`, which filters `git status
--porcelain` lines and ignores only plain worktree modifications (` M`) to
paths in that list. Staged changes, deletions, renames, untracked files and
edits to any other path still count as dirty, and the failure lists the
offending paths. `scripts/bundle-first.mjs` now runs its CLI only when
invoked as the entry point.

`.github/workflows/deploy.yml` keeps `--allow-dirty` for now so the live
deploy keeps working; a follow-up can remove it once a live run shows
`dirty:false`. Docs: `docs/upkeep.md`, "Deploying" and "What has broken
before".

Evidence:

- `test/deploy-dirty.test.mjs` pins `BUILD_GENERATED` and covers a clean
  checkout, generated-only plain edits, edits to other paths, deletion,
  staging, rename and untracked files, and importing `bundle-first.mjs`
  without rewriting `first.js`. On the old code the test failed (missing
  exports; then the import rewrote `first.js`); on the fix all six pass.
- In a clean clone of the fixed commit, with the prepared build inputs copied
  from the live build, `npm run build:sheets` rewrote generated tracked files
  and `node scripts/deploy.mjs --dry-run` wrote a manifest with
  `"dirty": false`. Editing `README.md` made the same dry run refuse the
  deploy and list `README.md` as dirty.
- `npm test`: 2230 pass, 1 skipped, 0 fail.
