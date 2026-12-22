# #1139: phone Back closes what the rider opened

On a phone, Back used to leave the site with a card, the search results, the
Key or Go still open, because the address was only ever rewritten in place
(`history.replaceState`), never given an entry. It now closes what the rider
opened first, keeps the view, and leaves the site on the next Back.

## The script

`qa/back-button/check.mjs` runs the issue's steps on a locally served build
with real RTD data, Chromium, the iPhone 14 profile's geometry (390 x 844,
touch), light and dark. Each step records the URL, what is open, the camera
(and whether Back moved it) and a capture:

```
PORT=8794 node qa/back-button/check.mjs before|after light,dark
```

The steps: tap a station and Back; open search, Back with the list open; open
search, pick a result, Back twice; open the Key, Back; enter Go, Back; open a
deep link at a station, Back; open a deep link that carries a route card, Back;
and a reload at a panned view.

## Expected vs actual

"Before" is this branch's base (b4cc4b66), "after" is with this change. Both
runs are `results-before.json` / `results-after.json` here; every row has its
capture in `before/` and `after/` (named `<theme>-<scenario>-<step>.png`).

| Step | Expected | Before | After |
|---|---|---|---|
| light: station-card / 1-open | card open on the tapped station | card “Union Station” | card “Union Station” |
| light: station-card / 2-back | card closed, still on the site, camera unchanged | **left the site** | nothing open, camera kept |
| light: station-card / 3-back-again | left the site | **left the site** | **left the site** |
| light: search / 1-list-open | search results open | search list | search list |
| light: search / 2-result-picked | result card open, search list closed | card “Union Station” | card “Union Station” |
| light: search / 3-back-once | card closed, still on the site | **left the site** | nothing open, camera kept |
| light: search / 4-back-twice | left the site | **left the site** | **left the site** |
| light: search-list / 1-open | search results open | search list | search list |
| light: search-list / 2-back | search list closed, still on the site | **left the site** | nothing open, camera kept |
| light: search-list / 3-back-again | left the site | **left the site** | **left the site** |
| light: key / 1-open | Key panel open | Key | Key |
| light: key / 2-back | Key closed, still on the site | **left the site** | nothing open, camera kept |
| light: key / 3-back-again | left the site | **left the site** | **left the site** |
| light: go / 1-open | Go on | Go + mode go | Go + mode go |
| light: go / 2-back | Go off (Network), still on the site | **left the site** | nothing open, camera kept |
| light: go / 3-back-again | left the site | **left the site** | **left the site** |
| light: deep-link / 1-open | station view open from the link | nothing open | nothing open |
| light: deep-link / 2-back | left the site (no trap on the first view) | **left the site** | **left the site** |
| light: deep-link-card / 1-open | the link's Route 0 card open | card “Broadway” | card “Broadway” |
| light: deep-link-card / 2-back | left the site (a link's card is the first view) | **left the site** | **left the site** |
| light: reload keeps the view | same URL and camera | same | same |
| dark: station-card / 1-open | card open on the tapped station | card “Union Station” | card “Union Station” |
| dark: station-card / 2-back | card closed, still on the site, camera unchanged | **left the site** | nothing open, camera kept |
| dark: station-card / 3-back-again | left the site | **left the site** | **left the site** |
| dark: search / 1-list-open | search results open | search list | search list |
| dark: search / 2-result-picked | result card open, search list closed | card “Union Station” | card “Union Station” |
| dark: search / 3-back-once | card closed, still on the site | **left the site** | nothing open, camera kept |
| dark: search / 4-back-twice | left the site | **left the site** | **left the site** |
| dark: search-list / 1-open | search results open | search list | search list |
| dark: search-list / 2-back | search list closed, still on the site | **left the site** | nothing open, camera kept |
| dark: search-list / 3-back-again | left the site | **left the site** | **left the site** |
| dark: key / 1-open | Key panel open | Key | Key |
| dark: key / 2-back | Key closed, still on the site | **left the site** | nothing open, camera kept |
| dark: key / 3-back-again | left the site | **left the site** | **left the site** |
| dark: go / 1-open | Go on | Go + mode go | Go + mode go |
| dark: go / 2-back | Go off (Network), still on the site | **left the site** | nothing open, camera kept |
| dark: go / 3-back-again | left the site | **left the site** | **left the site** |
| dark: deep-link / 1-open | station view open from the link | nothing open | nothing open |
| dark: deep-link / 2-back | left the site (no trap on the first view) | **left the site** | **left the site** |
| dark: deep-link-card / 1-open | the link's Route 0 card open | card “Broadway” | card “Broadway” |
| dark: deep-link-card / 2-back | left the site (a link's card is the first view) | **left the site** | **left the site** |
| dark: reload keeps the view | same URL and camera | same | same |

Every wrong step is fixed in this branch; none was moved to another issue.

## What changed

- `public/js/sheets/overlays.js` (new): one history entry for the overlays,
  rewritten as they change, dropped when the last one closes; Back closes them
  innermost first and never leaves a dead Back. Pure over the history it is
  given, so it is unit tested.
- `public/js/sheets/main.js`: wires it to the card, the search list, the Key
  and the mode; a Back that lands on the older address is not followed (the
  view stays and the address is rewritten from it); the theme toggle keeps the
  entry's state; the entry is only armed by a rider's own action, so a link's
  card or mode is still the first view.
- `public/js/search/box.js`: reports the results list opening/closing and
  returns `close()` for Back (it also blurs, so a phone drops its keyboard).
- `public/js/sheets/first.js`: rebuilt from those sources
  (`node scripts/bundle-first.mjs`).
- `test/sheets-overlays.test.mjs` (new): 8 tests.
- `docs/decisions/2026-12-21-1139-back-closes-overlays.md`, and one sentence in
  DESIGN.md, "The address is the share link".

## Captures read

I read these PNGs myself: `after/light-station-card-1-open.png` (Union
Station card up), `after/light-station-card-2-back.png` (card gone, same
view), `after/dark-key-1-open.png` / `after/dark-key-2-back.png` (Key panel
open, then gone, dark), `after/light-go-1-open.png` (Go on, rider dot), and
`before/light-station-card-2-back.png` (blank: the page had already left).

## Tests

`node --test test/sheets-overlays.test.mjs`: 8 pass. Without the fix (the
module removed) the file fails to load: red on the old code, green with it.
The app-level red/green is the table above.

## Limits

An emulated iPhone in Chromium, not a physical phone. The Live relay was not
running for these runs, so Go's list says live positions aren't loading; Go's
mode and Back behavior do not depend on it. Geolocation was granted for Go.
