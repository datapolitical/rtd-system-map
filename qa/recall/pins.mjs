// Write qa/recall/finds.json from the pins below (qa/recall/README.md).
//
//   node qa/recall/pins.mjs
//
// A find is a fault a person saw. Each is pinned to the ground from a capture
// of the build it was seen on (qa/recall/capture.mjs): the view the capture
// settled at and the picture points (CSS px) where the fault is. The ground
// points are worked out here, so a pin can be checked by opening the same
// view and looking at the same pixels.
//
// `caught_by` lists the finding kinds that count as catching the find; a kind
// no detector reports yet still belongs here, so the score says what is not
// covered instead of leaving it out.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { toLonLat, toWorld } from '../drawn/mercator.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PHONE = { width: 402, height: 874 };
const PINNED = 'Claude, from a capture of the build (qa/recall/capture.mjs), 2026-11-10';
const CHRIS = 'Chris, on a phone, dark mode, the union-building preview, 2026-11-08 (issue #42)';

// The views the captures settled at (zoom/lat/lon), as capture.mjs printed them.
const VIEWS = {
  fifteenth: '17/39.74760/-104.99777',
  ninemile: '16/39.65900/-104.84460',
  ninemileWest: '16/39.65960/-104.84780',
  union: '16/39.75300/-105.00050',
  unionLightRail: '16/39.75560/-105.00240',
  // 2026-11-11, the stations build (e2bae25).
  union13: '13/39.75450/-105.00180',
  union15: '15/39.75450/-105.00180',
  lincoln: '16/39.54560/-104.86955',
  airport: '16/39.84700/-104.67396',
  alameda: '16/39.70868/-104.99316',
  boulderPinch: '13.18056/40.01703/-105.27653',
  broadway: '11/39.70050/-104.98950',
  // 2026-11-15, the signoff-fixes build (40f14d7), sheet 2 by County Line.
  countyLine: '12/39.57500/-104.84500',
  loop59: '16/39.60500/-105.13600',
  colfax24: '10/39.74100/-104.97300',
  // 2026-11-15, the signoff-fixes build (c2bf817), sheet 1 with the 28 picked from a link.
  pick28: '10/39.77160/-104.98630',
};

// Chris's review of the stations build on 2026-11-11: his words on the
// feedback page and one phone screenshot. These pins are given as ground
// points (`at`), read from the build's data and the pictures he commented on,
// not off a gridded capture; the picture pixels are worked out from them.
const REVIEW = {
  issue: 103,
  seen: 'e2bae25',
  latestBuild: '3e38acb',
  looked: '2026-11-11',
  found: 'Chris, on the review page and his phone, the stations build, 2026-11-11 (issue #103)',
  pinned: 'Claude, from the build\'s data and the pictures he commented on (ground points, not a gridded capture), 2026-11-11',
};

