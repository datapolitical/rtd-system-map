// Every threshold of the detectors, with where it came from. A threshold is never loosened to pass a
// build (README, "Scoring"); change one only with `npm run check:screen:score` (score.mjs) before and after.
export const CONFIG = {
  // label-covered (calibrated on pin 1 and the judged crops of notes/first-run.md, see notes/detect-run.md)
  covered: {
    struck: 0.05,       // coveredPx: ink lands on the name. Denver Airport (0.074) and Wheat Ridge (0.059) are struck and read.
    lost: 0.20,         // coveredPx with `covered` at least lostLetters: Eastlake (0.208), RidgeGate (0.243) lose letters a reader must guess on a phone. A model reading the 3x crop typed 24 of the 32 labels this level calls lost (notes/look-audit.md); the owner-judged phone screenshots win until the reading test is repeated at rider scale.
    lostLetters: 0.5,   // letter-level `covered`: half the name's pixels sit in letters that are hit. Both numbers must agree for "lost".
    shortChars: 8,      // names of at most this many letters ("Union Stn", "Lincoln") are read from fewer letters, but known by sight:
    shortLost: 0.40,    //   they are lost only above this coveredPx (Union Stn at 8.9 is 0.335 and reads; the letter rule alone said 1.0).
    minCause: 0.3,      // share of the covered pixels that a line or another label explains (coveredBy); below it the text is just faint against plain ground
    hiddenSkip: 0.5,    // a label this much hidden by a control is reported as under a control, not as covered (judged sheet: seven of 25 were that)
    underSkip: 0.5,     // box mostly inside a control's box: the control's finding, not this one's
    onLineClasses: ['freeway', 'street-name', 'bus-number', 'bus-stack', 'bus-street'], // our style classes for text set on a line (judged sheet 2: nine of 25 were these, by design)
    minPx: 12,          // glyph pixels: fewer is too small to judge (measure.mjs: minGlyph)
  },
  faint: {
    share: 0.25,        // README table: a quarter of the landed text is under 3:1 against its surround
    perClass: ['freeway', 'express-shield', 'place'], // grey by design (shields, muted place names): one finding per class, not per label
    skipClasses: ['letter-chip', 'letter'], // text on its own disc: the ring around the glyph takes in the disc's edge and the halo, so the measure is not about the text (judged sheet: white T on red flagged)
    hiddenSkip: 0.5,    // mostly under a control: label-under-control's finding
    underSkip: 0.5,     // box mostly inside a control's box: the same
    tinyOnly: ['street-name'], // muted by the basemap's style: a finding only when the text is also tiny (judged sheet 3: light-theme street names of 12 px and more read)
    tinyPx: 9,          // css px: the smaller side of the name's box; dark-theme street names at 4 to 9 px were the real ones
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
    slipPx: 8,          // css px: the smaller gap (across or down) from the name to its mark's centre. Beside or above the mark is 0; Yale's diagonal float is 9. Of names 16+ px off, this keeps the diagonal ones (notes/detect-run.md has the share)
    relative: 1.25,     // times the usual gap of the names in the same view (median of at least minNames): Yale is 1.46, a name beside a thick trunk at high zoom 1.0 to 1.2
    minNames: 4,
    hubFactor: 3,       // a hub's mark is a big shape and its name sits to one side by design (Union Station: 45 px)
    leaderPx: 24,       // a pointer arrow within this distance of the name's box is its leader line
  },
  overlap: {
    share: 0.05,        // share of a label's text pixels that meet another label's text
  },
  // label-jump: a name's place against its own anchor changes between neighbouring zooms (#159 residue:
  // the grid samples lo/mid/hi-0.05 of a band, not the steps between). Calibrated on the saved pins
  // fixture at the z11.9 -> 12 handover near Union Station: Union Station's offset changes by 149 px
  // (it flips from the right of its mark to the left); the next largest name change is 44 px.
  jump: {
    maxPx: 60,          // css px of change in the box centre relative to the label's own anchor
    gapMax: 0.15,       // zoom apart: neighbouring samples only (a 0.25 sweep step or a handover fits; a whole band does not)
    classes: ['name'],  // station names: a name that jumps across its station reads as another station's
  },
  missing: {
    edgeX: 70,          // css px: a mark nearer a side edge than this has its name off screen (judged sheet: 9 of 21 were marks at an edge)
    edgeY: 24,
    controlMargin: 40,  // css px: a mark this near a control may have its name under it (that is label-under-control's finding)
    nearPx: 60,         // an unattributed name piece within this of the mark is its name
  },
  uneven: {
    bigCap: 6,          // css px of glyph height per line: names drawn at 11.5 px have 8, the small ones 4 (p07 measure); two sizes, not a continuum
    neighbourPx: 200,   // css px: an unnamed station this near on the same line is a neighbour
  },
  controls: { reachTop: 0.25 }, // thumb-reach: controls centred above this share of the screen height are out of a low thumb's reach (a note)
  chrome: {
    invisibleRatio: 2, // text with no ink at all against its ground is not shown (the Live hint while Live is off): nothing to read, so nothing faint (judged sheet: 8 of 17)
    invisibleOpacity: 0.05, // text drawn at (about) no opacity is not shown: the Live hint while Live is off (the ratio alone cannot tell it from map noise in the light theme)
    faintRatio: 4.5,    // WCAG AA for text
    covers: 0.20,       // share of the screen the controls may cover (phone: the bars and the card)
    middle: [1 / 3, 2 / 3], // the middle third of the screen height: controls may not sit over it
  },
  // Stage 3: rail lines, ends, marks, bus numbers (numbers and where each came from: notes/lines-run.md)
  lines: {
    endPx: 8,           // css px of ground between a line's ink and its end badge. Pins p03-N/C/G measure 18.7, 18.0, 10.7 at the regional zoom; the W line's end, 6.5, reads as meeting its badge (notes/lines-run.md)
    endGround: 0.5,     // share of that way that is bare ground (not line, not icon)
    minLen: 40,         // css px of traced line needed to judge its shape
    wobbleShare: 0.15,  // share of the length where the heading turns back and forth by more than lines.zigDeg within 3 px (measure: L.zigDeg)
    wobbleExcess: 0.9,  // css px by which the traced line's largest stray from a smooth path (sigma 6 px) exceeds the build geometry's own: a rendering fault. Real bends of the route (W at Federal Center, A near the airport: 2 to 3 px of stray in the geometry itself, at every zoom) are not wobble, so there is no absolute stray limit. Finer drawings stay under 0.5 except G at d3 (1.1) and one lane of A at d4 (1.5); the regional pins are 1.0 to 2.0 (notes/lines-run.md)
    gapPx: 3,           // css px of broken ink between two on-screen stations
  },
  marks: {
    ink: 0.85,          // the brief: a station mark less than this visible is covered
    offFactor: 1.0,     // times the mark's radius (half its longer side) from the centre to the nearest line centre
    edge: 25,           // css px: a mark nearer the screen edge than this is not judged for its line (its box is clipped and the line's ink is cut at the edge; judged sheet: all the 12 to 20 px 'off' marks of the first grid were these)
    clipped: 1,         // css px: a mark touching the screen edge is clipped, so its ink says nothing
  },
  numbers: {
    rotatedDeg: 30,     // the brief
    minScreens: 1,      // a class is judged when its line on screen is at least this many screen lengths (the longer side)
  },
  // Screen-look model steps (look/model.mjs): one model for every picture question, named once here.
  // The nightly run never loads the model code. A premium model runs only when listed in `premium`.
  // DeepSeek V4.1 Flash (free) since 2026-12-18: the owner's earlier Ember route was retired by its provider, not overruled (look/models.md). Opus 5.5 is the fallback: model: 'claude-opus-5-5' runs through Claude Code with the token file (weekly-job.md). `effort` is Codex's reasoning level, kept for a Codex model measured later (look/models.md). `prices` would turn token counts into a cost.
  look: {
    premium: ['claude-opus-5-5'], // the fallback if the free model drifts (look/drift.mjs); switching to it is one line, `model: 'claude-opus-5-5'`
    prices: {},
    model: 'opencode/deepseek-v4.1-flash-free',
    effort: 'xhigh',
    batch: 10, // findings or labels read per call, at most
    // The weekly drift check (look/drift.mjs): the frozen 40-item answer key on look.model when it is free. Below either floor, the coordinator hears once.
    drift: { minRight: 34, minCaught: 17 }, // of 40 items, and of its 20 real faults (look/models.md, judging with an answer key: Ember 37 and 19)
  },
  // Severity of each kind, from the audit's measured rate (look/audit.mjs, look/audit-table.mjs; notes/look-b.md, second audit, new sentences): a kind
  // counts as a fault only under the minimum-evidence rule (qa/screen/lib/triage.mjs): at least 10 findings judged (or every one, at least 6, when a
  // run raises fewer) and at least 70% real, that is the sentence is true of the crop pair and a rider would see a fault. 'note' caps what the
  // detector sets per finding (it never raises one). Kinds not listed keep the detector's own severity. Each capped kind's sample, rate,
  // disposition and next step are in `triage` below.
  // Rates: real findings of the audited ones (the first 12 of a seeded 25 per kind; every finding where there are fewer; the stage 4a rate in brackets).
  severity: {
    'end-detached': 'note',        // 33% real (4 of 12) [12%]: the end badge sits beside the station name by design at every drawing but the regional one
    // label-covered: not capped. The detector sets struck as a note and lost as a fault. The second audit rated it 25% real (3 of 12) [32%], but the owner's phone screenshots are the ground truth for whether a covered name can be read, and the model agreed with a person on only 12 of 20 sentences, so a model rate on 12 findings does not overrule them.
    'label-faint': 'note',         // 50% real (6 of 12) [56%]
    'label-far': 'note',           // 17% real (2 of 12) [4%]: nine of 12 cannot be judged from a crop (distances)
    'label-overlap': 'note',       // 1 finding judged false; unrated under the minimum sample (see triage)
    'line-gap': 'note',            // 0 of 4 [0 of 3]: the stroke is unbroken on the crop
    'line-wobble': 'note',         // 3 of 3 real, unrated: 3 is under the minimum sample (see triage)
    'mark-covered': 'note',        // 8% real (1 of 12) [44%]: marks never drawn at drawing 0 (lines-run.md) and badges under a control, measured on the map alone
    'mark-off-line': 'note',       // 1 of 2 real; unrated under the minimum sample (see triage)
    'chrome-faint': 'note',        // 1 of 5 confirmable: the figures cannot be seen on a crop
    'chrome-covers': 'note',       // 0 of 8: the share of the screen cannot be seen on a crop
    'names-uneven': 'note',        // 0 of 12 real, 10 of 12 cannot tell: neighbours are off the crop
    'number-rotated': 'note',      // 17% real (2 of 12) [16%]: true of 11 of 12, a rider sees a fault in 2
    'number-sparse': 'note',       // 0 of 12: a count over a screen's length cannot be seen on a crop
    'arrival-differs': 'note',     // 42% real (5 of 12): true of 5 of 12 of the first sample, 7 of 12 sentences misdescribe (a mark drawn both ways with another look)
    // label-under-control: 75% real (9 of 12) [40%]: the one kind at the rule's 70%; its station-name findings are faults, decorations are notes (control.faultClasses)
    // label-cut: 67% real (8 of 12) [96%]: just under the rule; left as the detector sets it (a fault only on the page's own framing, a note on views we chose)
    // name-missing: 2 of 3 real; unrated under the minimum sample; left as the detector sets it
  },
  // The record behind every note-capped kind (qa/screen/lib/triage.mjs states the minimum-evidence rule).
  // `judged` findings were looked at one by one, `real` showed something untrue and `cannotTell` could
  // not be decided from the picture; `all` says every
  // finding of the run was judged (the run raised fewer than the sample). Disposition: 'fault' (at the
  // bar and staying a fault), 'repair' (under the bar: a note until the named repair is made and it is
  // re-judged), 'retire' (drop the kind) or 'unrated' (too few to judge: a note until `next` gives it
  // evidence). Every rate is from the audit that set the severity, cited in `evidence`.
  triage: {
    'end-detached': { judged: 12, real: 4, cannotTell: 3, disposition: 'repair', evidence: 'notes/look-b.md, second audit', next: 'judge only the regional drawing: at the others the end badge sits beside the station name by design' },
    'label-faint': { judged: 12, real: 6, cannotTell: 5, disposition: 'repair', evidence: 'notes/look-b.md, second audit', next: 'judge the faint measure against the halo the style actually draws; the sentence was true of 6 of 12' },
    'label-far': { judged: 12, real: 2, cannotTell: 9, disposition: 'repair', evidence: 'notes/look-b.md, second audit', next: 'judge from the record geometry (name to mark), not a crop: 9 of 12 could not be judged from the picture. #685 made that repair for the district leftovers (nearer-other only past the view\'s usual gap; a pointer leader settles a pointing name); re-judge a fresh sample before uncapping' },
    'label-overlap': { judged: 1, real: 0, all: true, disposition: 'unrated', evidence: 'notes/look-b.md, second audit', next: 'a run with at least 6 overlap findings, then judge every one' },
    'line-gap': { judged: 4, real: 0, all: true, disposition: 'repair', evidence: 'notes/look-b.md, second audit', next: 'the stroke was unbroken on all 4 crops: measure the gap at the hand-over zoom where the ink is split' },
    'line-wobble': { judged: 3, real: 3, all: true, disposition: 'unrated', evidence: 'notes/look-b.md, second audit', next: '3 of 3 real but 3 is under the minimum: judge the seeded 12 once a run raises 10' },
    'mark-covered': { judged: 12, real: 1, cannotTell: 6, disposition: 'repair', evidence: 'notes/look-b.md, second audit', next: 'judge marks at the zoom they first draw; 6 of 12 could not be judged' },
    'mark-off-line': { judged: 2, real: 1, cannotTell: 1, all: true, disposition: 'unrated', evidence: 'notes/look-b.md, second audit', next: 'a run with at least 6 findings, then judge every one' },
    'chrome-faint': { judged: 5, real: 1, cannotTell: 4, all: true, disposition: 'repair', evidence: 'notes/look-b.md, second audit', next: 'measure the control background from the page, not the crop: 4 of 5 could not be seen' },
    'chrome-covers': { judged: 8, real: 0, cannotTell: 2, all: true, disposition: 'repair', evidence: 'notes/look-b.md, second audit', next: 'the share of the screen cannot be seen on a crop: judge from the control boxes and the line geometry' },
    'names-uneven': { judged: 12, real: 0, cannotTell: 10, disposition: 'repair', evidence: 'notes/look-b.md, second audit', next: 'judge from the record\'s named/unnamed sequence per line, not a crop: 10 of 12 could not tell. #685 judges a no-name neighbour against the lettering plan for the drawing (a settled far-end-only no-name is not uneven); re-judge a fresh sample before uncapping' },
    'number-rotated': { judged: 12, real: 2, cannotTell: 1, disposition: 'repair', evidence: 'notes/look-b.md, second audit', next: 'the sentence is true of 11 of 12 but a rider sees a fault in 2: measure legibility, not rotation' },
    'number-sparse': { judged: 12, real: 0, cannotTell: 4, disposition: 'repair', evidence: 'notes/look-b.md, second audit', next: 'count over a screen\'s length from the records, not a crop' },
    'arrival-differs': { judged: 12, real: 5, disposition: 'repair', evidence: 'notes/look-b.md, second audit', next: '7 of 12 sentences misdescribe: reword to the mark drawn both ways, then re-judge' },
  },
  // Phone checks (qa/screen/phone/, notes/phone-run.md): what needs the page itself. Every kind but target-small below 24 px starts as a note.
  phone: {
    target: { min: 24, apple: 44, circle: 24 }, // WCAG 2.2 SC 2.5.8 (24 by 24 css px; the spacing exception is a 24 px circle); Apple's default control size 44 pt. Fault: under 24 without the exception.
    device: { name: 'iPhone 16 Pro class, 402 x 874 css px at 3x, 460 ppi', ppi: 460, dpr: 3 }, // 1 css px = 25.4 / (460 / 3) = 0.1656 mm, so 1 mm = 6.04 css px
    thin: { lineMm: 0.2, gapMm: 0.15, gapCountMm: 0.5, markMm: 1.25, markFloorMm: 0.7, margin: 1.25 }, // Ledermann 2022 Table 8.1 (0.2 mm to tell line widths, 0.15 mm gap to separate parallel lines, 0.5 mm to count them) and 2022 abstract (icons 1.25 mm good, 0.7 mm floor, 25% margin). No source calls any of them a hard minimum: notes.
    clutterJump: { below: 0.05, above: 0.05 }, // zoom either side of a drawing's start
    flicker: { step: 0.1, window: 1.0 }, // shown, gone, shown again within this much zoom
  },
  basemapClasses: ['place', 'freeway', 'express-shield'], // our own style classes for names that are not the network's: findings are notes
  link: { origin: process.env.RTD_SITE_URL ?? '' },       // never a real address in a file; read from the environment
};
