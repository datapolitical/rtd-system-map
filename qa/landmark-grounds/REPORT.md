# Landmark grounds and major buildings: captures (#243)

The rule itself landed in #277 (style, tests, DESIGN.md) and #293 (the ground
pack rebuilt for the fields it reads). This folder is the missing visual
evidence for #243's done-when: light and dark captures at downtown, the
Anschutz campus, the airport and a suburb, plus a stadium and the amusement
park.

## What was captured

`capture.mjs` takes 390x844@2x Chromium captures with Live off, at zoom 14
(the ground pack's deepest zoom) and 16 (where buildings first draw), in both
themes, at six places: Empower Field, Elitch Gardens, Sloan's Lake, downtown /
Union Station, the Anschutz Medical Campus, and Denver International Airport.
`info.json` holds, per capture, the rendered landmark areas by class, the
buildings drawn, the building source heights, the transit features drawn, and
tile response codes.

`job.sh` is the job that produced them: `job-prepare`, `scripts/tiles.mjs`
(own build: the runner's live build can be older than the code), a dev server,
then the captures. `?tiles=loose` is required there: the dev server answers
static files but ignores Range, which the PMTiles loader needs.

## Findings

- **Landmark grounds draw, both themes.** At zoom 14: Anschutz 11 areas
  (`hospital`, `university`), airport 6 (`aerodrome`), downtown 8, Elitch 7,
  Empower 2 (`stadium`, `university`), Sloan's Lake 1. Every rendered class is
  one of the four the rule names.
- **The tint in the pixels.** Counting the exact palette color (`#ece4d2`
  light, `#1d1724` dark): the airport is 68% light / 71% dark of the frame,
  Anschutz 17% at zoom 14 and 51% at 16, Empower about 0.9%, and 0% at the
  tight views with no landmark ground (downtown, Empower and Sloan's Lake at
  16). Light and dark agree, as the one tint is meant to.
- **Major buildings stay.** Downtown at zoom 16 draws 62 buildings; every
  building feature in the loaded tiles has `render_height` >= 24 m (max
  220 m). Nothing below 24 m is drawn.
- **Ordinary buildings are gone twice over.** `groundDraws` already trims the
  committed pack by the style's building filter, so the tiles hold only
  buildings at or above 24 m; `buildings-4` then applies the same rule again.

## Limits

- This worker's model reads text only, so the pictures were checked
  numerically (palette-color pixel shares and rendered-feature counts), not by
  eye. The PNGs are kept for a person or a vision reviewer to glance at.
- Captures were taken in the settle window: 6 of 24 reported `styleLoaded` at
  query time and 8 of 24 `areTilesLoaded`, so a few labels may still be
  arriving in some frames. The landmark, building and transit counts above are
  from the same frames.
- Sloan's Lake at zoom 16 drew no transit in the viewport, and the airport at
  16 has none; that is the area, not a failure.