const PINS = [
  // 15th Street at Lawrence (the corner #42 places "by Comedy Works, between
  // Larimer and Arapahoe"; the tiles name the cross street Lawrence).
  { id: '42-15th-short', latest: 'gone',  place: '15th Street at Lawrence', view: 'fifteenth', px: [[178, 402], [186, 410]],
    said: 'the 15th Street line stops short of the corner with two stray dots', kind: 'gap', caught_by: ['gap', 'short', 'dangling'], confidence: 'clear', radius: 25 },
  { id: '42-15th-corner', latest: 'changed: the line now follows Lawrence almost to the corner',  place: '15th Street at Lawrence', view: 'fifteenth', px: [[222, 418]],
    said: 'the cross-street line leaves its street and cuts a block corner into 15th', kind: 'off-street', caught_by: ['off-street', 'kink'], confidence: 'clear', radius: 25 },
  { id: '42-15th-arrow', latest: 'still there, about 35 px further along the bend',  place: '15th Street at Lawrence', view: 'fifteenth', px: [[260, 376]],
    said: 'a hook-shaped arrow on a short piece', kind: 'arrow', caught_by: ['arrow', 'hook', 'short'], confidence: 'clear', radius: 20 },
  { id: '42-15th-stops', latest: 'not compared',  place: '15th Street at Lawrence', view: 'fifteenth', px: [[72, 279], [385, 209], [303, 73]],
    said: 'stop circles beside the lines', kind: 'stray-stop', caught_by: ['stray-stop', 'stop-off-line'], confidence: 'approximate: which circles were meant is a reading of the capture', radius: 20 },
  { id: '42-15th-strand-step', latest: 'gone',  place: '15th Street at Lawrence', view: 'fifteenth', px: [[382, 612]],
    said: 'the edge strand steps sideways further down 15th', kind: 'step', caught_by: ['step', 'strand-step'], confidence: 'clear', radius: 25 },

  // Nine Mile.
  { id: '42-ninemile-terminal', latest: 'changed: the outline is still there, the zigzag is gone',  place: 'Nine Mile', view: 'ninemile', px: [[85, 545]],
    said: 'the terminal is a small house-shaped outline with a zigzag in it, with the name on it', kind: 'terminal-shape', caught_by: ['terminal-shape', 'name-on-terminal', 'self-crossing'], confidence: 'clear', radius: 40 },
  { id: '42-ninemile-stops', latest: 'still there', also: '430ea4a',  place: 'Nine Mile', view: 'ninemile', px: [[15, 588], [30, 578], [42, 568], [57, 556]],
    said: 'a row of stops on no line', kind: 'stray-stop', caught_by: ['stray-stop', 'stop-off-line'], confidence: 'clear', radius: 15 },
  { id: '42-ninemile-stub', latest: 'still there: the dotted line still loops and stops short',  place: 'Nine Mile', view: 'ninemile', px: [[222, 488], [232, 492]],
    said: 'the bus line loops and ends in a dotted stub short of the stops', kind: 'dangling', caught_by: ['dangling', 'gap', 'short', 'hook', 'loop', 'slot'], confidence: 'clear', radius: 25 },
  { id: '42-ninemile-step', latest: 'changed: the step is now a break in the line at the same place',  place: 'Nine Mile', view: 'ninemileWest', px: [[201, 582]],
    said: 'a step in the line west of the terminal', kind: 'step', caught_by: ['step', 'strand-step'], confidence: 'approximate: a 2 to 3 px jog, from a second capture shifted west', radius: 20 },
  { id: '42-ninemile-marks', latest: 'still there', also: '430ea4a',  place: 'Nine Mile', view: 'ninemile', px: [[151, 606], [154, 613], [110, 638]],
    said: 'three marks for the rail station', kind: 'extra-mark', caught_by: ['duplicate', 'extra-mark'], confidence: 'clear', radius: 15 },

  // Union Station.
  { id: '42-union-hairline', latest: 'still there', also: '430ea4a',  place: 'Union Station', view: 'union', px: [[20, 262], [55, 320], [100, 390]],
    said: 'the hairline between the two platform marks crosses blocks and 17th Street', kind: 'platform-join', caught_by: ['platform-join'], confidence: 'clear', radius: 20 },
  { id: '42-union-name', latest: 'still there', also: '430ea4a',  place: 'Union Station', view: 'union', px: [[10, 398]],
    said: 'the name runs into the wide bus line', kind: 'over-line', caught_by: ['over-line'], confidence: 'clear', radius: 30 },
  { id: '42-union-concourse', latest: 'still there', also: '430ea4a',  place: 'Union Station', view: 'union', px: [[80, 240]],
    said: 'the concourse is a translucent grey slab with green smears', kind: 'translucent', caught_by: ['translucent', 'fill-over'], confidence: 'approximate: the slab spans about 200 by 180 px; the point is its middle', radius: 90 },
  { id: '42-union-rail-past', latest: 'still there: C, E and W run 41 to 53 px past their mark', also: '430ea4a', place: 'Union Station', view: 'unionLightRail', px: [[165, 397], [176, 405], [185, 410]],
    said: 'light-rail lines run past their platform mark', kind: 'overshoot', caught_by: ['overshoot'], confidence: 'repinned 2026-11-10: the light-rail lines at Union (C, E, W; A, B and G are commuter rail) end at the light-rail station, at the top-left edge of the view Chris looked at, and run about 80 px past their platform capsule; first pinned by mistake at the commuter-rail capsule', radius: 30 },
  { id: '42-union-dashed', latest: 'still there, and more dashed lines wander north-east of the rail',  place: 'Union Station', view: 'union', px: [[300, 300], [260, 335]],
    said: 'dashed part-time lines wander off their solid lines', kind: 'slot', caught_by: ['slot', 'off-street', 'dangling'], confidence: 'approximate: the dashed line that runs on alone past the hook; others beside their solid lines look right', radius: 30 },
  { id: '42-union-hook', latest: 'changed: the hook is now a junction of dashed hairlines',  place: 'Union Station', view: 'union', px: [[318, 285]],
    said: 'a bus line ends in a hook', kind: 'hook', caught_by: ['hook', 'short', 'dangling'], confidence: 'clear', radius: 20 },

  // The stations build, 2026-11-11 (issue #103). Seven things Chris found by
  // eye that no check had a rule for.
  { ...REVIEW, id: '103-union-end-unmarked', latest: 'gone: the light rail\'s mark is drawn from zoom 11', place: 'Union Station', view: 'union13', at: [[-105.00303, 39.75542]],
    said: 'The Light rail lacks a terminal marker.', kind: 'end-unmarked', caught_by: ['end-unmarked', 'dangling', 'mark-short'], confidence: 'clear', radius: 12 },
  { ...REVIEW, id: '103-union-marks-parallel', latest: 'gone: both marks lie along the walk', place: 'Union Station', view: 'union15', at: [[-105.00303, 39.75542]],
    said: 'would it look better if the two station markers were parallel? the light rail is angled', kind: 'marks-not-parallel', caught_by: ['marks-not-parallel', 'mark-askew'], confidence: 'clear', radius: 15 },
  { ...REVIEW, id: '103-union-bus-on-rail', latest: 'still there', also: '3e38acb', place: 'Union Station', view: 'union15', at: [[-105.00326, 39.75481]],
    said: 'it overlaps the bus routes in a way that a hand drawn map wouldn\'t', kind: 'under-rail', caught_by: ['under-rail', 'stop-on-rail'], confidence: 'approximate: which bus line he meant is a reading of the picture', radius: 40 },
  { ...REVIEW, id: '103-lincoln-gap', latest: 'gone: the lines of a pack are on one path', place: 'Lincoln', view: 'lincoln', at: [[-104.86954, 39.54537], [-104.86958, 39.54640]],
    said: 'There\'s an unnecessary gap between the light rail lines', kind: 'uneven-gap', caught_by: ['uneven-gap', 'sliver'], confidence: 'clear', radius: 30 },
  { ...REVIEW, id: '103-lincoln-drift', latest: 'gone: E and R take their places under the mark', place: 'Lincoln', view: 'lincoln', at: [[-104.86940, 39.54420]],
    said: 'there\'s a small gap between the rail lines south of lincoln and they don\'t look straight.', kind: 'drift', caught_by: ['drift', 'steep-ease', 'step'], confidence: 'clear', radius: 40 },
  { ...REVIEW, id: '103-airport-skew', latest: 'gone: the line runs parallel to its platform', place: 'Denver Airport', view: 'airport', at: [[-104.67393, 39.84686]],
    said: 'It\'s also not parallel with the platform which is obviously wrong', kind: 'skew', caught_by: ['skew'], confidence: 'clear', radius: 40 },
  { ...REVIEW, id: '103-airport-past-roof', latest: 'gone: the line ends under the roof, 15 m short of the buffers', place: 'Denver Airport', view: 'airport', at: [[-104.67396, 39.84731]],
    said: 'the line goes too far and it should end under the canopy', kind: 'past-roof', caught_by: ['past-roof'], confidence: 'clear', radius: 20 },
  { ...REVIEW, id: '103-alameda-bus-on-rail', latest: 'still there', also: '3e38acb', place: 'Alameda', view: 'alameda', at: [[-104.99250, 39.70800], [-104.99200, 39.70778]],
    said: 'the buses aren\'t literally on top of the rail so that makes no sense.', kind: 'under-rail', caught_by: ['under-rail', 'stop-on-rail'], confidence: 'clear', radius: 40 },
  { ...REVIEW, id: '103-alameda-jerky', latest: 'gone: C and E take their places under the mark', place: 'Alameda', view: 'alameda', at: [[-104.99400, 39.70970]],
    said: 'the rail lines look jerky rather than clean and hand drawn.', kind: 'drift', caught_by: ['drift', 'steep-ease', 'step'], confidence: 'clear', radius: 40 },
  { ...REVIEW, id: '103-broadway-break', latest: 'gone: C eases over 1.4 km', place: 'I-25 / Broadway', view: 'broadway', at: [[-104.98990, 39.69910]],
    said: 'The rail line breaks at I-25 and Broadway', kind: 'steep-ease', caught_by: ['steep-ease', 'step', 'gap'], confidence: 'clear', radius: 12 },
  // The AT drawn on the 402L/PD street east of County Line: a short stretch where the AT runs beside
  // that street was folded into it, and the whole street took the AT (fixed in the sheets build's fold).
  { issue: 117, seen: '40f14d7', latestBuild: '40f14d7', looked: '2026-11-15', latest: 'still there on 40f14d7; fixed in the next signoff-fixes build',
    found: 'Chris, on a phone, dark mode, the signoff-fixes preview, 2026-11-15 (issue #117)',
    pinned: 'Claude, from the build\'s data (ground points on the street wrongly given the AT), 2026-11-15',
    id: '117-at-off-route', place: 'County Line to E-470', view: 'countyLine', at: [[-104.87590, 39.57860], [-104.87189, 39.56305]],
    said: 'I don\'t think the AT goes off that way', kind: 'route-off-shape', caught_by: ['route-off-shape'], confidence: 'clear', radius: 30 },
  // The 59's end loop runs round blocks (west on one street, north, back east on another). On
  // sheet 4 the bow-smoothing step swapped it for one curve that cut ~450 m inside it (fixed: a
  // sweep is drawn only where it stays within a street's width of the street).
  { issue: 117, seen: 'eac892f', latestBuild: 'eac892f', looked: '2026-11-15', latest: 'still there on eac892f; fixed in the next signoff-fixes build',
    found: 'Claude, checking every sheet street piece against its routes\' GTFS shapes, 2026-11-15 (issue #117)',
    pinned: 'Claude, from the build\'s data (ground points on the curve drawn where the 59 never runs), 2026-11-15',
    id: '117-59-loop-off-shape', place: 'Bowles and Wadsworth, the 59\'s end loop', view: 'loop59', at: [[-105.13900, 39.60560], [-105.13720, 39.60410]],
    said: 'the 59\'s end loop is drawn about 450 m off its own path', kind: 'route-off-shape', caught_by: ['route-off-shape'], confidence: 'clear', radius: 30 },
  // On sheet 1 the 24 (on University) was drawn west along Colfax and 14th to Civic Center: a thin
  // strip between those two streets was drawn as one, and the 24's short crossing of it handed
  // its route to every side of the strip (fixed: only the sides drawn beside a dropped side take its routes).
  { issue: 117, seen: 'eac892f', latestBuild: 'eac892f', looked: '2026-11-15', latest: 'still there on eac892f; fixed in the next signoff-fixes build',
    found: 'Claude, checking every sheet street piece against its routes\' GTFS shapes, 2026-11-15 (issue #117)',
    pinned: 'Claude, from the build\'s data (ground points on Colfax wrongly given the 24), 2026-11-15',
    id: '117-24-colfax', place: 'Colfax, Downing to Broadway', view: 'colfax24', at: [[-104.98000, 39.74100], [-104.96600, 39.74100]],
    said: 'the 24 is drawn along Colfax to Civic Center, where it never runs', kind: 'route-off-shape', caught_by: ['route-off-shape'], confidence: 'clear', radius: 20 },
  // With the 28 picked on sheet 1, the hub's name sat on the 28 where it runs east from the
  // station (fixed: a name has a second place off a route that runs under it, shown while that
  // route is picked, and where it has none its halo knocks the route out under the lettering).
  { issue: 117, seen: 'c2bf817', latestBuild: 'c2bf817', looked: '2026-11-15', latest: 'still there on c2bf817; fixed in the next signoff-fixes build',
    found: 'Chris, on a phone, dark mode, the signoff-fixes preview opened from a review link with the 28 picked, 2026-11-15 (issue #117)',
    pinned: 'Claude, from his screenshot and a capture of the same link (ground points along the name), 2026-11-15',
    id: '117-name-on-pick-28', place: 'Union Station\'s name, sheet 1, the 28 picked', view: 'pick28', at: [[-104.98530, 39.75420], [-104.93510, 39.75420]],
    said: 'The Union Station label sits on top of route 28', kind: 'name-on-pick', caught_by: ['name-on-pick'], confidence: 'clear', radius: 20 },
  // A link with a picked route (#z/lat/lon/bus/28) lit the route but opened no card saying which
  // route it was until it was tapped (fixed: the address's pick opens the card a tap would).
  { issue: 117, seen: 'c2bf817', latestBuild: 'c2bf817', looked: '2026-11-15', latest: 'still there on c2bf817; fixed in the next signoff-fixes build',
    found: 'Chris, on a phone, dark mode, the signoff-fixes preview opened from a review link with the 28 picked, 2026-11-15 (issue #117)',
    pinned: 'Claude, at the picked route in the same link\'s view (the card is the page\'s, not a place on the map), 2026-11-15',
    id: '117-pick-link-no-card', place: 'Any link with a picked route; seen on the 28, sheet 1', view: 'pick28', at: [[-105.07000, 39.75900]],
    said: 'when I click the link, the route is highlighted, but there is no modal box that comes up showing which route it is until I click on the route again', kind: 'pick-no-card', caught_by: ['pick-no-card'], confidence: 'clear', radius: 30 },
  // Chris's screenshot of the 28 picked on sheet 1, dark, from review r-20261115-222036-7101f0 on b35d56b
  // ("this isn't how this should look, right?"); the faults he and the parent session named.
  { issue: 117, seen: 'b35d56b', latestBuild: 'b35d56b', looked: '2026-11-15', latest: 'still there on b35d56b; fixed in the next signoff-fixes build',
    found: 'Chris, on a phone, dark mode, the signoff-fixes preview opened from a review link with the 28 picked, 2026-11-15 (issue #117)',
    pinned: 'Claude, from Chris\'s screenshot in the pick28 view, 2026-11-15',
    id: '117-pick-28-tangle', place: 'The 28 through Union Station, sheet 1', view: 'pick28', at: [[-104.99729, 39.75049]],
    said: 'the 28 is a tangle of overlapping strokes and short stubs through the station mark and its letter row', kind: 'pick-tangle', caught_by: ['pick-crossing', 'pick-stub'], confidence: 'clear', radius: 20 },
  { issue: 117, seen: 'b35d56b', latestBuild: 'b35d56b', looked: '2026-11-15', latest: 'still there on b35d56b; fixed in the next signoff-fixes build',
    found: 'Chris, on a phone, dark mode, the signoff-fixes preview opened from a review link with the 28 picked, 2026-11-15 (issue #117)',
    pinned: 'Claude, from Chris\'s screenshot in the pick28 view, 2026-11-15',
    id: '117-pick-28-steps', place: 'The 28 east of downtown and into the A Line near Peoria, sheet 1', view: 'pick28', at: [[-104.95952, 39.75946], [-104.90116, 39.76210]],
    said: 'stair-step jogs east of downtown and into the A Line station near Peoria', kind: 'pick-step', caught_by: ['pick-step'], confidence: 'clear', radius: 20 },
  { issue: 117, seen: 'b35d56b', latestBuild: 'b35d56b', looked: '2026-11-15', latest: 'still there on b35d56b; fixed in the next signoff-fixes build',
    found: 'Chris, on a phone, dark mode, the signoff-fixes preview opened from a review link with the 28 picked, 2026-11-15 (issue #117)',
    pinned: 'Claude, from Chris\'s screenshot in the pick28 view, 2026-11-15',
    id: '117-pick-28-gaps', place: 'The 28 east of Union Station, sheet 1', view: 'pick28', at: [[-104.97325, 39.75313], [-104.94922, 39.75418]],
    said: 'a small square notch and short separate dashes', kind: 'pick-gap', caught_by: ['pick-gap', 'pick-stub'], confidence: 'clear', radius: 20 },
  { issue: 117, seen: 'b35d56b', latestBuild: 'b35d56b', looked: '2026-11-15', latest: 'still there on b35d56b; fixed in the next signoff-fixes build',
    found: 'Chris, on a phone, dark mode, the signoff-fixes preview opened from a review link with the 28 picked, 2026-11-15 (issue #117)',
    pinned: 'Claude, from Chris\'s screenshot in the pick28 view, 2026-11-15',
    id: '117-pick-28-knockout', place: 'Union Station\'s name over the 28, sheet 1', view: 'pick28', at: [[-104.98530, 39.75420]],
    said: 'the Union Station name knockout reads as a gap in the route', kind: 'pick-knockout', caught_by: ['pick-gap', 'pick-name'], confidence: 'clear', radius: 20 },
  { issue: 117, seen: 'b35d56b', latestBuild: 'b35d56b', looked: '2026-11-15', latest: 'still there on b35d56b; fixed in the next signoff-fixes build',
    found: 'Chris, on a phone, dark mode, the signoff-fixes preview opened from a review link with the 28 picked, 2026-11-15 (issue #117)',
    pinned: 'Claude, from Chris\'s screenshot in the pick28 view, 2026-11-15',
    id: '117-pick-28-v-end', place: 'The 28\'s west end at the G Line, sheet 1', view: 'pick28', at: [[-105.07968, 39.79640]],
    said: 'the west end at the G Line station is an arrow-like V', kind: 'pick-end', caught_by: ['pick-end'], confidence: 'clear', radius: 20 },
  { issue: 117, seen: 'b35d56b', latestBuild: 'b35d56b', looked: '2026-11-15', latest: 'still there on b35d56b; fixed in the next signoff-fixes build',
    found: 'Chris, on a phone, dark mode, the signoff-fixes preview opened from a review link with the 28 picked, 2026-11-15 (issue #117)',
    pinned: 'Claude, from Chris\'s screenshot in the pick28 view, 2026-11-15',
    id: '117-pick-card-thin', place: 'The picked route\'s card', view: 'pick28', at: [[-104.98699, 39.68024]],
    said: 'Route / Bus / 28 says almost nothing', kind: 'card-thin', caught_by: ['pick-no-card'], confidence: 'clear', radius: 20 },
  { issue: 117, seen: 'b35d56b', latestBuild: 'b35d56b', looked: '2026-11-15', latest: 'still there on b35d56b; fixed in the next signoff-fixes build',
    found: 'Chris, on a phone, dark mode, the signoff-fixes preview opened from a review link with the 28 picked, 2026-11-15 (issue #117)',
    pinned: 'Claude, from Chris\'s screenshot in the pick28 view, 2026-11-15',
    id: '117-pick-card-big', place: 'The picked route\'s card', view: 'pick28', at: [[-104.98699, 39.68024]],
    said: 'it covers about a quarter of the screen', kind: 'card-big', caught_by: ['card-big'], confidence: 'clear', radius: 20 },
  { issue: 117, seen: 'b35d56b', latestBuild: 'b35d56b', looked: '2026-11-15', latest: 'still there on b35d56b; fixed in the next signoff-fixes build',
    found: 'Chris, on a phone, dark mode, the signoff-fixes preview opened from a review link with the 28 picked, 2026-11-15 (issue #117)',
    pinned: 'Claude, from Chris\'s screenshot in the pick28 view, 2026-11-15',
    id: '117-pick-unframed', place: 'The 28 on opening its link', view: 'pick28', at: [[-104.98630, 39.77160]],
    said: 'opening a pick link should frame the whole route in the visible area above the card', kind: 'pick-unframed', caught_by: ['pick-unframed'], confidence: 'clear', radius: 20 },
  { issue: 117, seen: 'b35d56b', latestBuild: 'b35d56b', looked: '2026-11-15', latest: 'still there on b35d56b; fixed in the next signoff-fixes build',
    found: 'Chris, on a phone, dark mode, the signoff-fixes preview opened from a review link with the 28 picked, 2026-11-15 (issue #117)',
    pinned: 'Claude, from Chris\'s screenshot in the pick28 view, 2026-11-15',
    id: '117-names-clipped', place: 'Names at the screen\'s edges and under the card, sheet 1', view: 'pick28', at: [[-104.87026, 39.87444], [-105.11951, 39.74521], [-105.10715, 39.71616], [-104.85172, 39.68341], [-105.02132, 39.70982], [-105.05565, 39.60516]],
    said: 'Thornton Crossroads / 104th, Oak, Federal Ctr, Fl… cut at the edges; Alameda, Littleton / Downtown under the card and credit', kind: 'name-clipped', caught_by: ['name-clipped'], confidence: 'clear', radius: 20 },
  { issue: 304, seen: '34d9ff1', latestBuild: '34d9ff1', looked: '2026-11-28',
    latest: 'whole drawing absent in the throttled pinch frame on the parent of the handoff fix',
    found: 'Chris, pinching into Boulder on an iPhone in dark mode, 2026-11-28 (issue #304)',
    pinned: 'Codex, from the manual Playwright cold-pinch capture, 2026-11-28',
    id: '304-boulder-drawing-flash', place: 'Downtown Boulder Station', view: 'boulderPinch',
    at: [[-105.27653, 40.01703]], px: [[195, 332]], size: [390, 664],
    said: 'Transit, streets and labels disappear while land cover remains during the pinch',
    kind: 'drawing-gap', caught_by: ['drawing-gap'], confidence: 'clear', radius: 25 },
];

