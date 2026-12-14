# #187 sharing kit: captures

The kit is in `docs/sharing.md`, with the four phone screenshots in
`docs/sharing/`. These are the same files, kept here as the QA evidence.

- Data: the current built real data already on disk (`public/data`, built
  2026-12-12T20:18:04Z), served locally on port 8788. No `build:data` was
  needed.
- Browser: Chromium (Playwright `chromium`), 390 x 844 CSS px, device scale
  factor 2, software GL. Light and dark, real service workers blocked.
- Views: the page's own opening view (zoom 10); downtown at zoom 12, centred
  on the one hub station in the built data and shifted west a little so the
  station names at the left edge stay whole.
- Pictures read by me: `opening-light.png`, `opening-dark.png`,
  `downtown-light.png`, `downtown-dark.png`. All four show the live interface,
  readable labels, the "Unofficial. Data: RTD..." line, and no personal name.
  The downtown pair shows Union Station's line letters and route numbers beside
  their streets.
- Regenerate after a drawing or data change:
  `PORT=8788 node qa/187-sharing/capture.mjs`.
- Manifest: `qa/187-sharing/manifest.json` (view, theme, file, actual camera).

No production code changed. `npm test`: 1731 pass, 0 fail (the first run had
2 environment failures because the ignored `public/vendor/pmtiles.mjs` was
missing; `node scripts/vendor.mjs` restored it). The only remaining step in
the issue is Chris's approval of the text and pictures; the name decision is
already recorded as "no name".
