// The current sheet map's rules, one row per rule, in plain words: hard or soft, the check that
// enforces it (or none yet), the pin or plant that exercises it, and the rider consequence by
// DESIGN.md Principle.
//
// This is the machine-readable source of qa/rules/rules.md: `node qa/rules/render.mjs --write`
// rewrites the table block in it, and test/rules-registry.test.mjs fails when the two drift, when
// a finding kind the checks can raise has no row, or when a row names a check that does not raise
// its kind. A report reads RULES (and ruleStates) to list every rule as no-check-yet, live or
// failing without reading the prose.
//
// A row is one rule, not one check: a check that raises a fault above a threshold and a note
// below it has a hard row and a soft row. Rows with no kind are DESIGN.md rules no check covers
// yet; the full inventory of unchecked DESIGN rules is qa/rules/design-invariants.md (an audit of
// Classic, 2026-11-11) and the current gaps are in qa/evaluation/README.md.
//
// Fields:
//   id          stable key: the finding kind, plus ':fault' or ':note' when the kind has both
//               arms, or a short slug for a rule with no check yet
//   kind        the finding kind a check raises, or null when no check exists
//   area        the section of rules.md (for reading; not the code's family id)
//   level       'hard' (a fault: the version fails until it is fixed or accepted) or 'soft'
//               (a note: one number, which must be no worse than the last version's)
//   words       the rule in plain words
//   check       the file that raises the kind, from the repository root, or null
//   pins        ids in qa/screen/pins.json or qa/screen/pins-data.json
//   plants      ids in qa/screen/plant.mjs PLANTS
//   principle   1 to 6, DESIGN.md's Principles
//   consequence what the rider loses when the rule breaks
//   note        optional: why the level is what it is, or what the check does not cover

/** DESIGN.md's six Principles, short. */
export const PRINCIPLES = {
  1: 'Facts first: nothing a rider acts on is wrong',
  2: 'A pleasure to use, and everything can be read',
  3: 'How often service comes is obvious at a glance',
  4: 'Every label clearly belongs to one thing',
  5: 'Calm, not crowded',
  6: 'Looks designed by a person',
};

/** The sections of rules.md, in reading order. */
export const AREAS = [
  { id: 'truth', title: 'Truth: the map shows the network RTD runs' },
  { id: 'shape', title: 'Shape: each drawing is a truthful simplification' },
  { id: 'relations', title: 'Relations: the drawn lines keep the real ones' },
  { id: 'colour', title: 'Colour: lines can be told apart, and read on their ground' },
  { id: 'steady', title: 'Steady: the same thing looks the same at every drawing and theme' },
  { id: 'labels', title: 'Labels: every name can be read and belongs to one thing' },
  { id: 'lines', title: 'Lines, marks and numbers' },
  { id: 'controls', title: 'Controls, and how a view is reached' },
  { id: 'phone', title: 'On a phone' },
  { id: 'model', title: 'The model review' },
  { id: 'unchecked', title: 'Rules with no check yet' },
];

const TRUTH = 'qa/screen/truth.mjs';
const SHAPE_DIR = 'qa/screen/detect/shape-direction.mjs';
const SHAPE_JOIN = 'qa/screen/detect/shape-join.mjs';
const SHAPE_JUMP = 'qa/screen/detect/shape-jump.mjs';
const SHAPE_RAIL = 'qa/screen/detect/shape-rail.mjs';
const SHAPE_KEPT = 'qa/screen/detect/shape-kept.mjs';
const SHAPE_LOOP = 'qa/screen/detect/shape-loop.mjs';
const REL_POS = 'qa/screen/detect/relation-position.mjs';
const REL_CROSS = 'qa/screen/detect/relation-crossing.mjs';
const BUNDLE = 'qa/screen/detect/bundle.mjs';
const TRANSFER = 'qa/screen/detect/transfer-false.mjs';
const SPACING = 'qa/screen/detect/spacing-off.mjs';
const COLOUR_CLOSE = 'qa/screen/detect/colour-close.mjs';
const COLOUR_GROUND = 'qa/screen/detect/colour-ground.mjs';
const TRUTH_COLOUR = 'qa/screen/detect/truth-colour.mjs';
const PRESENCE = 'qa/screen/detect/steady-presence.mjs';
const STEADY_STYLE = 'qa/screen/detect/steady-style.mjs';
const FEED_DOUBT = 'qa/screen/detect/feed-doubt.mjs';
const LINES = 'qa/screen/detect/lines.mjs';
const CONTROLS = 'qa/screen/detect/controls.mjs';
const CHROME = 'qa/screen/detect/chrome.mjs';
const ARRIVAL = 'qa/screen/arrival.mjs';
const TARGETS = 'qa/screen/phone/targets.mjs';
const MINSIZE = 'qa/screen/phone/minsize.mjs';
const CLUTTER = 'qa/screen/phone/clutter.mjs';
const FLICKER = 'qa/screen/phone/flicker.mjs';
const KEY = 'qa/screen/phone/key.mjs';
const SELECT = 'qa/screen/phone/select.mjs';
const WEEKLY = 'qa/screen/look/weekly.mjs';