// The picture point (CSS px in a phone capture of `view`) of a ground point.
const pixel = (view, [lon, lat]) => {
  const [z, vlat, vlon] = VIEWS[view].split('/').map(Number);
  const c = toWorld([vlon, vlat], z);
  const w = toWorld([lon, lat], z);
  return [Math.round(w[0] - c[0] + PHONE.width / 2), Math.round(w[1] - c[1] + PHONE.height / 2)];
};

const ground = (view, [x, y]) => {
  const [z, lat, lon] = VIEWS[view].split('/').map(Number);
  const c = toWorld([lon, lat], z);
  const [plon, plat] = toLonLat([c[0] + x - PHONE.width / 2, c[1] + y - PHONE.height / 2], z);
  return [+plon.toFixed(6), +plat.toFixed(6)];
};

const finds = PINS.map((p) => ({ ...p, px: p.px ?? p.at.map((q) => pixel(p.view, q)) })).map((p) => ({
  id: p.id,
  issue: p.issue ?? 42,
  place: p.place,
  said: p.said,
  kind: p.kind,
  caught_by: p.caught_by,
  // Seen on the build Chris looked at; `also` adds a later build where the
  // fault is unchanged at the same place (compared by eye, same capture view).
  seen_on: [p.seen ?? '0fe749b', ...(p.also ? [p.also] : [])],
  latest: { build: p.latestBuild ?? '430ea4a', looked: p.looked ?? '2026-11-10', status: p.latest },
  theme: 'dark',
  zoom: Number(VIEWS[p.view].split('/')[0]),
  points: p.at ?? p.px.map((px) => ground(p.view, px)),
  radius_px: p.radius,
  capture: { view: VIEWS[p.view], size: p.size ?? [PHONE.width, PHONE.height], px: p.px },
  found_by: p.found ?? CHRIS,
  pinned_by: p.pinned ?? PINNED,
  confidence: p.confidence,
}));

