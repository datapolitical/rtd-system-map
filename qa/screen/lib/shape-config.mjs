// The shape checks' thresholds, all in one place. Sizes are in screen pixels at the TOP of a
// drawing's zoom band (where it is most magnified, so where a rider sees it worst), never the
// build's own merge distances. Each number says where it came from; the notes
// (qa/screen/notes/shape.md) show the control and the known fault they were set against.
export const SHAPE_CONFIG = {
  // What a kind's finding is called. The suite does not call something a fault until its false-alarm
  // rate is known: a hand-judged sample of 12 per kind (qa/screen/notes/shape.md, "Triage") found
  // that shape-off, shape-join, shape-rail and shape-jump showed something untrue in 2, 0, 2 and 4
  // of 12 (all under 70%), so they are notes until their rules are fixed. shape-direction's
  // evidence is the downtown picture and the control drawings; shape-side found nothing to judge.
  severity: { 'shape-off': 'note', 'shape-join': 'note', 'shape-rail': 'note', 'shape-jump': 'note' },

  windowPx: 201, // half of a 402 css px phone screen; windows step by half of this
  samplePx: 3, // drawn lines are sampled about this often ...
  sampleMinM: 3, // ... but never closer than this on the ground (the finest drawings would be millions of samples)
  chordPx: 8, // a line's heading is read over this length
  topBackoff: 0.1, // top of a band = the next drawing's zoom minus this (zoom 11.9 for the drawing that starts at 11)
  lastTopZoom: null, // top of the last drawing's band: the page's highest zoom (set from style.js by the runner)
  noiseM: 12, // metres: RTD's own lines and the drawn streets never agree better than this (at the finest drawings 95% of drawn bus line is within 8.4 m of the real line, 99% within 10 to 15 m), so a pixel tolerance never drops below it
  minJudgedPx: 600, // a window with less straight drawn bus line than this has no pattern to judge for direction (windows at or above it: no finest-drawing window passes 0.15, see the notes)

  direction: {
    maxDeg: 15, // the brief's rule: a drawn piece more than this off the real street's direction
    shareOver: 0.2, // set from the data (qa/screen/notes/shape.md): of windows with 600+ px judged, drawings 2.5 and 3 have none over 0.15, 4 none over 0.2, 1.5 has 5 over 0.2
    slackM: 5, // streets within this much farther than the nearest also count as "the real direction" there (about a street's width; downtown at drawing 1.5 reads 0.38 off-direction at 0 m, 0.36 at 6 m, 0.32 at 12 m)
    quarter: { windowPx: 100, minJudgedPx: 300, shareOver: 0.26 }, // the second, smaller judging size (a quarter screen). Set from the data like the first: of quarter windows with 300+ px judged, the finest drawing (4) has 1 of 104 over 0.25 and 1 over 0.3, drawing 2.5 and 3 none over 0.25; 0.26 is the lowest round figure that keeps drawings 2 and finer quiet at downtown and puts downtown in drawings 1 and 1.5 at 1.5 times it or more (the notes give the table)
    straightDeg: 20, // direction is judged on straight stretches: where the drawn line turns more than this over its chord it is rounding a corner, which a drawing may do
    searchPx: 12, // the nearest street is looked for within this
  },
  off: {
    px: 5, // farther than this from every street of its own routes is "a line where no bus runs"
    runPx: 24, // and it must keep that up this long to count
  },
  join: {
    touchPx: 1.5, // two drawn lines closer than this "meet"
    meetPx: 4, // two routes whose real lines pass within this of the junction "meet in fact"
    apartNearPx: 8, // routes meeting in fact, drawn within this of the meeting but ...
    apartPx: 5, // ... no closer to each other than this, are "drawn apart"
    stationFarPx: 10, // a route drawn touching a station whose real line is this far from it does not serve it
  },
  side: {
    nearPx: 10, // a mark this near a drawn line of its route is judged
    drawnMinPx: 1.5, // the drawn mark sits at least this far from the line, or it is "on" it
    realMinPx: 2, // the real stop sits at least this far from the real line (and realMinM) ...
    realMinM: 4, // ... or its side is within the data's own noise
  },
  jump: {
    px: 5, // same route, farther than this from the next drawing's line at the hand-over zoom
    capPx: 40, // farther than this: the next drawing does not draw it near here (allowed), not a jump
    runPx: 16,
  },
  rail: {
    sidewaysPx: 3, // drawn rail farther than this from the nearest real rail line
    runPx: 16,
    bendDeg: 20, // the drawn line turns this much more than the real track does over the same stretch
    bends: 2, // this many such bends in a window
  },
  kept: {
    frequentMin: 15, // "frequent": a bus at least this often (headway in minutes at most this) ...
    quietMin: 30, // ... against "quiet": no more often than this
    nearPx: 6, // a real street with a drawn line within this is kept
    runPx: 60,
  },
};
