# 2026-12-22: an open station is part of the share address

Issue #1162. The deep-link audit (#1118) found station links were view links:
the address carried no station id, so a friend who was sent "Union Station"
got the map and no card. Routes already reopen their card from a link (#117).

## What changed

- The address keeps the open station after the view, by RTD's id:
  `#16/39.75360/-105.00067/station/89`. A route picked on the station's card
  follows it: `…/station/89/bus/15`.
- The id, never the station's name: a name can change, and the card's
  departures are asked for by id. It is read from the built RTD data
  (`directory.json`, stations), so no id is written into the code.
- A cold open reopens the station card and leaves the camera exactly where the
  address put it (`public/js/sheets/main.js`, `applyAddressStation`). A route
  named with the station is highlighted on the card, not opened as its own.
- An id the build does not know gets the same plain message as an unknown
  route (#1149, #1150): "Station 99999999 isn't on this map" and "It may have
  been removed or renamed. Search for what runs there now."
- Closing the card removes the station from the address (it goes back to the
  view alone), so what is open and what is shared stay the same thing.

## Why this shape

The path form after the view is the one routes already use, so old route-only
addresses read exactly as before (`public/js/sheets/address.js`,
`readView`/`writeView`). The station comes first because it is the card the
route is picked on; both parts stand alone, so a bad station keeps the view
and a bad route keeps the station.