// The phone image has no saved camera coordinates. Match the visible circle
// to the built mark, retaining that qualification instead of fabricating a
// capture view or pixel-to-ground transform. The drawing fingerprint, rather
// than an unverified git commit, identifies the recovered preview build.
const zoomFixture = JSON.parse(fs.readFileSync(path.join(HERE, '../cross-zoom/fixtures/aurora-terminal.json'), 'utf8'));
finds.push({
  id: 'cross-zoom-quebec-terminal',
  place: 'South Quebec Street near Leetsdale Drive',
  said: 'the drawing puts a terminal circle on the shared 73 and 83 line in mid-street',
  kind: 'false-terminal',
  caught_by: ['terminal'],
  seen_on: [zoomFixture.drawing],
  // Moot on drawings made after 2026-12-04: bus lines carry no end mark at all (#309;
  // test/bus-ends.test.mjs). Kept as the record of the fault on the drawing it was seen on.
  latest: { build: zoomFixture.drawing, looked: '2026-12-04', status: 'seen on recovered preview drawing; moot since bus end marks were removed (#309)' },
  theme: 'dark',
  zoom: zoomFixture.zooms[0],
  zoom_note: 'coarse drawing used by the regression control; the screenshot camera zoom is unknown',
  points: zoomFixture.coarse.map((f) => f.geometry.coordinates),
  radius_px: 8,
  found_by: 'Chris, phone screenshot of the zoom preview, 2026-11-28',
  pinned_by: 'Matched the screenshot circle to the nearby built mark and its named routes',
  confidence: 'approximate screenshot-to-ground match; the screenshot camera position and exact zoom are not recorded',
});

