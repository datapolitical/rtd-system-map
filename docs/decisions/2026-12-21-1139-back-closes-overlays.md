# 2026-12-21: Back closes what the rider opened, in one history entry (#1139)

Issue #1139: on a phone, Back left the site even with a card, the search
results, the Key or Go open. The page's address was rewritten in place only
(`history.replaceState`), deliberately: no entry per move, so Back always left
the page (DESIGN.md, "The address is the share link").

## Decision

While anything is open over the map, the page keeps **one** history entry of
its own (`public/js/sheets/overlays.js`):

- The first overlay opens an entry; every later open or close rewrites that
  same entry (`replaceState`), so a sequence like search -> pick a result ->
  card never leaves entries a rider has to press Back through.
- Back closes what is open, innermost first (card, search, Key, mode), through
  the page's own close functions. A second Back leaves the site.
- Closing the last overlay by its own control (x, Escape, empty ground) drops
  the entry with `history.back()`, so the next Back leaves the site rather
  than doing nothing.
- The entry carries the page's address, which keeps being rewritten as the map
  moves. A Back that lands on the older address is not followed: the page keeps
  the view on screen and rewrites the address from it. A reload keeps the view,
  as before.
- A link opened as the first view (a station's coordinates, a route card)
  pushes nothing until the rider acts, so Back from it still leaves the site
  normally. Go's rider position is still never written.

## Alternatives weighed

- **An entry per overlay** (nested stack): Back would close one layer at a
  time, but closing a lower layer while a higher one is open leaves an entry
  that does nothing when reached, and the page would have to reopen things a
  rider closed. One entry never leaves a dead Back.
- **Putting the open card/search/Key in the address**: the address is the share
  link for the *view*; a link would then reopen panels, and every panel change
  would rewrite the view URL. The entry keeps the address untouched.

## Evidence

`qa/back-button/REPORT.md`: the issue's steps scripted on a locally served
build, 390x844 Chromium, light and dark, before and after. Before, every Back
left the site; after, each Back closes the overlay with the camera kept, and a
second Back leaves. `test/sheets-overlays.test.mjs` covers the entry model
(one entry, replace, innermost-first close, the reopen-while-Back race, no Back
on load).
