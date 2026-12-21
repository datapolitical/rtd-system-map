# #997 Share: theme-color and the preview picture

Both parts of the issue are fixed. No map drawing changed.

## 1. theme-color

- `public/index.html` now serves a light/dark pair for the browser bar before any
  script runs (a preview bot runs none):
  `<meta name="theme-color" content="#f5f3ef" media="(prefers-color-scheme: light)">`
  and the dark one with `#0e141d`. The values are the page's own `--ground`
  tokens; `test/theme-color.test.mjs` ties them to `PALETTES` so they cannot
  drift from the themes.
- A script after the stylesheet replaces the pair with one tag carrying the
  shown theme's `--ground` (read from CSS, not typed), so a saved or linked
  choice that differs from the device's theme wins. `main.js` updates every
  theme-color tag when the rider switches theme in the app.

Evidence, 390 x 844, real data on disk, Chromium:

- `before.json` (HEAD): with JavaScript, dark shows `#0e141d`; the preview-bot
  fetch gets only `<meta name="theme-color" content="#f5f3ef">`.
- `after.json` (this branch): light shows `#f5f3ef`, dark `#0e141d`, matching
  `--ground` in each; the bot fetch gets both media tags.
- `live-before.txt`: the live page fetched as `facebookexternalhit/1.1` today
  still carries the single light tag (nothing is deployed from this job).
- `before-{light,dark}.png`, `after-{light,dark}.png`: read by me; the pages are
  light and dark as before. A page screenshot has no browser toolbar, so the
  bar colour itself is the meta value recorded in the JSON, not a pixel.

`qa/theme.mjs` passes its palette/meta checks in both themes and through every
zoom toggle. It then stops at its lower-right placement assertion at 393 x 760
(the theme button overlaps another control); the same assertion fails at HEAD
with this change stashed, so it is pre-existing and unrelated.

## 2. Sharing docs

`docs/sharing.md` said `docs/social-preview.png` was the link-preview card, but
the page serves `public/og.png` (1200 x 630, the map picture the build takes).
The doc now names `public/og.png` as the served preview, says how it is made and
versioned, and keeps `docs/social-preview.png` as the separate 1280 x 640
designed card for the repository page and posts. `DESIGN.md` already specifies
the map picture, so the doc changed, not the served picture.

## Tests

- `node --test test/theme-color.test.mjs`: 3 pass with the fix; with it stashed,
  2 fail (the media pair and the doc) and the token guard passes.
- `npm test`: final run 2218 tests, 2214 pass, 0 fail, 4 skipped. (An earlier run
  had one failure that did not reproduce in two later runs.)

## Files changed

`public/index.html`, `public/js/sheets/main.js`, `docs/sharing.md`,
`test/theme-color.test.mjs`, and this evidence folder.