const route11Fixture = JSON.parse(fs.readFileSync(path.join(HERE, '../cross-zoom/fixtures/monaco-route11.json'), 'utf8'));
finds.push({
  id: 'cross-zoom-11-monaco-detour',
  place: 'South Monaco Parkway at Leetsdale Drive',
  said: 'the wide drawing sends route 11 north along Monaco and onto Leetsdale, while the closer drawing and GTFS put it on Mississippi',
  kind: 'false-corridor',
  caught_by: ['corridor'],
  seen_on: [route11Fixture.drawing],
  latest: { build: route11Fixture.drawing, looked: '2026-11-28', status: 'seen on recovered preview drawing' },
  theme: 'dark',
  zoom: route11Fixture.zooms[0],
  zoom_note: 'coarse drawing used by the regression control; the screenshot camera zoom is unknown',
  points: [[-104.91275, 39.702917]],
  radius_px: 8,
  found_by: 'Chris, phone screenshot of the zoom preview, 2026-11-28',
  pinned_by: 'Matched the screenshot routes to the recovered coarse and closer bus drawings and the recorded GTFS feed',
  confidence: 'approximate screenshot-to-ground match; the screenshot camera position and exact zoom are not recorded',
});

const route135Fixture = JSON.parse(fs.readFileSync(path.join(HERE, '../cross-zoom/fixtures/route135-chambers.json'), 'utf8'));
finds.push({
  id: 'cross-zoom-135-chambers-detour',
  place: 'South Chambers Road at Quincy Avenue',
  said: 'the wide drawing sends route 135 north along Chambers with route 153 and then west; the closer drawing and GTFS take 135 diagonally across it',
  kind: 'false-corridor',
  caught_by: ['corridor'],
  seen_on: [route135Fixture.drawing],
  latest: { build: route135Fixture.drawing, looked: '2026-11-28', status: 'seen on recovered preview drawing' },
  theme: 'dark',
  zoom: route135Fixture.zooms[0],
  zoom_note: 'coarse drawing used by the regression control; the screenshot camera zoom is unknown',
  points: [[-104.810327, 39.638496]],
  radius_px: 8,
  found_by: 'Chris, phone screenshots of the zoom preview, 2026-11-28',
  pinned_by: 'Matched the screenshot routes to the recovered coarse and closer bus drawings and the recorded GTFS feed',
  confidence: 'approximate screenshot-to-ground match; the screenshot camera positions and exact zooms are not recorded',
});

