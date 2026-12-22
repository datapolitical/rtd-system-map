# Small phones and landscape (#1164)

Checked the sheets map at 320x568, 360x740, 844x390 and the 390x844 baseline, light
and dark, in Chromium: opening view, whole district, a station card, search, the
Key, Live and Go (the relay beside the server). Captures and measured control
boxes are in `qa/small-landscape/`; the report there lists every finding.

Decided:

- **The narrowest phone keeps one bottom row.** At 320 px the row's controls
  (zoom steps, locate, Key, theme) need about 16 px more than the screen. The Key
  pill drops its word below 351 px and keeps its icon (44 px); its aria-label
  still names it. A second row would cost the map 52 px, which #929 gave back.
- **A card stops under the mode control.** However tall its content, the card's
  top is at most the mode control's bottom plus 8 px, and it scrolls inside.
  Before, a tall card reached the search bar and the modes painted over its text.
  This holds at every size; at 390x844 it only shortens cards taller than 624 px.
- **In short landscape the Key panel opens on the right,** above the Key button,
  clear of the mode control at the left. Before, the mode control painted over
  the panel's first line. Narrow short screens keep it on the left, now above
  the mode control (`z-index`), since there is no room to the right.
- **The search list stops above the bottom row** on short screens (its last
  pixels used to sit under the zoom and locate buttons' top edge).
- **Go's locate status sits 52 px above the row's bottom, as outside Go.** It was
  8 px above it, so the pill covered its own button. The Go line, when the list
  says the same thing, is for screen readers only; its own pill styles used to
  leave a clipped 16 px strip on the map.
- **The Go lift belongs to the Go list, not to Go itself.** The locate controls
  ride above the list, so `--go-lift` is the list's height when it is shown and
  0 otherwise. A standing 150 px lift pushed the locate status into the mode and
  Go status stack on a phone on its side (found when the merged build was
  recaptured, 844x390 Go).
