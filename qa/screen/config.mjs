// Every threshold of the detectors, with where it came from. A threshold is never loosened to pass a
// build (README, "Scoring"); change one only with `npm run check:screen:score` (score.mjs) before and after.
export const CONFIG = {
  // label-covered (calibrated on pin 1 and the judged crops of notes/first-run.md, see notes/detect-run.md)
  covered: {
    struck: 0.05,       // coveredPx: ink lands on the name. Denver Airport (0.074) and Wheat Ridge (0.059) are struck and read.
    lost: 0.20,         // coveredPx with `covered` at least lostLetters: Eastlake (0.208), RidgeGate (0.243) lose letters a reader must guess.
    lostLetters: 0.5,   // letter-level `covered`: half the name's pixels sit in letters that are hit. Both numbers must agree for "lost".
    shortChars: 8,      // names of at most this many letters ("Union Stn", "Lincoln") are read from fewer letters, but known by sight:
    shortLost: 0.40,    //   they are lost only above this coveredPx (Union Stn at 8.9 is 0.335 and reads; the letter rule alone said 1.0).
    minCause: 0.3,      // share of the covered pixels that a line or another label explains (coveredBy); below it the text is just faint against plain ground
    minPx: 12,          // glyph pixels: fewer is too small to judge (measure.mjs: minGlyph)
  },
  faint: {
    share: 0.25,        // README table: a quarter of the landed text is under 3:1 against its surround
    perClass: ['freeway', 'express-shield'], // grey by design: one finding per class, not per shield
  },
  control: {
    hidden: 0.10,       // the brief: a tenth of the text hidden or dimmed under 3:1 by a control
    faultClasses: ['name'], // a station name under a control is a fault; a hidden shield, chip or bus number is a note (the rider loses the name, not the decoration)
  },
  cut: {
    classes: ['name'],  // network names; a basemap name at the edge of a window is normal
  },
  far: {
    nearestOther: 1,    // a name nearer another station's mark than its own (ratio of distances)
    maxPx: 16,          // css px from the name box to its own mark. Set by the Yale pin: its name floats away at 17 px, the usual gap is 5 to 14 (notes/detect-run.md gives the share of names this flags)
    hubFactor: 3,       // a hub's mark is a big shape and its name sits to one side by design (Union Station: 45 px)
    leaderPx: 24,       // a pointer arrow within this distance of the name's box is its leader line
  },
  overlap: {
    share: 0.05,        // share of a label's text pixels that meet another label's text
  },
  missing: {
    markFree: 0.25,     // a mark counts as in clear view when less than this share of its box is under a control
  },
  uneven: {
    bigCap: 6,          // css px of glyph height per line: names drawn at 11.5 px have 8, the small ones 4 (p07 measure); two sizes, not a continuum
    neighbourPx: 200,   // css px: an unnamed station this near on the same line is a neighbour
  },
  chrome: {
    faintRatio: 4.5,    // WCAG AA for text
    covers: 0.20,       // share of the screen the controls may cover (phone: the bars and the card)
    middle: [1 / 3, 2 / 3], // the middle third of the screen height: controls may not sit over it
  },
  basemapClasses: ['place', 'freeway', 'express-shield'], // our own style classes for names that are not the network's: findings are notes
  link: { origin: process.env.RTD_SITE_URL ?? '' },       // never a real address in a file; read from the environment
};