export const RULES = [
  // ---- truth
  {
    id: 'truth-feed', kind: 'truth-feed', area: 'truth', level: 'hard',
    words: 'The map is built from the feed RTD publishes now, and that feed covers today.',
    check: TRUTH, pins: [], plants: [], principle: 1,
    consequence: 'The map could show a weekday service that is not running, or a rider cannot tell which RTD service it shows.',
    note: 'The built feed is compared with the published one by checksum, or by version when no checksum was kept.',
  },
  {
    id: 'truth-line', kind: 'truth-line', area: 'truth', level: 'hard',
    words: 'Every line RTD runs trips for is drawn, and every drawn line has trips.',
    check: TRUTH, pins: ['d04-line-d-not-drawn'], plants: [], principle: 1,
    consequence: 'A rider could look for a line that is not there, or trust one that no longer runs.',
    note: 'A one-way line that stops only where other lines stop is positioning, not drawn (a settled decision); d04 is the D line, now a control.',
  },
  {
    id: 'truth-station', kind: 'truth-station', area: 'truth', level: 'hard',
    words: 'Each line stops at exactly the stations its trips serve.',
    check: TRUTH, pins: [], plants: [], principle: 1,
    consequence: 'A rider could be sent to a station the line does not stop at, or miss one it does.',
    note: 'A station name differing from the feed\'s beyond abbreviation is a softer finding of the same kind: counted, not failed.',
  },
  {
    id: 'truth-order', kind: 'truth-order', area: 'truth', level: 'hard',
    words: 'On each line, in each direction, the stations are in the feed\'s order, and the line ends where its most common trips end.',
    check: TRUTH, pins: [], plants: [], principle: 1,
    consequence: 'A rider reading a line end to end could go the wrong way, or expect a stop that is not next.',
    note: 'An end name the check could not match to a feed station is a note, not a fault.',
  },
  {
    id: 'truth-drawn', kind: 'truth-drawn', area: 'truth', level: 'hard',
    words: 'A drawing shows every station of the lines it draws.',
    check: TRUTH, pins: [], plants: [], principle: 1,
    consequence: 'A rider zooming in could lose a station the line really stops at.',
    note: 'A station dropped from a middle drawing is a note; from the finest drawing, or an end station, a fault.',
  },
  {
    id: 'truth-bus', kind: 'truth-bus', area: 'truth', level: 'hard',
    words: 'Every bus route with trips is in the finest drawing, and every drawn bus route has trips.',
    check: TRUTH, pins: [], plants: [], principle: 1,
    consequence: 'A rider could wait for a route that is not drawn, or trust one that stopped running.',
    note: 'A family of routes drawn under one code is matched through the feed names the build records.',
  },

  // ---- shape
  {
    id: 'shape-direction', kind: 'shape-direction', area: 'shape', level: 'hard',
    words: 'A bus line runs along the direction of the streets its routes really take.',
    check: SHAPE_DIR, pins: ['d01-downtown-direction-1', 'd02-downtown-direction-1.5'], plants: [], principle: 1,
    consequence: 'A rider could think a route turns when it does not.',
    note: 'Judged in half-screen and quarter-screen windows; d03 is the control, the same place drawn true at drawing 2 and finer.',
  },
  {
    id: 'shape-off', kind: 'shape-off', area: 'shape', level: 'hard',
    words: 'A bus line is drawn near a street its route really uses.',
    check: SHAPE_DIR, pins: [], plants: [], principle: 1,
    consequence: 'A rider could look for a bus on a street it does not run on.',
    note: 'A fault again after its repair: 6 of 7 findings judged real.',
  },
  {
    id: 'shape-side', kind: 'shape-side', area: 'shape', level: 'hard',
    words: 'A station or stop is drawn on the side of its line where it really is.',
    check: SHAPE_JOIN, pins: [], plants: [], principle: 1,
    consequence: 'A rider could cross the street for a stop that is on the other side.',
  },
  {
    id: 'shape-join', kind: 'shape-join', area: 'shape', level: 'soft',
    words: 'Lines meet on the drawing only where their routes really meet, and routes that meet are drawn meeting.',
    check: SHAPE_JOIN, pins: [], plants: [], principle: 1,
    consequence: 'A rider could read a connection that does not exist, or miss one that does.',
    note: 'Capped at a note: at most 3 of 12 findings were judged real after the repair.',
  },
  {
    id: 'shape-jump', kind: 'shape-jump', area: 'shape', level: 'soft',
    words: 'At a hand-over between drawings, a route\'s line stays where the next drawing has it.',
    check: SHAPE_JUMP, pins: [], plants: [], principle: 1,
    consequence: 'A line could jump sideways as the rider crosses a zoom step.',
    note: 'A route the next drawing leaves out near here is allowed and not counted.',
  },
  {
    id: 'shape-rail', kind: 'shape-rail', area: 'shape', level: 'soft',
    words: 'A rail line follows its true track: no sideways drift, and no bend the track does not have.',
    check: SHAPE_RAIL, pins: [], plants: [], principle: 1,
    consequence: 'A rider could read a rail line as running down the wrong street.',
    note: 'Capped at a note.',
  },
  {
    id: 'shape-kept', kind: 'shape-kept', area: 'shape', level: 'soft',
    words: 'A busier street is not left out while a quieter one is drawn.',
    check: SHAPE_KEPT, pins: [], plants: [], principle: 3,
    consequence: 'A rider could see a thin line where the frequent service is, and none where it is not.',
  },

  // ---- relations
  {
    id: 'shape-loop', kind: 'shape-loop', area: 'relations', level: 'soft',
    words: 'The drawn lines do not close a small loop that the real streets or track do not have.',
    check: SHAPE_LOOP, pins: [], plants: [], principle: 1,
    consequence: 'A rider could read a one-way loop or a connection that is not there.',
    note: 'Capped at a note: 0 of 12 judged real.',
  },
  {
    id: 'relation-position', kind: 'relation-position', area: 'relations', level: 'soft',
    words: 'A station is drawn in the direction it really is from its neighbours, and its nearest drawn neighbour is one of its real nearest.',
    check: REL_POS, pins: [], plants: [], principle: 1,
    consequence: 'A rider could think a station is on the way when it is the other way.',
    note: 'Capped at a note: only 2 findings existed, 1 judged real.',
  },
  {
    id: 'relation-crossing', kind: 'relation-crossing', area: 'relations', level: 'soft',
    words: 'Lines cross on the drawing where the tracks really cross, and not where they do not.',
    check: REL_CROSS, pins: [], plants: [], principle: 1,
    consequence: 'A rider could read an interchange or a shared track that is not there.',
    note: 'Capped at a note until its findings are de-duplicated.',
  },
  {
    id: 'bundle-flip:fault', kind: 'bundle-flip', area: 'relations', level: 'hard',
    words: 'Lines sharing track keep their order across the bundle, except where a line joins or leaves.',
    check: BUNDLE, pins: [], plants: [], principle: 1,
    consequence: 'A rider following one line through a shared corridor could end up on another.',
  },
  {
    id: 'bundle-flip:note', kind: 'bundle-flip', area: 'relations', level: 'soft',
    words: 'A small order change in a bundle is counted, at a number that must not grow.',
    check: BUNDLE, pins: [], plants: [], principle: 1,
    consequence: 'A rider could lose which line is which in a bundle.',
    note: 'Between the accept and refuse thresholds of qa/screen/lib/relation-config.mjs.',
  },
  {
    id: 'bundle-join:fault', kind: 'bundle-join', area: 'relations', level: 'hard',
    words: 'A line leaving or entering a bundle sits on the side it leaves toward, so it does not cross the lines that stay.',
    check: BUNDLE, pins: [], plants: [], principle: 6,
    consequence: 'The bundle reads as tangled and the rider loses which line is which.',
  },
  {
    id: 'bundle-join:note', kind: 'bundle-join', area: 'relations', level: 'soft',
    words: 'A few crossings at a bundle join are counted, at a number that must not grow.',
    check: BUNDLE, pins: [], plants: [], principle: 6,
    consequence: 'The join looks less clean than it is.',
    note: 'Between the accept and refuse thresholds of qa/screen/lib/relation-config.mjs.',
  },
  {
    id: 'bundle-gap:fault', kind: 'bundle-gap', area: 'relations', level: 'hard',
    words: 'Lines sharing track keep the designed clear gap: their centres stay a full pitch apart, so the ink never touches over a long shared stretch.',
    check: BUNDLE, pins: [], plants: [], principle: 2,
    consequence: 'A rider cannot count how many lines run together where their ink merges.',
  },
  {
    id: 'bundle-gap:note', kind: 'bundle-gap', area: 'relations', level: 'soft',
    words: 'A pair run closer than one pitch is counted, at a number that must not grow.',
    check: BUNDLE, pins: [], plants: [], principle: 2,
    consequence: 'Two lines in a bundle read as one where they run closest.',
    note: 'Between the accept and refuse thresholds of qa/screen/lib/relation-config.mjs.',
  },
  {
    id: 'transfer-false', kind: 'transfer-false', area: 'relations', level: 'soft',
    words: 'The drawing does not read as an interchange where there is none: no line passes a station it does not serve, and no through service is drawn broken.',
    check: TRANSFER, pins: [], plants: [], principle: 1,
    consequence: 'A rider could change trains where no change is possible.',
    note: 'Capped at a note: about 2 of 12 judged real.',
  },
  {
    id: 'spacing-off:fault', kind: 'spacing-off', area: 'relations', level: 'hard',
    words: 'Station spacing along a line keeps that line\'s own proportion between drawn and real distance.',
    check: SPACING, pins: [], plants: [], principle: 6,
    consequence: 'The line reads as bunched or stretched, and the map as careless.',
  },
  {
    id: 'spacing-off:note', kind: 'spacing-off', area: 'relations', level: 'soft',
    words: 'A spacing a little off the line\'s own proportion is counted, at a number that must not grow.',
    check: SPACING, pins: [], plants: [], principle: 6,
    consequence: 'Bunched or spread stops make the map read as careless.',
    note: 'Between the accept and refuse thresholds of qa/screen/lib/relation-config.mjs.',
  },

  // ---- colour
  {
    id: 'colour-close:fault', kind: 'colour-close', area: 'colour', level: 'hard',
    words: 'Two lines that meet in a drawing are far enough apart in colour to be told apart in normal vision.',
    check: COLOUR_CLOSE, pins: ['p08-NE', 'p08-GC', 'd07-e-and-n-too-close', 'd09-planted-two-rail-lines-one-colour'], plants: [], principle: 2,
    consequence: 'A rider could follow the wrong line through a station.',
    note: 'd09 is a fault planted into the real data, scored with the pins.',
  },
  {
    id: 'colour-close:note', kind: 'colour-close', area: 'colour', level: 'soft',
    words: 'Two lines too close only under a colour-vision simulation, or that never meet, are counted at a number that must not grow.',
    check: COLOUR_CLOSE, pins: [], plants: [], principle: 2,
    consequence: 'Two lines look alike to some riders, even where they meet.',
  },
  {
    id: 'colour-ground:fault', kind: 'colour-ground', area: 'colour', level: 'hard',
    words: 'A rail line, station mark, badge or stop dot stands at least 3:1 against the ground it is drawn on.',
    check: COLOUR_GROUND, pins: ['d06-rail-lines-under-3-to-1-light'], plants: [], principle: 2,
    consequence: 'On a phone in daylight a rider could lose a line or a station against the map.',
    note: 'A line passes on its fill or its casing, a mark on its fill or outline.',
  },
  {
    id: 'colour-ground:note', kind: 'colour-ground', area: 'colour', level: 'soft',
    words: 'A bus line under 3:1 is counted, not failed: the bus steps are faint on purpose, by frequency.',
    check: COLOUR_GROUND, pins: [], plants: [], principle: 2,
    consequence: 'A quiet bus line is hard to see, which also says it is quiet.',
  },
  {
    id: 'truth-colour', kind: 'truth-colour', area: 'colour', level: 'soft',
    words: 'A rail line is drawn in the colour the ink rule gives its feed colour, and not nearer another line\'s colour.',
    check: TRUTH_COLOUR, pins: [], plants: [], principle: 2,
    consequence: 'A line drifts from RTD\'s own colour, so it is harder to match with the rest of RTD\'s information, and two lines could be confused.',
    note: 'Soft today though the detector has a fault arm (the drawn colour nearer another route\'s): the triage cap turns every truth-colour finding into a note until it is cleared. The ink rule darkens a colour only so far, then cases it instead.',
  },

  // ---- steady
  {
    id: 'steady-presence', kind: 'steady-presence', area: 'steady', level: 'soft',
    words: 'A thing drawn at one drawing stays drawn at every finer one, in both themes.',
    check: PRESENCE, pins: ['d08-planted-rail-gone-from-a-drawing'], plants: [], principle: 2,
    consequence: 'A mark, line or name could come and go as the rider zooms, and they could not tell what is really there.',
    note: 'Capped at a note: no findings on the real data yet; d08 is a plant scored with the pins.',
  },
  {
    id: 'steady-style', kind: 'steady-style', area: 'steady', level: 'hard',
    words: 'The same line looks the same at the next drawing, and in the other theme, unless a settled decision changes it.',
    check: STEADY_STYLE, pins: ['d05-express-colour-changes-1.5-to-2'], plants: [], principle: 2,
    consequence: 'A line changing colour or width as the rider zooms reads as another line.',
    note: 'd05 is the express class change, settled by the overview\'s rules; a change anywhere else is still a fault.',
  },
  {
    id: 'feed-doubt', kind: 'feed-doubt', area: 'steady', level: 'soft',
    words: 'RTD\'s feed follows the published GTFS rules: stops on their shapes, stops apart, times a vehicle can keep, short names within their limit.',
    check: FEED_DOUBT, pins: [], plants: [], principle: 1,
    consequence: 'The map can repeat RTD\'s own error, so a rider sees a stop or a time that cannot be right.',
    note: 'Always a note: the feed is RTD\'s, not the map\'s. The place is kept so another finding there can cite it.',
  },

  // ---- labels
  {
    id: 'label-covered:fault', kind: 'label-covered', area: 'labels', level: 'hard',
    words: 'A station name is never covered so far that a rider has to guess its letters.',
    check: 'qa/screen/detect/label-covered.mjs', pins: ['p01-8.9', 'p01-9.7-ne', 'p01-9.7-w', 'p01-9.7-s'], plants: ['line-across-name'], principle: 2,
    consequence: 'A rider cannot read where they are, or which station a line stops at.',
  },
  {
    id: 'label-covered:note', kind: 'label-covered', area: 'labels', level: 'soft',
    words: 'Ink on a name that still reads is counted, at a number that must not grow.',
    check: 'qa/screen/detect/label-covered.mjs', pins: [], plants: [], principle: 2,
    consequence: 'A name is a little harder to read than a clean one.',
    note: 'Short names are read from fewer letters, so they are lost only above a higher share.',
  },
  {
    id: 'label-cut:fault', kind: 'label-cut', area: 'labels', level: 'hard',
    words: 'On a view the page chose, no station name is cut by the screen edge.',
    check: 'qa/screen/detect/label-cut.mjs', pins: ['p06-12.85', 'p06-11.9'], plants: ['name-cut'], principle: 2,
    consequence: 'A rider following a search result sees half a name.',
  },
  {
    id: 'label-cut:note', kind: 'label-cut', area: 'labels', level: 'soft',
    words: 'On a view the rider panned to, a cut name is counted, at a number that must not grow.',
    check: 'qa/screen/detect/label-cut.mjs', pins: [], plants: [], principle: 2,
    consequence: 'At the edge of a panned view a name is half seen.',
    note: 'The decision log says names are cropped at the edge when panning.',
  },
  {
    id: 'label-faint', kind: 'label-faint', area: 'labels', level: 'soft',
    words: 'A name\'s text is at least 3:1 against what is around it.',
    check: 'qa/screen/detect/label-faint.mjs', pins: [], plants: ['name-faint'], principle: 2,
    consequence: 'A name is there but cannot be read on a busy background.',
    note: 'Capped at a note; basemap names that are grey by design are one finding per class.',
  },
  {
    id: 'label-far', kind: 'label-far', area: 'labels', level: 'soft',
    words: 'A station\'s name is nearer its own mark than any other station\'s, and not far from it.',
    check: 'qa/screen/detect/label-far.mjs', pins: ['p02', 'p11-yale'], plants: ['name-far'], principle: 4,
    consequence: 'A rider could tie a name to the wrong station.',
    note: 'Capped at a note: 2 of 12 judged real, most cannot be judged from a crop.',
  },
  {
    id: 'label-jump', kind: 'label-jump', area: 'labels', level: 'soft',
    words: 'A name keeps its place against its own mark between neighbouring zooms.',
    check: 'qa/screen/detect/label-jump.mjs', pins: ['p16-name-jump-12'], plants: [], principle: 2,
    consequence: 'A name that jumps across its mark reads as a different station, and the rider loses their place.',
    note: 'Capped at a note: a jump is a placement change, not a wrong fact, and the grid samples only part of each band.',
  },
  {
    id: 'label-overlap', kind: 'label-overlap', area: 'labels', level: 'soft',
    words: 'Two labels\' text does not touch, and two names are not drawn as one piece.',
    check: 'qa/screen/detect/label-overlap.mjs', pins: [], plants: ['names-overlap'], principle: 4,
    consequence: 'Two names could read as one, and a rider lose which is which.',
    note: 'Capped at a note: too few findings to rate.',
  },
  {
    id: 'label-under-control:fault', kind: 'label-under-control', area: 'labels', level: 'hard',
    words: 'A control does not cover a station name.',
    check: 'qa/screen/detect/label-under-control.mjs', pins: ['p05-cc', 'p05-eng', 'p05-wm', 'p05-9.7', 'p05-osage'], plants: ['control-over-name'], principle: 2,
    consequence: 'The name under the search bar or the key is lost.',
  },
  {
    id: 'label-under-control:note', kind: 'label-under-control', area: 'labels', level: 'soft',
    words: 'A control over any other label is counted, at a number that must not grow.',
    check: 'qa/screen/detect/label-under-control.mjs', pins: [], plants: [], principle: 2,
    consequence: 'A decoration or a bus number is hidden; the rider loses less.',
  },
  {
    id: 'name-missing', kind: 'name-missing', area: 'labels', level: 'hard',
    words: 'A station whose mark is in clear view is named, when the drawing\'s plan names it, or it is an end station or the hub.',
    check: 'qa/screen/detect/name-missing.mjs', pins: [], plants: ['name-removed'], principle: 2,
    consequence: 'A rider sees a station mark with no way to know what it is.',
  },
  {
    id: 'names-uneven', kind: 'names-uneven', area: 'labels', level: 'soft',
    words: 'Along one rail line, a named station is not outranked by an unnamed neighbour.',
    check: 'qa/screen/detect/names-uneven.mjs', pins: ['p07'], plants: ['higher-rank-removed'], principle: 2,
    consequence: 'A lesser station keeps its name while a bigger one loses it, and the rider\'s sense of place is wrong.',
    note: 'Capped at a note: 0 of 12 judged real.',
  },

  // ---- lines, marks and numbers
  {
    id: 'end-detached', kind: 'end-detached', area: 'lines', level: 'soft',
    words: 'A rail line\'s ink reaches its end badge or end station mark, with no ground showing between.',
    check: LINES, pins: ['p03-N', 'p03-G', 'p03-C'], plants: ['line-shortened'], principle: 1,
    consequence: 'A rider could read the line as stopping short of its station.',
    note: 'Capped at a note: the end badge sits beside the name by design at most drawings.',
  },
  {
    id: 'line-gap', kind: 'line-gap', area: 'lines', level: 'soft',
    words: 'A rail line is unbroken between two on-screen stations, and does not stop short of its terminal mark.',
    check: LINES, pins: [], plants: ['line-piece-removed'], principle: 1,
    consequence: 'A break reads as a line ending in the middle of its route.',
    note: 'Capped at a note: 0 of 4 judged real.',
  },
  {
    id: 'line-wobble', kind: 'line-wobble', area: 'lines', level: 'soft',
    words: 'A rail line does not turn back and forth, and does not stray from a smooth path more than the build\'s own geometry does.',
    check: LINES, pins: ['p04'], plants: ['line-kinked'], principle: 6,
    consequence: 'The line looks drawn by mistake, and the map less trustworthy.',
    note: 'Capped at a note: 3 of 3 real, too few to rate.',
  },
  {
    id: 'mark-covered', kind: 'mark-covered', area: 'lines', level: 'soft',
    words: 'A station mark, rail letter or badge is at least 85% visible.',
    check: LINES, pins: [], plants: ['mark-covered'], principle: 2,
    consequence: 'A rider could miss a station, or a line\'s letter.',
    note: 'Capped at a note: 1 of 12 judged real.',
  },
  {
    id: 'mark-off-line', kind: 'mark-off-line', area: 'lines', level: 'soft',
    words: 'A station mark sits on its line, within its own radius.',
    check: LINES, pins: [], plants: ['mark-off-line'], principle: 4,
    consequence: 'A rider could tie a mark to a line it does not serve.',
    note: 'Capped at a note: 1 of 2 judged real.',
  },
  {
    id: 'number-rotated', kind: 'number-rotated', area: 'lines', level: 'soft',
    words: 'A bus route number is not turned more than 30 degrees from upright.',
    check: LINES, pins: ['p14-rotated'], plants: [], principle: 2,
    consequence: 'A rider cannot read which route a number belongs to.',
    note: 'Capped at a note: 2 of 12 judged real.',
  },
  {
    id: 'number-sparse', kind: 'number-sparse', area: 'lines', level: 'soft',
    words: 'A long street keeps enough route numbers that each route on it is labelled.',
    check: LINES, pins: [], plants: [], principle: 4,
    consequence: 'A rider has to guess which route runs on that stretch.',
    note: 'Capped at a note; a class is judged only when its line is at least one screen long.',
  },

  // ---- controls
  {
    id: 'chrome-faint', kind: 'chrome-faint', area: 'controls', level: 'soft',
    words: 'Text in a control with no opaque background is at least 4.5:1 against the map behind it.',
    check: CHROME, pins: [], plants: ['control-dimmed'], principle: 2,
    consequence: 'A button\'s word disappears over a busy part of the map.',
    note: 'Capped at a note: the figures cannot be confirmed from a crop.',
  },
  {
    id: 'chrome-covers', kind: 'chrome-covers', area: 'controls', level: 'soft',
    words: 'On a view the page chose, controls stay off rail linework, stations and line ends, cover at most a fifth of the screen, and keep out of its middle third.',
    check: CHROME, pins: [], plants: ['control-huge'], principle: 2,
    consequence: 'The map is hidden where the rider just asked to look.',
    note: 'Capped at a note: 0 of 8 judged real, the share cannot be seen on a crop.',
  },
  {
    id: 'control-unnamed', kind: 'control-unnamed', area: 'controls', level: 'soft',
    words: 'Every control the page draws has an accessible name or text.',
    check: CONTROLS, pins: [], plants: [], principle: 2,
    consequence: 'A rider and a screen reader both get an unlabelled button.',
    note: 'Never rated against a person\'s judgement, so a note.',
  },
  {
    id: 'thumb-reach', kind: 'thumb-reach', area: 'controls', level: 'soft',
    words: 'A control a rider must tap is not centred in the top quarter of the screen.',
    check: CONTROLS, pins: [], plants: [], principle: 2,
    consequence: 'One-handed, the rider has to stretch or use both hands.',
    note: 'A rule of thumb, not a measured standard, so a note whatever the share.',
  },
  {
    id: 'arrival-differs', kind: 'arrival-differs', area: 'controls', level: 'soft',
    words: 'The same view draws the same whether the rider panned to it or followed a link to it.',
    check: ARRIVAL, pins: [], plants: [], principle: 2,
    consequence: 'What the rider sees depends on how they got there, so they cannot trust it.',
    note: 'Capped at a note: 5 of 12 judged real.',
  },

  // ---- phone
  {
    id: 'target-small:fault', kind: 'target-small', area: 'phone', level: 'hard',
    words: 'A thing a rider can tap is at least 24 by 24 css px, or a 24 px circle on it meets no other target.',
    check: TARGETS, pins: [], plants: [], principle: 2,
    consequence: 'A rider misses the button or the stop, and taps the wrong thing.',
  },
  {
    id: 'target-small:note', kind: 'target-small', area: 'phone', level: 'soft',
    words: 'A control under Apple\'s 44 by 44 is counted, at a number that must not grow.',
    check: TARGETS, pins: [], plants: [], principle: 2,
    consequence: 'The target is smaller than the platform\'s own default.',
    note: '44 is decided for the sun/moon button and the stop hit areas only.',
  },
  {
    id: 'ink-thin', kind: 'ink-thin', area: 'phone', level: 'soft',
    words: 'A drawn line is at least 0.2 mm wide, and a mark at least 0.7 mm across (1.25 mm is the good size), on a phone at reading distance.',
    check: MINSIZE, pins: [], plants: [], principle: 2,
    consequence: 'A thin line or a small mark disappears on a phone.',
    note: 'Published figures are notes, not hard minimums: none was tested as a hard limit.',
  },
  {
    id: 'gap-thin', kind: 'gap-thin', area: 'phone', level: 'soft',
    words: 'Parallel lines are either visibly separated (0.15 mm) or drawn merged, and at least 0.5 mm apart to be counted.',
    check: MINSIZE, pins: [], plants: [], principle: 2,
    consequence: 'Two lines read as one, or as a smudge.',
  },
  {
    id: 'clutter', kind: 'clutter', area: 'phone', level: 'soft',
    words: 'A view is not so crowded that the rider cannot find the map\'s features.',
    check: CLUTTER, pins: [], plants: [], principle: 5,
    consequence: 'The rider has to hunt for a line or a name.',
    note: 'A number by view (subband entropy), never a pass or fail.',
  },
  {
    id: 'clutter-jump', kind: 'clutter-jump', area: 'phone', level: 'soft',
    words: 'Crowding changes gently from one drawing to the next.',
    check: CLUTTER, pins: [], plants: [], principle: 5,
    consequence: 'A sudden jump at a zoom step reads as a different map.',
  },
  {
    id: 'flicker', kind: 'flicker', area: 'phone', level: 'soft',
    words: 'A name, number or letter that appears does not vanish and come back within a short zoom window while its place is still on screen.',
    check: FLICKER, pins: [], plants: [], principle: 2,
    consequence: 'The rider sees labels blink as they zoom.',
  },
  {
    id: 'key-mismatch', kind: 'key-mismatch', area: 'phone', level: 'soft',
    words: 'The key shows only the letters and routes the map has drawn in this view.',
    check: KEY, pins: [], plants: [], principle: 4,
    consequence: 'The rider looks for a letter that is not there.',
  },
  {
    id: 'select-fit', kind: 'select-fit', area: 'phone', level: 'soft',
    words: 'After a route is picked, the whole route is inside the clear part of the screen.',
    check: SELECT, pins: [], plants: [], principle: 2,
    consequence: 'The rider has to pan to see the route they asked for.',
  },

  // ---- model
  {
    id: 'trace-wrong', kind: 'trace-wrong', area: 'model', level: 'hard',
    words: 'A journey question put to the model gets the right answer, checked twice.',
    check: WEEKLY, pins: [], plants: [], principle: 1,
    consequence: 'A rider reading the map would take the wrong route.',
    note: 'Only when qa/screen/look/models.md says journey questions are trusted; the same wrong answer twice is one finding.',
  },

  // ---- no check yet
  {
    id: 'key-explains-styles', kind: null, area: 'unchecked', level: 'soft',
    words: 'Every line style the map draws (colour, dash, width) is explained in the key.',
    check: null, pins: ['p09-styles'], plants: [], principle: 2,
    consequence: 'A rider sees a dashed pink line and cannot tell what it means.',
    note: 'The page\'s only key is RTD\'s stop-group table: it has no line colours or styles (owner item 15, qa/screen/notes/decisions.md).',
  },
  {
    id: 'bus-numbers-tied', kind: null, area: 'unchecked', level: 'soft',
    words: 'A bus route\'s number is tied to one line or one street, so a rider can tell which route is which without a tap.',
    check: null, pins: [], plants: [], principle: 4,
    consequence: 'A rider has to tap every line to know its route.',
    note: 'DESIGN.md says this is not drawn yet: the scheme and its zoom are still to be found (#7). The number checks judge numbers that are drawn, not what they are tied to.',
  },
  {
    id: 'live-switch-state', kind: null, area: 'unchecked', level: 'soft',
    words: 'The Live switch says whether Live is on.',
    check: null, pins: ['p12-live-switch'], plants: [], principle: 2,
    consequence: 'A rider cannot tell whether the times are for now or for a typical weekday.',
    note: 'The button has a name (control-unnamed checks that); its state is not checked.',
  },
];