const route483Fixture = JSON.parse(fs.readFileSync(path.join(HERE, '../cross-zoom/fixtures/route483-chambers.json'), 'utf8'));
finds.push({
  id: 'cross-zoom-483-chambers-detour',
  place: 'South Chambers Road near Pheasant Run',
  said: 'the widest drawing places route 483 on Chambers and Quincy, while the closer drawing and GTFS place it on a different corridor',
  kind: 'false-corridor',
  caught_by: ['corridor'],
  seen_on: [route483Fixture.drawing],
  latest: { build: route483Fixture.drawing, looked: '2026-11-28', status: 'seen on recovered preview drawing' },
  theme: 'dark',
  zoom: route483Fixture.zooms[0],
  zoom_note: 'coarse drawing used by the regression control; the screenshot camera zoom is unknown',
  points: [[-104.812654, 39.635414]],
  radius_px: 8,
  found_by: 'Chris, phone screenshots of the zoom preview, 2026-11-28',
  pinned_by: 'Matched the screenshot routes to the recovered coarse and closer bus drawings and the recorded GTFS feed',
  confidence: 'approximate screenshot-to-ground match; the screenshot camera positions and exact zooms are not recorded',
});

// The selected-route examples in #310 have data-only controls, with their
// anchors recovered from the captured build rather than a phone image.
for (const name of fs.readdirSync(path.join(HERE, '../cross-zoom/fixtures')).filter((name) => /^selected-.*\.json$/.test(name))) {
  const fixture = JSON.parse(fs.readFileSync(path.join(HERE, '../cross-zoom/fixtures', name), 'utf8'));
  finds.push(fixture.pin);
}

