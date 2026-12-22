# #1212 — Spanish: is any English left on screen in Spanish mode?

Run: 2026-12-22, local build of `42e3fd049` (branch `mac/1212-auto-spanish-is-any-english-l-12220821`),
`npm run dev` on port 8790 with the repo's real RTD data. Playwright Chromium
(SwiftShader WebGL), iPhone UA, 390×844 CSS px, DPR 2, light and dark. `?lang=es`.

The issue itself could not be read in this job (`gh` is blocked: HTTP 401, no
credentials), so this answers the title's question from the interface: walk it
in Spanish, record every visible and screen-reader string, and fix what is
still English.

## Method

`walk.mjs` is the #989 Spanish walk (`qa/989-spanish/walk.mjs`) pointed at the
local server. It visited 54 screens: Network, Key (weekday/Saturday/evening/
Live, marks and other agencies), search with results and no matches, Union
Station station card and bus-stop card, Load details, route 15 card and its
expanded timetable, HOP card, Live, Go, and the search / Live / route-stops /
departures / Go / startup-module / no-WebGL failures, both themes. It recorded
2,340 strings (`results.json`). Its old finding rules were written for the
#989 faults, which #1033 fixed, so the audit was made by reading every unique
recorded string against Spanish (`analyze.mjs`: English-word suspects;
`analyze2.mjs`: strings with no Spanish marker at all), not by the rule count.

RTD route/stop/street/station names, operator names, times and alert text are
data and were not treated as translation faults.

## English found, and fixed

Only one string was still English on a walked screen, in both themes:

- Go's status line, `Desde aquí (centro del mapa) · Live positions aren’t
  loading right now`. `go.js` returns the sentence without its final period,
  and joins it after the place with ` · `, so neither the dictionary entry
  (`… right now.`, with a period) nor an anchored pattern matched it.
  Captures: `captures/before-go-light.png`, `before-go-dark.png`; after:
  `captures/after-go-light.png`, `after-go-dark.png` (read: the line now reads
  `Desde aquí (centro del mapa) · Las posiciones en vivo no se cargan ahora`).

The same audit of the source found interface strings that the walk does not
reach in this build, all now translated too:

- `Directions` (station/stop cards with a place, and Go's "From here" panel)
- `Bus station` (a bus-station hall card's note)
- `My location is off.` (the locate status)
- `You’re offline. The map will fill in when you reconnect.` and
  `The map can’t load right now. Retrying…` (the network notice)
- `Whole district` (the spoken announcement after the whole-district button)
- `Location denied, so this is from the map centre` /
  `Location is off, so this is from the map centre` (Go's foot line)
- `Trips end here. Nothing boards at this stop` (the spoken form, no period)
- `No departures in the next N hours, next trip at …` and its `. Next trip …`
  form
- the screen-reader sentence `Line. Rail. E Line` (`cardSaid`): `Rail` and
  `Line` before a period, and `E Line` inside a longer sentence

Go's mixed status sentences (`… · Live positions aren’t loading. Showing the
last positions`, `… · Live positions last updated 5 min ago`, `… · Loading
live positions…`, `… · You’re offline…`) are covered by the same fragments.

## Files changed

- `public/js/lang.js`: `Directions`, `Bus station`, `Whole district`,
  `My location is off.`, the two location foot lines, the offline/retry
  notices, the two next-trip departure sentences, and fragments for Go's
  status sentences, the spoken trips-end sentence and the `Line. Rail. E Line`
  composition.
- `public/js/sheets/first.js`: rebuilt with `node scripts/bundle-first.mjs`.
- `test/lang.test.mjs`: the new strings added to `UI_KEYS` (and `Directions`,
  `Live positions`, `offline` to `LEFT_ENGLISH`). Without the `lang.js` change
  the interface-key test fails (`# pass 7 # fail 1`); with it all 8 pass.

## What was checked and found clean

All other unique strings in `results.json` were read: page chrome and
controls, the Key legend at each time, search results and no-match, station/
stop/route/HOP cards, departures, Live and Go, Load details, and every error
state are Spanish. The remaining non-Spanish text is data (RTD names, route
letters and numbers, operator and agency names, street names, `OpenStreetMap` /
`OpenFreeMap`), clock times, file/URL lines in Load details, or the screen-reader
route letters. No clipped or wrapped controls were reported in either theme.

`npm test` at the end of the job: 2,393 tests, 2,388 pass, 0 fail, 5 skipped.

Not covered: screens that need live vehicle positions (vehicle card, live alert
popup) and the Go list, which is hidden (`SHOW_LIST = false`); the Live relay
could not start in this job because it needs `live/src/trip-inference.json`
built from RTD's GTFS, which is not on this machine. Their words are covered by
the unit tests, not by a capture.
