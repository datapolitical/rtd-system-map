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
  severity: { 'shape-join': 'note', 'shape-rail': 'note', 'shape-jump': 'note' }, // shape-off went back to a fault after its repair (qa/screen/notes/relations.md, "Repair": 6 of its 7 findings judged real); shape-join stays a note (at most 3 of 12 after the repair, re-judged)

  // The record behind each kind (the minimum-evidence rule is in qa/screen/lib/triage.mjs): `judged`
  // findings looked at one by one, `real` of them showing something untrue, `all` when every finding of
  // the run was judged. Disposition: 'fault' (at the bar), 'repair' (a note until the named repair is
  // made and it is re-judged), 'retire' (drop the kind) or 'unrated' (too few to judge).
  triage: {
    'shape-off': { judged: 7, real: 6, all: true, disposition: 'fault', evidence: 'notes/relations.md, Repair', rationale: 'off.allowPx 36 sits between the widest stray judged fine (34 px) and the narrowest judged wrong (39.6 px)' },
    'shape-join': { judged: 12, real: 3, disposition: 'repair', evidence: 'notes/shape.md, Triage; notes/relations.md, Repair', next: 'treat parallel real streets within a drawn line width as one street, then re-judge' },
    'shape-rail': { judged: 12, real: 2, disposition: 'repair', evidence: 'notes/shape.md, Triage', next: 'allow the build smoothing: a drawn line that simplifies a real bend' },
    'shape-jump': { judged: 12, real: 4, disposition: 'repair', evidence: 'notes/shape.md, Triage', next: 'the 5 to 7 px shifts are hard to see: require a visible move or allow the drawings\' own noise' },
  },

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
  // What a drawing may do to the real streets (lib/shape-allow.mjs). Both allowances are asked of
  // shape-off and shape-join (the triage of 12-11 found them 2 and 0 of 12 real, nearly all from
  // these two causes).
  corridor: {
    minM: 30, // a divided road's two carriageways, or parallel streets, this close are one corridor even when the drawn line is narrower than that (a line is 2.6 to 8 px wide at its band's top: 2 to 5 m at drawings 3.5 and 4, 40 to 120 m at 1 to 1.5); RTD's lines on a boulevard run 15 to 40 m apart, and 30 m keeps ordinary parallel streets (one block, 80 m and over) apart. Not tuned to a result
    sameWayDeg: 25, // two real lines are "running the same way" within this
    railPx: { 0: 3, 1: 3.6, 2: 4.4, 3: 5.6, 4: 8 }, // a rail line's width by sheet (style.js RAIL, not exported; bus widths come from its BUS_WIDTH)
    fallbackPx: 6, // a drawing that is not a sheet number (the tests' made-up drawings): its lines are this wide
  },
  smooth: {
    // The build rounds a street's corner over about this many px each way (SIZES.busTurn in scripts/lib/sheets.mjs, by sheet; in between, interpolated), so a drawn line may lie on the real line smoothed that far
    turnPx: { 0: 2.5, 1: 3, 2: 4, 3: 6, 4: 9 },
    fallbackPx: 4,
    minM: 12, // smoothing under the data's own noise (the 12 m floor) is not looked for: it changes nothing a comparison could see
  },
  off: {
    allowPx: 36, // shape-off only: the build straightens, rounds and merges, so a drawn line may stray this far from a real street and still be that street. Set from the 24 findings judged on 12-12 (qa/screen/notes/relations.md, "Repair"): the widest stray judged fine was 34 px, the narrowest judged wrong 39.6 px, so this is set between two samples and rests on a thin margin
    px: 5, // farther than this from every street of its own routes is "a line where no bus runs"
    runPx: 24, // and it must keep that up this long to count
  },
  join: {
    touchPx: 1.5, // two drawn lines closer than this "meet"
    meetPx: 4, // two routes whose real lines pass within this of the junction "meet in fact" (plus half a corridor and the smoothing, lib/shape-allow.mjs: a drawn line stands for the corridor)
    apartNearPx: 8, // routes meeting in fact, drawn within this of the meeting but ...
    apartPx: 5, // ... no closer to each other than this (and no closer than their two widths: lines whose edges touch are joined), are "drawn apart"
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
    // Stray piece (class A, #114): a whole short drawn rail piece far from any real track is
    // missed by the window runPx above (the 10-point plant scored 0/0 twice). Caught per line,
    // with no change to sidewaysPx/runPx/bends: most of the piece at least farPx from the true
    // track for at least farRunPx. farPx sits beyond the ~10 px the shape-rail triage judged
    // fine (notes/shape.md: a real S-bend drawn 10 px off), so smoothing still passes.
    farPx: 12,
    farRunPx: 4,
    farShare: 0.75, // at least this share of the piece's sampled length must be far off
  },
  // Kinds the current checks do not measure, kept here rather than silently dropped (docs/evaluation.md:
  // an unmeasured criterion stays explicit; #604). Each says what a rider loses by the gap. Move a kind
  // out when a rule ships with a pin and a plant.
  acceptedUnmeasured: {
    'mark-askew': 'A station mark not square to its track, or two marks of one station not parallel, can read as a platform or a line that is not there. shape-side judges which side a mark sits on, not its shape. The sheet station features carry a bearing and a tick bearing, so a rule is possible. Rider consequence: a rider following an askew mark boards at the wrong place or takes the wrong line.',
    'terminal-outline-self-crossing': 'A terminal hall outline that crosses itself draws a bow-tie a rider reads as two overlapping buildings. No current check reads terminal polygons (3 in the data). The Classic/recall terminal-shape plant was caught 0 of 1 (qa/recall/baseline.json). Rider consequence: a bay or entrance looks to be where it is not, so a rider walks to the wrong door.',
  },
  kept: {
    frequentMin: 15, // "frequent": a bus at least this often (headway in minutes at most this) ...
    quietMin: 30, // ... against "quiet": no more often than this
    nearPx: 6, // a real street with a drawn line within this is kept
    runPx: 60,
  },
};
