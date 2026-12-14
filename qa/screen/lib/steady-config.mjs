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
    // Every kind started as a note and left this list only when its hand-judged 12 were 70% or more real
    // (qa/screen/notes/steady.md, "Triage"; the judging is the worker's).
    'steady-presence': 'no findings on the real data, so nothing to judge; a plant on the real data was found 5 of 5 (notes/steady.md)',
    'truth-colour': 'a note by definition unless the drawn colour is nearer another route\'s feed colour; the only two findings (two rail lines drawn darker than the feed colour) are real differences and no line is nearer another\'s',
    'feed-doubt': 'always a note: the feed is RTD\'s, the finding is about the data',
  },

  // The record behind each capped kind (the minimum-evidence rule is in qa/screen/lib/triage.mjs):
  // `judged` findings looked at one by one, `real` of them showing something untrue, `all` when every
  // finding of the run was judged. Disposition: 'fault' (at the bar), 'repair' (a note until the named
  // repair is made and it is re-judged), 'retire' (drop the kind), 'note' (a note by design: never a
  // fault) or 'unrated' (too few to judge: a note until `next` gives it evidence).
  triage: {
    'colour-ground': { judged: 12, real: 12, disposition: 'fault', evidence: 'notes/steady.md, Triage; notes/colour-ground-triage.md', rationale: 'WCAG 1.4.11 (3:1, and 2.999 does not pass); rail lines, station marks, badges and stop dots are faults, bus lines are notes by the 2026-11-12 bus-step decision' },
    'steady-presence': { judged: 0, real: 0, disposition: 'unrated', evidence: 'notes/steady.md, Triage', next: 'no findings on the real data; a plant is found 5 of 5, so the next evidence is a real drop or the first finding judged' },
    'truth-colour': { judged: 2, real: 2, all: true, disposition: 'unrated', evidence: 'notes/steady.md, Triage', next: 'both findings are real differences but 2 is under the minimum; a third finding or a planted near-miss, then judge all' },
    'feed-doubt': { judged: 0, real: 0, disposition: 'note', evidence: 'notes/steady.md, Triage', next: 'never a fault: it reports doubt about RTD\'s own feed, not the map' },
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
    // Handoffs the style code and the decision log settle (a colour change there is the design, not a fault):
    //  opening  the opening sheet draws the quiet bus step as a hairline in a fainter grey (decision log 2026-11-12; style.js busInk `n <= 1`);
    //           the next drawing takes the ordinary quiet ink. Matches only the plain quiet classes.
    //  overview every drawing before sheet 2 draws a frequent street as one solid saturated line and the quiet express/airport
    //           classes in the mid ink; from sheet 2 the pale band returns (decision log 2026-12-10, #349 #350; style.js `overview = n < 2`).
    // A change at any other pair of drawings is judged as before. The numbers are the decisions' own; test/stage5 pins them to style.js.
    settled: { openingThrough: 1, overviewBefore: 2 },
    colourDelta: 3,      // CIEDE2000: the same line at another drawing in the same theme differs by this or more (just noticeable is about 2.3; 3 leaves room for the style's own tint steps)
    widthMargin: 0.3,    // px: a width order flips only when the two classes differ by more than this at both drawings (equal within 0.3 px is a tie, not an order)
    themeOrderBy: 'contrast', // 'contrast' (WCAG ratio against the land: how much a line stands out) or 'lightness' (Lab L: the literal reading, all palette inversion, see detect/steady-style.mjs)
    themeOrderMargin: 0.3,    // a flip counts only when the two lines differ by at least this in both themes (contrast ratio points; 0.3 is a tenth of the 3:1 line). For 'lightness' use 5 (Lab L)
  },

  ground: {
    source: 'fault 43, gap 7, WCAG1411 (3:1, and 2.999 does not pass)',
    ratio: 3,
    // A bus line is a note, not a fault: the busiest step is set below rail's contrast and the quiet step lower still, by decision.
    busDecision: 'Bus steps sit under rail\'s contrast on purpose (decision log 2026-11-12: three steps, the quiet one a hairline in a fainter grey); no decision sets a 3:1 floor for them.',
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