// #593: a find is scored only on a frozen fixture (recall.mjs matches
// seen_on against the fixture commit). The builds below were never frozen
// and cannot be recovered as fixtures (no preview deployment URL is
// recorded for them; a branch preview serves only the branch's latest
// build), or their seen_on is a drawing fingerprint rather than a commit.
// Each carries why here; test/recall.test.mjs fails if a find on no frozen
// fixture lacks its reason, or a scored find carries one. Finds maintained
// directly in finds.json carry their reason there.
const unscoredPick = (build) => `Not scored (#593): a picked-route fault on the retired Classic sheets, seen on build ${build}, which was never frozen and whose preview deployment URL is not recorded. The recall model opens a build with no selection state and no detector emits pick kinds, so check:recall cannot replay a picked route; Classic survives only on classic-archive, and selection on the current map is checked with the sheets profile (docs/evaluation.md).`;
const unscoredOffShape = (build) => `Not scored (#593): seen on build ${build} (2026-11-15), which was never frozen; its preview deployment URL is not recorded and the signoff-fixes branch preview now serves the later fixed build, so the seen build cannot be recovered as a fixture. No recall detector emits route-off-shape; the fault was fixed in the next signoff-fixes build (#117), and drawn-against-source shape on the current sheets is checked by qa/screen's shape family and qa/cross-zoom.`;
const unscoredCrossZoom = 'Not scored by check:recall (#593): confirmed and scored elsewhere \u2014 the qa/cross-zoom/fixtures controls run in test/cross-zoom-geometry.test.mjs and fail if this pin is missed (qa/cross-zoom/validation.md). seen_on is a drawing fingerprint, not a git commit (the source checkout was not recovered), so no Classic fixture can be frozen from it and check:recall scores frozen Classic builds only. This place scans clean on current drawings (2026-12-04 fresh rescan).';
const UNSCORED = {
  '117-at-off-route': unscoredOffShape('40f14d7'),
  '117-59-loop-off-shape': unscoredOffShape('eac892f'),
  '117-24-colfax': unscoredOffShape('eac892f'),
  '117-name-on-pick-28': unscoredPick('c2bf817'),
  '117-pick-link-no-card': unscoredPick('c2bf817'),
  '117-pick-28-tangle': unscoredPick('b35d56b'),
  '117-pick-28-steps': unscoredPick('b35d56b'),
  '117-pick-28-gaps': unscoredPick('b35d56b'),
  '117-pick-28-knockout': unscoredPick('b35d56b'),
  '117-pick-28-v-end': unscoredPick('b35d56b'),
  '117-pick-card-thin': unscoredPick('b35d56b'),
  '117-pick-card-big': unscoredPick('b35d56b'),
  '117-pick-unframed': unscoredPick('b35d56b'),
  '117-names-clipped': unscoredPick('b35d56b'),
  '304-boulder-drawing-flash': 'Not scored (#593): a drawing-gap mid-pinch on build 34d9ff1, never frozen. The recall harness scores settled frames from the drawn model, so a motion fault during a pinch cannot be replayed there and no detector emits drawing-gap; the smooth-zoom trial it was seen on is retired and /zoom/ is gone.',
  'cross-zoom-quebec-terminal': `${unscoredCrossZoom} Moot since bus end marks were removed (#309).`,
  'cross-zoom-11-monaco-detour': unscoredCrossZoom,
  'cross-zoom-135-chambers-detour': unscoredCrossZoom,
  'cross-zoom-483-chambers-detour': unscoredCrossZoom,
  'cross-zoom-selected-23': unscoredCrossZoom,
  'cross-zoom-selected-80': unscoredCrossZoom,
  'cross-zoom-selected-206': unscoredCrossZoom,
};
for (const f of finds) if (UNSCORED[f.id]) f.unscored = UNSCORED[f.id];

// Later finds are sometimes maintained directly in finds.json. Preserve them
// when regenerating the historical pins instead of silently removing them.
const currentFile = path.join(HERE, 'finds.json');
const existing = fs.existsSync(currentFile) ? JSON.parse(fs.readFileSync(currentFile, 'utf8')).finds : [];
const generated = new Map(finds.map((f) => [f.id, f]));
const merged = existing.map((f) => generated.get(f.id) ?? f);
const present = new Set(merged.map((f) => f.id));
merged.push(...finds.filter((f) => !present.has(f.id)));
const out = {
  about: 'Faults people found on the map, pinned to the ground. qa/recall/recall.mjs scores every check against them. Add a find whenever a person or the release walk sees a fault (qa/recall/README.md).',
  finds: merged,
};
fs.writeFileSync(path.join(HERE, 'finds.json'), `${JSON.stringify(out, null, 2)}\n`);
console.log(`wrote ${merged.length} finds to qa/recall/finds.json`);
