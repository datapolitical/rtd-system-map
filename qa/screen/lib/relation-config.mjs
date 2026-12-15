// The relation checks' numbers (qa/screen/relations.mjs), one place, each with where it came from.
// The rule behind them: a drawing may leave things out; it may not show what is not so, about
// where lines run (shape-*) or about how things relate (these). Sources are the survey in
// qa/screen/notes/map-evaluation.md (section numbers there): G11, R23 (Notting Hill Gate drawn west
// of Paddington though south of it), LRR18 (Slip F flipping, Slip J joining, Slip U underpass, Trans P
// phantom transfer), BSS07 (topology, pattern), BARD03 s4.3 (the two-threshold scheme).
//
// Severity is the two-threshold scheme (BARD03): a measure under `accept` raises nothing, from
// `accept` up to `refuse` a note, `refuse` or more a fault. The numbers are set from the data: the
// finest drawing (4) is the control and should raise almost nothing; the notes
// (qa/screen/notes/relations.md) give the control's figures beside each.
export const RELATION_CONFIG = {
  // A kind named here is capped at a note, with the reason: its hand-judged sample of 12 found fewer than
  // 70% showing something untrue (qa/screen/notes/relations.md, "Triage"). Filled in from that judging.
  triageNote: {
    'shape-loop': 'retired 2026-12-14 (#604) as a fault kind: judged 0 of 12 real in triage. The real-face match was made tolerant of faces up to 6x smaller (the drawn strokes are wider than the real ones), yet the finest drawing, the control, still raised 176 findings, so the rule cannot tell a drawn cell inside a real block from a fabricated loop. Kept running as a note for the record; the detector and its tests are not deleted.',
    'relation-position': 'judged 1 of 2 real (only 2 findings exist), under 70%',
    'transfer-false': 'judged about 2 of 12 real in triage: most hits are line ends at the picture edge or real termini',
    'relation-crossing': 'findings cluster at one place (Union Station area, drawing 2), 12 picks cover about 2 places, so no honest rate; capped to note until deduplicated',
  },

  // The record behind each capped kind (the minimum-evidence rule is in qa/screen/lib/triage.mjs):
  // `judged` findings looked at one by one, `real` of them showing something untrue, `all` when every
  // finding of the run was judged. Disposition: 'fault' (at the bar), 'repair' (a note until the named
  // repair is made and it is re-judged), 'retire' (drop the kind) or 'unrated' (too few to judge).
  triage: {
    'shape-loop': { judged: 12, real: 0, disposition: 'repair', evidence: 'notes/relations.md, Triage', next: 'match real faces with corner rounding and divided roads allowed (notes/relations.md, side problems)' },
    'relation-position': { judged: 2, real: 1, all: true, disposition: 'unrated', evidence: 'notes/relations.md, Triage', next: 'only 2 findings exist; judge at least 6 after the next run' },
    'relation-crossing': { judged: 0, real: 0, disposition: 'repair', evidence: 'notes/relations.md, Triage', next: 'dedupe by place, then judge 12 distinct places (the 12 picks covered about 2)' },
    'transfer-false': { judged: 12, real: 2, disposition: 'repair', evidence: 'notes/relations.md, Triage', next: 'dedupe by station and guard the picture edge, then re-judge' },
  },

  grade: {
    'shape-loop': { unit: 'px across (equivalent diameter)', accept: 6, refuse: 16, source: 'fault 16, BSS07 topology; a closed shape under 6 px across fills in at the lines\' own width, over 16 px is plainly a loop' },
    'relation-position': { unit: 'degrees between the drawn and the real compass bearing (pairs); real rank of the drawn nearest neighbour (stations)', accept: 30, refuse: 60, source: 'fault 8, gap 1, G11/R23: a quarter of a right angle is the width of a compass point (22.5) rounded up; a right angle (90) is "drawn west of, really south of", so 60 is two thirds of it', nearest: { accept: 3, refuse: 6 } },
    'relation-crossing': { unit: 'px beyond the allowed reach', accept: 1, refuse: 10, source: 'fault 9, gap 4, BSS07/ISO19157 topological consistency' },
    'bundle-flip': { unit: 'pairs of lines whose order flips at the place', accept: 1, refuse: 2, source: 'fault 19, gap 3, LRR18 Slip F' },
    'bundle-join': { unit: 'lines the leaving (or entering) line has to cross', accept: 1, refuse: 2, source: 'fault 20, LRR18 Slip J' },
    'bundle-gap': { unit: 'pairs of lines run closer than one pitch apart over a long shared stretch', accept: 1, refuse: 2, source: 'issue #159: exact rail-gap geometry in px (slot difference times the pitch of style.js RAIL+GAP, minus the rail width); one pitch apart is the designed gap' },
    'transfer-false': { unit: 'px a passing line reaches inside the mark\'s width (depth), or px of real continuation past a broken end', accept: 2, refuse: 8, source: 'faults 10 and 21, gap 2, LRR18 Trans P / Slip U' },
    'spacing-off': { unit: 'factor the spacing departs from the line\'s median ratio', accept: 1.4, refuse: 2, source: 'fault 23, gap 12, BSS07 pattern/distribution, ZAS08' },
  },

  loop: {
    // 2026-12-14 (#604): sizeRatio was 3; the 6x match above was tried and re-run, drawing 4 still
    // raised 176 findings, and the kind is retired as a fault kind (triageNote['shape-loop']).
    padPx: 40, // each window is read with this much border so a shape cut by the window is not taken for a closed one
    minWidthPx: 6, // a closed shape narrower than this in either direction is a sliver between lines drawn beside each other (a divided road, a bundle), not a loop
    maxAspect: 4, // longer than 4 to 1 is a strip between near-parallel lines, not a loop
    minAreaPx2: 20, // a face smaller than this is the gap between two lines that touch
    maxAreaPx2: 5000, // "small": a face larger than this (about 80 px across, a fifth of a phone's width) is a block, not a loop
    realBrushPx: 2, // the real streets are drawn this thick in the comparison raster
    sizeRatio: 6, // a real face of the same routes, within this factor of the drawn one's area, supports it; the drawn strokes are wider than the real ones (up to 8 px against 2), so the drawn face is eroded on every side and can be several times smaller
    minBrushPx: 2, // drawn lines are stamped at least this thick so lines that touch visually close a face
  },
  position: {
    maxPx: 402, // two stations "in one screen": drawn no farther apart than a phone's width
    minPx: 10, // a pair drawn nearer than this has no bearing to read (about a mark's width)
    realMinM: 60, // nor a pair really nearer than five times the data's noise
    nearestK: 3, // "among its real nearest few"
    minStations: 5, // a drawing with fewer stations than this is not judged for nearest neighbours
  },
  crossing: {
    angleDeg: 25, // two lines cross (rather than run together) above this angle
    touchPx: 1.5, // an end this near another line touches it
    nearPx: 8, // real crossing: both routes drawn within this of it to be judged (one left out is allowed)
    apartPx: 3, // ... and the two drawn lines no farther apart than this (their edges touching) are joined
  },
  bundle: {
    nearPx: 1, // rail lines whose centre lines are this near (never under nearMinM) are one bundle
    nearMinM: 3,
    tie: 0.04, // slots closer than this (a slot is 1/32 of a step) are the same place
    flipPx: 24, // opposite orders this near each other along the bundle are one flip
    junctionPx: 60, // a line joining or leaving the bundle within this of a flip makes it a junction
    exitPx: 40, // the side a line leaves toward is read this far on
    exitSin: 0.17, // it must turn away by at least this (10 degrees) to have a side
    gapTie: 0.15, // slot units: closer than one pitch by more than this is under the designed gap (a slot is 1/32 of a step, so 0.15 is about five eased steps)
    gapRunPx: 60, // px along the bundle: a close stretch this long is a gap fault, not a crossing or an easing (#159 exact rail-gap geometry)
    sheetZooms: [8.75, 10, 12, 14, 16], // style.js SHEETS zooms, for the pitch at a drawing's zoom
    railPx: { 0: 3, 1: 3.6, 2: 4.4, 3: 5.6, 4: 8 }, // style.js RAIL by sheet: the drawn rail width in px
    gapPx: { 0: 1.2, 1: 1.4, 2: 1.6, 3: 2, 4: 2.5 }, // style.js GAP by sheet: the designed clear gap in px (same table as transfer.gapPx)
  },
  transfer: {
    gapPx: { 0: 1.2, 1: 1.4, 2: 1.6, 3: 2, 4: 2.5 }, // the gap between lines that share track, by sheet (style.js GAP, not exported); a line sits slot x (rail width + gap) px beside the shared track
    markPx: 10, // a station mark's width: the lines within this of it "pass through" the mark
    brokenNearPx: 20, // a drawn end this near a station mark ...
    continuePx: 20, // ... where the real line goes on at least this far, is a through service drawn broken
    joinPx: 2, // another drawn piece of the same route starting this near the end continues it
  },
  spacing: {
    minRealM: 300, // spacing is judged between stations really at least this far apart
    minDiffPx: 8, // and only when the drawn spacing differs from the line's by this many px at least (under a mark's width the position is the mark's, not the line's)
    atStationM: 120, // a station counts as on a real line when within this of it
  },
};
