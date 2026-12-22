# 2026-12-22: the opening stays at the opening sheet's zoom, fitted to the screen (#1110)

## What changed

`DESIGN.md` "Opening state" item 4 used to say wider screens open on the whole
network at about zoom 9.4, beside the open Key. The opening now keeps the
opening sheet's zoom (`OPENING_ZOOM`, 10.25) and only zooms out when a screen is
too short to hold the network's southern end above the bottom controls
(`openingZoomFor` in `public/js/sheets/fit.js`). The Key stays closed at
opening, one tap away on its button. A phone is unchanged: the fitting starts at
768 px, the search bar's own breakpoint.

## Why not the whole network

Whole-network fit at the wide sizes is limited by the screen's height, not its
width. At 1920x1080 it is zoom 9.41, which leaves about 719 px clear at each
side and draws the station names at roughly 10 px. The opening at 10.25 is
readable, is already wider on a wider screen (a bigger viewport shows more of
the map at one zoom), and the whole district is one tap away on its button,
where the frame is fitted with room for the Key panel. Zooming all the way out
at opening trades the first thing a rider reads for empty width.

## Why the Key does not open with the map

An open Key at opening covers the map's left on every screen, and on a tablet
it covers most of it. Its content is a reference a rider asks for, not the map
itself; the button is always on screen. The whole-district view does account
for the panel when it is open (`roomFrom`), so asking for the Key and then the
whole district never puts the frame behind it.

## The southern end

The opening camera sits a little south of the hub, so on a short wide screen
the rail's southern end fell on the bottom edge and its name and letter were
half cut. The fitted zoom moves that end just above the bottom controls with
the same pad the whole-district frame uses. It is derived from the build's
`meta.bounds.network` south, never from a place named in code.