/** The rows of one finding kind. */
export const rowsOfKind = (kind) => RULES.filter((r) => r.kind === kind);

/**
 * Every rule with its state for one run's findings (and, optionally, the last version's counts).
 * A row with no check is no-check-yet. A finding belongs to the rows of its kind: a fault to the
 * hard rows, a note to the soft ones; a kind with rows of one level only takes every finding of
 * that kind. A hard row is failing when one of its faults is reported; a soft row when its count
 * is over the baseline's (a soft rule is a number that must not get worse). `baseline` is
 * { [rule id]: count }, which a report keeps from the previous run.
 */
export function ruleStates(findings = [], baseline = {}) {
  const levels = new Map();
  for (const r of RULES) if (r.kind) (levels.get(r.kind) ?? levels.set(r.kind, new Set()).get(r.kind)).add(r.level);
  return RULES.map((r) => {
    if (!r.kind) return { id: r.id, state: 'no-check-yet', count: 0, faults: 0 };
    const all = findings.filter((f) => f.kind === r.kind);
    const mine = levels.get(r.kind).size > 1 ? all.filter((f) => (f.severity === 'fault') === (r.level === 'hard')) : all;
    const faults = mine.filter((f) => f.severity === 'fault').length;
    const over = r.level === 'hard' ? faults > 0 : mine.length > (baseline[r.id] ?? 0);
    return { id: r.id, state: over ? 'failing' : 'live', count: mine.length, faults };
  });
}

const checkLabel = (p) => (p.startsWith('qa/screen/') ? p.slice('qa/screen/'.length) : p);
const checkCell = (r) => (r.check ? `[${checkLabel(r.check)}](../screen/${checkLabel(r.check)})` : 'no check yet');
const pinCell = (r) => {
  const list = [...r.pins, ...r.plants.map((p) => `plant ${p}`)];
  return list.length ? list.join(', ') : 'none';
};

/** The table block of rules.md, from RULES: one table per area, in AREAS order. */
export function renderRules() {
  const out = [];
  for (const area of AREAS) {
    const rows = RULES.filter((r) => r.area === area.id);
    if (!rows.length) continue;
    out.push(`### ${area.title}`, '');
    out.push('| Rule | In plain words | Level | Check | Pin or plant | Principle: rider consequence |');
    out.push('|---|---|---|---|---|---|');
    for (const r of rows) out.push(`| \`${r.id}\` | ${r.words}${r.note ? ` *${r.note}*` : ''} | ${r.level} | ${checkCell(r)} | ${pinCell(r)} | ${r.principle}: ${r.consequence} |`);
    out.push('');
  }
  return out.join('\n').trimEnd() + '\n';
}
