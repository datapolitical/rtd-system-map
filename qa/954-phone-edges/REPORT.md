# 954 - words under the phone's buttons and cut at the screen edge

## What could be read

`gh issue view 954` cannot run in this job (its token is the guard value, and the
job rules forbid working around that), so the issue body was not read. The work
below is scoped from the issue title, "lines and labels under the phone buttons,
and words cut at screen edges", and from the repo's own standing evidence for
those two classes: the screen-check pins `p05-*` (a name under the search bar,
mode switch or attribution) and `p06-*` (a name cut by the left edge), and the
2026-12-18 screen run of those seven pin views, which measured 15 labels hidden
under the page's controls (rail letters, freeway labels, an express shield, a
bus stack) and 0 cut labels at 402 x 874.

## Change

- `public/js/sheets/keepout.js`: `frameRects()` covers the screen's own edge with
  the same unseen marks the controls use, and `watchKeepout` includes it by
  default. Text that would cross the edge is now kept whole on the screen or not
  placed, for every label layer that lets the marks hold it back.
- `public/js/sheets/main.js`: `namesOffChrome` judges every drawing with a name
  layer, not only the active drawing and its two neighbours, so a name left
  drawn by a handoff is held off the controls and the edge too.
- `public/index.html`: the credit's ground is opaque, so map lines no longer
  show through the attribution text.
- `public/js/sheets/first.js`: the rebuilt first-frame bundle (the page loads it,
  not the module sources).
- `test/keepout.test.mjs`: tests for the frame rectangles, for the frame being
  part of the marks (and optionally left out), and for the all-drawings name pass.

## Measured

`node qa/954-phone-edges/capture.mjs` at 390 x 844, Chromium, light and dark, six
views (opening, z9 regional, z11 district, z12 downtown, z14 Union Station, z14
Civic Center); `before/` is the unmodified build and `after/` this change. Line
letters, chips and station names are kept at every view (for example district
letters 20 -> 20, downtown 17 -> 17); a few edge-standing words are dropped:
downtown bus numbers 7 -> 6, Union Station bus street names 7 -> 4, Civic Center
bus street names 9 -> 8. The route list cut at the right edge of the downtown
view and the letters under the credit are gone in `after/`.

The screen-check pin run on the same seven views went from 15 labels hidden
under controls to 12. The remaining ones are letter chips and basemap labels
(freeway, express shield) whose layers allow overlap, so the keepout marks
cannot hold them back; that needs a per-label identity and measured box at
build time, which is not part of this change.

## Read

`before/` and `after/` at downtown, district, regional and Union Station, light,
at full size (and the dark Union Station pair).

## Limits

The issue body was not readable in this job, so the fix may be narrower or
wider than the issue intends; the captures and the pin run above are what was
verified.
