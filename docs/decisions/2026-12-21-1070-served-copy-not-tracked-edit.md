# 2026-12-21: the dev server serves a prepared copy, never edits tracked index.html

Issue #1070. `scripts/job-prepare.sh` and `scripts/dev.mjs` kept `#poster`'s
build stamp in step with the tiles by stripping a stale stamp from
`public/index.html` in place (#1015). That is a tracked file, so after the job
preamble the checkout was dirty, and a later `npm test` failed in
`test/pages.test.mjs` ("the front page asks at once for what its opening view
needs") because `data-early` was gone - for a reason unrelated to the change
under test. Jobs 2437, 2444 and 2448 hit it; 2448 restored the file by hand.

Decision: the dev server serves a prepared copy instead. `prepareServeDir`
(`scripts/lib/serve-page.mjs`) builds `.wrangler/serve` (gitignored): every
`public/` entry is a symlink, and `index.html` is a copy that `preparePage`
strips when its stamp does not match `public/tiles/archives.json`. `dev.mjs`
passes that directory to `wrangler pages dev` and removes it on exit;
`job-prepare.sh` no longer touches the page. `public/` is never written, so
`npm test` and `git status` see the committed page at any point in the job,
while the served page still falls back to this build's `archives.json` and
captures still assert transit drew.

Not changed: the stamp check itself, the #1015 guards, and the deploy-time
stamp written by `scripts/poster.mjs`.

Evidence: `test/serve-page.test.mjs` (stale stamp: served copy stripped,
tracked page byte-identical; matching stamp kept; rerun replaces the serving
set). End to end on this build: `node qa/1070-preamble/check.mjs` runs the
preamble, serves both themes at the opening view and Union Station z13 with
transit asserted (2535 / 2359 / 1417 / 1320 rendered features), confirms both
`archives.json` reads, then `test/pages.test.mjs` passes 15/15 and
`git status --porcelain public/index.html` is empty. Captures under
`qa/1070-preamble/captures/`.
