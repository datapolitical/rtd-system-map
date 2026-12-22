# 2026-12-22: vehicle markers ignore placement; readback canvases and the Go line's box

Part of #1086 (a feed refresh redraws the map several times; round 1 was PR
#1112). The change follows two already-made decisions rather than adding new
ones: Chris's 2026-12-11 rule that a vehicle marker is never moved or hidden
to tidy the map (only text moves), and the Smooth-in-use budget of DESIGN.md.

## What changed

- **Vehicle symbol layers ignore placement** (`public/js/live.js`). Every
  Live vehicle layer and Go's pill now set `icon-allow-overlap` and
  `icon-ignore-placement`; the vehicle layers carry no `text-field` (the route
  text is drawn into the capsule image). A vehicle is drawn at its reported
  point, always. It no longer reserves name space, so a vehicle update no
  longer makes station names and route numbers wait on a placement pass.
  Station names and route numbers still collide with each other exactly as
  before; labels paint above vehicles, so a name under a vehicle stays
  readable. Go's pill already ignored placement while Go was on (#496); this
  makes it the rule in Live too instead of a Go-only experiment.

- **Pixels read back from a canvas are drawn on a CPU-backed canvas**
  (`live-markers.js`, `live.js`). Capsule, dot, pointer and alert-badge images
  are drawn and then read with `getImageData`; the context now asks for
  `willReadFrequently`, as the sheet images in `sheets/main.js` already did.
  A GPU-backed canvas makes each readback stall the map's drawing (it was the
  largest single self-time entry in the round-1 Live profile).

- **The minute's tier restyle runs in idle time** (`public/js/live.js`). Service
  tiers change once a minute, not where a vehicle is; working them out (and
  restyling the routes' layers) held up the feed refresh for tens of ms. It is
  now queued after the frame, one at a time, so a refresh still draws the
  vehicles first. The work is not dropped, only moved off the path that must
  stay under the 16 ms budget.

- **In Go, Live's own vehicle source is not written while its marks are
  hidden** (`public/js/live.js`). From `GO_FROM` in, Go's markers carry every
  vehicle and Live's layers are out of the zoom band. Preparing and writing a
  source nobody draws still costs a placement pass, so the write waits until
  the marks show again (leaving Go, or zooming back out), where it is flushed
  with the current positions. Nothing is delayed past the next frame while it
  is visible.

- **`#go-line` has a stable box** (`public/index.html`). It was
  `display: table` (shrink to fit), so a count going 9 -> 10 changed its width
  by a few pixels; the keepout watch then rewrote its source and MapLibre
  re-placed every symbol. It is now a full-width block with tabular figures,
  so the sentence changes without resizing the control.

## What this does not decide

The key card's one-time appearance and the locate status line's one-time
growth are separate layout shifts (traced in #1086); the key is scored by the
#1084 work, so it is left to that change.
