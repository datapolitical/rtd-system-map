# #1070 - the preamble no longer edits tracked public/index.html

## What changed

- `scripts/lib/serve-page.mjs` (new): `prepareServeDir` builds the dev
  server's serving directory under the gitignored `.wrangler/serve`. Every
  `public/` entry is a symlink; `index.html` is a copy, and `preparePage`
  strips `#poster`'s stamp from that copy when it does not match
  `public/tiles/archives.json`. `public/` is never written.
- `scripts/dev.mjs` serves that copy through `wrangler pages dev` and removes
  it on exit (also on SIGINT/SIGTERM, via the child's exit).
- `scripts/job-prepare.sh` no longer runs `scripts/prepare-page.mjs`.
- `scripts/lib/ports.mjs`: `devCommand` takes the directory to serve.
- `test/serve-page.test.mjs` (new): with a stale stamp the served copy loses
  `data-archives`/`data-ranges`/`data-early` while the tracked page keeps its
  bytes; a matching stamp is kept; a rerun replaces the serving set.

## Red

The old path (`preparePage` on tracked `public/index.html`) fails the new
test's key assertion: `public/index.html keeps its bytes` (it came back as
`<div id="poster" data-view="10/39/-105"></div>` instead of the original tag).
Recorded in the run log of this issue, script not committed.

## End to end: `node qa/1070-preamble/check.mjs` on this build

```
ok - dev server serves /tiles/archives.json with archives
ok - served #poster keeps data-view
ok - served #poster carries no stale stamp
ok - opening light: no page errors
ok - opening light: transit drew (2535 rendered features)
ok - opening dark: no page errors
ok - opening dark: transit drew (2359 rendered features)
ok - union light: no page errors
ok - union light: transit drew (1417 rendered features)
ok - union dark: no page errors
ok - union dark: transit drew (1320 rendered features)
ok - every capture read this build's archives.json (opening light, opening dark, union light, union dark)
ok - git status shows public/index.html unchanged
ok - test/pages.test.mjs passes (# tests 15, # pass 15, # fail 0)
```

Captures (390x844, Chromium, read by me): `captures/opening-{light,dark}.png`
and `captures/union-{light,dark}.png`. All four show the transit network
(lines, route glyphs, station names and markers) in both themes.

## npm test

2232 tests: 2228 pass, 0 fail, 4 skipped.
