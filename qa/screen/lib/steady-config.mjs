// The steady checks' numbers (qa/screen/steady.mjs), one place, each with where it came from.
// Source ids are those of qa/screen/notes/map-evaluation.md (sections 3 to 5): DTD17 (a highway changing
// colour across scales), WCAG1411 (3:1 for parts of graphics), GTFSV (the GTFS validator's published rules,
// https://gtfs-validator.mobilitydata.org/rules.html, read 2026-12-12), ISO19157 (domain consistency).
//
// New kinds start as notes (README of the screen suite; qa/screen/notes/steady.md, "Triage"): a kind named in
// `triageNote` is capped at a note with the reason. A kind becomes a fault only after its hand-judged sample of
// 12 shows 70% or more real.
export const STEADY_CONFIG = {
  triageNote: {
    // Every kind starts as a note. A kind leaves this list only when its hand-judged 12 are 70% or more real.
    'steady-presence': 'not yet judged',
    'steady-style': 'not yet judged',
    'colour-ground': 'not yet judged',
    'truth-colour': 'not yet judged',
    'feed-doubt': 'always a note: the feed is RTD\'s, the finding is about the data',
  },

  presence: {
    source: 'fault 53, gap 5, DTD17',
    // What "the same thing" is, per class of thing (read from the drawing's own features, never named here):
    //   route  a bus route, by its name in a bus feature's `routes` list (a merged corridor line lists all its routes)
    //   rail   a rail line, by the `route` of a rail feature
    //   station a station, by its `id`
    //   name   a station name, by the station its plan entry names (lettering-plan key `station-name:<station id>:<n>`)
    //   number a route number, by the text of a route-list / bus-label / bus-stack / line-letter
    classes: ['route', 'rail', 'station', 'name', 'number'],
    // Present at one drawing, absent from every finer one: "once a thing appears as a rider zooms in it should stay".
    // Reported as its own rule (`dropped`), so the control can show it separately from a gap.
    droppedAtFinest: false, // a thing present up to the second finest and gone at the finest is a drop too when true
  },

  style: {
    source: 'fault 46, gap 5, DTD17',
    colourDelta: 3,      // CIEDE2000: the same line at another drawing in the same theme differs by this or more (just noticeable is about 2.3; 3 leaves room for the style's own tint steps)
    widthMargin: 0.3,    // px: a width order flips only when the two classes differ by more than this at both drawings (equal within 0.3 px is a tie, not an order)
    themeOrderMargin: 5, // CIEDE2000 between two lines' lightness order: a flip counts only when the two differ by at least this in both themes
  },

  ground: {
    source: 'fault 43, gap 7, WCAG1411 (3:1, and 2.999 does not pass)',
    ratio: 3,
  },

  truthColour: {
    source: 'fault 11, ISO19157 (domain consistency), GTFSV (route_color_contrast)',
    far: 5, // CIEDE2000 between the drawn colour and the feed's route colour (light theme). Set from the data: 7 of 9 rail lines are 0 from the feed colour, the other two 13 and 14, nothing between; 5 is about twice the just-noticeable 2.3 (notes/steady.md)
  },

  feed: {
    source: 'faults 35, 61, 62, gap 13, GTFSV (rules reference, section 5 of map-evaluation.md)',
    stopFarFromShapeM: 100,   // stop_too_far_from_shape
    stopsCloseM: 2,           // stops_too_close, stations_too_close
    shortNameChars: 12,       // route_short_name_too_long
    // fast_travel_between_consecutive_stops: km/h by GTFS route_type, as published (checked against the page 2026-12-12)
    speedKmh: { 0: 100, 1: 150, 2: 500, 3: 150, 4: 80, 5: 30, 6: 50, 7: 50, 11: 150, 12: 150 },
    speedUnknownKmh: 200,
    nearM: 150,               // another check's finding within this of a doubtful place says so
  },
};
