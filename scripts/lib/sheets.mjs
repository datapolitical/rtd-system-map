import { railDrawing } from './zoom-rail.mjs';
// The five sheets (DESIGN.md, "Five sheets"). The map is five finished
// drawings, each for one fixed zoom on a phone, like five printed maps. This
// turns the build's network into what one sheet draws: every rail line as one
// smooth path, each station as one mark across the lines that stop there, a
// letter for each line wherever it runs alone, and every bus street.
//
// Every rule here is in screen pixels at the sheet's zoom, and none names a
// place, a line or a sheet. A sheet is this procedure run at its zoom, so
// RTD's changes redraw all of them and another sheet is one more row in SHEETS.
import { sideLines } from './pairs.mjs';
import { commonNames } from './common-names.mjs';
import { ANCHORS } from './labels.mjs';
import { textWidth } from '../glyphs.mjs';
import { DARK_INK, DRAWINGS, LOWEST, HIGHEST, RAIL_KEEPOUT, AIRPORT_PLANE } from '../../public/js/sheets/style.js';
import { contrast } from '../../public/js/color.js';
import { routeLine } from './routeline.mjs';
import { stopBearing } from './stops.mjs';
import { routeStopRadius, ROUTE_STOP_STROKE } from '../../public/js/route-stops.js';

/** A small cost for a station name on a side other than the one chosen across zooms (#331).
 * It is below one collision, so a clear side still wins where the chosen one cannot be set.
 * An ordinary placement no longer relies on this cost alone: the chosen side holds while
 * it is hard-clear (see betterPlacement in names); the cost still steers picked-route
 * second places and the score thresholds that decide shortening and crowding. */
const SIDE_COST = 60;

/** The sheets: the zoom each is drawn for and which set of bus streets it uses. Sheet 0 is the
 * whole district on one screen (#152); the page opens on sheet 1. */
export const SHEETS = [
  { id: 0, zoom: 8.75, streets: 'far', whole: true },
  { id: 1, zoom: 10, streets: 'far', opens: true },
  { id: 2, zoom: 12, streets: 'far' },
  { id: 3, zoom: 14, streets: 'far' },
  { id: 4, zoom: 16, streets: 'near' },
];

/**
 * RTD's district, light enough to hand the page (#152). The build's boundary is RTD's mask
 * (DESIGN.md, "Map geometry"): a large rectangle with the district cut out of it, and the
 * places inside the cut-outs that are not in the district as polygons of their own. The
 * district is the cut-outs, each with those places as its holes; a boundary with no mask is
 * taken as the district itself. Every ring is simplified to about `metres`, and pieces and holes
 * smaller than `minKm2` are dropped. The whole-district sheet names only the towns inside it
 * (public/js/sheets/style.js, place).
 */
export function districtShape(boundary, metres = 250, minKm2 = 1) {
  const polygons = (boundary?.features ?? []).flatMap((f) => (f.geometry?.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry?.type === 'MultiPolygon' ? f.geometry.coordinates : []));
  if (!polygons.length) return null;
  const k = Math.cos((polygons[0][0][0][1] * Math.PI) / 180);
  const xy = ([x, y]) => [x * k * 111.32, y * 110.54]; // km
  const area = (ring) => Math.abs(ring.reduce((sum, p, i) => { const [a, b] = [xy(p), xy(ring[(i + 1) % ring.length])]; return sum + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
  const inside = ([x, y], ring) => {
    let at = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [[xi, yi], [xj, yj]] = [ring[i], ring[j]];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) at = !at;
    }
    return at;
  };
  const simplify = (ring) => {
    const pts = ring.map(xy);
    const keep = new Uint8Array(ring.length);
    keep[0] = keep[ring.length - 1] = 1;
    const stack = [[0, ring.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      let [worst, at] = [-1, 0];
      for (let i = a + 1; i < b; i++) {
        const { d } = toSegment(pts[i], pts[a], pts[b]);
        if (d > worst) [worst, at] = [d, i];
      }
      if (worst * 1000 > metres) { keep[at] = 1; stack.push([a, at], [at, b]); }
    }
    const out = ring.filter((_, i) => keep[i]).map(([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5]);
    return out.length >= 4 ? out : null;
  };
  // The mask: the polygon with holes whose outer ring holds every other polygon.
  const mask = polygons.find((rings) => rings.length > 1 && polygons.every((o) => o === rings || inside(o[0][0], rings[0])));
  const pieces = mask
    ? mask.slice(1).map((hole) => [hole, ...polygons.filter((o) => o !== mask && inside(o[0][0], hole)).map((o) => o[0])])
    : polygons;
  const kept = pieces.filter((rings) => area(rings[0]) >= minKm2)
    .map((rings) => rings.filter((ring, i) => !i || area(ring) >= minKm2).map(simplify).filter(Boolean))
    .filter((rings) => rings.length);
  return kept.length ? { type: 'MultiPolygon', coordinates: kept } : null;
}

/**
 * What stepping out to the whole-district sheet frames, as [west, south, east, north]: the
 * frequent network (bus streets every 15 minutes or better) side to side, and the rail lines,
 * stations, letters, station names (`bx`, px from the station) and bus streets within that span top to bottom
 * (wholeFrame). The map centres on this and comes as close as fits each screen (#152,
 * public/js/sheets/main.js). The rail lines that run on past its sides, to the airport, are
 * named where they leave it (Chris, 2026-11-18). A sheet with no frequent bus frames its rail.
 */
export const RAIL_KINDS = new Set(['rail', 'station', 'letter']);
export function sheetExtent(drawn, sheet) {
  const px = (c) => toPx(c, sheet.zoom);
  const points = (c, out = []) => { if (typeof c[0] === 'number') out.push(px(c)); else c.forEach((k) => points(k, out)); return out; };
  const streets = drawn.features.filter((f) => f.properties.kind === 'bus' && f.geometry).map((f) => ({ cls: f.properties.cls, path: points(f.geometry.coordinates) }));
  const rail = [];
  for (const f of drawn.features) {
    if (!f.geometry || !RAIL_KINDS.has(f.properties.kind) || f.properties.alt || f.properties.edge) continue;
    rail.push(points(f.geometry.coordinates));
    if (f.properties.shape === 'name' && f.properties.bx) {
      const [bx0, by0, bx1, by1] = String(f.properties.bx).split(',').map(Number);
      const at = px(f.geometry.coordinates);
      rail.push([[at[0] + bx0, at[1] + by0], [at[0] + bx1, at[1] + by1]]);
    }
  }
  const box = wholeFrame(streets, rail);
  if (!box) return null;
  const [w, n] = toLonLat([box[0], box[1]], sheet.zoom);
  const [e, s] = toLonLat([box[2], box[3]], sheet.zoom);
  const r = (v) => Math.round(v * 1e5) / 1e5;
  return [r(w), r(s), r(e), r(n)];
}

/**
 * The frame widened north and south to hold every served stop inside its east-west span (#285):
 * the drawing's own extent can stop a few px short of a stop the sheet leaves off (Longmont's
 * northernmost). `stops` is the built stops layer; nothing here names a place.
 */
export function withServedStops(frame, stops) {
  if (!frame || !stops) return frame;
  let [w, s, e, n] = frame;
  for (const f of stops.features ?? []) {
    const c = f.geometry?.coordinates;
    if (!c || typeof c[0] !== 'number' || c[0] < frame[0] || c[0] > frame[2]) continue;
    s = Math.min(s, c[1]); n = Math.max(n, c[1]);
  }
  const r = (v) => Math.round(v * 1e5) / 1e5;
  return [w, r(s), e, r(n)];
}

/** Sizes in pixels, by sheet id. The page draws with these; so does the build. A table with a
 * value per sheet also answers a fractional sheet id between two sheets, straight between their
 * values (running, below), so the build draws any zoom (#155). */
export const SIZES = {
  // The picked route's line (routeLine, DESIGN.md "the picked route"): ends this close are one
  // corner; a dead end shorter than a stub goes; a second street closer than `apart` to the main
  // path goes; gaps up to `bridge` px are closed; farther gaps up to `pickFar` px close along RTD's line; and the whole is smoothed over `pickSmooth` px.
  pickSnap: 2,
  pickStub: { 0: 10, 1: 12, 2: 14, 3: 14, 4: 16 },
  pickApart: { 0: 8, 1: 8, 2: 8, 3: 8, 4: 8 },
  pickBridge: { 0: 8, 1: 10, 2: 12, 3: 16, 4: 24 },
  // Farther gaps, where the sheet draws no street the route takes, close along RTD's own line.
  pickFar: { 0: 30, 1: 60, 2: 120, 3: 240, 4: 480 },
  pickSmooth: { 0: 5, 1: 5, 2: 4, 3: 3, 4: 2.5 },
  // Width of a rail line, and the gap between two lines that share track.
  rail: { 0: 3, 1: 3.6, 2: 4.4, 3: 5.6, 4: 8 },
  gap: { 0: 1.2, 1: 1.4, 2: 1.6, 3: 2, 4: 2.5 },
  // The bridge casing each side of a bus street at a crossing (style.js CASING, kept in step):
  // the tick mockup's end caps run exactly to the casing's edge, no farther (audit F3).
  bridgeCasing: { 0: 0.5, 1: 0.6, 2: 0.7, 3: 0.8, 4: 1 },
  // A line's path is rounded over this far, so it reads as drawn by hand.
  round: { 0: 2.5, 1: 2.5, 2: 3, 3: 3, 4: 3 },
  // Where a line changes its place beside others, it slides across over about this far each side.
  ease: 26,
  // Lines whose paths in the data run this close (in metres) are on one track, drawn beside one rounded track.
  sharedMetres: 2,
  // A bend that moves the track less than this many line widths (a line and its gap) is drawn
  // straight: the track is rounded over this many line widths each way there.
  bend: 0.7,
  straight: 9,
  // Station marks this close would run together: the lesser one is left off the sheet.
  markRoom: 8.5,
  // A line within this many metres of a station stops there.
  walk: 600,
  // A letter sits at least this far from a station mark and from another letter.
  letterClear: { 0: 14, 1: 15, 2: 16, 3: 19, 4: 22 },
  // One line's letters and the phone view (#951). The view is the 390 x 844 screen
  // the drawing is made for; at its own zoom the drawing's pixels are the screen's,
  // and closer in the same pixels are more, so this is the tightest they ever are.
  // Two copies are kept out of a box just under half the view each way (380 x 422):
  // that leaves room for a letter on every part of a line a view shows (a gap under
  // the view's span), and two such gaps cannot both fit a view, so a view holds at
  // most two. A third is refused outright where a bend would let three boxes pass.
  letterView: { w: 390, h: 844 },
  letterApart: { w: 380, h: 422 },
  letterTry: 380,
  // Another line within this many pitches means the line isn't running alone.
  alone: 1.6,
  // Station names: lettering size, and whether the sheet names every station or only the hub and line ends.
  name: { 0: 11, 1: 11.5, 2: 11.5, 3: 13, 4: 14.5 },
  // Every station is named from this zoom; before it, only the hub and each line's far end.
  nameAllFrom: 11,
  // The whole district (#152) names only the hub and each line's far end: of the stations a line
  // ends at, the one farthest from the hub. A far end nearer the hub than `nameHubClear` px is
  // left to the hub's name, and a name's row of letters holds only the lines whose far end it is.
  // The whole district's naming (hub and line ends only) holds out to this zoom.
  nameFarUntil: 9.375,
  nameHubClear: 60,
  // On the whole district, what each px a name stands nearer another station than its own costs (names).
  nameStray: 30,
  // On the whole-district sheet a name costs this much for each pixel it reaches past the network's
  // own lines, so the names turn inward and the whole sheet fits a phone's width (#152).
  nameSpill: 40,
  nameMinor: 10,
  // A name whose best spot still sits on this much line is left for a closer sheet.
  nameCrowd: 26,
  nameShorten: 3,
  // How far a name's text may reach from its station before the reach starts to cost, and what
  // each px past it costs (#947). A long one-row name reaches far enough that a phone's edge
  // drops it whole (main.js, namesOffChrome); a two-row form of the same name reaches half as
  // far, so the cost makes the narrower form win where both are equally clear.
  nameReach: 100,
  nameReachCost: 1,
  // What it costs a last station's name to stand beside its bar when the station before is closer than the name is tall.
  nameBeside: 20,
  // A station's other bar this far from its first is named too, so each end of a long station says what it is.
  nameAgain: 120,
  // A station several lines stop at (none ending) carries its lines' letters in its name unless every one has its own letter this near.
  nameThrough: 50,
  // ...and only on the drawings close enough to read a station (zoom 14 and nearer), where names are not already crowded.
  nameThroughFrom: 14,
  // A side kept from the wider drawing is given up (names, #156) where it takes a name from beside a
  // station's bar: one within `nameBarNear` px of it that would stand `nameBarSlack` px farther off,
  // at a station of one bar as at several (#511). A kept name itself stands within `nameBarNear` px
  // of its bar, and not across a drawn line or bus street from it.
  // A name that comes off worse without keeping a side itself gives up those kept within `nameKeptReach` px.
  nameBarNear: 30,
  nameBarSlack: 12,
  nameKeptReach: 40,
  // Where two or more lines end at a bar, its name carries their letters in a row: each disc this big, this far apart.
  nameLetter: { 0: 5.2, 1: 5.6, 2: 6, 3: 6.6, 4: 7.4 },
  // The rim a letter chip's disc carries (style.js, BADGE_CASING_RIM: the widest one). A row
  // of chips spaces by the disc as the eye sees it, rim included, so two never overlap.
  nameLetterRim: 2.75,
  // A line-end sign sits this far from the end of its lines, on the side the build chose for
  // it (DESIGN.md, "Line-end signs": the page sets the letter 14 px from the end).
  nameSignGap: 14,
  // A letter's size on its disc, as a share of the disc's radius, and how far below the middle it sits (ems): style.js, letter.
  letterText: 1.42,
  // A far end's name set where its line goes off a phone's screen on the whole district: that far
  // past the frame's side (inside the 32 px the page keeps there, main.js), and its arrow's length
  // and the gap between it and the name. The font has no arrows: the page draws it (pointer-arrow).
  namePointer: { reach: 14, arrow: 12, gap: 3 },
  letterLift: 0.06,
  // Bus streets: a stretch shorter than this takes the class of the stretches
  // it joins, and a loop or stub smaller than this is not drawn.
  busBlip: 14,
  busBlipMetres: 120,
  busRun: 45,
  busRing: 32,
  // A corner's rounding reaches at most this far along each arm, on the ground (#516):
  // the turn radius in pixels is a junction at zoom 16 but most of a downtown block at
  // zoom 14, where the curve cut across the corner and the line read as running
  // diagonally off its street.
  busCornerMetres: 12,
  // A street's own bends, smoothed in `filleted` over `busTurn` px, may move a
  // point at most this far from its street on the ground (#516): at zoom 13-14
  // the pixel window is most of a block ramp, and smoothing a hairpin bend
  // over it drew a hook across the block corner (the pink ramp hook west of
  // the Union Station chips). Bounded in metres, not dropped, so a gentle
  // curve still reads smooth. Never binds on the wide sheets, where the
  // window is already a fraction of this.
  busBendMetres: 12,
  // A turnaround sweep (`arced`) is the drawing's own smoothing, so it may
  // move a line at most this far from the street it runs on, on the ground
  // (#516): bounded only by the rail clearance in pixels it redrew a street
  // half a block off its course at zoom 14, where the clearance is ~50 m.
  busSweepMetres: 20,
  // A bus street's merge-distance rounding (`rounded` at the cell distance) may
  // move a point at most this far from its street on the ground (#82 stage 3,
  // following the sweep and corner bounds above): at zoom 14 the 7 px merge
  // distance averaged across a tight turn and cut it ~13 m inside the corner
  // (Downing/29th drew 37.8 m off its street, #516 after10). Applied only on
  // the zoom 14-15 drawings, where that cut was measured; the closer drawing
  // already draws the turn within metres.
  busRoundMetres: 6,
  // A street kept after a parallel one folds into it is drawn midway between
  // the two, so the pull toward the folded street may move it at most this far
  // on the ground (#516): on the wide sheets the merge distance is most of a
  // downtown block, and the halfway pull stair-stepped a straight street (the
  // Market St diagonal, #516 knot) across the blocks beside it, vertices more
  // than 100 m from any street. The pull is capped toward the kept street's
  // own line instead of being dropped, so a divided road still middles.
  busPullMetres: 20,
  // The bus street graph is tidied at a drawing's scale by pixel sizes, which
  // on the wide drawings come to most of a downtown block: a diagonal street
  // was folded into the one a block away, corners that are not there were
  // welded, and the smoothing window was a kilometre wide, so the downtown
  // grid was drawn at angles the streets do not have (#927). Each is bounded
  // on the ground where RTD's route guides are drawn, as the pull and
  // rounding are (#516): the fold and weld stay above the widest divided road
  // (24 m, streets.mjs) so its carriageways still draw as one line and a
  // branch can rejoin its source, and below the narrowest downtown block so
  // two streets are never made one. The rounding radius is capped separately.
  busFoldMetres: 60,
  busSnapMetres: 40,
  busWeldMetres: 30,
  busRoundRadiusMetres: 30,
  busBridgeMetres: 110,
  busRunMetres: 220,
  busSpeck: 10,
  // A run of bus street shorter than this from a corner into streets drawn at most half as wide
  // reads as a stub, not a street: it takes their weight (`unstubbed`).
  busTick: 14,
  // A bus line runs to the stop of its routes it ends at, if one is this near its end.
  // A loose end with none of its stops this near is a spur in the data, and a spur shorter than
  // busSpurMetres back to the street it leaves is not drawn.
  busEndMetres: 320,
  // A route's end at least this long is always drawn, however few pixels it is on a sheet: a rider
  // must see where the bus goes (#117).
  busEndKeep: 250,
  busSpurMetres: 1600,
  // Routes drawn reaching their station (`stationWays`, #308): a station's stops are within
  // stationStopMetres of it, and its street passes within stationBayMetres of one; a way in is
  // drawn where it brings the route at least stationWayGain px nearer, and is at most
  // stationWayMetres long.
  stationStopMetres: 250,
  stationBayMetres: 60,
  stationWayMetres: 600,
  stationWayGain: 5,
  // And at least this much nearer on the ground: close in, 5 px is a few metres of a bay, and a
  // scrap that short hangs off a loop already drawn.
  stationWayGainMetres: 30,
  // Two ways round that enclose a strip thinner than this are drawn as one street.
  busSlim: 6,
  // A street's end this near another street is on it.
  busSnap: 3,
  // How much wider the busiest streets are than rail, by sheet; from the closest sheet they are
  // rail's own width (#152, BUSIEST). Zoom runs between the values (#155).
  busiestOverRail: { 0: 1.3, 1: 1.3, 2: 1.3, 3: 1.3, 4: 1 },
  // The quiet step is a hairline on the two widest sheets, where it is the whole outer street grid.
  quietHairlineUntil: 11,
  // A street that carries straight on and strays no farther than this from a straight line is drawn straight.
  busStraight: 2.5,
  // Where a street turns at a corner the turn is rounded over about this far, as a pen would take it.
  busTurn: { 0: 2.5, 1: 3, 2: 4, 3: 6, 4: 9 },
  // Bus streets closer together than this can't be told apart: they are drawn as one.
  busMerge: { 0: 4, 1: 4, 2: 7, 3: 7, 4: 24 },
  // Along one street, the blocks that carry its label are at least this far apart.
  busLabelEvery: { 0: 150, 1: 150, 2: 170, 3: 160, 4: 160 },
  busLabelSize: { 0: 8.5, 1: 8.5, 2: 8.5, 3: 10, 4: 11.5 },
  // Clear air at each end of a labelled block: the figures' halo and a little more, so they stop short of the cross streets.
  busLabelAir: 4,
  // A list this close along one street to another list is read with it: if it leaves out routes
  // that one names, it says `+N` rather than read as the street's whole list.
  busLabelNear: 40,
  // The clear screen space between two different route lists, and between a list and a station
  // name (the measured minimum on the live map before #1100's split, and none may overlap).
  busLabelGap: 17,
  // A list too long for its stretch in one row is stacked in two, this far apart (in ems).
  busRowHeight: 1.15,
  // A bus station's hall is drawn where it is at least this wide; a street that ends this near its wall ends on it.
  hallWide: 5,
  // From this zoom a hall that is a real room on the ground is drawn however narrow it is
  // in this drawing's pixels: transit centers from 12.5 (DESIGN.md, "By zoom level"), and
  // the zoom-12 drawing is the first that serves 12.5, so a hall under hallWide px wide at
  // zoom 12 (Downtown Boulder, Civic Center: 2.3 and 1.3 px, but 34 m and 19 m across)
  // waited for zoom 14 though it is the place those streets end at (#568). How wide a hall
  // is in metres is its area over its longest reach (halls): under hallMinMetres it is a
  // lane a bus drives through, not a room it boards in, and still waits for hallWide px.
  hallFrom: 12,
  hallMinMetres: 10,
  hallReach: 10,
  // The size of the lettering that says what a hall is.
  hallLetter: 9.5,
  // A line's last stop more than this far round from the way the line ends (cosine of 100°), looked
  // at over its last busBarbLook px, is behind it: the line ends level with it (termini).
  busBarbCos: Math.cos((100 * Math.PI) / 180),
  busBarbLook: 6,
  // A line runs on past a last stop behind it no farther than this (metres) to be cut level with the
  // stop; farther, the run is the bus's way round to turn, drawn to its tip (termini).
  busBarbMetres: 40,
  // A bus station's name beside its hall, from this drawing (drawSheet, 'hall-label'): the
  // zoom-13 drawing is the earliest that can carry it, since the map redraws at whole zooms
  // (12, 13, 14) and a threshold of 12.5 or 13 gives the same picture. The page shows the name
  // from 13 (public/js/sheets/style.js, HALL_NAME_FROM, #578). A hall that is a rail station's
  // keeps none: that station's name already names it.
  hallNameFrom: 13,
  // The zoom from which bus stops are drawn, each a ring.
  stopFrom: 16,
  // From this zoom bus streets are named, from their stops (drawSheet, runStreet).
  streetNameFrom: 14,
  // How far past each end of a labelled run its street's stops still say which street it is (about 600 m).
  streetAhead: { 0: 0, 1: 0, 2: 0, 3: 80, 4: 320 },
  // No two names of one street closer than this (px): about one a screen.
  // On sheet 4 a street is a few blocks a screen, so its name comes a little more often than the
  // phone's width (393 px): a street across the screen is named on it.
  streetEvery: { 0: 0, 1: 0, 2: 0, 3: 520, 4: 360 },
  // A stop's ring, out to its edge (public/js/sheets/style.js, STOP_RING).
  stopRing: 4.75,
  // Two stops named for one crossing, on one street with the same routes, this many metres apart
  // or less are one ring at the crossing (stopRings): a stop each way, either side of it.
  stopPair: 50,
  // A stop moves onto a street of its routes up to this many metres away (stopRings): a stop in a
  // bay or set back from the road, which the drawn street passes by (#168).
  stopReach: 100,
  // The page keeps lettering this far off a ring's middle (public/js/sheets/style.js, STOP_ROOM and its padding).
  stopRoom: 7.25,
  // A street's name that would sit on a stop is tried this many pixels at a time along its street.
  labelSlide: 4,
  // A phone's screen across, in a drawing's pixels where the drawing begins: no stretch of a
  // named bus street that such a screen could show goes without its name where there is free
  // room (fillNames).
  nameScreen: 390,
  // A street's name keeps a line of its type and this much more (the page's padding) off every route list.
  nameListPad: 6,
  // Between a street's name and the list it leads, this many ems.
  nameGap: 1,
  // The page cuts each sheet into tiles this many of the sheet's pixels across (public/js/sheets/style.js:
  // the source's maxzoom is a zoom under the sheet's, at 512 px a tile). A name across a tile's edge is not set.
  sourceTile: 1024,
  // A line letter's disc, out to its edge (public/js/sheets/style.js, the letter layer's radius and stroke).
  letterDisc: { 0: 8.5, 1: 8.9, 2: 9.7, 3: 10.9, 4: 12.1 },
  // RTD's stop groups (stopGroups): from this zoom the page shows a key on the screen saying which
  // routes stop at which lettered stop (main.js, placeKey). A letter's square is `badge` wide
  // (public/js/sheets/style.js, GROUP.badge).
  groupFrom: 12,
  group: { badge: 12 },
  // From this zoom until stops are drawn, each lettered stop's letter sits on its street in the
  // table's square, with a rim of ground this wide (public/js/sheets/style.js, GROUP.streetRim).
  // Squares keep this far apart, and move at most this far along their street, within their
  // block, to keep off cross streets, rail and lettering.
  groupStreetFrom: 14,
  groupStreetRim: 1.5,
  groupStreetApart: 1,
  groupStreetNudge: 24,
};

// --- Sizes as a function of zoom ----------------------------------------------

// The sizes above are the five drawings' own values. For a drawing between two sheets
// (#155), an indexed value runs straight between the two sheets' values, so a drawing at
// one of today's zooms is exactly the drawing it is now. A table is wrapped so the
// existing `SIZES.name[sheet.id]` call sites work for a zoom's fractional sheet id too.
const PER_SHEET_SIZES = ['pickStub', 'pickApart', 'pickBridge', 'pickFar', 'pickSmooth', 'rail', 'gap', 'round',
  'letterClear', 'name', 'nameLetter', 'busTurn', 'busMerge', 'busLabelEvery', 'busLabelSize',
  'streetAhead', 'streetEvery', 'letterDisc', 'busiestOverRail'];
const N = (v) => typeof v === 'number';
function running(table) {
  const ids = Object.keys(table).map(Number).filter(N).sort((a, b) => a - b);
  return new Proxy(table, {
    get(target, key, receiver) {
      if (typeof key !== 'string' || !/^\d+(\.\d+)?$/.test(key) || Object.hasOwn(target, key)) return Reflect.get(target, key, receiver);
      const id = Number(key);
      const lo = ids.filter((x) => x <= id).at(-1);
      const hi = ids.find((x) => x >= id);
      if (lo == null) return target[ids[0]];
      if (hi == null) return target[ids.at(-1)];
      const t = hi === lo ? 0 : (id - lo) / (hi - lo);
      return target[lo] + (target[hi] - target[lo]) * t;
    },
  });
}
for (const name of PER_SHEET_SIZES) SIZES[name] = running(SIZES[name]);

/**
 * The sheet at any zoom from the widest drawing to the closest (#155): its fractional id
 * interpolates the size tables, and the switches that used to ask "which sheet" are now the
 * zooms at which the thing comes in. A whole zoom's own sheet is returned unchanged.
 */
export function sheetAt(zoom) {
  const first = SHEETS[0];
  const last = SHEETS.at(-1);
  const at = Math.min(last.zoom, Math.max(first.zoom, zoom));
  const hi = SHEETS.findIndex((s) => s.zoom >= at - 1e-9);
  const up = SHEETS[hi];
  if (Math.abs(at - up.zoom) < 1e-9) return { ...up };
  const lo = SHEETS[hi - 1];
  const t = (at - lo.zoom) / (up.zoom - lo.zoom);
  return {
    id: lo.id + t * (up.id - lo.id),
    zoom: at,
    // A divided road is one line out to zoom 16 and its two carriageways from there in
    // (DESIGN.md, "Readable geometry"; #81, #240).
    streets: at >= last.zoom ? 'near' : 'far',
    whole: at <= first.zoom,
    opens: false,
  };
}

/**
 * How close, in ground metres, two streets may be and still be drawn as one. It runs straight
 * between the five sheets' values on the ground, so it only shrinks as the map zooms in:
 * a pair drawn apart at one zoom is never joined again at a closer one (#155).
 */
export function mergeMetresAt(zoom, lat = 39.75) {
  const first = SHEETS[0];
  const last = SHEETS.at(-1);
  const at = Math.min(last.zoom, Math.max(first.zoom, zoom));
  const hi = SHEETS.findIndex((s) => s.zoom >= at - 1e-9);
  const up = SHEETS[hi];
  const metres = (s) => SIZES.busMerge[s.id] * metresPerPixel(lat, s.zoom);
  if (Math.abs(at - up.zoom) < 1e-9) return metres(up);
  const lo = SHEETS[hi - 1];
  const t = (at - lo.zoom) / (up.zoom - lo.zoom);
  return metres(lo) + (metres(up) - metres(lo)) * t;
}

/** The merge distance in screen pixels at a sheet's zoom. One of today's sheets keeps its value. */
export function mergeDistance(sheet, lat) {
  if (Number.isInteger(sheet.id)) return SIZES.busMerge[sheet.id];
  return mergeMetresAt(sheet.zoom, lat) / metresPerPixel(lat, sheet.zoom);
}

// --- Screen pixels at a zoom (512-pixel tiles, as MapLibre draws) -----------

const world = (zoom) => 512 * 2 ** zoom;

/** Metres on the ground to one pixel, at a latitude and zoom. */
export const metresPerPixel = (lat, zoom) => (40075016.686 * Math.cos((lat * Math.PI) / 180)) / world(zoom);

export function toPx([lon, lat], zoom) {
  const s = Math.sin((lat * Math.PI) / 180);
  return [((lon + 180) / 360) * world(zoom), (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * world(zoom)];
}

export function toLonLat([x, y], zoom) {
  const n = Math.PI - (2 * Math.PI * y) / world(zoom);
  return [round6((x / world(zoom)) * 360 - 180), round6((180 / Math.PI) * Math.atan(Math.sinh(n)))];
}

const round6 = (v) => Math.round(v * 1e6) / 1e6;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

export function length(path) {
  let sum = 0;
  for (let i = 1; i < path.length; i++) sum += dist(path[i - 1], path[i]);
  return sum;
}

/** The path with a point every `step` pixels (and its last point). */
export function resample(path, step = 1) {
  const out = [path[0]];
  let need = step;
  for (let i = 1; i < path.length; i++) {
    let a = path[i - 1];
    const b = path[i];
    let left = dist(a, b);
    while (left >= need) {
      a = lerp(a, b, need / left);
      out.push(a);
      left -= need;
      need = step;
    }
    need -= left;
  }
  if (dist(out.at(-1), path.at(-1)) > 1e-6) out.push(path.at(-1));
  return out;
}

/** Invisible point symbols reserve the actual rail corridor for city lettering.
 * Generated once, never on a camera move; no real feature is changed. */
export function railKeepout(features, sheet) {
  if (!sheet.whole) return [];
  const next = SHEETS.find((s) => s.zoom > sheet.zoom) ?? sheet;
  const step = RAIL_KEEPOUT.spacing / 2 ** (next.zoom - sheet.zoom);
  const pitch = Math.max(SIZES.rail[sheet.id] + SIZES.gap[sheet.id], SIZES.rail[next.id] + SIZES.gap[next.id]);
  const cells = new Map();
  for (const f of features) {
    if (f.properties.kind !== 'rail') continue;
    const paths = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const room = Math.abs(f.properties.slot ?? 0) * pitch;
    for (const path of paths) for (const p of resample(path.map((c) => toPx(c, sheet.zoom)), step)) {
      const grid = p.map((v) => Math.round(v / step));
      const key = grid.join(',');
      if (!cells.has(key) || cells.get(key).room < room) cells.set(key, { room, at: grid.map((v) => v * step) });
    }
  }
  // MultiPoints share properties and avoid thousands of duplicate feature records.
  const groups = new Map();
  for (const { room, at } of cells.values()) (groups.get(room) ?? groups.set(room, []).get(room)).push(toLonLat(at, sheet.zoom));
  return [...groups].map(([room, coordinates]) => ({ type: 'Feature', properties: { kind: 'rail-room', room }, geometry: { type: 'MultiPoint', coordinates } }));
}

/** A path moved `by` pixels to its right (the way MapLibre's line-offset goes). */
export function offset(path, by) {
  if (!by) return path.map((p) => [...p]);
  const normal = (a, b) => {
    const d = dist(a, b) || 1;
    return [-(b[1] - a[1]) / d, (b[0] - a[0]) / d];
  };
  return path.map((p, i) => {
    const before = i > 0 ? normal(path[i - 1], p) : null;
    const after = i < path.length - 1 ? normal(p, path[i + 1]) : null;
    const n = before && after ? [before[0] + after[0], before[1] + after[1]] : before ?? after;
    const len = Math.hypot(n[0], n[1]) || 1;
    // A mitre, held to twice the offset at a sharp turn.
    const cos = before && after ? Math.max(0.5, (len / 2)) : 1;
    return [p[0] + ((n[0] / len) * by) / cos, p[1] + ((n[1] / len) * by) / cos];
  });
}

/** A path rounded over `radius` pixels: evenly spaced points, each the average of its neighbours. Ends stay put.
 * With `maxMove`, no point ends farther than that many pixels from where it started: the
 * average across a tight turn is pulled back toward the turn instead of cutting inside it. */
export function rounded(path, radius, maxMove = Infinity) {
  const pts = resample(path, 1);
  const r = Math.max(1, Math.round(radius));
  if (pts.length < 2 * r + 3) return pts;
  let now = pts;
  // Two passes of a moving average are close to a Gaussian.
  for (let pass = 0; pass < 2; pass++) {
    const next = now.map((p, i) => {
      const k = Math.min(r, i, now.length - 1 - i);
      if (!k) return p;
      let x = 0;
      let y = 0;
      for (let j = i - k; j <= i + k; j++) {
        x += now[j][0];
        y += now[j][1];
      }
      return [x / (2 * k + 1), y / (2 * k + 1)];
    });
    now = next;
  }
  if (!Number.isFinite(maxMove)) return now;
  return now.map((p, i) => {
    const [ox, oy] = pts[i];
    const dx = p[0] - ox, dy = p[1] - oy;
    const d = Math.hypot(dx, dy);
    return d > maxMove ? [ox + (dx / d) * maxMove, oy + (dy / d) * maxMove] : p;
  });
}

/** Douglas-Peucker: drop points that move the path less than `tolerance` pixels. */
export function simplify(path, tolerance = 0.2) {
  if (path.length < 3) return path;
  const keep = new Uint8Array(path.length);
  keep[0] = keep[path.length - 1] = 1;
  const stack = [[0, path.length - 1]];
  while (stack.length) {
    const [from, to] = stack.pop();
    let worst = 0;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const d = toSegment(path[i], path[from], path[to]).d;
      if (d > worst) [worst, at] = [d, i];
    }
    if (worst > tolerance) {
      keep[at] = 1;
      stack.push([from, at], [at, to]);
    }
  }
  return path.filter((_, i) => keep[i]);
}

function toSegment(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
  const at = [a[0] + dx * t, a[1] + dy * t];
  return { d: dist(p, at), at, t };
}

/** The nearest point of a path to `p`: its distance, the point, and how far along the path it is. */
export function nearest(path, p) {
  let best = { d: Infinity, at: path[0], along: 0 };
  let run = 0;
  for (let i = 1; i < path.length; i++) {
    const seg = dist(path[i - 1], path[i]);
    const hit = toSegment(p, path[i - 1], path[i]);
    if (hit.d < best.d) best = { d: hit.d, at: hit.at, along: run + seg * hit.t };
    run += seg;
  }
  return best;
}

/** Pieces joined end to end into as few paths as their ends allow (ends within `reach` pixels meet). */
export function chained(pieces, reach = 1.5, turned = (p) => [...p].reverse()) {
  const left = pieces.filter((p) => p.length > 1).map((p) => [...p]);
  const runs = [];
  while (left.length) {
    let run = left.shift();
    for (let grew = true; grew; ) {
      grew = false;
      for (let i = 0; i < left.length; i++) {
        const p = left[i];
        const joins = [
          [dist(run.at(-1), p[0]), () => run.concat(p.slice(1))],
          [dist(run.at(-1), p.at(-1)), () => run.concat(turned(p).slice(1))],
          [dist(run[0], p.at(-1)), () => p.concat(run.slice(1))],
          [dist(run[0], p[0]), () => turned(p).concat(run.slice(1))],
        ].sort((a, b) => a[0] - b[0])[0];
        if (joins[0] <= reach) {
          run = joins[1]();
          left.splice(i, 1);
          grew = true;
          break;
        }
      }
    }
    runs.push(run);
  }
  return runs;
}

// --- Rail --------------------------------------------------------------------

/**
 * Every rail line as smooth whole paths in pixels: `{ route, color, paths }`.
 * The build's pieces carry a `slot` (how many line widths to the side of the
 * shared track a piece sits). Here a line's pieces are joined on the track
 * first, so the line is whole; then each point is moved to its slot, and where
 * the slot changes the line slides across over `ease` pixels, not in a step.
 */
// Whether a rail line runs in each time's window (#11, weekday #437), from the route's
// build facts (`runs_wk/eve/sat/sun`): carried to the drawing so a line not running
// Saturday can fade there, and one with no weekday service (ended while RTD's map
// still lists it) on the default view. Absent on an older build's routes: the line
// then runs at every time.
const runsOf = (q) => ({
  ...(typeof q?.runs_wk === 'boolean' ? { rw: q.runs_wk } : {}),
  ...(typeof q?.runs_eve === 'boolean' ? { re: q.runs_eve } : {}),
  ...(typeof q?.runs_sat === 'boolean' ? { rs: q.runs_sat } : {}),
  ...(typeof q?.runs_sun === 'boolean' ? { ru: q.runs_sun } : {}),
});
const runsProps = (o) => ({
  ...(typeof o?.rw === 'boolean' ? { rw: o.rw } : {}),
  ...(typeof o?.re === 'boolean' ? { re: o.re } : {}),
  ...(typeof o?.rs === 'boolean' ? { rs: o.rs } : {}),
  ...(typeof o?.ru === 'boolean' ? { ru: o.ru } : {}),
});

export function railLines(routes, sheet) {
  const { joined, tracks, pitch } = railTracks(routes, sheet);
  return joined.map(({ route, color, railKind, rw, re, rs, ru }, k) => ({
    route,
    color,
    ...(railKind ? { railKind } : {}),
    ...runsProps({ rw, re, rs, ru }),
    paths: tracks[k].map((t) => simplify(rounded(slotted(t, pitch, SIZES.ease), SIZES.round[sheet.id]))),
  }));
}

/**
 * The shared, rounded track before its lines move sideways: `{ joined, tracks, pitch }`.
 * `tracks[k][n]` is `{ pts, track }`: `pts` samples each data point once a pixel apart with
 * its slot as a third number, and `track` is the shared centreline they are all set beside.
 * The wide zooms (#236) read this to reuse one reference drawing across a band of zooms,
 * where the page sets the spacing; `railLines` moves the lines onto their slots for a sheet.
 */
export function railTracks(routes, sheet) {
  const pitch = SIZES.rail[sheet.id] + SIZES.gap[sheet.id];
  const lines = new Map();
  for (const f of routes.features) {
    const q = f.properties;
    if (q.mode !== 'rail' || f.geometry.type !== 'LineString') continue;
    if (!lines.has(q.route)) lines.set(q.route, { route: q.route, color: q.color, railKind: q.railKind, ...runsOf(q), pieces: [] });
    // A third number rides along with each point: its slot.
    lines.get(q.route).pieces.push(f.geometry.coordinates.map((c) => [...toPx(c, sheet.zoom), q.slot ?? 0]));
  }
  // Pieces that meet are joined first. A scrap lying beside the line (a second track in
  // the data) is not part of the drawing; then a short break in the data is bridged.
  const joined = [...lines.values()].map(({ route, color, railKind, rw, re, rs, ru, pieces }) => ({
    route,
    color,
    ...(railKind ? { railKind } : {}),
    ...runsProps({ rw, re, rs, ru }),
    runs: whole(chained(apart(chained(pieces, 0.75, turned), 4 * pitch), 4 * pitch, turned), SIZES.busBlip),
  }));
  carriedOn(joined, sheet, pitch);
  const tracks = joined.map(({ runs }) => runs.map((run) => tracked(run, pitch)));
  shareTracks(tracks, sheet, pitch);
  return { joined, tracks, pitch };
}

/**
 * Lines that share track are set beside one track, not each beside its own. Each line's track
 * is rounded on its own, and where one line goes another way after a fork its rounding leans
 * that way early, so on the sheet it pulled away from the pack before the fork (the C line
 * between Alameda and I-25 / Broadway, issue #128). Where the data has two or more lines on the
 * same track, each takes the mean of their rounded tracks there; past the end of the shared
 * track it eases back to its own over a few pitches, so it leaves the pack at the fork itself.
 * `tracks` holds each line's runs as `{ pts, track }` (see tracked); tracks are changed in place.
 */
function shareTracks(tracks, sheet, pitch) {
  const all = tracks.flatMap((runs, line) => runs.map((t) => Object.assign(t, { line })));
  if (all.length < 2) return;
  // Lines on shared track are on one path in the data (the build moves them onto its middle).
  const p0 = all[0].pts[0];
  const tol = Math.max(0.05, SIZES.sharedMetres / metresPerPixel(toLonLat(p0, sheet.zoom)[1], sheet.zoom));
  // Every one-pixel step of every run, filed by the cells it touches.
  const cell = 2;
  const grid = new Map();
  const key = (cx, cy) => cx * 1e6 + cy;
  all.forEach((t, r) => {
    for (let i = 1; i < t.pts.length; i++) {
      const [a, b] = [t.pts[i - 1], t.pts[i]];
      const [x0, x1] = [Math.floor(Math.min(a[0], b[0]) / cell), Math.floor(Math.max(a[0], b[0]) / cell)];
      const [y0, y1] = [Math.floor(Math.min(a[1], b[1]) / cell), Math.floor(Math.max(a[1], b[1]) / cell)];
      for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
        const k = key(cx, cy);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push([r, i]);
      }
    }
  });
  const moves = all.map((t) => {
    const shift = t.pts.map(() => null);
    t.pts.forEach((p, i) => {
      // The nearest point of each other line's track within `tol`.
      const found = new Map();
      const [cx, cy] = [Math.floor(p[0] / cell), Math.floor(p[1] / cell)];
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        for (const [r, j] of grid.get(key(cx + dx, cy + dy)) ?? []) {
          const o = all[r];
          if (o.line === t.line) continue;
          const hit = toSegment(p, o.pts[j - 1], o.pts[j]);
          if (hit.d > tol || (found.has(o.line) && found.get(o.line).d <= hit.d)) continue;
          found.set(o.line, { d: hit.d, at: lerp(o.track[j - 1], o.track[j], hit.t) });
        }
      }
      if (!found.size) return;
      const own = t.track[i];
      let [x, y] = own;
      for (const { at } of found.values()) [x, y] = [x + at[0], y + at[1]];
      const n = found.size + 1;
      shift[i] = [x / n - own[0], y / n - own[1]];
    });
    return shift;
  });
  // Off the shared track, a line eases from the pack's track back to its own: slowly at
  // both ends of the ease, so a straight line doesn't show a corner where it starts or ends.
  const fade = (s, span) => {
    if (s >= span) return 0;
    const u = s / span;
    return 1 - u * u * u * (10 - 15 * u + 6 * u * u);
  };
  all.forEach((t, r) => {
    const shift = moves[r];
    if (shift.every((s) => !s)) return;
    const n = shift.length;
    // The nearest shared point before and after each point, and how far along the run it is.
    const near = [Array(n).fill(null), Array(n).fill(null)];
    for (let i = 0, last = null; i < n; i++) near[0][i] = last = shift[i] ? i : last;
    for (let i = n - 1, last = null; i >= 0; i--) near[1][i] = last = shift[i] ? i : last;
    const out = shift.map((s, i) => {
      if (s) return s;
      let [x, y, w] = [0, 0, 0];
      for (const j of [near[0][i], near[1][i]]) {
        if (j === null) continue;
        const d = Math.hypot(...shift[j]);
        const f = fade(Math.abs(i - j), Math.max(8 * pitch, 16 * d));
        [x, y, w] = [x + shift[j][0] * f, y + shift[j][1] * f, w + f];
      }
      return w > 1 ? [x / w, y / w] : [x, y];
    });
    // Where another line joins or leaves the shared track the pack's mean steps; the step
    // is spread over a pitch or so each way.
    let even = out;
    const reach = Math.round(pitch);
    for (let pass = 0; pass < 2; pass++) {
      const was = even;
      even = was.map((_, i) => {
        const k = Math.min(reach, i, n - 1 - i);
        let [x, y] = [0, 0];
        for (let j = i - k; j <= i + k; j++) [x, y] = [x + was[j][0], y + was[j][1]];
        return [x / (2 * k + 1), y / (2 * k + 1)];
      });
    }
    t.track = t.track.map((p, i) => [p[0] + even[i][0], p[1] + even[i][1]]);
  });
}

/**
 * Where a line at the side of a pack ends, the lines beside it carry straight on: each keeps
 * the place it had beside that line until the lines on its track next change. The data moves
 * them over to the middle of the track there, which on a sheet reads as the pack bending in
 * to cover the line that stopped. Where a line in the middle ends, the others do close up.
 * `lines` are `{ route, runs }`, each run [x, y, slot] points; the runs are changed in place.
 */
function carriedOn(lines, sheet, pitch) {
  const ends = lines.flatMap((line) => line.runs.flatMap((run) => [run[0], run.at(-1)].map((p) => ({ line, p }))));
  // The point `far` pixels along a run from point `i`, forwards (`way` 1) or back (-1).
  const along = (run, i, way, far) => {
    let j = i;
    for (let left = far; run[j + way] && left > 0; j += way) left -= dist(run[j], run[j + way]);
    return run[j];
  };
  const steps = [];
  for (const line of lines) for (const run of line.runs) for (let i = 1; i < run.length; i++) {
    // The data slides a line across in small steps; where another line ends it steps at once.
    if (Math.abs(run[i][2] - run[i - 1][2]) < 0.25) continue;
    const at = run[i - 1];
    const walk = SIZES.walk / metresPerPixel(toLonLat(at, sheet.zoom)[1], sheet.zoom);
    const end = ends.filter((e) => e.line !== line && dist(e.p, at) <= walk).sort((a, b) => dist(a.p, at) - dist(b.p, at))[0];
    if (!end) continue;
    // The side of the step the other line is still on, and the side it has ended on.
    const beside = [-1, 1].map((way) => end.line.runs.some((r) => nearest(r, along(run, way < 0 ? i - 1 : i, way, walk + 3 * pitch)).d < pitch));
    if (beside[0] === beside[1]) continue;
    const way = beside[0] ? 1 : -1;
    const [a, b] = [run[Math.max(0, i - 3)], run[Math.min(run.length - 1, i + 2)]];
    const d = dist(a, b) || 1;
    // How the step moves the line over, on the sheet, from beside the other line to past its end.
    const moved = (run[i][2] - run[i - 1][2]) * way;
    steps.push({ run, i, way, end, over: [(-(b[1] - a[1]) / d) * moved, ((b[0] - a[0]) / d) * moved] });
  }
  for (const step of steps) {
    // Every line stepping here moves the same way: the line that ended was at the side.
    const here = steps.filter((o) => o.end === step.end);
    if (here.some((o) => o.over[0] * step.over[0] + o.over[1] * step.over[1] <= 0)) continue;
    const { run, i, way } = step;
    const [from, kept] = way > 0 ? [i, run[i - 1][2]] : [i - 1, run[i][2]];
    const was = run[from][2];
    for (let j = from; run[j] && Math.abs(run[j][2] - was) < 1e-6; j += way) run[j] = [run[j][0], run[j][1], kept];
  }
}

/** A piece of [x, y, slot] points run the other way: its slot is then on the other hand. */
const turned = (p) => [...p].reverse().map(([x, y, slot]) => [x, y, -slot]);

/** The runs, longest first, without those that lie wholly within `beside` of a longer one: a second track of the same line. */
function apart(runs, beside) {
  const kept = [];
  for (const run of [...runs].sort((a, b) => length(b) - length(a))) {
    if (!kept.length || !run.every((p) => kept.some((k) => nearest(k, p).d <= beside))) kept.push(run);
  }
  return kept;
}

/** The runs worth drawing: scraps shorter than `scrap` go when the line has a longer run. */
function whole(runs, scrap) {
  const long = runs.filter((r) => length(r) >= scrap);
  return long.length ? long : runs;
}

/**
 * A run of [x, y, slot] points as `{ pts, track }`: a point every pixel, each with the slot of
 * the piece it is on, and the rounded track under each (see slotted).
 */
function tracked(run, pitch) {
  // A point every pixel, each with the slot of the piece it is on.
  const pts = [];
  for (let i = 1; i < run.length; i++) {
    const [a, b] = [run[i - 1], run[i]];
    const steps = Math.max(1, Math.round(dist(a, b)));
    for (let k = i === 1 ? 0 : 1; k <= steps; k++) pts.push([...lerp(a, b, k / steps), k / steps < 0.5 ? a[2] : b[2]]);
  }
  // The track itself is rounded over three pitches before anything is set beside it, so the
  // line on the inside of a tight bend still has room to curve: the pack turns as one.
  // `on` carries the path on past its ends as its mirror image through each end, so the end
  // stays where it is and the path arrives there the way it was heading, not as the data wiggles.
  const averaged = (reach, on = false) => {
    let now = pts.map(([x, y]) => [x, y]);
    const n = now.length - 1;
    for (let pass = 0; pass < 2; pass++) {
      const was = now;
      const at = (j) => (j < 0 ? [2 * was[0][0] - was[-j][0], 2 * was[0][1] - was[-j][1]] : j > n ? [2 * was[n][0] - was[2 * n - j][0], 2 * was[n][1] - was[2 * n - j][1]] : was[j]);
      now = was.map((_, i) => {
        const k = on ? Math.min(reach, n) : Math.min(reach, i, n - i);
        let [x, y] = [0, 0];
        for (let j = i - k; j <= i + k; j++) { const q = at(j); x += q[0]; y += q[1]; }
        return [x / (2 * k + 1), y / (2 * k + 1)];
      });
    }
    return now;
  };
  const near = averaged(Math.round(3 * pitch));
  // A bend that moves the track less than a line is wide is too small to draw at this scale.
  // There the track is rounded over a far longer run, which leaves it all but straight; a
  // bend that moves it further is a real turn and keeps its shape.
  const far = averaged(Math.round(SIZES.straight * pitch), true);
  let part = near.map((p, i) => Math.max(0, Math.min(1, 2 - dist(p, far[i]) / (SIZES.bend * pitch))));
  for (let pass = 0; pass < 2; pass++) {
    const was = part;
    const reach = Math.round(pitch);
    part = was.map((_, i) => {
      const k = Math.min(reach, i, was.length - 1 - i);
      let sum = 0;
      for (let j = i - k; j <= i + k; j++) sum += was[j];
      return sum / (2 * k + 1);
    });
  }
  return { pts, track: pts.map((_, i) => lerp(near[i], far[i], part[i])) };
}

/** A tracked run (see tracked), each point moved `slot * pitch` to the right of its track, the slot eased along the run. */
function slotted({ pts: raw, track }, pitch, ease) {
  const pts = raw.map((p, i) => [track[i][0], track[i][1], p[2]]);
  let slots = pts.map((p) => p[2]);
  for (let pass = 0; pass < 2; pass++) {
    slots = slots.map((_, i) => {
      const k = Math.min(ease, i, slots.length - 1 - i);
      let sum = 0;
      for (let j = i - k; j <= i + k; j++) sum += slots[j];
      return sum / (2 * k + 1);
    });
  }
  return pts.map((p, i) => {
    // The side is judged over a stretch about twice as long as the move is far, so a line set
    // well to the side of a tight bend sweeps round it and doesn't fold over itself.
    const span = Math.max(2, Math.round(2 * Math.abs(slots[i]) * pitch));
    const [a, b] = [pts[Math.max(0, i - span)], pts[Math.min(pts.length - 1, i + span)]];
    const d = dist(a, b) || 1;
    return [p[0] - ((b[1] - a[1]) / d) * slots[i] * pitch, p[1] + ((b[0] - a[0]) / d) * slots[i] * pitch];
  });
}

/** The point `far` pixels along a path. */
function pointAlong(path, far) {
  let run = 0;
  for (let i = 1; i < path.length; i++) {
    const seg = dist(path[i - 1], path[i]);
    if (run + seg >= far && seg > 0) return lerp(path[i - 1], path[i], Math.max(0, far - run) / seg);
    run += seg;
  }
  return path.at(-1);
}

/** The part of a path between two distances along it. */
function partOf(path, from, to) {
  const out = [pointAlong(path, from)];
  let run = 0;
  for (let i = 1; i < path.length; i++) {
    run += dist(path[i - 1], path[i]);
    if (run > from && run < to) out.push(path[i]);
  }
  out.push(pointAlong(path, to));
  return out;
}

/** Which way a path is heading `far` pixels along it. */
function headingAt(path, far, total = length(path)) {
  const [a, b] = [pointAlong(path, Math.max(0, far - 3)), pointAlong(path, Math.min(total, far + 3))];
  const d = dist(a, b) || 1;
  return [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
}

/**
 * One mark for each station trains stop at: a bar across the lines that stop
 * there, from the first to the last (a dot when there is one line).
 */
export function stationMarks(stations, lines, sheet, walls = []) {
  const byRoute = new Map(lines.map((l) => [l.route, l]));
  const pitch = SIZES.rail[sheet.id] + SIZES.gap[sheet.id];
  const marks = [];
  // Where each line stops, so a line can tell whether any of its stations lie beyond another.
  const stopsOf = new Map();
  for (const f of stations.features) {
    if (!f.properties.served) continue;
    f.px = toPx(f.geometry.coordinates, sheet.zoom);
    for (const r of String(f.properties.lines ?? '').split(' ')) {
      if (!stopsOf.has(r)) stopsOf.set(r, []);
      stopsOf.get(r).push(f);
    }
  }
  for (const f of stations.features) {
    const q = f.properties;
    if (!q.served) continue;
    const at = toPx(f.geometry.coordinates, sheet.zoom);
    // A line stops here if its drawn path passes within a walk of the station (or, on a
    // wide sheet where a walk is under a pixel, within the width of the lines listed).
    const listed = String(q.lines ?? '').split(' ').map((r) => byRoute.get(r)).filter(Boolean);
    const walk = Math.max(SIZES.walk / metresPerPixel(f.geometry.coordinates[1], sheet.zoom), listed.length * pitch);
    const hits = listed.map((line) => {
      let best = null;
      line.paths.forEach((path, pi) => {
        const h = nearest(path, at);
        if (!best || h.d < best.d) best = { ...h, line, pi };
      });
      return best;
    }).filter((h) => h && h.d <= walk);
    if (!hits.length) continue;
    for (const h of hits) {
      const path = h.line.paths[h.pi];
      h.total = length(path);
      h.heading = headingAt(path, h.along, h.total);
      // A line whose path stops within a few pitches of the station ends here, and so does one
      // that runs on no farther than a walk with none of its stations beyond: its tail track
      // past the platform is no part of the line.
      const others = (stopsOf.get(h.line.route) ?? []).filter((o) => o !== f)
        .map((o) => nearest(path, o.px)).filter((o) => o.d <= walk).map((o) => o.along);
      const open = (side) => !others.some((a) => (side ? a > h.along + pitch : a < h.along - pitch));
      h.others = others;
      // Never while another of its stations lies beyond: on a wide sheet a few pitches is
      // farther than the last two stations are apart.
      const near = (left) => left < 3 * pitch || left <= walk;
      h.end = near(h.along) && open(0) ? 0 : near(h.total - h.along) && open(1) ? 1 : null;
    }
    // Lines that pass without stopping: their nearest drawn point, so a bar can
    // be kept short of them. A bar must cross every line that stops there, and
    // never reach one that doesn't: both are rules, not lists of stations
    // (DESIGN.md, "Prominence follows rules").
    const passing = [];
    for (const l of byRoute.values()) {
      if (hits.some((h) => h.line === l)) continue;
      let best = null;
      l.paths.forEach((path) => {
        const h = nearest(path, at);
        if (!best || h.d < best.d) best = h;
      });
      if (best && best.d <= walk) passing.push(best.at);
    }
    // Platforms apart from each other get a bar each; the bar with the most lines carries the name.
    const groups = [];
    for (const h of hits) {
      const g = groups.find((o) => o.some((x) => dist(x.at, h.at) <= 3.5 * pitch));
      if (g) g.push(h); else groups.push([h]);
    }
    groups.sort((x, y) => y.length - x.length);
    const dot = (u, v) => u[0] * v[0] + u[1] * v[1];
    // A bar lies square across its lines: across the heading most of them share.
    const across = (g) => [...g].sort((x, y) => g.reduce((n, o) => n + Math.abs(dot(y.heading, o.heading)) - Math.abs(dot(x.heading, o.heading)), 0))[0].heading;
    const first = across(groups[0]);
    const bars = groups.map((g, gi) => {
      const allEnd = g.every((h) => h.end !== null);
      // Platforms of one station where lines end are drawn parallel, as one station.
      let t = across(g);
      if (gi && allEnd && Math.abs(dot(t, first)) > 0.5) t = first;
      const n = [-t[1], t[0]];
      let c = [g.reduce((x, h) => x + h.at[0], 0) / g.length, g.reduce((y, h) => y + h.at[1], 0) / g.length];
      for (const h of g) h.s = dot([h.at[0] - c[0], h.at[1] - c[1]], n);
      // A line that ends here is drawn into the bar square-on and stops at it, whatever the
      // track does in its last few yards; lines ending side by side keep their pitch.
      // The curve never reaches back to the line's station before: there the line is where
      // its track is, under that station's bar.
      const before = (h) => Math.min(...h.others.map((a) => (h.end ? h.along - a : a - h.along)).filter((d) => d > pitch), Infinity);
      const reach = (h) => Math.min(14 * pitch, h.total / 3, Math.max(pitch, before(h) - 2 * pitch));
      // Where a line's lead-in begins: that far back along it from the station, not from the end of any tail track.
      const start = (h) => (h.end ? Math.max(0, Math.min(h.along, h.total) - reach(h)) : Math.min(h.total, h.along + reach(h)));
      const inward = (h) => {
        const q = pointAlong(h.line.paths[h.pi], start(h));
        return dot([q[0] - c[0], q[1] - c[1]], t) >= 0 ? 1 : -1;
      };
      const enders = g.filter((h) => h.end !== null);
      const sets = [1, -1].map((side) => enders.filter((h) => inward(h) === side).sort((x, y) => x.s - y.s));
      // Lines that end here coming in from either side meet back to back at one bar, each set
      // centred on it: the bar is drawn fat, with a divider down it, so they don't read as
      // running through.
      g.fat = allEnd && sets.every((set) => set.length);
      // Lines that end over a bus station's hall end at its wall, not somewhere inside the
      // room: the bar is drawn where they come in.
      const room = allEnd && !g.fat && walls.find((w) => within(c, w.ring));
      if (room) {
        const side = sets[0].length ? 1 : -1;
        const out = crossing(c, [t[0] * side, t[1] * side], room.ring);
        if (out) c = out;
      }
      const all = enders.reduce((x, h) => x + h.s, 0) / (enders.length || 1);
      for (const [k, side] of [1, -1].entries()) {
        const set = sets[k];
        if (!set.length) continue;
        const mid = g.fat ? all : set.reduce((x, h) => x + h.s, 0) / set.length;
        set.forEach((h, i) => {
          if (allEnd) h.s = mid + (i - (set.length - 1) / 2) * pitch;
          const path = h.line.paths[h.pi];
          const far = reach(h);
          const from = start(h);
          const p0 = pointAlong(path, from);
          const u = headingAt(path, from, h.total).map((v) => (h.end ? v : -v));
          const p3 = [c[0] + n[0] * h.s, c[1] + n[1] * h.s];
          const p1 = [p0[0] + u[0] * far * 0.4, p0[1] + u[1] * far * 0.4];
          const p2 = [p3[0] + t[0] * side * far * 0.4, p3[1] + t[1] * side * far * 0.4];
          const curve = [];
          for (let k = 1; k <= 16; k++) {
            const [v, w] = [k / 16, 1 - k / 16];
            curve.push([0, 1].map((j) => w * w * w * p0[j] + 3 * w * w * v * p1[j] + 3 * w * v * v * p2[j] + v * v * v * p3[j]));
          }
          h.line.paths[h.pi] = h.end ? [...partOf(path, 0, from), ...curve] : [...curve.reverse(), ...partOf(path, from, h.total)];
          h.at = p3;
        });
      }
      const ss = g.map((h) => h.s);
      // Each side's lines together, by letter, the way a list is read; the side with the first letter leads.
      const byLetter = (x, y) => x.line.route.localeCompare(y.line.route, 'en', { numeric: true });
      g.ending = sets.map((set) => set.filter((h) => h.at).sort(byLetter)).filter((set) => set.length).sort((x, y) => byLetter(x[0], y[0]))
        .flat().map((h) => ({ route: h.line.route, color: h.line.color }));
      // A bar ends past each outer line, never at its centre: at the centre half of the
      // rail shows beyond the bar, and a station of three lines reads as its middle line
      // alone (#206: Dry Creek's bar ended at the R and T centres and read as E only).
      // It reaches half a pitch out, clearing its own rail by half a gap — and never
      // further: half a pitch short of a line in the next slot, so a bar crosses the
      // lines that stop there and no other. Where a line passes within that reach
      // without stopping, the bar stops half a gap short of its rail instead — but
      // never so short it fails to cross its own. A single line keeps its dot.
      const [rail, gap] = [SIZES.rail[sheet.id], SIZES.gap[sheet.id]];
      const side = (dir) => {
        const outer = dir > 0 ? Math.max(...ss) : Math.min(...ss);
        // One line across, or two meeting back to back at one fat mark, is a dot, not a bar.
        if (Math.max(...ss) - Math.min(...ss) < 0.5) return outer;
        let out = outer + dir * (pitch / 2);
        for (const p of passing) {
          const s = (p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1];
          if ((s - outer) * dir <= 0 || Math.abs(s - outer) > 2 * pitch) continue;
          const short = s - dir * (rail / 2 + gap / 2);
          out = dir > 0 ? Math.min(out, short) : Math.max(out, short);
        }
        const least = outer + dir * (rail / 2 + gap / 4);
        return dir > 0 ? Math.max(out, least) : Math.min(out, least);
      };
      return [side(-1), side(1)].map((v) => [c[0] + n[0] * v, c[1] + n[1] * v]);
    });
    const ends = bars[0];
    const middle = (bar) => lerp(bar[0], bar[1], 0.5);
    marks.push({ id: q.id, name: q.label ?? q.name, hub: !!q.hub, end: !!q.end, lines: q.lines, count: hits.length, ends, span: dist(ends[0], ends[1]), more: bars.slice(1), fat: !!groups[0].fat,
      // The walk from the station's own mark to each other platform group's, down the
      // middle of a hall between them where there is one (platforms.mjs, walkAxis):
      // DESIGN.md, "Platform groups", draws it as a row of dots from zoom 11, where
      // stations become capsules and a group gets its own mark.
      walks: sheet.zoom >= 11 ? bars.slice(1).map((bar) => [middle(ends), middle(bar)]) : [],
      // Each bar with the lines that end at it, for its name.
      bars: bars.map((ends, i) => ({ ends, ending: groups[i].ending })) });
  }
  // Marks need room. The hub first, then line ends, then stations with more lines; a mark
  // that would touch one already drawn is left for a closer sheet.
  const rank = (m) => (m.hub ? 0 : m.end ? 1 : 2) * 100 - m.count;
  const drawn = [];
  for (const m of marks.sort((a, b) => rank(a) - rank(b) || a.id - b.id)) {
    const near = (o) => Math.min(...m.ends.flatMap((a) => o.ends.map((b) => dist(a, b)))) < SIZES.markRoom;
    if (!drawn.some(near)) drawn.push(m);
  }
  return drawn;
}

/** Whether a point is within `by` of a path's bounding box: a quick no before measuring. */
const boxes = new WeakMap();
function boxed(path, p, by) {
  if (!boxes.has(path)) boxes.set(path, [Math.min(...path.map((q) => q[0])), Math.min(...path.map((q) => q[1])), Math.max(...path.map((q) => q[0])), Math.max(...path.map((q) => q[1]))]);
  const b = boxes.get(path);
  return p[0] >= b[0] - by && p[0] <= b[2] + by && p[1] >= b[1] - by && p[1] <= b[3] + by;
}

/** Whether a point is inside a ring. */
function within(p, ring) {
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const [a, b] = [ring[i - 1], ring[i]];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + ((p[1] - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) inside = !inside;
  }
  return inside;
}

/** Where a ray from a point first crosses a ring. */
function crossing(p, u, ring) {
  let best = Infinity;
  for (let i = 1; i < ring.length; i++) {
    const [a, b] = [ring[i - 1], ring[i]];
    const e = [b[0] - a[0], b[1] - a[1]];
    const den = u[0] * e[1] - u[1] * e[0];
    if (Math.abs(den) < 1e-9) continue;
    const far = ((a[0] - p[0]) * e[1] - (a[1] - p[1]) * e[0]) / den;
    const on = ((a[0] - p[0]) * u[1] - (a[1] - p[1]) * u[0]) / den;
    if (far > 0 && on >= 0 && on <= 1 && far < best) best = far;
  }
  return best < Infinity ? [p[0] + u[0] * best, p[1] + u[1] * best] : null;
}

// Items in square cells of `size` px, found by what is within `reach` of a point. `some` asks
// `test` of every item in the cells that reach touches, so it answers as a scan of all items would.
function grid(items, at, size) {
  const cells = new Map();
  const add = (item) => {
    const [x, y] = at(item), k = `${Math.floor(x / size)},${Math.floor(y / size)}`;
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(item);
  };
  for (const item of items) add(item);
  const some = (p, reach, test) => {
    for (let x = Math.floor((p[0] - reach) / size); x <= Math.floor((p[0] + reach) / size); x++) {
      for (let y = Math.floor((p[1] - reach) / size); y <= Math.floor((p[1] + reach) / size); y++) {
        const here = cells.get(`${x},${y}`);
        if (here && here.some(test)) return true;
      }
    }
    return false;
  };
  return { add, some };
}

// Every segment of every line's paths, filed under each cell a point within `reach` of it can be
// in. `some(p, line, test)` asks `test(a, b)` of the segments of the other lines filed at p's cell.
function segmentGrid(lines, within) {
  // A pixel more than asked, so rounding where the pieces meet can't leave a near segment out.
  const reach = within + 1;
  const size = Math.max(4 * reach, 1);
  const cells = new Map();
  for (const line of lines) {
    for (const path of line.paths) {
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], b = path[i];
        const seen = new Set();
        // A long segment is filed in short pieces, so it lands only in cells along it.
        const pieces = Math.max(1, Math.ceil(dist(a, b) / size));
        for (let k = 0; k < pieces; k++) {
          const p = lerp(a, b, k / pieces), q = lerp(a, b, (k + 1) / pieces);
          for (let x = Math.floor((Math.min(p[0], q[0]) - reach) / size); x <= Math.floor((Math.max(p[0], q[0]) + reach) / size); x++) {
            for (let y = Math.floor((Math.min(p[1], q[1]) - reach) / size); y <= Math.floor((Math.max(p[1], q[1]) + reach) / size); y++) {
              const key = `${x},${y}`;
              if (seen.has(key)) continue;
              seen.add(key);
              if (!cells.has(key)) cells.set(key, []);
              cells.get(key).push({ line, a, b });
            }
          }
        }
      }
    }
  }
  const some = (p, line, test) => (cells.get(`${Math.floor(p[0] / size)},${Math.floor(p[1] / size)}`) ?? []).some((s) => s.line !== line && test(s.a, s.b));
  return { some };
}

/**
 * Where each line's letter goes: on the line, where no other line is beside
 * it, clear of station marks and other letters, near each end and then every
 * so often, so any phone screen with a line on it has its letter.
 */
export function letters(lines, marks, sheet, prior = null) {
  const placed = [];
  const bars = marks.flatMap((m) => [m.ends, ...m.more]);
  const stops = bars.flat();
  const clear = SIZES.letterClear[sheet.id];
  const every = SIZES.letterTry;
  const viewW = SIZES.letterView.w, viewH = SIZES.letterView.h;
  const apartW = SIZES.letterApart.w, apartH = SIZES.letterApart.h;
  // Two copies sharing a view is the calm cost the design accepts; three is not. The
  // exclusion box keeps a pair far enough apart that a view of the line still finds a
  // letter, and the triple check refuses a third that a bend could sneak in beside two
  // whose boxes pass (#951, docs/decisions).
  const apart = (q, p) => Math.abs(q[0] - p[0]) <= apartW && Math.abs(q[1] - p[1]) <= apartH;
  const pitch = SIZES.rail[sheet.id] + SIZES.gap[sheet.id];
  const aloneBy = SIZES.alone * pitch;
  // Each test below asks what lies within a few pixels of a point, at every 2 px of every line.
  // Grids of what is near (the same distances, measured the same way) keep each test to its
  // neighbourhood, so a sheet drawn larger costs in proportion to its lines, not their square.
  const stopGrid = grid(stops, (s) => s, 1.4 * clear);
  const letterGrid = grid([], (s) => s.at, 2 * clear);
  // One line's own letters: a line drawn in many short paths used to put two letters
  // at each join, and a long one repeated its letter a few hundred px apart (#951).
  const ownGrids = new Map();
  const ownPoints = new Map();
  const ownGrid = (route) => {
    if (!ownGrids.has(route)) ownGrids.set(route, grid([], (s) => s, Math.max(apartW, apartH)));
    return ownGrids.get(route);
  };
  const ownList = (route) => {
    if (!ownPoints.has(route)) ownPoints.set(route, []);
    return ownPoints.get(route);
  };
  // Would `p` make three of this line's letters fit one phone view? Two already do with
  // `p` when the box around all three is no wider than the view and no taller.
  const third = (route, p) => {
    const near = ownList(route).filter((q) => Math.abs(q[0] - p[0]) <= viewW && Math.abs(q[1] - p[1]) <= viewH);
    for (let a = 0; a < near.length; a++) for (let b = a + 1; b < near.length; b++) {
      const xs = [p[0], near[a][0], near[b][0]], ys = [p[1], near[a][1], near[b][1]];
      if (Math.max(...xs) - Math.min(...xs) <= viewW && Math.max(...ys) - Math.min(...ys) <= viewH) return true;
    }
    return false;
  };
  const segments = segmentGrid(lines, aloneBy);
  for (const line of lines) {
    for (const path of line.paths) {
      const pts = resample(path, 2);
      const mine = [];
      const near = Math.round(clear / 4);
      // Whether another line runs within `aloneBy` of a point (nearest(other, p).d < aloneBy).
      const crowded = new Map();
      const crowdedAt = (j) => {
        if (!crowded.has(j)) crowded.set(j, segments.some(pts[j], line, (a, b) => toSegment(pts[j], a, b).d < aloneBy));
        return crowded.get(j);
      };
      const fits = (i, alone = true, markClear = 1.4 * clear) => {
        const p = pts[i];
        return Math.min(i, pts.length - 1 - i) * 2 >= 2 * clear
          && !ownGrid(line.route).some(p, Math.max(apartW, apartH), (q) => apart(q, p))
          && !third(line.route, p)
          && !stopGrid.some(p, markClear, (s) => dist(s, p) < markClear)
          && !letterGrid.some(p, 2 * clear, (s) => dist(s.at, p) < 2 * clear)
          // Alone means alone for a letter's width each way, so no letter sits where lines part.
          && !(alone && [i - near, i, i + near].some((j) => pts[j] && crowdedAt(j)));
      };
      const put = (i) => {
        const letter = { route: line.route, color: line.color, ...(line.railKind ? { railKind: line.railKind } : {}), ...runsProps(line), ink: inkOn(line.color), at: pts[i], i };
        mine.push(letter);
        letterGrid.add(letter);
        ownGrid(line.route).add(letter.at);
        ownList(line.route).push(letter.at);
      };
      // The wider drawing's disc places for this route (#331): a free choice within half a
      // spacing of one keeps that place across the fractional gap between drawings, when it
      // still fits here. The snap never moves a letter further than the free choice would
      // have strayed from its spacing, so coverage is unchanged.
      const anchors = (prior?.get(line.route) ?? []).map((p) => {
        let best = -1, bestD = Infinity;
        pts.forEach((q, i) => { const d = dist(p, q); if (d < bestD) { bestD = d; best = i; } });
        return best;
      }).filter((i) => i >= 0);
      const snap = (i) => {
        let best = i, bestD = Infinity;
        for (const a of anchors) if (Math.abs(a - i) * 2 <= every / 2 && Math.abs(a - i) < bestD && fits(a)) { best = a; bestD = Math.abs(a - i); }
        return best;
      };
      // The first clear spot from each end, so the letter is as near the line's ends (and
      // the hub, where lines are told apart) as it can be; then one every so often between.
      const firstFree = pts.findIndex((_, i) => fits(i));
      const first = firstFree >= 0 ? snap(firstFree) : -1;
      if (first >= 0) {
        put(first);
        for (let i = pts.length - 1; i > first; i--) if (fits(i)) { put(snap(i)); break; }
        const last = Math.max(...mine.map((m) => m.i));
        for (let i = first, from = first; i < last; i++) {
          if ((i - from) * 2 >= every && (last - i) * 2 >= every / 2 && fits(i)) { const at = snap(i); put(at); from = at; i = at; }
        }
      }
      // A line that shares its track for a long way would go unlettered there: where it has
      // gone further than that without a letter, one sits on it among its neighbours.
      for (let i = 0, from = -every / 2; i < pts.length; i++) {
        if (mine.some((m) => m.i === i)) from = i;
        else if ((i - from) * 2 >= 2 * every && !mine.some((m) => m.i > i && (m.i - i) * 2 < every) && fits(i, false)) { put(i); from = i; }
      }
      // A stretch longer than the usual spacing still without a letter goes blank when
      // dense station bars leave nowhere the preferred clearance (#3: the W line's
      // closely-spaced stations on the opening view). Give each such stretch one letter
      // at its clearest point, at the minimum clearance, clear of other letters.
      // Repeat: one letter per stretch is not enough when the whole path was blank, as the
      // clearest point chosen first may sit at the far end of a long line.
      for (let round = 0; round < 8; round++) {
        const bounds = [0, ...mine.map((m) => m.i).sort((x, y) => x - y), pts.length - 1];
        let placedAny = false;
        for (let g = 0; g + 1 < bounds.length; g++) {
          const [a, b] = [bounds[g], bounds[g + 1]];
          // Shorter than the pitch: the two letters at its ends are already a view apart.
          if ((b - a) * 2 <= every) continue;
          const room = (p) => Math.min(...stops.map((s) => dist(s, p)), ...placed.map((s) => dist(s.at, p)), ...mine.map((s) => dist(s.at, p)), every);
          let best = -1, bestRoom = -Infinity;
          // Bars along the track can nearly touch between close stations (the W line on
          // the opening view), leaving nowhere even the minimum clearance: a letter there
          // needs only its own radius plus a hair from a bar's end, its edge still clear.
          const discClear = SIZES.letterDisc[sheet.id] + 2;
          for (let i = a + 1; i < b; i++) {
            if (!fits(i, false, discClear) || !bars.every((bar) => nearest(bar, pts[i]).d >= discClear)) continue;
            const r = room(pts[i]);
            if (r > bestRoom) { bestRoom = r; best = i; }
          }
          if (best >= 0) { put(best); placedAny = true; }
        }
        if (!placedAny) break;
      }
      // A short path wholly inside a shared pack still needs its own letter. The first
      // pass prefers open track; if there is none, use the clearest point on this path
      // among its neighbours rather than leaving it identified only by colour. The view
      // rule above still keeps it out of another copy's view of the same line (#951).
      if (!mine.length) {
        // Dense station marks can leave no place with the preferred extra air.
        // Keep the configured minimum clearance from each complete bar instead.
        const candidates = pts.map((p, i) => ({ p, i })).filter(({ p, i }) => fits(i, false, clear) && bars.every((bar) => nearest(bar, p).d >= clear));
        candidates.sort((a, b) => {
          const room = (p) => Math.min(...bars.map((bar) => nearest(bar, p).d), ...placed.map((s) => dist(s.at, p)), every);
          return room(b.p) - room(a.p);
        });
        if (candidates.length) put(candidates[0].i);
      }
      placed.push(...mine);
    }
  }
  return placed;
}

/**
 * Drop the opening sheet's letter discs that the opening phone view would clip (#114
 * 21/33). `hubAt` is the hub mark's middle in this sheet's pixels. The opening view
 * (main.js): zoom `sheet.zoom + 0.25`, centred on the hub's longitude at its latitude
 * minus 0.035°, lifted north by the search bar (its 44px bar under a 12px top inset,
 * plus 4px: 60px) at that zoom. The phone is 402x655 (qa/screen's phone viewport).
 * A disc is dropped when its centre is within its radius, its rim and 2px of the
 * view's edge, inside or outside it: half a disc at the edge reads as a scrap, and a
 * disc just outside it is offscreen on a slightly narrower phone anyway.
 */
export function dropOpeningEdgeDiscs(discs, hubAt, sheet) {
  const [hubLon, hubLat] = toLonLat(hubAt, sheet.zoom);
  const openZoom = sheet.zoom + 0.25;
  const lift = (60 * 360 * Math.cos((hubLat * Math.PI) / 180)) / (512 * 2 ** openZoom);
  const home = toPx([hubLon, hubLat - 0.035 + lift], sheet.zoom);
  const scale = 2 ** (openZoom - sheet.zoom);
  const halfW = 402 / 2 / scale, halfH = 655 / 2 / scale;
  const reach = SIZES.letterDisc[sheet.id] + 2.75 + 2;
  return discs.filter((d) => {
    const dx = Math.abs(d.at[0] - home[0]), dy = Math.abs(d.at[1] - home[1]);
    return !(((dx > halfW - reach && dx < halfW + reach) || (dy > halfH - reach && dy < halfH + reach)) && dx < halfW + reach && dy < halfH + reach);
  });
}

/**
 * Whether a name in `box` reads as another station's. It does when it is nearer one of the
 * `others` bars than its own; and when it stands level with another bar close by (or in line
 * above or below it) while it is neither with its own: the eye reads a name with the bar it
 * lines up with. A bar is a list of points, three to each of its strokes: end, middle, end.
 */
/** How much a name's box reads as another station's, in px (0 when it reads as its own): the
 * excess of how near another bar is over its own, and — when it is level with another bar
 * while not level with its own — the distance to its own, as bad as sitting on the other. */
export function strayBy(box, mine, others) {
  const gap = (pts) => Math.min(...pts.map((p) => Math.hypot(Math.max(box[0] - p[0], 0, p[0] - box[2]), Math.max(box[1] - p[1], 0, p[1] - box[3]))));
  const lined = (pts) => pts.some((p, i) => i % 3 === 1 && ((p[1] >= box[1] && p[1] <= box[3]) || (p[0] >= box[0] && p[0] <= box[2])));
  const own = gap(mine);
  const mineLined = lined(mine);
  return Math.max(0, ...others.map((pts) => {
    const d = gap(pts);
    if (d < own) return own - d;
    if (!mineLined && lined(pts) && d < 2 * own) return own;
    return 0;
  }));
}

export function nearer(box, mine, others) {
  const gap = (pts) => Math.min(...pts.map((p) => Math.hypot(Math.max(box[0] - p[0], 0, p[0] - box[2]), Math.max(box[1] - p[1], 0, p[1] - box[3]))));
  const own = gap(mine);
  return others.some((pts) => gap(pts) < own);
}

export function strayed(box, mine, others) {
  const gap = (pts) => Math.min(...pts.map((p) => Math.hypot(Math.max(box[0] - p[0], 0, p[0] - box[2]), Math.max(box[1] - p[1], 0, p[1] - box[3]))));
  const lined = (pts) => pts.some((p, i) => i % 3 === 1 && ((p[1] >= box[1] && p[1] <= box[3]) || (p[0] >= box[0] && p[0] <= box[2])));
  const own = gap(mine);
  return others.some((pts) => gap(pts) < own || (!lined(mine) && lined(pts) && gap(pts) < 2 * own));
}

/**
 * Each line's far end, the mark it ends at farthest from the hub: route -> { m, d } (d in px).
 * A far end nearer the hub than SIZES.nameHubClear is not named on its own (`named`).
 */
/**
 * The whole-district sheet's frame, in px: the frequent network (bus streets every 15 minutes or
 * better) side to side, and every rail line, station and bus street within that span top to
 * bottom. A town served only by less frequent buses (Longmont) is in the frame when it lies
 * between the frequent network's sides (Chris, 2026-11-20: "On my phone, Longmont is cut off, and
 * I have to scroll a little bit"); one out past them (Nederland) still is not. `streets` are
 * `{ cls, path }`; `rail` is paths.
 */
export function wholeFrame(streets, rail) {
  let box = [Infinity, Infinity, -Infinity, -Infinity];
  const add = ([x, y]) => { box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)]; };
  for (const st of streets) if (CLASS_ORDER.indexOf(st.cls) >= CLASS_ORDER.indexOf('c15')) st.path.forEach(add);
  if (!Number.isFinite(box[0])) for (const path of rail) path.forEach(add);
  const [x0, x1] = [box[0], box[2]];
  for (const path of [...rail, ...streets.map((st) => st.path)]) for (const p of path) if (p[0] >= x0 && p[0] <= x1) add(p);
  return Number.isFinite(box[0]) ? box : null;
}

/** Where `paths` cross x = `x`: the crossing nearest `near`, or null. */
export function crossingX(paths, x, near) {
  let best = null;
  for (const path of paths) for (let i = 1; i < path.length; i++) {
    const [p, q] = [path[i - 1], path[i]];
    if ((p[0] - x) * (q[0] - x) > 0 || p[0] === q[0]) continue;
    const t = (x - p[0]) / (q[0] - p[0]);
    const at = [x, p[1] + t * (q[1] - p[1])];
    if (!best || dist(at, near) < dist(best, near)) best = at;
  }
  return best;
}

export function farEnds(marks) {
  const hubMark = marks.find((m) => m.hub);
  const farOf = new Map();
  if (!hubMark) return farOf;
  const hubAt = lerp(hubMark.ends[0], hubMark.ends[1], 0.5);
  for (const m of marks) for (const b of m.bars ?? []) for (const l of b.ending) {
    const d = dist(lerp(b.ends[0], b.ends[1], 0.5), hubAt);
    if (!farOf.has(l.route) || d > farOf.get(l.route).d) farOf.set(l.route, { m, d, named: m.hub || d >= SIZES.nameHubClear });
  }
  return farOf;
}

/**
 * The chips of one end sign, in sheet px around `point` (where the lines end):
 * one row, each disc spaced by its drawn size with the rim it carries, set
 * SIZES.nameSignGap px past the end on `anchor` - the side the build chose for
 * the sign (labels.mjs, ANCHORS) - or centred on the point when it has no side.
 * Reading order stays left to right whichever side the sign is on.
 */
/** The disc of a line-letter chip as the eye sees it, casing rim included. */
export const chipExtent = (r) => 2 * (r + SIZES.nameLetterRim);
/** The pitch of a row of line-letter chips: the disc as drawn, plus 2 px of air,
 * so two chips never touch whatever rim their lines carry. */
export const chipPitch = (r) => chipExtent(r) + 2;
/** How a name's chips break into balanced rows of at most `most`: 7 -> [4, 3],
 * 5 -> [3, 2], 3 -> [3]. A long list reads as one compact group, not a line. */
export function chipRows(count, most = 4) {
  if (!count) return [];
  const rows = Math.ceil(count / most);
  const per = Math.ceil(count / rows);
  return Array.from({ length: rows }, (_, i) => Math.min(per, count - i * per));
}

export function signChips(point, count, anchor, r) {
  if (!count) return [];
  const R = r + SIZES.nameLetterRim;
  const step = 2 * R + 2;
  const [w, h] = [(count - 1) * step + 2 * R, 2 * R];
  const dir = anchor ? ANCHORS[anchor] : null;
  // ANCHORS is y north; the sheet is y down.
  const c = dir
    ? [point[0] + dir[0] * (w / 2 + SIZES.nameSignGap), point[1] - dir[1] * (h / 2 + SIZES.nameSignGap)]
    : point;
  return Array.from({ length: count }, (_, i) => [c[0] + (i - (count - 1) / 2) * step, c[1]]);
}

/**
 * Where each station's name goes, chosen the way a cartographer would: beside
 * its mark, on the side with the most open ground, clear of every rail line,
 * letter and name already set. Important stations choose first. A name with
 * nowhere clear to go is left for a closer sheet, unless it is the hub or a
 * line's end. Returns `{ mark, text, anchor, offset, justify }`, offset in ems.
 *
 * `prior(mark, mid, picked)` says the side the wider drawing named this bar on (#156): a name keeps
 * that side while it still fits there, which is to say clear of every other name, of rail and
 * marks, of the frame, and not strayed from its station. Only when no place on that side is
 * clear does it choose afresh, so a name crosses the tracks once, not at every handover.
 *
 * Keeping a side may only ever help: a side is not kept where a drawn bus street lies under it
 * at any zoom its drawing serves (`pinOf` is the point the page holds a name to), where the kept
 * place stands farther than `nameBarNear` px from its bar or across a drawn line or bus street
 * from it (#511), and the sides are
 * then held against the drawing made with no wider one to follow. Wherever a kept side would cost
 * a name that drawing has, put one on a bus street it was clear of, move one for a bus pick it
 * stood still for, or take one away from a bar it stood beside, that side is given up and the
 * names are placed again.
 * `stops` supplies the real picked-route stop positions; text moves clear of their circles.
 */
export function names(marks, lines, discs, sheet, streets = [], prior = null, pinOf = (at) => at, stops = [], preferred = null, signSides = null) {
  const plain = placeNames(marks, lines, discs, sheet, streets, null, null, pinOf, stops, preferred, signSides);
  if (!prior) return plain;
  const refused = new Set();
  for (;;) {
    const kept = placeNames(marks, lines, discs, sheet, streets, prior, refused, pinOf, stops, preferred, signSides);
    const give = givenUp(plain, kept, streets, sheet);
    if (!give.length) return kept;
    for (const key of give) refused.add(key);
  }
}

/** Which of a drawing's names one is: its station, the bar, and whether it shows only under a rail pick. */
const nameKey = (mark, bar, picked) => `${mark.id} ${bar}${picked ? ' picked' : ''}`;

/**
 * Moments through a drawing's time on screen, from its own zoom until the next drawing takes over:
 * how far the ground has spread about a name's point (`spread`), how much its names have grown
 * toward the next drawing's size (`grown`), and how far along to that drawing's widths it is (`t`).
 * The widest drawing is also on screen further out (style.js: LOWEST, HIGHEST, the layers' bands).
 */
function onScreen(sheet) {
  const next = DRAWINGS.find((d) => d.zoom > sheet.zoom + 1e-9);
  const ahead = next ? sheetAt(next.zoom) : sheet;
  const until = next?.zoom ?? Math.max(HIGHEST, sheet.zoom);
  const from = sheet.zoom <= DRAWINGS[0].zoom ? Math.min(LOWEST, sheet.zoom) : sheet.zoom;
  const growth = SIZES.name[ahead.id] / SIZES.name[sheet.id];
  return { ahead, moments: Array.from({ length: 11 }, (_, i) => {
    const zoom = from + ((until - from) * i) / 10;
    const t = next ? Math.max(0, (zoom - sheet.zoom) / (until - sheet.zoom)) : 0;
    return { spread: 2 ** (zoom - sheet.zoom), grown: 1 + (growth - 1) * t, t };
  }) };
}

/**
 * The drawn bus streets under a name while its drawing is on screen. A name keeps its pixels
 * about its point (`pin`) while the streets spread from there, so a place clear at the drawing's
 * own zoom may have a street run into it before the next drawing. At each of `onScreen`'s
 * moments: the routes whose streets lie under the box, and how many px of street do.
 */
function underName(streets, sheet) {
  const { ahead, moments } = onScreen(sheet);
  const sampled = streets.map((st) => {
    const pts = resample(st.path, 1);
    const wide = [busWide(st.cls, sheet) / 2 + 1.5, busWide(st.cls, ahead) / 2 + 1.5];
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return { pts, wide, routes: String(st.routes ?? '').split(' ').filter(Boolean), box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
  });
  return (box, pin, minor = false) => moments.map(({ spread, grown, t }) => {
    const g = minor ? 1 : grown;
    // The name's box on screen at this moment, in the drawing's own pixels.
    const seen = box.map((v, i) => pin[i % 2] + ((v - pin[i % 2]) * g) / spread);
    const routes = new Set();
    let n = 0;
    for (const { pts, wide, routes: mine, box: b } of sampled) {
      const w = (wide[0] + (wide[1] - wide[0]) * t) / spread;
      if (b[2] + w <= seen[0] || b[0] - w >= seen[2] || b[3] + w <= seen[1] || b[1] - w >= seen[3]) continue;
      let here = 0;
      for (const p of pts) if (p[0] > seen[0] - w && p[0] < seen[2] + w && p[1] > seen[1] - w && p[1] < seen[3] + w) here++;
      if (here) { n += here; for (const r of mine) routes.add(r); }
    }
    return { n, routes };
  });
}

/**
 * The kept sides to give up, as `nameKey`s: those that leave the drawing `kept` worse anywhere
 * than `plain`, the same names placed with no wider drawing to follow. The side at fault is the
 * name's own where it kept one, else a kept side close enough to have taken its room; where
 * neither is, every kept side goes, and the drawing is the plain one.
 */
function givenUp(plain, kept, streets, sheet) {
  const holding = kept.filter((n) => n.kept);
  if (!holding.length) return [];
  const under = underName(streets, sheet);
  const byKey = new Map(kept.map((n) => [n.key, n]));
  const moves = (n) => new Set(n.alts.flatMap((a) => a.routes));
  const gap = (box, p) => Math.hypot(Math.max(box[0] - p[0], 0, p[0] - box[2]), Math.max(box[1] - p[1], 0, p[1] - box[3]));
  const worse = (was, now) => {
    if (!now) return true;
    const [a, b] = [under(was.box, was.pin, was.minor), under(now.box, now.pin, now.minor)];
    if (b.some((x, i) => x.n > a[i].n || [...x.routes].some((r) => !a[i].routes.has(r)))) return true;
    const before = moves(was);
    if ([...moves(now)].some((r) => !before.has(r))) return true;
    // A bar the name stood beside keeps it that close, at a station of one bar as at several (#511).
    const bars = was.mark.bars ?? [{ ends: was.mark.ends }];
    return bars.some((bar) => {
      const mid = lerp(bar.ends[0], bar.ends[1], 0.5);
      const d = gap(was.box, mid);
      return d <= SIZES.nameBarNear && gap(now.box, mid) > d + SIZES.nameBarSlack;
    });
  };
  const apart = (a, b) => Math.hypot(Math.max(a[0] - b[2], 0, b[0] - a[2]), Math.max(a[1] - b[3], 0, b[1] - a[3]));
  const give = new Set();
  for (const was of plain) {
    const now = byKey.get(was.key);
    if (!worse(was, now)) continue;
    if (now?.kept) { give.add(now.key); continue; }
    const spots = [was, ...(now ? [now] : [])].flatMap((n) => [n.box, ...n.alts.map((a) => a.box)]);
    const near = holding.filter((n) => n.mark === was.mark || spots.some((box) => apart(box, n.box) <= SIZES.nameKeptReach));
    for (const n of near.length ? near : holding) give.add(n.key);
  }
  return [...give];
}

/** Where segments a-b and c-d meet, or null: an overlapping stretch meets at its middle. */
const segHit = (a, b, c, d) => {
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  const q = [c[0] - a[0], c[1] - a[1]];
  if (Math.abs(den) < 1e-12) {
    const len2 = r[0] * r[0] + r[1] * r[1];
    if (!len2 || Math.abs(q[0] * r[1] - q[1] * r[0]) > 1e-6 * Math.sqrt(len2)) return null;
    const along = (p) => ((p[0] - a[0]) * r[0] + (p[1] - a[1]) * r[1]) / len2;
    const lo = Math.max(0, Math.min(along(c), along(d))), hi = Math.min(1, Math.max(along(c), along(d)));
    return lo < hi ? lerp(a, b, (lo + hi) / 2) : null;
  }
  const t = (q[0] * s[1] - q[1] * s[0]) / den, u = (q[0] * r[1] - q[1] * r[0]) / den;
  return t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 ? lerp(a, b, t) : null;
};

/**
 * The closest points of a station bar (`ends`) and a name's box, and the gap between them: the
 * straight link a reader's eye takes from the bar to its name (#511). A name kept across a
 * drawn line or bus street from its bar is not tied to its place, however clear its box is.
 */
function barLink([p, q], box) {
  const inside = (pt) => pt[0] >= box[0] && pt[0] <= box[2] && pt[1] >= box[1] && pt[1] <= box[3];
  if (inside(p)) return { gap: 0, a: p, b: p };
  if (inside(q)) return { gap: 0, a: q, b: q };
  const corners = [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]];
  for (let i = 0; i < 4; i++) {
    const hit = segHit(p, q, corners[i], corners[(i + 1) % 4]);
    if (hit) return { gap: 0, a: hit, b: hit };
  }
  const onBox = (pt) => [Math.min(Math.max(pt[0], box[0]), box[2]), Math.min(Math.max(pt[1], box[1]), box[3])];
  const onBar = (pt) => {
    const r = [q[0] - p[0], q[1] - p[1]];
    const len2 = r[0] * r[0] + r[1] * r[1] || 1;
    return lerp(p, q, Math.min(1, Math.max(0, ((pt[0] - p[0]) * r[0] + (pt[1] - p[1]) * r[1]) / len2)));
  };
  let best = null;
  const pair = (a, b) => { const gap = dist(a, b); if (!best || gap < best.gap) best = { gap, a, b }; };
  pair(p, onBox(p)); pair(q, onBox(q));
  for (const corner of corners) pair(onBar(corner), corner);
  return best;
}

/** `names`, one pass: a side the wider drawing gave is tried unless its name is in `refused`. */
function placeNames(marks, lines, discs, sheet, streets, prior, refused, pinOf, stops, preferred = null, signSides = null) {
  const rail = SIZES.rail[sheet.id];
  // The district drawing serves below its reference zoom too. Text stays the same
  // size there while the geography shrinks, so its halo needs room over that range.
  const lowestScale = sheet.whole ? Math.min(1, 2 ** (LOWEST - sheet.zoom)) : 1;
  // The rest a phone comes to on the whole district (issue #682: #8.3738/39.7775/-105.07284).
  // A name is read there, so it must clear rail there too, not only at the drawing's own zoom.
  const restedScale = sheet.whole ? Math.min(1, 2 ** (8.3738 - sheet.zoom)) : 1;
  const stopRoom = (routeStopRadius(SHEETS.find((s) => s.zoom > sheet.zoom)?.zoom ?? sheet.zoom) + ROUTE_STOP_STROKE + 2) / lowestScale;
  const stopsByRoute = new Map();
  if (sheet.whole) for (const stop of stops) for (const route of stop.routes) {
    (stopsByRoute.get(route) ?? stopsByRoute.set(route, []).get(route)).push(stop.at);
  }
  const under = prior ? underName(streets, sheet) : null;
  // Drawn streets and lines as segments, for whether one lies across the link from a bar to a
  // kept name (#511); only a kept side is ever measured against them.
  const segBox = (path) => path.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
  const segsOf = (path) => path.slice(1).map((p, i) => [path[i][0], path[i][1], p[0], p[1]]);
  const drawn = prior ? {
    streets: streets.map((st) => ({ box: segBox(st.path), segs: segsOf(st.path) })),
    rails: lines.map((l) => ({ route: l.route, parts: l.paths.map((p) => ({ box: segBox(p), segs: segsOf(p) })) })),
  } : null;
  const cell = 3;
  // What a name must not sit on, and how much each costs: rail and marks most, then busy
  // bus streets, then quiet ones.
  const ink = new Map();
  const stamp = (p, r, cost) => {
    for (let x = Math.floor((p[0] - r) / cell); x <= Math.floor((p[0] + r) / cell); x++) {
      for (let y = Math.floor((p[1] - r) / cell); y <= Math.floor((p[1] + r) / cell); y++) {
        const k = `${x},${y}`;
        if ((ink.get(k) ?? 0) < cost) ink.set(k, cost);
      }
    }
  };
  for (const st of streets) for (const p of resample(st.path, 2)) stamp(p, 1, CLASS_ORDER.indexOf(st.cls) >= 2 ? 2 : 1);
  for (const l of lines) for (const path of l.paths) for (const p of resample(path, 2)) stamp(p, rail / 2 + 1.5, 4);
  for (const d of discs) stamp(d.at, 9, 4);
  for (const m of marks) for (const bar of [m.ends, ...m.more]) for (const p of resample(bar, 2)) stamp(p, rail / 2 + 2, 4);
  const inked = (box, minimum = 0) => {
    let n = 0;
    for (let x = Math.floor(box[0] / cell); x <= Math.floor(box[2] / cell); x++) {
      for (let y = Math.floor(box[1] / cell); y <= Math.floor(box[3] / cell); y++) {
        const cost = ink.get(`${x},${y}`) ?? 0;
        if (cost >= minimum) n += cost;
      }
    }
    return n;
  };
  // Rail and mark ink in a box: what a name may not keep its side on.
  const hardInk = (box) => {
    let n = 0;
    for (let x = Math.floor(box[0] / cell); x <= Math.floor(box[2] / cell); x++) {
      for (let y = Math.floor(box[1] / cell); y <= Math.floor(box[3] / cell); y++) if ((ink.get(`${x},${y}`) ?? 0) >= 4) n++;
    }
    return n;
  };
  const touch = (a, b) => a[0] < b[2] + 3 && b[0] < a[2] + 3 && a[1] < b[3] + 2 && b[1] < a[3] + 2;
  // Sides in the order a reader expects, each with a small cost so ties go to the right of the mark.
  const sides = [
    [1, 0, 'left', 0], [-1, 0, 'right', 0.5], [1, -1, 'bottom-left', 0.7], [1, 1, 'top-left', 0.7],
    [-1, -1, 'bottom-right', 1], [-1, 1, 'top-right', 1], [0, 1, 'top', 1.2], [0, -1, 'bottom', 1.2],
  ];
  const set = [];
  const rank = (m) => (m.hub ? 0 : m.end ? 1 : 2) * 100 - m.count;
  // A name belongs to the bar it is nearest: one nearer another station's bar than its own
  // names that station to the eye, which is worse than no name.
  const bars = marks.map((m) => ({ m, pts: [m.ends, ...m.more].flatMap((bar) => [bar[0], lerp(bar[0], bar[1], 0.5), bar[1]]) }));
  const r = SIZES.nameLetter[sheet.id];
  // Each line's far end (SIZES.nameFarUntil): line -> the mark it ends at farthest from the hub.
  const farOnly = sheet.zoom < SIZES.nameFarUntil;
  const farOf = farOnly ? farEnds(marks) : new Map();
  // What the whole-district sheet is framed on (sheetExtent): the frequent network side to side, and
  // the rail lines within it top to bottom. A name keeps inside it, so it turns in, not off the screen.
  const lineFrame = lines.flatMap((l) => l.paths);
  const keepIn = sheet.whole ? wholeFrame(streets.map((st) => ({ cls: st.cls, path: st.path })), [...lineFrame, ...marks.flatMap((m) => [m.ends, ...m.more])]) : null;
  const spill = (box) => (keepIn ? Math.max(0, keepIn[0] - box[0]) + Math.max(0, box[2] - keepIn[2]) + Math.max(0, keepIn[1] - box[1]) + Math.max(0, box[3] - keepIn[3]) : 0);
  // A far end too near the hub to be named on its own is left to the hub's name, so the hub's row
  // carries that line's letter (the B, whose far end at Westminster is a few px out, #168).
  const farLines = (m) => new Set([...farOf].filter(([, x]) => (x.m === m && x.named) || (m.hub && !x.named)).map(([route]) => route));
  // A neighbouring far end's chip is held to its station in fixed pixels, centred on the
  // station (drawSheet's `held`), so on the whole district it sweeps as the ground shrinks
  // toward the rested zoom, exactly as a name's text does (#682: the G chip, centred on its
  // station, over the final O of a neighbouring name). Neither side tested the other: name
  // scoring judged hits at this sheet's zoom, and the chip is not in any name's box. Predict
  // those discs here — one per letter of each far end's row, centred on its station as
  // drawn, or on its pointing place where the name points — and cost a candidate whose swept
  // text box meets one. The chip and its station never move; the name moves or drops.
  const chipDiscs = [];
  if (sheet.whole) for (const om of marks) {
    if (!farLines(om).size) continue;
    const omBars = om.bars ?? [{ ends: om.ends, ending: [] }];
    const omAgain = (b) => dist(lerp(b.ends[0], b.ends[1], 0.5), lerp(om.ends[0], om.ends[1], 0.5)) >= SIZES.nameAgain;
    for (const [bi, bar] of omBars.entries()) {
      if (bi && !omAgain(bar)) continue;
      const ending = (bi ? bar.ending : omBars.filter((b, i) => !i || !omAgain(b)).flatMap((b) => b.ending))
        .filter((l) => farLines(om).has(l.route));
      if (!ending.length) continue;
      let centre = lerp(bar.ends[0], bar.ends[1], 0.5);
      let pointed = false;
      if (keepIn && farOnly && (centre[0] > keepIn[2] || centre[0] < keepIn[0])) {
        const side = centre[0] > keepIn[2] ? 1 : -1;
        const paths = lines.filter((l) => farLines(om).has(l.route)).flatMap((l) => l.paths);
        const edgeX = side > 0 ? keepIn[2] : keepIn[0];
        const at = crossingX(paths, edgeX + side * SIZES.namePointer.reach, centre) ?? crossingX(paths, edgeX, centre);
        if (at) { centre = at; pointed = true; }
      }
      const base = pointed ? centre : pinOf(centre, String(om.lines ?? '').split(' '));
      // A sign past a pointing name follows the pointer; otherwise it sits on
      // the side the build chose for it, exactly as `held` draws it.
      const chips = signChips(base, ending.length, (pointed || !sheet.whole) ? null : signSides?.get(om.id), r);

      ending.forEach((l, i) => chipDiscs.push({ mark: om, base, at: chips[i] }));
    }
  }
  // Place ordinary names first; conditional names must not reserve their room.
  for (const conditional of [false, true]) for (const m of [...marks].sort((a, b) => rank(a) - rank(b) || a.id - b.id)) for (const [bi, bar] of (m.bars ?? [{ ends: m.ends, ending: [] }]).entries()) {
    const mid = lerp(bar.ends[0], bar.ends[1], 0.5);
    const again = (b) => dist(lerp(b.ends[0], b.ends[1], 0.5), lerp(m.ends[0], m.ends[1], 0.5)) >= SIZES.nameAgain;
    // A nearby second bar shares the ordinary name, but a line ending there needs
    // its own placement when picked: the combined row otherwise points to the first bar.
    const nearby = (m.bars ?? [bar]).filter((b, i) => !i || !again(b));
    const shared = nearby.length > 1 && nearby.slice(1).some((b) => b.ending.length);
    const railAlt = conditional && shared && nearby.includes(bar) ? bar.ending.map((l) => l.route).filter((route) => !farOnly || farLines(m).has(route)) : [];
    if (conditional ? !railAlt.length : bi && !again(bar)) continue;
    const must = m.hub || (farOnly ? farLines(m).size > 0 : m.end);
    if (farOnly && !must) continue;
    // The letters of the lines that end here together, which no letter on the line can sit near.
    // A bar too near the first for a name of its own has its letters on the first's.
    const ending = (bi || railAlt.length ? bar.ending : (m.bars ?? [bar]).filter((b, i) => !i || !again(b)).flatMap((b) => b.ending))
      .filter((l) => !farOnly || farLines(m).has(l.route));
    // On the whole district every far end carries its lines' letters: no letter fits on the lines there.
    let row = ending.length >= 2 || ((farOnly || railAlt.length) && ending.length) ? ending : [];
    // A station several lines stop at, none of them ending, says which: a line whose letter is not
    // within `nameThrough` of the bar (its letters sit where it runs alone) leaves a rider guessing
    // from colour alone (#206, Dry Creek), so the name carries the letters of every line stopping.
    if (!row.length && !farOnly && sheet.zoom >= SIZES.nameThroughFrom && m.count >= 2) {
      const stops = String(m.lines ?? '').split(' ').filter(Boolean);
      const made = stops.map((route) => lines.find((l) => l.route === route)).filter(Boolean);
      const near = (route) => discs.some((d) => d.route === route && dist(d.at, mid) < SIZES.nameThrough);
      if (made.length >= 2 && made.length === stops.length && !made.every((l) => near(l.route))) {
        row = made.map((l) => ({ route: l.route, color: l.color })).sort((x, y) => x.route.localeCompare(y.route, 'en', { numeric: true }));
      }
    }
    // Where not every name fits, the hub and line ends are lettered larger than the rest.
    const minor = !must && sheet.zoom < SIZES.nameAllFrom;
    const size = minor ? SIZES.nameMinor : SIZES.name[sheet.id];
    let c = mid;
    // A far end past the frame's side (the airport, out beyond the frequent network) is named on
    // its line where it goes off a phone's screen, `namePointer.reach` past that side, with an
    // arrow pointing at the end itself: on a phone the end is off the screen (Chris, 2026-11-18:
    // "so that you can see that it's Denver airport off to the side"; "it literally says Denver
    // airport with an arrow"). It stands level with that line (#579): set diagonally off it, at
    // the next zooms in it floated past the line's drawn end, an arrow across empty ground.
    let pointer = 0;
    if (keepIn && farOnly && (c[0] > keepIn[2] || c[0] < keepIn[0])) {
      const side = c[0] > keepIn[2] ? 1 : -1;
      const paths = lines.filter((l) => farLines(m).has(l.route)).flatMap((l) => l.paths);
      const edgeX = side > 0 ? keepIn[2] : keepIn[0];
      const at = crossingX(paths, edgeX + side * SIZES.namePointer.reach, c) ?? crossingX(paths, edgeX, c);
      if (at) [c, pointer] = [at, side];
    }
    // The arrow's room beside the name, toward the side it points off.
    const arrowRoom = pointer ? SIZES.namePointer.arrow + SIZES.namePointer.gap : 0;
    const half = pointer ? [0, 0] : [(bar.ends[1][0] - bar.ends[0][0]) / 2, (bar.ends[1][1] - bar.ends[0][1]) / 2];
    // A pointing name stands on its own line on purpose (#579), so that line's ink under its
    // box is no fault: what its swept box must still clear is every other line and mark.
    // Its cells are the ink grid's rail cells for the lines it leaves the frame on.
    const ownCells = new Set();
    if (pointer) {
      const ownPaths = lines.filter((l) => farLines(m).has(l.route)).flatMap((l) => l.paths);
      for (const p of ownPaths.flatMap((path) => resample(path, 2))) {
        for (let x = Math.floor((p[0] - (rail / 2 + 1.5)) / cell); x <= Math.floor((p[0] + (rail / 2 + 1.5)) / cell); x++) {
          for (let y = Math.floor((p[1] - (rail / 2 + 1.5)) / cell); y <= Math.floor((p[1] + (rail / 2 + 1.5)) / cell); y++) ownCells.add(`${x},${y}`);
        }
      }
    }
    const inkedClear = (box, minimum = 0) => {
      let n = 0;
      for (let x = Math.floor(box[0] / cell); x <= Math.floor(box[2] / cell); x++) {
        for (let y = Math.floor(box[1] / cell); y <= Math.floor(box[3] / cell); y++) {
          const k = `${x},${y}`, cost = ink.get(k) ?? 0;
          if (cost >= minimum && !ownCells.has(k)) n += cost;
        }
      }
      return n;
    };
    // Where every line at the bar ends and the station before stands closer than the name is
    // tall, a name beside the bar would stand beside that station too: it goes beyond the end
    // of the line instead, the way the line was heading.
    const mine = String(m.lines ?? '').split(' ');
    const before = bars.filter((o) => o.m !== m && String(o.m.lines ?? '').split(' ').some((l) => mine.includes(l))).map((o) => o.pts[1])
      .reduce((near, p) => (!near || dist(p, c) < dist(near, c) ? p : near), null);
    const key = nameKey(m, bi, railAlt.length > 0);
    const was = !pointer && prior && !refused?.has(key) ? prior(m, mid, railAlt.length > 0) : null;
    // The side chosen once for this name across the whole zoom range (#331). It is a preference,
    // not a lock: where that side cannot be set, the name takes the clearest side and records
    // why, so a plan can never pass off a forced change as continuity.
    const pref = !pointer && preferred ? preferred(m, bi, railAlt.length > 0) : null;
    // The point the page holds the name to: on the rail, the middle of its tracks (zoom-rail.mjs).
    const pin = pointer ? c : pinOf(c, mine);
    const last = !pointer && bar.ending.length > 0 && bar.ending.length === m.count && before;
    // Drawn bus streets and lines not serving this station, near its bar: a kept name across
    // any of them is not tied to its bar (#511). The station's own lines are the bar's to cross.
    const localSegs = drawn && was ? [
      ...drawn.streets.filter((s) => s.box[0] <= c[0] + 600 && s.box[2] >= c[0] - 600 && s.box[1] <= c[1] + 600 && s.box[3] >= c[1] - 600).flatMap((s) => s.segs),
      ...drawn.rails.filter((l) => !mine.includes(l.route)).flatMap((l) => l.parts.filter((s) => s.box[0] <= c[0] + 600 && s.box[2] >= c[0] - 600 && s.box[1] <= c[1] + 600 && s.box[3] >= c[1] - 600).flatMap((s) => s.segs)),
    ] : [];
    const across = ({ gap, a, b }) => {
      if (!localSegs.length || gap === 0) return gap === 0;
      const trim = (from, to) => lerp(from, to, Math.min(2.5, gap / 4) / gap);
      const [p, q] = [trim(a, b), trim(b, a)];
      const box = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])];
      return localSegs.some((s) => Math.min(s[0], s[2]) <= box[2] && Math.max(s[0], s[2]) >= box[0] && Math.min(s[1], s[3]) <= box[3] && Math.max(s[1], s[3]) >= box[1]
        ? segHit(p, q, [s[0], s[1]], [s[2], s[3]]) : null);
    };
    // The best placement on each side, kept for the joint side choice. The score is the
    // drawing's own cost, before the preference below, so the chooser compares like with like.
    const options = new Map();
    const betterOption = (a, b) => !b || a.railHits < b.railHits
      || (a.railHits === b.railHits && (a.hits < b.hits || (a.hits === b.hits && ((a.chipHits ?? 0) < (b.chipHits ?? 0) || ((a.chipHits ?? 0) === (b.chipHits ?? 0) && a.score < b.score)))));
    // Hard constraints first: no rail ink, then no name collision. The side chosen across
    // zooms then holds wherever it is itself hard-clear (no rail ink, no collision, no
    // covered chip): a name flipping sides mid-zoom reads as a different place (lettering
    // audit F1, Union Station right at z10-11, far left at z12-14, right again at z15),
    // and soft ink alone was enough to flip it because the bias was only a score cost
    // (SIDE_COST) that a busy drawing's ink gap routinely beats. Only a hard block on the
    // chosen side lets the opposite side win, and then the reason is recorded. A
    // picked-route second place (scored with `extra`) may still leave the chosen side to
    // clear the pick, as before. Within one side (or with no chosen side), a kept wider
    // side still settles the place before the drawing's own cost.
    const betterPlacement = (a, b) => {
      if (a.railHits !== b.railHits) return a.railHits < b.railHits;
      if (a.hits !== b.hits) return a.hits < b.hits;
      if ((a.chipHits ?? 0) !== (b.chipHits ?? 0)) return (a.chipHits ?? 0) < (b.chipHits ?? 0);
      if (a.pref !== b.pref) {
        if (!a.scored && !b.scored) return a.pref;
        if (a.score !== b.score) return a.score < b.score;
        return a.pref;
      }
      if (a.keep !== b.keep) return a.keep;
      return a.score < b.score;
    };
    // `extra` adds a cost to a box (a picked route under it, below); `self` is the name being moved.
    const placed = (text, extra = null, self = null) => {
      const rows = text.split('\n');
      const wide = Math.max(...rows.map((t) => textWidth(t, minor ? 'Overpass Medium' : 'Overpass SemiBold', size)));
      const tall = rows.length * size * 1.12;
      // The row of letters sits under the name, and the name's room includes it.
      const [w, h] = [Math.max(wide, row.length * (2 * r + 2)) + arrowRoom, tall + (row.length ? 2 * r + 5 : 0)];
      let best = null;
      for (const reach of [1, 1.4, 1.8, 2.8]) {
        for (const [dx, dy, anchor, cost] of sides) {
          // A pointing name stands level with its line, on the frame's side of it, its arrow
          // along the line toward the edge (#579): set diagonally it floated off the line.
          if (pointer && (dx * pointer >= 0 || dy !== 0)) continue;
          const n = Math.hypot(dx, dy);
          // Leave a pixel of breathing room for the fixed-size halo beside a
          // district station mark; its line can otherwise graze the halo's corner.
          const nameGap = sheet.whole && !pointer ? 6 : 5;
          const off = (rail / 2 + nameGap + Math.abs((half[0] * dx + half[1] * dy) / n)) * reach;
          const at = [c[0] + (dx / n) * off, c[1] + (dy / n) * off];
          const x0 = at[0] + (dx > 0 ? 0 : dx < 0 ? -w : -w / 2);
          // Beside its bar the name is level with it, and the row of letters hangs below.
          const y0 = at[1] + (dy > 0 ? 0 : dy < 0 ? -h : -tall / 2);
          const box = [x0, y0, x0 + w, y0 + h];
          // The name keeps its own anchor: where the row makes the box taller, the text sits at its top.
          const ty = dy > 0 ? at[1] : dy < 0 ? y0 + tall : y0 + tall / 2;
          // A name set on its line away from its station points the way; it is no station's name there.
          const barPoints = (b) => [b.ends[0], lerp(b.ends[0], b.ends[1], 0.5), b.ends[1]];
          const own = railAlt.length ? barPoints(bar) : bars.find((o) => o.m === m).pts;
          const other = [...bars.filter((o) => o.m !== m).map((o) => o.pts), ...(railAlt.length ? (m.bars ?? []).filter((b) => b !== bar).map(barPoints) : [])];
          // A name must not read as another station's (strayed): nearer one of the others'
          // bars than its own, or level with another bar while not level with its own,
          // judged on the text. The row of letters under it is judged only on nearness:
          // its W letter directly above Decatur-Federal read as that station's (#225),
          // but levelling the whole taller box pushed good beside-the-bar places away
          // at closer zooms, where the letters hanging below line up with some other
          // bar while the name itself stands with its own.
          const textBox = [x0, y0, x0 + w, y0 + tall];
          const letterBox = [x0, y0 + h - (row.length ? 2 * r + 5 : 0), x0 + w, y0 + h];
          const strays = !pointer && (strayed(textBox, own, other) || (row.length > 0 && nearer(letterBox, own, other)));
          // On the whole district the hub stands among close stations on every side, so every
          // place strays: there the cost grows with how much the label reads as another's.
          const graded = sheet.whole && strays ? strayBy(box, bars.find((o) => o.m === m).pts, bars.filter((o) => o.m !== m).map((o) => o.pts)) : 0;
          const hits = set.filter((o) => o !== self && !(o.mark === m && (railAlt.length || o.railAlt?.length)) && touch(box, o.box)).length + (strays && !sheet.whole ? 1 : 0);
          const beyond = last && ((c[0] - before[0]) * dx + (c[1] - before[1]) * dy) / n / dist(c, before) > 0.9;
          const crowded = last && dist(c, before) < tall && !beyond;
          const extraScore = extra ? extra(box) : 0;
          // In reference pixels, a fixed-size word sweeps away from its anchor as
          // the map zooms out. Reserve that swept box, including its halo. Rail,
          // station marks and existing letters (cost 4) take priority over the
          // softer street/placement costs. A pointing name's own line is excepted
          // (it stands on it, #579); every other name must keep its swept box off
          // rail at every zoom the drawing serves (#890). The association costs
          // below stay in the score, so a hub's name is not sent away from its
          // mark to win that (#466).
          const words = [x0 + (pointer < 0 ? arrowRoom : 0), y0, x0 + w - (pointer > 0 ? arrowRoom : 0), y0 + tall];
          const atLowest = words.map((v, i) => c[i % 2] + (v - c[i % 2]) / lowestScale);
          const air = 2 / lowestScale;
          const swept = [Math.min(words[0], atLowest[0]) - air, Math.min(words[1], atLowest[1]) - air,
            Math.max(words[2], atLowest[2]) + air, Math.max(words[3], atLowest[3]) + air];
          // The drawn text's halo reaches past its box, and the page's text can measure a few px
          // wider than the build's: keep 8 px of air each side of the width, 4 above and below.
          const guard = [box[0] - 8, box[1] - 4, box[2] + 8, box[3] + 4];
          const railHits = sheet.whole ? inkedClear(pointer ? swept : guard, 4)
            + (!pointer && restedScale < 1 ? inkedClear(guard.map((v, i) => pin[i % 2] + (v - pin[i % 2]) / restedScale), 4) : 0) : 0;
          // Another far end's held chip at swept scale (#682): in sheet pixels at the lowest
          // zoom the disc's centre stands (at-base)/lowestScale from its station — its held
          // offset does not shrink with the ground — and its radius is r/lowestScale. The
          // candidate's own swept text box (about its pin, as a picked stop's room is) must
          // stay clear of it; the depth of a meeting grades how badly it is covered.
          let chipHits = 0, chipCover = 0;
          if (chipDiscs.length) {
            const pinLow = words.map((v, i) => pin[i % 2] + (v - pin[i % 2]) / lowestScale);
            const chipSwept = [Math.min(words[0], pinLow[0]) - air, Math.min(words[1], pinLow[1]) - air,
              Math.max(words[2], pinLow[2]) + air, Math.max(words[3], pinLow[3]) + air];
            const rad = r / lowestScale;
            for (const d of chipDiscs) {
              if (d.mark === m) continue;
              const centre = d.at.map((v, i) => d.base[i % 2] + (v - d.base[i % 2]) / lowestScale);
              const gap = Math.hypot(Math.max(chipSwept[0] - centre[0], 0, centre[0] - chipSwept[2]), Math.max(chipSwept[1] - centre[1], 0, centre[1] - chipSwept[3]));
              if (gap < rad) { chipHits++; chipCover += rad - gap; }
            }
          }
          // The text's reach from the station, charged past `nameReach`: a name is kept on a
          // phone whatever its row of letters does (#947).
          const far = Math.max(x0 + w - c[0], c[0] - x0, 0);
          const rawScore = hits * 1000 + chipHits * 1000 + chipCover * 10 + (pointer ? inkedClear(box) : inked(box)) + cost + (reach - 1) * 2 + (crowded ? SIZES.nameBeside : 0) + extraScore + spill(box) * SIZES.nameSpill + graded * SIZES.nameStray
            + Math.max(0, far - SIZES.nameReach) * SIZES.nameReachCost;
          const score = rawScore + (pref && anchor !== pref ? SIDE_COST : 0);
          // The text stands clear of the arrow, which sits level with its first row.
          const tx = at[0] - pointer * arrowRoom;
          const arrow = pointer ? [at[0] - pointer * (SIZES.namePointer.arrow / 2), y0 + (size * 1.12) / 2] : null;
          // Where the wider drawing named it, and it still fits there: clear of everything above,
          // of every drawn bus street for as long as the drawing is on screen, within
          // `nameBarNear` px of its bar, and across no drawn line or bus street from it (#511).
          let keep = Boolean(was) && anchor === was && !extra && hits === 0 && chipHits === 0 && railHits === 0 && !strays && hardInk(box) === 0 && spill(box) === 0
            && under(box, pin, minor).every((x) => !x.n);
          if (keep) {
            const link = barLink(bar.ends, box);
            keep = link.gap <= SIZES.nameBarNear && !across(link);
          }
          const candidate = { text, score, rawScore, railHits, hits, chipHits, box, textBox: [x0, y0, x0 + w, y0 + tall], anchor, tall, extraScore, arrow, keep, pref: Boolean(pref && anchor === pref), scored: Boolean(extra), reach, dist: Math.hypot(at[0] - c[0], at[1] - c[1]), offset: [(tx - c[0]) / size, (ty - c[1]) / size] };
          if (!extra && !self) {
            const option = { anchor, railHits, hits, chipHits, score: rawScore, reach, dist: candidate.dist };
            if (betterOption(option, options.get(anchor))) options.set(anchor, option);
          }
          if (!best || betterPlacement(candidate, best)) best = candidate;
        }
      }
      return best;
    };
    // A name is written out where it has room; where it would sit on lines or stand off from
    // its mark, the shortened name is used if that sits better.
    // Between stations too close for two rows, it is set in one.
    // A pointing name prefers one row; even a short name may use two if that
    // keeps its halo off a rail line over the district drawing's zoom range.
    const texts = pointer
      ? [m.name, shortened(m.name), wrapped(m.name, sheet.whole), wrapped(shortened(m.name), sheet.whole)]
      : [wrapped(m.name), wrapped(shortened(m.name)), wrapped(m.name).replace('\n', ' '), wrapped(shortened(m.name)).replace('\n', ' ')];
    const choose = (extra = null, self = null) => {
      let best = placed(texts[0], extra, self);
      for (const text of [...new Set(texts)].slice(1)) {
        // A name that keeps the wider drawing's side is settled. A picked platform's name otherwise
        // gives way only to a name or a station: under a rail pick the bus streets it covers are
        // faded, and the name reads as the one it replaced.
        if (best.keep || (!best.railHits && (railAlt.length ? !best.hits : best.score < SIZES.nameShorten))) break;
        const tried = placed(text, extra, self);
        if (betterPlacement(tried, best)) best = tried;
      }
      return best;
    };
    const best = choose();
    // Where every station is named, a name gives way only to another name; where they are
    // not, it also gives way to lines. A name whose glyphs a neighbouring chip would cover
    // at the rested zoom gives way either way (#682).
    if (!must && (best.hits || best.chipHits || (minor && best.score >= SIZES.nameCrowd))) continue;
    const finish = (b) => {
      const justify = b.anchor.includes('left') ? 'left' : b.anchor.includes('right') ? 'right' : 'center';
      // The letters are one compact group beside the text, not a line stretched under it:
      // balanced rows of at most four, each disc spaced by the size the eye sees (its
      // casing rim included). The side is the one with the least ink under the group -
      // below the text on a tie, the side DESIGN.md reads first - so a station in the
      // middle of its lines (Union Station at every zoom) does not hang its letters on
      // them, and a name anchored below its mark does not put the row on the mark.
      // A side that would carry the group past half a phone's width from the station is
      // used only when no side fits: the group must stay beside the name on the phone,
      // not run off its edge (Union Station at z12).
      const extent = chipExtent(r), pitch = chipPitch(r);
      const shape = chipRows(row.length);
      const width = shape.length ? Math.max(...shape) * pitch - 2 : 0;
      const height = shape.length ? shape.length * pitch - 2 : 0;
      const text = b.textBox;
      const [cx, cy] = [(text[0] + text[2]) / 2, (text[1] + text[3]) / 2];
      const gap = 3;
      const sides = [
        { cost: 0, origin: [cx - width / 2, text[3] + gap] },
        { cost: 0.25, origin: [cx - width / 2, text[1] - gap - height] },
        { cost: 0.5, origin: [text[2] + gap, cy - height / 2] },
        { cost: 0.75, origin: [text[0] - gap - width, cy - height / 2] },
      ];
      const place = (origin) => shape.flatMap((n, i) => {
        const rowW = n * pitch - 2;
        const left = origin[0] + (width - rowW) / 2;
        return Array.from({ length: n }, (_, j) => [left + extent / 2 + j * pitch, origin[1] + extent / 2 + i * pitch]);
      });
      const chipBox = ([x, y]) => [x - extent / 2, y - extent / 2, x + extent / 2, y + extent / 2];
      const scored = row.length ? sides.map((s) => {
        const pts = place(s.origin);
        return { pts, reach: Math.max(...pts.map(([x]) => Math.abs(x - c[0]))), score: pts.reduce((sum, p) => { const box = chipBox(p); return sum + inked(box) + 4 * hardInk(box); }, s.cost) };
      }) : [];
      const fitting = scored.filter((s) => s.reach <= SIZES.nameScreen / 2);
      const pool = fitting.length ? fitting : scored;
      const at = pool.length ? pool.reduce((a, x) => (x.score < a.score ? x : a)).pts : [];
      const letters = row.map((l, i) => ({ route: l.route, color: l.color, ink: inkOn(l.color), at: at[i] }));
      // The name's room is its text and the chips where they really stand.
      const boxes = [text, ...at.map(chipBox)];
      const box = [Math.min(...boxes.map((x) => x[0])), Math.min(...boxes.map((x) => x[1])),
        Math.max(...boxes.map((x) => x[2])), Math.max(...boxes.map((x) => x[3]))];
      // The arrow turns to the end itself, clockwise from east in degrees, as MapLibre turns an icon.
      const arrow = b.arrow && { at: b.arrow, turn: Math.round((Math.atan2(mid[1] - b.arrow[1], mid[0] - b.arrow[0]) * 180) / Math.PI) };
      const result = { text: b.text, box, textBox: b.textBox, anchor: b.anchor, offset: b.offset, justify, letters, arrow, hits: b.hits, chipHits: b.chipHits,
        ...(pref && b.anchor !== pref ? { sideWhy: `the side chosen across zooms (${pref}) is not clear here; placed ${b.anchor}` } : {}) };
      return result;
    };
    const { hits, ...chosen } = finish(best);
    const entry = { mark: m, at: c, minor, ...chosen, alts: [], left: [], railAlt, railUnder: [], barIndex: bi,
      side: best.anchor, options: [...options.values()],
      ...(pref && best.anchor !== pref ? { sideWhy: `the side chosen across zooms (${pref}) is not clear here; placed ${best.anchor}` } : {}) };
    Object.defineProperties(entry, { retry: { value: (extra) => finish(choose(extra, entry)) }, key: { value: key }, kept: { value: Boolean(best.keep) }, pin: { value: pin } });
    set.push(entry);
  }
  // Suppress the combined name only for alternate placements that were actually made.
  for (const n of set.filter((x) => x.railAlt.length)) {
    const primary = set.find((x) => x.mark === n.mark && x.barIndex === 0 && !x.railAlt.length);
    if (primary) primary.railUnder.push(...n.railAlt);
    // While another bar's line is picked this bar keeps its letters, so no bar is left unlabelled;
    // the name itself is written once. Alone under a bar, the letters move up into the name's row.
    n.railOthers = set.filter((x) => x !== n && x.mark === n.mark).flatMap((x) => x.railAlt);
    // The bare row is this placement's letters moved up into the name's row, across the
    // text itself. Only keep that move where the row first stood below the text (a name
    // anchored below its mark, or a group set under it) and the move clears the text
    // (with its halo): otherwise the letters stay where the name was scored with them.
    // A chip never covers its own name's glyphs (#445: the G chip over "CO").
    n.bare = (() => {
      const text = n.textBox ?? n.box;
      if (n.anchor.startsWith('bottom') || !n.letters.length || n.letters[0].at[1] < text[3]) return n.letters;
      const moved = n.letters.map((l) => ({ ...l, at: [l.at[0], n.box[1] + r] }));
      const over = moved.some((l) => l.at[0] + r > text[0] - 2 && l.at[0] - r < text[2] + 2 && l.at[1] + r > text[1] - 2 && l.at[1] - r < text[3] + 2);
      return over ? n.letters : moved;
    })();
  }
  // A picked route reads whole on every sheet: a name set on a route's street has a second
  // place, off that route, which the page shows while that route is picked (style.js, name).
  // It keeps off rail and the other names as the first does, and is kept only where it clears
  // the route, or half of what the first place covered of it, without landing on another name.
  // A route it can't keep off (`left`) runs under the name, which the page knocks out of it.
  const reach = (st) => busWide(st.cls, sheet) / 2 + 1.5;
  const bounds = new Map(streets.map((st) => [st, [0, 1].flatMap((k) => [Math.min(...st.path.map((p) => p[k])), Math.max(...st.path.map((p) => p[k]))])]));
  const near = (box, pad) => (st) => { const [x0, x1, y0, y1] = bounds.get(st); return x1 > box[0] - pad && x0 < box[2] + pad && y1 > box[1] - pad && y0 < box[3] + pad; };
  const covers = (box, pts) => pts.filter(([p, w]) => p[0] > box[0] - w && p[0] < box[2] + w && p[1] > box[1] - w && p[1] < box[3] + w).length;
  for (const n of set) {
    // Bus and rail picks are exclusive; the conditional rail name is never shown for a bus pick.
    if (n.railAlt.length) continue;
    // Selected stops are real marks too. Their fixed-size circles need room even
    // below the drawing's reference zoom, just as the name's halo does.
    const stopHits = (box, pts) => {
      const low = box.map((v, i) => n.pin[i % 2] + (v - n.pin[i % 2]) / lowestScale);
      const swept = [Math.min(box[0], low[0]), Math.min(box[1], low[1]), Math.max(box[2], low[2]), Math.max(box[3], low[3])];
      return covers(swept, pts.map((p) => [p, stopRoom]));
    };
    const under = new Set([
      ...streets.filter(near(n.box, 12)).filter((st) => covers(n.box, resample(st.path, 1).map((p) => [p, reach(st)])) > 0)
        .flatMap((st) => String(st.routes).split(' ').filter(Boolean)),
      ...[...stopsByRoute].filter(([, pts]) => stopHits(n.box, pts)).map(([route]) => route),
    ]);
    for (const route of [...under].sort()) {
      const pts = streets.filter((st) => String(st.routes).split(' ').includes(route)).filter(near(n.box, 400)).flatMap((st) => resample(st.path, 1).map((p) => [p, reach(st)]));
      const stopPoints = stopsByRoute.get(route) ?? [];
      const before = covers(n.box, pts) + stopHits(n.box, stopPoints);
      // Nor on another name's second place for the same route.
      const moved = set.flatMap((o) => (o === n || o.railAlt.length ? [] : o.alts.filter((a) => a.routes.includes(route)).map((a) => a.box)));
      const clash = (box) => moved.filter((b) => touch(box, b)).length;
      const alt = n.retry((box) => 60 * covers(box, pts) + 1000 * (clash(box) + stopHits(box, stopPoints)));
      const after = covers(alt.box, pts) + stopHits(alt.box, stopPoints);
      if (alt.hits || alt.chipHits || clash(alt.box) || stopHits(alt.box, stopPoints) || after >= before / 2 || (alt.anchor === n.anchor && alt.text === n.text && alt.offset.every((v, i) => v === n.offset[i]))) { n.left.push(route); continue; }
      const same = n.alts.find((a) => a.anchor === alt.anchor && a.text === alt.text && a.offset.every((v, i) => v === alt.offset[i]));
      if (same) same.routes.push(route);
      else { const { hits, ...kept } = alt; n.alts.push({ routes: [route], ...kept }); }
    }
  }
  return set;
}

/**
 * Streets with every ring too small to read as a ring drawn as the point where its streets
 * meet: a turnaround at a station or the end of a route is a dot's width on the sheet, and
 * drawn true it is a knot of hooks. The streets that led into the ring now meet at its middle.
 */
function unringed(streets, most) {
  const edges = cornered(streets);
  const small = edges.filter((e) => e.len < most && e.a !== e.b);
  const at = new Map();
  for (const e of small) for (const k of [e.a, e.b]) at.set(k, [...(at.get(k) ?? []), e]);
  const group = new Map();
  const find = (k) => { while (group.has(k) && group.get(k) !== k) k = group.get(k); return k; };
  const meet = new Map();
  const corner = new Map();
  const twice = new Set();
  for (const e of edges) for (const k of new Set([e.a, e.b])) meet.set(k, [...(meet.get(k) ?? []), e]);
  for (const e of edges) for (const [k, q] of [[e.a, e.st.path[0]], [e.b, e.st.path.at(-1)]]) if (!corner.has(k)) corner.set(k, q);
  // Which way a street leaves a corner.
  const leaves = (o, k) => {
    const path = o.a === k ? o.st.path : [...o.st.path].reverse();
    const q = pointAlong(path, Math.min(4, o.len));
    const d = dist(path[0], q) || 1;
    return [(q[0] - path[0][0]) / d, (q[1] - path[0][1]) / d];
  };
  for (const e of small) {
    // The shortest way round from one end of this street to the other without using it.
    const far = new Map([[e.a, { d: 0, via: [], by: [] }]]);
    const open = [e.a];
    while (open.length) {
      const k = open.sort((x, y) => far.get(y).d - far.get(x).d).pop();
      for (const o of at.get(k) ?? []) {
        if (o === e) continue;
        const to = o.a === k ? o.b : o.a;
        const d = far.get(k).d + o.len;
        if (d + e.len < most && (!far.has(to) || d < far.get(to).d)) { far.set(to, { d, via: [...far.get(k).via, to], by: [...far.get(k).by, o] }); open.push(to); }
      }
    }
    if (!far.has(e.b)) continue;
    // A block between streets that carry on past it is not a turnaround, however small: a side
    // of the ring with a street straight on from it at both ends is part of a street going through.
    const ring = [e, ...far.get(e.b).by];
    const through = ring.filter((o) => o.a !== o.b && [o.a, o.b].every((k) => {
      const mine = leaves(o, k);
      return (meet.get(k) ?? []).some((x) => !ring.includes(x) && x.a !== x.b && ((v) => mine[0] * v[0] + mine[1] * v[1] < -0.8)(leaves(x, k)));
    }));
    // Two streets between the same two corners that never part are one street said twice, not
    // a ring: the busier is drawn and carries the other's routes.
    if (ring.length === 2 && ring[1].st.path.every((q) => nearest(ring[0].st.path, q).d < 2)) {
      const [keep, drop] = CLASS_ORDER.indexOf(ring[0].st.cls) >= CLASS_ORDER.indexOf(ring[1].st.cls) ? ring : [ring[1], ring[0]];
      if (!twice.has(keep) && !twice.has(drop)) {
        twice.add(drop);
        const all = [...new Set(`${keep.st.routes} ${drop.st.routes}`.split(' '))].sort();
        keep.st = { ...keep.st, routes: all.join(' '), n: Math.max(keep.st.n ?? 0, all.length) };
      }
      continue;
    }
    if (through.length >= 2) continue;
    const ks = [e.a, ...far.get(e.b).via];
    for (const k of ks) { if (!group.has(k)) group.set(k, k); group.set(find(k), find(ks[0])); }
  }
  if (!group.size && !twice.size) return streets;
  const members = new Map();
  for (const e of edges) for (const [k, p] of [[e.a, e.st.path[0]], [e.b, e.st.path.at(-1)]]) {
    if (group.has(k)) members.set(find(k), [...(members.get(find(k)) ?? []), p]);
  }
  const middle = new Map([...members].map(([k, ps]) => [k, [ps.reduce((x, q) => x + q[0], 0) / ps.length, ps.reduce((y, q) => y + q[1], 0) / ps.length]]));
  // A street that runs straight through what is gathered stays straight: the meeting point is
  // on the line between where it comes in and where it goes out, not off to the side of it.
  const into = new Map();
  for (const e of edges) {
    const [ga, gb] = [group.has(e.a) ? find(e.a) : null, group.has(e.b) ? find(e.b) : null];
    if (ga && ga === gb) continue;
    if (ga) into.set(ga, [...(into.get(ga) ?? []), { e, k: e.a }]);
    if (gb) into.set(gb, [...(into.get(gb) ?? []), { e, k: e.b }]);
  }
  for (const [g, list] of into) {
    let best = null;
    for (const x of list) for (const y of list) {
      if (x === y) continue;
      const [u, v] = [leaves(x.e, x.k), leaves(y.e, y.k)];
      const [p, q] = [corner.get(x.k), corner.get(y.k)];
      const off = Math.abs((q[0] - p[0]) * u[1] - (q[1] - p[1]) * u[0]);
      const busy = Math.min(CLASS_ORDER.indexOf(x.e.st.cls), CLASS_ORDER.indexOf(y.e.st.cls));
      if (u[0] * v[0] + u[1] * v[1] < -0.8 && off < 3 && (!best || busy > best.busy)) best = { p, q, busy };
    }
    if (best) middle.set(g, toSegment(middle.get(g), best.p, best.q).at);
  }
  const out = [];
  for (const e of edges) {
    const [ga, gb] = [group.has(e.a) ? find(e.a) : null, group.has(e.b) ? find(e.b) : null];
    if (twice.has(e) || (ga && ga === gb && e.len < most)) continue;
    const path = [...e.st.path];
    if (ga) path[0] = middle.get(ga);
    if (gb) path[path.length - 1] = middle.get(gb);
    out.push({ ...e.st, path });
  }
  return out;
}

/** Each street with the corners its two ends are at. */
function cornered(streets) {
  // Ends within a pixel and a half of each other are one corner.
  const seen = new Map();
  const key = (p) => {
    const [x, y] = [Math.round(p[0] / 2), Math.round(p[1] / 2)];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const q of seen.get(`${x + dx},${y + dy}`) ?? []) if (dist(q.p, p) <= 1.5) return q.id;
    }
    const id = `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
    seen.set(`${x},${y}`, [...(seen.get(`${x},${y}`) ?? []), { p, id }]);
    return id;
  };
  return streets.map((st) => ({ st, a: key(st.path[0]), b: key(st.path.at(-1)), len: length(st.path) }));
}

/**
 * Streets without slivers. Where two ways between the same two corners enclose a strip too
 * thin to see into (a route that leaves a street and comes back to it a block later, or the
 * cell between two streets that run side by side), the drawing is a notch or a hook on the
 * street. The strip has two tips, its corners farthest apart, and a way round each side
 * between them: the quieter way (or, of two alike, the longer) is not drawn, the other carries
 * its routes, and a street that met the way not drawn is led across to the one that is. A thin
 * loop that hangs from one corner is made one closed street, for `unlooped` to draw.
 */
export function unslivered(streets, most, slim, snap, fold = Infinity, guides = null, protectedSides = []) {
  const edges = cornered(streets);
  const at = new Map();
  const add = (e) => { for (const k of new Set([e.a, e.b])) at.set(k, [...(at.get(k) ?? []), e]); };
  edges.forEach(add);
  const where = new Map();
  for (const e of edges) for (const [k, p] of [[e.a, e.st.path[0]], [e.b, e.st.path.at(-1)]]) if (!where.has(k)) where.set(k, p);
  const gone = new Set();
  // Branches kept as their own street: no later, wider strip may take them away.
  const held = new Set();
  const rank = (o) => CLASS_ORDER.indexOf(o.st.cls);
  const live = (k) => (at.get(k) ?? []).filter((o) => !gone.has(o));
  // Split-corner IDs must stay unique for the whole call: `at` and `where` persist
  // across rings, so a per-ring counter would reuse split:0 at a second corner.
  let splitN = 0;
  const routesOf = (list) => [...new Set(list.flatMap((o) => String(o.st.routes).split(' ')))];
  for (const e of [...edges].sort((x, y) => x.len - y.len)) {
    if (gone.has(e) || e.a === e.b || e.len >= most) continue;
    // The shortest way round from one end of this street to the other without using it.
    const far = new Map([[e.a, { d: 0, by: [] }]]);
    const open = [e.a];
    while (open.length) {
      const k = open.sort((x, y) => far.get(y).d - far.get(x).d).pop();
      for (const o of at.get(k) ?? []) {
        if (o === e || gone.has(o) || o.a === o.b) continue;
        const to = o.a === k ? o.b : o.a;
        const d = far.get(k).d + o.len;
        if (d + e.len < most && (!far.has(to) || d < far.get(to).d)) { far.set(to, { d, by: [...far.get(k).by, { o, from: k }] }); open.push(to); }
      }
    }
    if (!far.has(e.b)) continue;
    const ring = [{ o: e, from: e.b }, ...far.get(e.b).by];
    const round = ring.reduce((n, r) => n + r.o.len, 0);
    const run = (r) => (r.o.a === r.from ? r.o.st.path : [...r.o.st.path].reverse());
    const pts = ring.flatMap(run);
    let area = 0;
    for (let i = 0; i < pts.length; i++) { const [p, q] = [pts[i], pts[(i + 1) % pts.length]]; area += p[0] * q[1] - q[0] * p[1]; }
    const joins = ring.map((r, i) => i).filter((i) => live(ring[i].from).length > 2);
    if (!joins.length) continue;
    // The strip's tips are its corners farthest apart (a loop hanging from one corner: that corner and its far side).
    let tips = null;
    for (const i of joins) for (const j of joins) {
      if (i >= j) continue;
      const d = dist(where.get(ring[i].from), where.get(ring[j].from));
      if (!tips || d > tips.d) tips = { i, j, d };
    }
    const reach = tips?.d ?? Math.max(...pts.map((p) => dist(p, where.get(ring[joins[0]].from))));
    // The shoelace sum is twice the area; a strip's area over its length is its width. A strip
    // is long and thin: a small square block is not one.
    const wide = Math.abs(area) / 2 / (reach || 1);
    if (wide >= slim || reach < 3 * wide) continue;
    const longest = (list) => [...list].sort((x, y) => y.len - x.len)[0];
    if (joins.length === 1) {
      const turn = [...ring.slice(joins[0]), ...ring.slice(0, joins[0])];
      const path = turn.flatMap((r, i) => (i ? run(r).slice(1) : run(r)));
      path[path.length - 1] = path[0];
      // A route that turns round goes all the way round: one on a short stretch of the ring alone
      // (a block of the street the loop hangs from) is not drawn round it.
      const all = routesOf(turn.map((r) => r.o)).filter((x) => turn.filter((r) => String(r.o.st.routes).split(' ').includes(x)).reduce((n, r) => n + r.o.len, 0) >= round / 2);
      const loop = { st: { ...longest(turn.map((r) => r.o)).st, routes: all.join(' '), n: all.length, path }, a: turn[0].from, b: turn[0].from, len: round };
      for (const r of ring) gone.add(r.o);
      edges.push(loop);
      add(loop);
      continue;
    }
    // The ring is a few sides, each from one corner where another street joins it to the next.
    const sides = joins.map((from, n) => (n + 1 < joins.length ? ring.slice(from, joins[n + 1]) : [...ring.slice(from), ...ring.slice(0, joins[0])]));
    const leaves = (o, k) => {
      const path = o.a === k ? o.st.path : [...o.st.path].reverse();
      const q = pointAlong(path, Math.min(4, o.len));
      const d = dist(path[0], q) || 1;
      return [(q[0] - path[0][0]) / d, (q[1] - path[0][1]) / d];
    };
    const inRing = new Set(ring.map((r) => r.o));
    // A side goes through when another street carries straight on from it at both ends.
    const onward = (o, k) => live(k).some((x) => x !== o && x.a !== x.b && ((u, v) => u[0] * v[0] + u[1] * v[1] < -0.8)(leaves(o, k), leaves(x, k)));
    const through = (side) => onward(side[0].o, side[0].from) && onward(side.at(-1).o, side.at(-1).o.a === side.at(-1).from ? side.at(-1).o.b : side.at(-1).o.a) ? 1 : 0;
    const busy = (side) => Math.max(...side.map((r) => rank(r.o)));
    const count = (side) => Math.max(...side.map((r) => String(r.o.st.routes).split(' ').length));
    const long = (side) => side.reduce((n, r) => n + r.o.len, 0);
    // The side not drawn: the quietest, then one that no street runs straight through, the one with fewest routes, the longest.
    const order = (x, y) => busy(x) - busy(y) || through(x) - through(y) || count(x) - count(y) || long(y) - long(x);
    const rails = sides.filter((side) => long(side) > slim);
    const rungs = sides.filter((side) => long(side) <= slim);
    let drop = [[...sides].sort(order)[0]];
    let keep = sides.filter((side) => side !== drop[0]);
    // A cell of a ladder, two streets side by side with a short rung at one end or both: one of
    // the two is drawn, the rungs go, and what met the other's ends is led the rung's length across.
    const ladder = rails.length === 2 && rungs.length && !rungs.some(through);
    if (ladder) {
      const gone1 = [...rails].sort(order)[0];
      keep = [rails.find((side) => side !== gone1)];
      drop = [gone1, ...rungs];
    }
    // Thin all along, not on average. Two ways round between two corners may part by more than
    // `slim` for no more than three times that (a short bulge is drawn through, DESIGN.md); the
    // rails of a ladder never (a strip pinched at one end, as where a ring was gathered to a
    // point, is a wedge, and its wide end is two streets with a rung across).
    const kept = keep.flat().map((r) => r.o.st.path);
    const bulge = ladder ? 0 : 3 * slim;
    const apart = (path) => { let n = 0; for (const p of resample(path, 1)) { n = kept.every((k) => nearest(k, p).d > slim) ? n + 1 : 0; if (n > bulge) return true; } return false; };
    if (drop.filter((side) => long(side) > slim).some((side) => side.some((r) => apart(r.o.st.path)))) continue;
    // Drawn as one only where the side not drawn lies within the street drawn: farther than that it
    // is another street, and a route drawn on it would be on a street it doesn't take.
    if (drop.some((side) => side.some((r) => resample(r.o.st.path, 1).some((p) => kept.every((k) => nearest(k, p).d > fold))))) continue;
    // A small junction can make a route's own branch look like one side of a strip.
    // If its connector also carries a route on one retained leg, but both retained
    // legs leave its source guide by more than 2.5 pixels, keep the branch. Without
    // a source guide, leave the ordinary strip rule alone.
    if (guides && !ladder && keep.length === 3 && drop.length === 1 && drop[0].length === 1 && keep.every((side) => side.length === 1)) {
      const moved = routesOf(drop[0].map((r) => r.o));
      if (moved.length === 1) {
        const route = moved[0], paths = guides.get(route);
        const shared = keep.filter((side) => routesOf(side.map((r) => r.o)).includes(route));
        const other = keep.filter((side) => !routesOf(side.map((r) => r.o)).includes(route));
        if (paths?.length && shared.length === 1 && other.length === 2 && other.every((side) => routesOf(side.map((r) => r.o)).length === 1)
          && new Set(other.flatMap((side) => routesOf(side.map((r) => r.o)))).size === 2
          && other.some((side) => routesOf(side.map((r) => r.o)).some((r) => routesOf(shared[0].map((x) => x.o)).includes(r)))
          && other.every((side) => side.some((r) => resample(r.o.st.path, 1).filter((p) => paths.every((path) => nearest(path, p).d > 2.5)).length >= 2))) continue;
      }
    }
    // Keep a source-backed branch when two readable streets go another way and
    // exactly one end shares onward service with one of them. The test is on
    // complete sides, so cutting a side into more edges does not change it.
    if (guides && !ladder && keep.length === 2 && drop.length === 1 && keep.every((side) => long(side) > slim)) {
      const moved = routesOf(drop[0].map((r) => r.o)), other = keep.map((side) => routesOf(side.map((r) => r.o)));
      if (moved.length === 1 && other.every((rs) => rs.length === 1) && new Set([moved[0], ...other.flat()]).size === 3) {
        const route = moved[0], paths = guides.get(route), last = drop[0].at(-1);
        const ends = [drop[0][0].from, last.o.a === last.from ? last.o.b : last.o.a];
        const shared = ends.filter((k) => live(k).filter((x) => !inRing.has(x)).some((x) => { const rs = routesOf([x]); return rs.includes(route) && other.flat().some((r) => rs.includes(r)); }));
        if (shared.length === 1 && paths?.length && keep.every((side) => side.some((r) => resample(r.o.st.path, 1).filter((p) => paths.every((path) => nearest(path, p).d > 2.5)).length >= 2))) continue;
      }
    }
    if (drop.flat().some((r) => held.has(r.o))) continue;
    // The same branch where a leg of the junction is too short to read as a
    // street of its own (up to a pixel over the slim width): the branch follows
    // its source and each leg leaves it, and at most one end shares onward
    // service with a leg. The branch is then held against the wider strips round
    // the junction, which would otherwise take it onto another street again.
    // Allowing no shared end and the extra pixel (route 11 at Monaco/Leetsdale)
    // moves a few neighbouring source samples just past two pixels, up to 2.16;
    // accepted 2026-12-04 (docs/decisions/).
    if (guides && !ladder && keep.length === 2 && drop.length === 1 && keep.some((side) => long(side) <= slim + 1)) {
      const moved = routesOf(drop[0].map((r) => r.o)), other = keep.map((side) => routesOf(side.map((r) => r.o)));
      if (moved.length === 1 && other.every((rs) => rs.length === 1) && new Set([moved[0], ...other.flat()]).size === 3) {
        const route = moved[0], paths = guides.get(route), last = drop[0].at(-1);
        const ends = [drop[0][0].from, last.o.a === last.from ? last.o.b : last.o.a];
        const onward = (k) => live(k).filter((x) => !inRing.has(x));
        const shared = ends.filter((k) => onward(k).some((x) => { const rs = routesOf([x]); return rs.includes(route) && other.flat().some((r) => rs.includes(r)); }));
        const away = (side) => Math.max(...side.flatMap((r) => resample(r.o.st.path, 1)).map((p) => Math.min(...paths.map((path) => nearest(path, p).d))));
        if (shared.length <= 1 && paths?.length && away(drop[0]) <= 2 && keep.every((side) => away(side) > 2.5)) {
          for (const r of drop[0]) held.add(r.o);
          // The legs and their streets onward from the junction may be eased toward their source.
          const legs = keep.flat().map((r) => r.o);
          const beyond = legs.flatMap((o) => [o.a, o.b]).flatMap(onward);
          for (const o of new Set([...legs, ...beyond])) {
            const rs = routesOf([o]);
            if (rs.length === 1 && other.flat().includes(rs[0])) protectedSides.push({ route: rs[0], path: o.st.path.map((p) => [...p]) });
          }
          continue;
        }
      }
    }
    // A third route can take its own branch across a chain of shared streets.
    // Do not transfer it onto the chain when the retained sides leave its guide.
    // Repeated membership sets are collapsed, so cutting a side does not matter.
    if (guides && !ladder && keep.length >= 3 && drop.length === 1) {
      const moved = routesOf(drop[0].map((r) => r.o));
      const sideMembers = keep.map((side) => routesOf(side.map((r) => r.o)));
      const members = [...new Map(sideMembers.map((rs) => [JSON.stringify([...rs].sort()), rs])).values()];
      const sizes = members.map((rs) => rs.length).sort((a, b) => a - b).join(',');
      const overlap = members.flatMap((rs, i) => members.slice(i + 1).map((other) => rs.filter((r) => other.includes(r)).length)).sort((a, b) => a - b).join(',');
      if (moved.length === 1 && members.length === 3 && sizes === '1,2,2' && overlap === '0,1,1' && members.every((rs) => !rs.includes(moved[0]))) {
        const paths = guides.get(moved[0]);
        const farSides = paths?.length ? keep.filter((side) => side.some((r) => resample(r.o.st.path, 1).filter((p) => paths.every((path) => nearest(path, p).d > 2.5)).length >= 2)) : [];
        if (paths?.length && farSides.length >= 2) {
          for (const side of keep) {
            const rs = routesOf(side.map((r) => r.o));
            if (rs.length === 1) for (const r of side) protectedSides.push({ route: rs[0], path: r.o.st.path.map((p) => [...p]) });
          }
          continue;
        }
      }
    }
    // A side that carries one route along that route's own source guide is not
    // drawn away onto streets that leave the guide: the route would be on a
    // street it does not take. The route goes round every retained side, so keep
    // the branch when any of them departs the guide, and hold it against wider
    // strips round the junction.
    if (guides && !ladder && drop.length === 1 && keep.length >= 2) {
      const moved = routesOf(drop[0].map((r) => r.o));
      const paths = moved.length === 1 ? guides.get(moved[0]) : null;
      if (paths?.length) {
        const away = (side) => Math.max(...side.flatMap((r) => resample(r.o.st.path, 1)).map((p) => Math.min(...paths.map((path) => nearest(path, p).d))));
        if (away(drop[0]) <= 2 && keep.some((side) => away(side) > 2.5)) {
          for (const r of drop[0]) held.add(r.o);
          continue;
        }
      }
    }
    if (ladder) {
      const gone1 = drop[0];
      const n = sides.length;
      const [d, k] = [sides.indexOf(gone1), sides.indexOf(keep[0])];
      const corner = (i) => sides[((i % n) + n) % n][0].from;
      const moves = [];
      for (let i = d + 1; ((i % n) + n) % n !== k; i++) moves.push([corner(i), corner(k)]);
      for (let i = k + 2; ((((i - 1) % n) + n) % n) !== d; i++) moves.push([corner(i), corner(k + 1)]);
      for (const [k0, to] of moves) {
        if (k0 === to) continue;
        const point = where.get(to);
        for (const o of live(k0).filter((x) => !inRing.has(x))) {
          let path = o.st.path;
          // Move only an edge whose path really ends at this corner: a split's
          // retained fragment stays registered at its old far corner although
          // its path ends at the cut, and leading that end on would stretch it
          // across the rest of its street (#451 review).
          const here = where.get(k0);
          if (o.a === k0 && (!here || dist(path[0], here) <= 1.5)) { path = ledTo(path, 0, point); o.a = to; }
          if (o.b === k0 && (!here || dist(path.at(-1), here) <= 1.5)) { path = ledTo(path, 1, point); o.b = to; }
          o.st = { ...o.st, path };
          o.len = length(path);
          at.set(to, [...(at.get(to) ?? []), o]);
        }
      }
    }
    const top = ladder ? busy(drop[0]) : -1;
    // A street not drawn hands its routes to the ones drawn beside it, and only those: a short
    // rung across the strip runs beside none, so its routes go on from its corners as they did,
    // not round the strip (the 24 was drawn along Colfax to Civic Center on sheet 1, #117).
    const beside = (o, side) => {
      const pts = resample(o.st.path, 1);
      const paths = side.map((r) => r.o.st.path);
      return pts.filter((p) => paths.some((path) => nearest(path, p).d <= slim + snap)).length >= pts.length / 2;
    };
    for (const r of keep.flat()) {
      const dropped = drop.filter((side) => beside(r.o, side)).flat().map((x) => x.o);
      if (!dropped.length) continue;
      const own = String(r.o.st.routes).split(' ');
      const cls = CLASS_ORDER[Math.max(rank(r.o), top)];
      // Each dropped route is carried only over the stretch its own side ran beside this
      // street (#451: a route meeting a long trunk at its end was drawn along the whole
      // trunk; and a carried set pooled over every dropped side spreads a route that ran
      // beside one side onto another side's stretch). Covered points give that stretch;
      // split the kept street there so pieces outside it keep their own routes alone.
      const reachPx = slim + snap;
      const total = r.o.len;
      // A dropped side of this strip lies within `fold` of the kept streets (the strip gate
      // above), so its covered stretch on this street is measured at that reach, not the
      // slim strip's: a bowed side nine pixels off a street it shares is beside it all the
      // way (#451 strip test; the fold step's own wording). A route whose side only meets
      // this street at its end still covers only that end.
      const coverReach = Number.isFinite(fold) ? fold : reachPx;
      const cover = new Map();
      const ptsByRoute = new Map();
      for (const o of dropped) for (const route of String(o.st.routes).split(' ')) {
        // Without a source guide for this route the ordinary pooled carry stands
        // (the guide branches above likewise fire only with guidance). With one, the
        // covered stretch is measured from the route's own source points: where the
        // route itself runs beside this street, not merely where the dropped side
        // of it happens to project.
        if (guides && !guides.has(route)) continue;
        const pts = ptsByRoute.get(route) ?? [];
        const source = guides?.get(route) ?? [o.st.path];
        for (const path of source) for (const pt of resample(path, 1)) { const hit = nearest(r.o.st.path, pt); if (hit.d <= coverReach) pts.push(hit.along); }
        ptsByRoute.set(route, pts);
      }
      for (const [route, pts] of ptsByRoute) {
        pts.sort((a, b) => a - b);
        const runs = [];
        for (const a of pts) {
          // The covered stretch is where this route's own points project onto the street,
          // merged across a gap of up to the fold reach (a bow's apex may fall outside
          // the reach while both its feet are within it). No widening past the points:
          // a route that only meets a long street at its end covers only that end (#451).
          if (!runs.length || a - runs.at(-1)[1] > coverReach) runs.push([a, a]); else runs.at(-1)[1] = Math.max(runs.at(-1)[1], a);
        }
        cover.set(route, runs);
      }
      // Split only where a carried route's covered stretch is a proper part of this street
      // (for separate dropped sides, cover over each side's own points *without* the
      // widening, so holes between separate touches stay uncarried); a route beside the
      // street all the way, or a bow whose every point lies within the fold reach, keeps
      // the ordinary pooled carry over the whole piece (#451). Pieces outside every
      // covered run keep this street's own routes alone.
      const meetsEndOnly = (runs) => {
        if (!runs.length) return false;
        const gaps = [runs[0][0], total - runs.at(-1)[1], ...runs.slice(1).map((r, i) => r[0] - runs[i][1])];
        return gaps.some((g) => g > coverReach);
      };

      const pooled = [...new Set([...own, ...routesOf(dropped).filter((x) => !own.includes(x))])];
      const partial = [...cover.entries()].filter(([, runs]) => meetsEndOnly(runs));
      if (!partial.length) {
        r.o.st = { ...r.o.st, routes: pooled.join(' '), n: Math.max(r.o.st.n ?? 0, pooled.length), cls };
        continue;
      }
      const allRuns = [...cover.values()].flat();
      // Unguided dropped routes keep the pooled carry on every piece: splitting a
      // guided route must not erase a route that had no guide to measure (#451 review).
      const unguided = guides ? routesOf(dropped).filter((x) => !guides.has(x)) : [];
      const carried = (mid) => [...unguided, ...[...cover.entries()].filter(([, runs]) => runs.some(([lo, hi]) => mid >= lo - 1e-6 && mid <= hi + 1e-6)).map(([route]) => route)];
      const cuts = [...new Set([0, ...allRuns.flat(), total].filter((x) => x >= 0 && x <= total))].sort((a, b) => a - b);
      const pieces = [];
      for (let i = 0; i + 1 < cuts.length; i++) {
        if (cuts[i + 1] - cuts[i] < 0.5) continue;
        const here = carried((cuts[i] + cuts[i + 1]) / 2);
        pieces.push({ from: cuts[i], to: cuts[i + 1], routes: [...new Set([...own, ...here])], has: here.length > 0 });
      }
      if (!pieces.length || pieces.every((p) => p.routes.length === own.length)) continue;
      if (pieces.length === 1) {
        r.o.st = { ...r.o.st, routes: pieces[0].routes.join(' '), n: Math.max(r.o.st.n ?? 0, pieces[0].routes.length), cls: pieces[0].has ? cls : r.o.st.cls };
        continue;
      }
      const ends = [r.o.a];
      for (let i = 1; i < pieces.length; i++) { const k = `split:${splitN++}`; ends.push(k); where.set(k, pointAlong(r.o.st.path, pieces[i].from)); }
      ends.push(r.o.b);
      const wholePath = r.o.st.path;
      const orig = r.o.st;
      pieces.forEach((piece, i) => {
        const st = { ...orig, routes: [...new Set(piece.routes)].join(' '), n: Math.max(orig.n ?? 0, piece.routes.length), cls: piece.has ? cls : orig.cls, path: partOf(wholePath, piece.from, piece.to) };
        const edge = i === 0 ? r.o : { st, a: ends[i], b: ends[i + 1], len: length(st.path) };
        held.add(edge);
        if (i === 0) {
          // Register the retained edge at the first cut as well, so junctions there
          // see it. Its own far end stays the street's old end: repointing it at
          // the cut changes how later rings traverse this street and lets a strip
          // at the far junction take a street arm away entirely (measured: route
          // 206's Boulder arm, #451 review). Later fragments register once, via
          // add() above, with no duplicate entry at their start corner.
          at.set(ends[1], [...(at.get(ends[1]) ?? []), r.o]);
          r.o.st = st; r.o.len = length(st.path);
        } else { edges.push(edge); add(edge); }
      });
    }
    for (const r of drop.flat()) gone.add(r.o);
  }
  return edges.filter((e) => !gone.has(e) && e.len > 0.5).map((e) => e.st);
}

/** A path with one end moved to `to`, the move taken up smoothly over the last stretch of it. */
function ledTo(path, end, to) {
  const pts = end ? [...path] : [...path].reverse();
  const shift = [to[0] - pts.at(-1)[0], to[1] - pts.at(-1)[1]];
  const far = Math.hypot(shift[0], shift[1]);
  if (far < 1e-6) return path;
  const total = length(pts);
  const over = Math.min(total, Math.max(4 * far, 12));
  const tail = resample(partOf(pts, total - over, total), 2);
  const moved = tail.map((p, i) => {
    const t = i / (tail.length - 1);
    const w = t * t * (3 - 2 * t);
    return [p[0] + shift[0] * w, p[1] + shift[1] * w];
  });
  const out = simplify([...partOf(pts, 0, total - over).slice(0, -1), ...moved], 0.3);
  out[0] = pts[0];
  out[out.length - 1] = to;
  return end ? out : out.reverse();
}

/**
 * Streets without jogs. Where one street comes into a cross street at two corners a few pixels
 * apart (the halves of a street that meet a cross street a little off each other), the drawing
 * is a step in the street and a break in its weight where the cross street's link shows between
 * them. The two corners are one: they meet half way, and the link between them is not drawn.
 * Only where the two halves carry on straight across from each other, share a route, and are at
 * least as busy as the link. The last stretch of each half into its old corner goes, so both run
 * straight into the shared one.
 */
export function unjogged(streets, most) {
  const edges = cornered(streets);
  const at = new Map();
  for (const e of edges) for (const k of new Set([e.a, e.b])) at.set(k, [...(at.get(k) ?? []), e]);
  const where = new Map();
  for (const e of edges) for (const [k, p] of [[e.a, e.st.path[0]], [e.b, e.st.path.at(-1)]]) if (!where.has(k)) where.set(k, p);
  const leaves = (o, k) => {
    const path = o.a === k ? o.st.path : [...o.st.path].reverse();
    const q = pointAlong(path, Math.min(12, o.len));
    const d = dist(path[0], q) || 1;
    return [(q[0] - path[0][0]) / d, (q[1] - path[0][1]) / d];
  };
  const rank = (o) => CLASS_ORDER.indexOf(o.st.cls);
  const routes = (o) => new Set(String(o.st.routes).split(' '));
  const gone = new Set();
  const moved = new Set();
  for (const e of [...edges].sort((x, y) => x.len - y.len)) {
    if (e.a === e.b || e.len > most || moved.has(e.a) || moved.has(e.b)) continue;
    const [pa, pb] = [where.get(e.a), where.get(e.b)];
    const d = dist(pa, pb);
    if (d < 0.5) continue;
    const link = [(pb[0] - pa[0]) / d, (pb[1] - pa[1]) / d];
    const others = (k) => at.get(k).filter((o) => o !== e && o.a !== o.b && !gone.has(o));
    const halves = others(e.a).some((x) => others(e.b).some((y) => {
      const [u, v] = [leaves(x, e.a), leaves(y, e.b)];
      // Each half ends at its corner: nothing there carries it on past (as two streets of a
      // ladder do, tied by a rung).
      const ends = (k, w, half) => !others(k).some((o) => o !== half && o.a !== o.b && (() => { const t = leaves(o, k); return t[0] * w[0] + t[1] * w[1] < -0.9; })());
      return u[0] * v[0] + u[1] * v[1] < -0.9 && Math.abs(u[0] * link[0] + u[1] * link[1]) < 0.5
        && ends(e.a, u, x) && ends(e.b, v, y)
        && Math.min(rank(x), rank(y)) >= rank(e) && [...routes(x)].some((r) => routes(y).has(r));
    }));
    if (!halves) continue;
    const mid = lerp(pa, pb, 0.5);
    gone.add(e);
    for (const k of [e.a, e.b]) {
      moved.add(k);
      for (const o of others(k)) {
        // The last stretch into the old corner is the hook that made the jog: it is cut off and
        // the street runs straight from there to the shared corner.
        const straight = (pts) => {
          const total = length(pts);
          return [...partOf(pts, 0, total - Math.min(2 * most, total / 2)), mid];
        };
        let path = o.st.path;
        if (o.a === k) path = straight([...path].reverse()).reverse();
        if (o.b === k) path = straight(path);
        o.st = { ...o.st, path };
      }
    }
  }
  return edges.filter((e) => !gone.has(e) && length(e.st.path) > 0.5).map((e) => e.st);
}

/**
 * Loops drawn in one sweep. Where two streets run between the same two corners and one bows out
 * well past the other (a turnaround: out one way, back the other), the route data along the bow
 * wanders, bulging and pinching. The bow is drawn as one smooth curve that leaves each corner the
 * way the street does and reaches out as far as it did, if that stays within `along` pixels of the
 * street all the way.
 */
export function arced(streets, away = () => Infinity, clear = 0, along = Infinity) {
  const edges = cornered(streets);
  const out = streets.map((st) => st);
  const pairs = new Map();
  edges.forEach((e, i) => {
    if (e.a === e.b) return;
    const k = [e.a, e.b].sort().join('|');
    pairs.set(k, [...(pairs.get(k) ?? []), i]);
  });
  for (const list of pairs.values()) {
    if (list.length !== 2) continue;
    const [i, j] = edges[list[0]].len >= edges[list[1]].len ? list : [list[1], list[0]];
    const path = edges[i].st.path;
    const [A, B] = [path[0], path.at(-1)];
    const chord = dist(A, B);
    if (chord < 1 || edges[i].len < 1.25 * Math.max(chord, edges[j].len)) continue;
    const dir = (pts) => {
      const q = pointAlong(pts, Math.min(12, length(pts) / 4));
      const d = dist(pts[0], q) || 1;
      return [(q[0] - pts[0][0]) / d, (q[1] - pts[0][1]) / d];
    };
    const [uA, uB] = [dir(path), dir([...path].reverse())];
    const nrm = [-(B[1] - A[1]) / chord, (B[0] - A[0]) / chord];
    const off = (p) => (p[0] - A[0]) * nrm[0] + (p[1] - A[1]) * nrm[1];
    const far = path.reduce((m, p) => (Math.abs(off(p)) > Math.abs(m) ? off(p) : m), 0);
    const pull = 0.375 * ((uA[0] + uB[0]) * nrm[0] + (uA[1] + uB[1]) * nrm[1]);
    if (Math.abs(pull) < 0.05 || Math.sign(pull) !== Math.sign(far)) continue;
    const sweep = (h) => {
      const [c1, c2] = [[A[0] + uA[0] * h, A[1] + uA[1] * h], [B[0] + uB[0] * h, B[1] + uB[1] * h]];
      return Array.from({ length: 33 }, (_, n) => {
        const t = n / 32;
        const w = 1 - t;
        return [0, 1].map((k) => w * w * w * A[k] + 3 * w * w * t * c1[k] + 3 * w * t * t * c2[k] + t * t * t * B[k]);
      });
    };
    // The bow is the drawing's own, so it gives way to rail: where it would run against a
    // line or a station's bar it is drawn tighter, down to half its reach, until it stands clear.
    const reach = Math.min(1.5 * chord, far / pull);
    let h = reach;
    let curve = sweep(h);
    for (const least = h / 2; h > least && curve.some((p) => away(p) < clear); curve = sweep(h)) h *= 0.94;
    // A sweep only smooths the street: it stays within `along` pixels of it all the way, both ways, or the
    // street keeps its own path (a loop around blocks is not a bow, and a curve across it would
    // draw the route where it never runs and leave out where it does).
    const within = (x, y, most) => resample(x, 2).every((p) => nearest(y, p).d <= most);
    if (within(curve, path, along) && within(path, curve, along)) {
      out[i] = { ...edges[i].st, path: curve };
      continue;
    }
    // Unless the street's own path runs against rail, where rail drawn wider than its track covers
    // it (a turnaround beside a station). Then the bow is drawn beside the rail on purpose: the
    // widest sweep that stands clear, or failing that the one that stands clearest, so long as
    // it stays within `clear` of the street and stands clear of rail by more than the street did.
    const nearRail = (pts) => Math.min(...resample(pts, 2).map(away));
    const own = nearRail(path);
    if (own >= clear) continue;
    let best = null;
    for (let k = reach; k > 1; k *= 0.94) {
      const c = sweep(k);
      const m = nearRail(c);
      if (!best || m > best.m) best = { c, m };
      if (m >= clear) break;
    }
    if (!best || best.m <= own + 1 || !within(best.c, path, Math.min(clear, along)) || !within(path, best.c, Math.min(clear, along))) continue;
    out[i] = { ...edges[i].st, path: best.c };
  }
  return out;
}

/**
 * Streets turned as a pen turns them. Where the two pieces at a corner that carry on most nearly
 * straight still bend (an L, a loop's corner), the bend is rounded: both are cut back by up to
 * `radius` pixels and joined by a curve, and a third street meeting them there ends on its
 * middle. A corner where a street carries straight on, or where four or more meet, is left.
 * Each street's own bends are smoothed over half that, so a curve has no facets. With
 * `bendMax`, no point is moved farther than that many pixels from where it was, by the
 * corner rounding or by the smoothing of its own bends (#516): a pixel-sized turn radius
 * is most of a block on the wide sheets, where the curve cut across the corner and read
 * as going diagonally off its street.
 */
export function filleted(streets, radius, bendMax = Infinity) {
  const clamp = (p, o) => {
    const dx = p[0] - o[0], dy = p[1] - o[1];
    const d = Math.hypot(dx, dy);
    return d > bendMax && d > 0 ? [o[0] + (dx / d) * bendMax, o[1] + (dy / d) * bendMax] : p;
  };
  const edges = cornered(streets).map((e) => ({ ...e, path: e.st.path.map((p) => [...p]) }));
  const at = new Map();
  edges.forEach((e, i) => { if (e.a !== e.b) for (const k of [e.a, e.b]) at.set(k, [...(at.get(k) ?? []), i]); });
  // A path from corner k outward, and the same path put back the way the edge runs.
  const outward = (e, k) => (e.a === k ? e.path : [...e.path].reverse());
  const put = (e, k, path) => { e.path = e.a === k ? path : [...path].reverse(); };
  for (const [k, list] of at) {
    if (list.length < 2 || list.length > 3) continue;
    const r = (e) => Math.min(radius, 0.4 * length(e.path));
    const leaves = (e) => {
      const path = outward(e, k);
      const q = pointAlong(path, Math.max(1, r(e)));
      const d = dist(path[0], q) || 1;
      return [(q[0] - path[0][0]) / d, (q[1] - path[0][1]) / d];
    };
    let best = null;
    for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) {
      const [u, v] = [leaves(edges[list[x]]), leaves(edges[list[y]])];
      const d = u[0] * v[0] + u[1] * v[1];
      if (!best || d < best.d) best = { x: edges[list[x]], y: edges[list[y]], d };
    }
    // Straight on, or folded back on itself: nothing to round.
    if (best.d < -0.97 || best.d > 0.7) continue;
    const [px, py] = [outward(best.x, k), outward(best.y, k)];
    const c = px[0];
    const reach = Math.min(r(best.x), r(best.y));
    if (reach < 1) continue;
    const [p, q] = [pointAlong(px, reach), pointAlong(py, reach)];
    const bez = (t) => [0, 1].map((j) => (1 - t) * (1 - t) * p[j] + 2 * (1 - t) * t * c[j] + t * t * q[j]);
    const steps = 8;
    const half = (from, to) => Array.from({ length: steps + 1 }, (_, i) => clamp(bez(from + ((to - from) * i) / steps), c));
    const mid = bez(0.5);
    put(best.x, k, [...half(0.5, 0), ...partOf(px, reach, length(px)).slice(1)]);
    put(best.y, k, [...half(0.5, 1), ...partOf(py, reach, length(py)).slice(1)]);
    for (const i of list) {
      const e = edges[i];
      if (e === best.x || e === best.y) continue;
      const path = outward(e, k);
      put(e, k, [mid, ...path.slice(1)]);
    }
  }
  // Each street's own bends are smoothed the same way, so a curve has no facets; ends stay put.
  // The smoothing moves a point at most `bendMax` pixels from where it was (#516).
  return edges.map((e) => {
    if (e.path.length <= 2) return { ...e.st, path: e.path };
    const smoothed = rounded(e.path, radius / 2, bendMax);
    return { ...e.st, path: simplify(smoothed, 0.2) };
  });
}

/**
 * Streets drawn straight. A street that carries straight on through its corners can still
 * drift a pixel or three between them (the middle of a divided road found block by block, a
 * corner placed where two halves met): a gentle bend either side of a cross street, where the
 * street on the ground runs straight. Along a street that carries straight on, a stretch whose
 * every point lies within `tol` of the line between its two ends is drawn on that line, its
 * corners with it; the streets that meet it there move their ends the same few pixels. A real
 * bend sits farther off the line than that and stays. The longest streets go first, and a
 * corner once placed stays put.
 */
export function straightened(streets, tol) {
  const edges = cornered(streets).map((e) => ({ ...e, path: e.st.path.map((p) => [...p]) }));
  const at = new Map();
  edges.forEach((e, i) => { if (e.a !== e.b) for (const k of [e.a, e.b]) at.set(k, [...(at.get(k) ?? []), i]); });
  const pos = new Map();
  for (const e of edges) for (const [k, p] of [[e.a, e.path[0]], [e.b, e.path.at(-1)]]) if (!pos.has(k)) pos.set(k, [...p]);
  const leaves = (e, k) => {
    const path = e.a === k ? e.path : [...e.path].reverse();
    const q = pointAlong(path, Math.min(12, e.len));
    const d = dist(path[0], q) || 1;
    return [(q[0] - path[0][0]) / d, (q[1] - path[0][1]) / d];
  };
  // At each corner the pieces pair off with the one most nearly straight ahead.
  const on = new Map();
  for (const [k, list] of at) {
    const pairs = [];
    for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) {
      const [u, v] = [leaves(edges[list[x]], k), leaves(edges[list[y]], k)];
      const straight = -(u[0] * v[0] + u[1] * v[1]);
      if (straight > 0.97) pairs.push({ x: list[x], y: list[y], straight });
    }
    const used = new Set();
    for (const { x, y } of pairs.sort((m, n) => n.straight - m.straight)) {
      if (used.has(x) || used.has(y)) continue;
      used.add(x).add(y);
      on.set(`${x}@${k}`, y);
      on.set(`${y}@${k}`, x);
    }
  }
  // Streets: runs of pieces that carry straight on, each piece with the corner it is entered by.
  const seen = new Set();
  const chains = [];
  edges.forEach((e, i) => {
    if (seen.has(i) || e.a === e.b) return;
    seen.add(i);
    const walk = (from, k) => {
      const out = [];
      for (let j = on.get(`${from}@${k}`); j !== undefined && !seen.has(j); j = on.get(`${j}@${k}`)) {
        seen.add(j);
        out.push({ i: j, from: k });
        k = edges[j].a === k ? edges[j].b : edges[j].a;
      }
      return out;
    };
    const back = walk(i, e.a).reverse().map(({ i: j, from }) => ({ i: j, from: edges[j].a === from ? edges[j].b : edges[j].a }));
    chains.push([...back, { i, from: e.a }, ...walk(i, e.b)]);
  });
  const pinned = new Set();
  const total = (c) => c.reduce((s, x) => s + edges[x.i].len, 0);
  for (const chain of chains.sort((m, n) => total(n) - total(m))) {
    // The street as one line: its corners, and the points of each piece between them.
    const corners = [chain[0].from];
    const pieces = [];
    for (const { i, from } of chain) {
      const e = edges[i];
      const fwd = e.a === from;
      pieces.push({ e, fwd, inner: (fwd ? e.path : [...e.path].reverse()).slice(1, -1) });
      corners.push(fwd ? e.b : e.a);
    }
    if (corners[0] === corners.at(-1)) continue;
    const near = (from, to) => {
      const [a, b] = [pos.get(corners[from]), pos.get(corners[to])];
      const len = dist(a, b);
      if (len < 1e-6) return false;
      const off = (p) => Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / len;
      for (let c = from; c < to; c++) {
        if (c > from && off(pos.get(corners[c])) > tol) return false;
        if (pieces[c].inner.some((p) => off(p) > tol)) return false;
      }
      return true;
    };
    const onto = (p, a, b) => {
      const d = [b[0] - a[0], b[1] - a[1]];
      const t = ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] * d[0] + d[1] * d[1]);
      return [a[0] + d[0] * t, a[1] + d[1] * t];
    };
    for (let from = 0; from < pieces.length;) {
      let to = from + 1;
      while (to < pieces.length && !pinned.has(corners[to]) && near(from, to + 1)) to++;
      if (near(from, to)) {
        const [a, b] = [pos.get(corners[from]), pos.get(corners[to])];
        for (let c = from; c < to; c++) {
          pieces[c].inner = pieces[c].inner.map((p) => onto(p, a, b));
          if (c > from) pos.set(corners[c], onto(pos.get(corners[c]), a, b));
        }
      }
      from = to;
    }
    for (const k of corners) pinned.add(k);
    for (const { e, fwd, inner } of pieces) e.path = [e.path[0], ...(fwd ? inner : [...inner].reverse()), e.path.at(-1)];
  }
  return edges.map((e) => {
    const path = [...e.path];
    path[0] = pos.get(e.a);
    path[path.length - 1] = pos.get(e.b);
    return { ...e.st, path };
  });
}

/**
 * Streets that end at a station. A route that turns round at a rail station has its loop drawn
 * as one street out to its far end, and the bays it serves are a short walk from the station's
 * mark: the street stops in the open. A loose end (nothing meets it) within `reach` of a
 * station's mark, with the mark ahead of it rather than behind, is led straight on to the mark.
 * Where the street reaches the mark past its end — its nearest point on the bar is the bar's
 * own tip, as a road beside the tracks does — the end is led inside the bar, half a pitch
 * (`pitch`, the rail pitch on this sheet) in, to the outer line the bar crosses: stopping at
 * the tip left the line short of the capsule from the closing zooms of a drawing's band on,
 * as the geometry overzooms past where the capsule icon is drawn (#586, the 483 at Lincoln).
 */
export function toStations(streets, marks, reach, walls = [], pitch = 0) {
  if (!marks.length) return streets;
  const edges = cornered(streets);
  const count = new Map();
  for (const e of edges) for (const k of [e.a, e.b]) count.set(k, (count.get(k) ?? 0) + 1);
  const bars = marks.flatMap((m) => [m.ends, ...(m.more ?? [])]);
  return edges.map((e) => {
    let path = e.st.path;
    if (e.a === e.b) return e.st;
    for (const [end, k] of [[0, e.a], [1, e.b]]) {
      if (count.get(k) > 1) continue;
      const v = end ? path : [...path].reverse();
      const tip = v.at(-1);
      if (streets.some((o) => o !== e.st && nearest(o.path, tip).d < 1.5)) continue;
      // An end at a bus station's hall is where its buses go: it is not led on to a rail station.
      if (walls.some((w) => nearest(w.ring, tip).d <= SIZES.hallReach)) continue;
      const hit = bars.map((b) => ({ bar: b, ...nearest(b, tip) })).sort((x, y) => x.d - y.d)[0];
      if (!hit || hit.d > reach || hit.d < 0.5) continue;
      const back = pointAlong([...v].reverse(), Math.min(12, length(v)));
      const d = dist(back, tip) || 1;
      const ahead = ((tip[0] - back[0]) * (hit.at[0] - tip[0]) + (tip[1] - back[1]) * (hit.at[1] - tip[1])) / d / hit.d;
      if (ahead < 0.5) continue;
      // Past the bar's end, inside it by half a pitch, to the outer line it crosses.
      let at = hit.at;
      const barLen = dist(hit.bar[0], hit.bar.at(-1));
      if (pitch > 0 && barLen > pitch) {
        const nearEnd = dist(at, hit.bar[0]) <= dist(at, hit.bar.at(-1)) ? hit.bar[0] : hit.bar.at(-1);
        if (dist(at, nearEnd) < 0.5) {
          const farEnd = nearEnd === hit.bar[0] ? hit.bar.at(-1) : hit.bar[0];
          const step = Math.min(pitch / 2, barLen / 2);
          at = [at[0] + ((farEnd[0] - nearEnd[0]) / barLen) * step, at[1] + ((farEnd[1] - nearEnd[1]) / barLen) * step];
        }
      }
      path = end ? [...path, at] : [at, ...path];
    }
    return path === e.st.path ? e.st : { ...e.st, path };
  });
}

/**
 * Streets of one weight. A street is cut at every corner and each piece is weighed on its own,
 * so along a street that nothing else meets, a few pieces can come out a class apart from the
 * rest: a short dark tick on the end of a pale street. Along such a street, a stretch of one
 * weight shorter than `most` takes the weight of the longer stretch beside it; a longer one is a
 * real change of service and stays. A short stretch is made heavier only by a stretch of the
 * same routes: one with other routes may lose a tick to the pale street it ends, but is never
 * drawn heavier than its own buses make it, or a heavy street would run on past the corner
 * its routes turn at.
 */
export function evened(streets, most) {
  const edges = cornered(streets);
  const at = new Map();
  for (const e of edges) for (const k of [e.a, e.b]) at.set(k, [...(at.get(k) ?? []), e]);
  const seen = new Set();
  const onward = (e, k) => {
    const here = at.get(k);
    if (here.length !== 2 || e.a === e.b) return null;
    const next = here.find((o) => o !== e);
    return next && !seen.has(next) && next.a !== next.b ? next : null;
  };
  for (const start of edges) {
    if (seen.has(start) || start.a === start.b) continue;
    seen.add(start);
    const run = [start];
    for (const [k, add] of [[start.b, (e) => run.push(e)], [start.a, (e) => run.unshift(e)]]) {
      let [e, corner] = [start, k];
      for (let next = onward(e, corner); next; next = onward(e, corner)) {
        seen.add(next);
        add(next);
        corner = next.a === corner ? next.b : next.a;
        e = next;
      }
    }
    if (run.length < 2) continue;
    const stretches = [];
    for (const e of run) {
      if (stretches.at(-1)?.cls === e.st.cls) { stretches.at(-1).edges.push(e); stretches.at(-1).len += e.len; stretches.at(-1).lists.add(e.st.routes); }
      else stretches.push({ cls: e.st.cls, edges: [e], len: e.len, lists: new Set([e.st.routes]) });
    }
    const rank = (x) => CLASS_ORDER.indexOf(x.cls);
    // x may take y's weight: a lighter one only if y is the longer (a stretch no longer than the one
    // beside it is not a tick on it), a heavier one only from the same routes.
    const may = (x, y) => y && ((rank(y) < rank(x) && y.len >= x.len) || (x.lists.size === 1 && y.lists.size === 1 && y.lists.has([...x.lists][0])));
    const kept = new Set();
    while (stretches.length > 1) {
      const open = stretches.filter((x) => !kept.has(x));
      if (!open.length) break;
      const x = open.reduce((m, y) => (y.len < m.len ? y : m));
      if (x.len >= most) break;
      const i = stretches.indexOf(x);
      const [l, r] = [stretches[i - 1], stretches[i + 1]];
      // A stretch with the same weight and the same routes on both sides is a gap in one street, not a
      // change of service: its routes all go on both ways, so it takes their weight (the quiet piece of
      // a ramp between two pieces of one express line, drawn as a break in it).
      const routesOf = (y) => new Set([...y.lists].flatMap((t) => String(t).split(/[ ,]+/)));
      const bridged = l && r && l.cls === r.cls && rank(l) > rank(x) && [...routesOf(x)].every((t) => routesOf(l).has(t) && routesOf(r).has(t));
      const into = bridged ? l : [!r || (l && l.len >= r.len) ? l : r, l, r].find((y) => may(x, y));
      if (!into) { kept.add(x); continue; }
      // No street turns off along a bridged gap, so what runs on both sides of it runs through it too:
      // it is named, and drawn, as that line (an express keeps its colour across the gap).
      if (bridged) {
        const through = [...routesOf(l)].filter((t) => routesOf(r).has(t)).join(' ');
        const { hw, n } = l.edges[0].st;
        for (const e of x.edges) e.st = { ...e.st, routes: through, hw, n };
        x.lists = new Set([through]);
      }
      into.edges.push(...x.edges);
      into.len += x.len;
      for (const list of x.lists) into.lists.add(list);
      stretches.splice(i, 1);
      for (let j = stretches.length - 1; j > 0; j--) {
        if (stretches[j].cls === stretches[j - 1].cls) {
          stretches[j - 1].edges.push(...stretches[j].edges);
          stretches[j - 1].len += stretches[j].len;
          for (const list of stretches[j].lists) stretches[j - 1].lists.add(list);
          kept.delete(stretches[j - 1]);
          stretches.splice(j, 1);
        }
      }
    }
    for (const x of stretches) for (const e of x.edges) if (e.st.cls !== x.cls) e.st = { ...e.st, cls: x.cls };
  }
  return edges.map((e) => e.st);
}

/** A name with its common words in their usual short forms, still plain to read. */
const SHORT = { Station: 'Stn', Avenue: 'Ave', Street: 'St', Boulevard: 'Blvd', Parkway: 'Pkwy', Road: 'Rd', Center: 'Ctr', Junction: 'Jct', University: 'Univ', Government: 'Govt' };
export function shortened(name) {
  return String(name).replace(/[A-Za-z]+/g, (word) => SHORT[word] ?? word);
}

/** A long name on two rows: broken at its slash, or at the space nearest its middle. */
function wrapped(name, compact = false) {
  // A name RTD writes with an at-sign or a tight slash is set as words: 'A/B@C' is 'A / B' over 'C'.
  const text = String(name).replace(/\s*@\s*/, '\n').replace(/(\S)\/(\S)/g, '$1 / $2');
  if (text.includes('\n')) return text;
  if (text.includes(' / ')) return text.replace(' / ', ' /\n');
  if ((!compact && text.length <= 14) || !text.includes(' ')) return text;
  const spaces = [...text.matchAll(/ /g)].map((s) => s.index);
  const at = spaces.sort((a, b) => Math.abs(a - text.length / 2) - Math.abs(b - text.length / 2))[0];
  return `${text.slice(0, at)}\n${text.slice(at + 1)}`;
}

/** Dark or white lettering, whichever reads on this colour (the renderer's rule, style.js inkOn). */
export function inkOn(color) {
  return contrast(color, DARK_INK) >= contrast(color, '#ffffff') ? DARK_INK : '#ffffff';
}

// --- Bus streets ---------------------------------------------------------------

const CLASS_ORDER = ['c60', 'c30', 'c15', 'c10', 'c5', 'c3'];

/**
 * Routes that turn into a station are drawn reaching it (#308). The rules that tidy bus streets
 * judge a turn into a station's bays by its length on the sheet alone: folded to one street it is
 * a short dead end, or a small ring, and goes, and the street it left then seems to drive past the
 * station. So each station a sheet marks is held against RTD's own streets: where a route of the
 * station comes, at one of its stops there, at least `stationWayGain` px and
 * `stationWayGainMetres` nearer the station than
 * anything the sheet draws of that route, the way there from the drawn street is drawn too, along
 * RTD's geometry and no heavier than the lightest stretch of it or than the line it leaves. Only the parts of the way that
 * stand clear of the lines already drawn are added. A way that would run to a bus
 * station's hall is left out: the hall is where those buses are drawn going. `bus` is the sheet's streets in
 * px; `stops` are `{ at, routes }` in px; returns the streets to add, each with its `station`.
 */
export function stationWays(bus, streets, stations, marks, stops, sheet, walls = []) {
  const lines = (streets?.features ?? []).filter((f) => (f.properties.zoom ?? sheet.streets) === sheet.streets && f.geometry.type === 'LineString');
  if (!lines.length || !marks.length) return [];
  const perMetre = 1 / metresPerPixel(lines[0].geometry.coordinates[0][1], sheet.zoom);
  // RTD's streets as a graph of their points: a street may meet another anywhere along it.
  const nodes = new Map();
  const node = (c) => {
    const k = `${c[0].toFixed(6)},${c[1].toFixed(6)}`;
    return nodes.get(k) ?? nodes.set(k, { at: toPx(c, sheet.zoom), ways: [] }).get(k);
  };
  for (const f of lines) {
    const { cls, hw, routes } = f.properties;
    const mine = new Set(String(routes).split(/[ ,]+/).filter(Boolean));
    const pts = f.geometry.coordinates.map(node);
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      if (a === b) continue;
      const step = { cls, hw, routes: mine, len: dist(a.at, b.at) };
      a.ways.push({ ...step, to: b });
      b.ways.push({ ...step, to: a });
    }
  }
  const all = [...nodes.values()];
  const near = SIZES.stationStopMetres * perMetre;
  const beside = SIZES.stationBayMetres * perMetre;
  const longest = SIZES.stationWayMetres * perMetre;
  const rank = (c) => CLASS_ORDER.indexOf(c);
  const gain = Math.max(SIZES.stationWayGain, SIZES.stationWayGainMetres * perMetre);
  const byId = new Map((stations?.features ?? []).map((f) => [f.properties.id, f]));
  const added = [];
  for (const id of [...new Set(marks.map((m) => m.id))]) {
    const f = byId.get(id);
    if (!f) continue;
    const here = toPx(f.geometry.coordinates, sheet.zoom);
    const local = stops.filter((s) => dist(s.at, here) <= near);
    if (!local.length) continue;
    const around = all.filter((n) => dist(n.at, here) <= near + beside);
    const found = [];
    for (const route of String(f.properties.buses ?? '').split(/[ ,]+/).filter(Boolean)) {
      const bays = local.filter((s) => s.routes.includes(route));
      if (!bays.length) continue;
      // The point nearest the station where this route's street passes one of its stops there.
      const [bay] = around.filter((n) => n.ways.some((w) => w.routes.has(route)) && bays.some((s) => dist(s.at, n.at) <= beside))
        .sort((a, b) => dist(a.at, here) - dist(b.at, here));
      if (!bay) continue;
      const drawn = bus.filter((st) => String(st.routes).split(' ').includes(route));
      if (!drawn.length) continue;
      const reached = Math.min(...drawn.map((st) => nearest(st.path, here).d));
      // Already there only if the drawn street actually passes the bay: a
      // street that folds back short of it can still come within `gain` of
      // the bay's distance from the station, and a turn into the bays that
      // stops there would leave the route short (#516).
      if (reached - dist(bay.at, here) < gain && drawn.some((st) => nearest(st.path, bay.at).d <= SIZES.busSnap)) continue;
      // The shortest way along the route's streets from there to one the sheet draws it on.
      const best = new Map([[bay, { d: 0 }]]);
      const open = [bay];
      let end = null;
      while (open.length && !end) {
        open.sort((a, b) => best.get(b).d - best.get(a).d);
        const n = open.pop();
        const hit = drawn.map((st) => nearest(st.path, n.at)).sort((a, b) => a.d - b.d)[0];
        if (hit.d <= SIZES.busSnap) { end = { n, at: hit.at }; break; }
        for (const w of n.ways) {
          const d = best.get(n).d + w.len;
          if (!w.routes.has(route) || d > longest || d >= (best.get(w.to)?.d ?? Infinity)) continue;
          if (!best.has(w.to)) open.push(w.to);
          best.set(w.to, { d, from: n, way: w });
        }
      }
      if (!end) continue;
      const path = [];
      const used = [];
      for (let n = end.n; n; n = best.get(n).from) { path.push(n.at); if (best.get(n).way) used.push(best.get(n).way); }
      path[0] = end.at;
      if (!used.length) continue;
      // Never heavier than RTD draws any stretch of the way, nor than the line it leaves.
      const feed = drawn.filter((st) => nearest(st.path, end.at).d <= SIZES.busSnap).reduce((a, b) => (rank(b.cls) > rank(a.cls) ? b : a));
      const own = used.reduce((a, b) => (rank(b.cls) < rank(a.cls) ? b : a));
      const light = rank(feed.cls) < rank(own.cls) ? { ...own, cls: feed.cls, hw: feed.hw } : own;
      found.push({ path, used, light, own, reached });
    }
    // The busiest ways first: a quieter way that shares one is then the part cut away, so a
    // bright way is never left as a scrap hanging off a dim one.
    found.sort((a, b) => rank(b.light.cls) - rank(a.light.cls) || rank(b.own.cls) - rank(a.own.cls));
    for (const { path, used, light, reached } of found) {
      const routes = [...light.routes].filter((r) => used.every((w) => w.routes.has(r)));
      // Routes that travel the whole of a way already added are listed on it.
      for (const way of added.filter((w) => w.station === id && resample(w.path, 1).every((p) => nearest(path, p).d <= SIZES.busSnap))) {
        const all = [...new Set([...way.routes.split(' '), ...routes])];
        way.routes = all.join(' ');
        way.n = all.length;
      }
      // Only what stands clear of every line already drawn is added: a way that runs along one
      // would double it into a braid. Each clear stretch is led back onto the lines it leaves.
      const inked = [...bus, ...added];
      const onto = (p) => inked.map((st) => nearest(st.path, p)).sort((a, b) => a.d - b.d)[0];
      const points = resample(path, 1).map((p) => ({ p, hit: onto(p) }));
      const runs = [];
      for (let i = 0; i < points.length; i++) {
        if (points[i].hit.d <= SIZES.busSnap) continue;
        let k = i;
        while (k + 1 < points.length && points[k + 1].hit.d > SIZES.busSnap) k++;
        const run = points.slice(i, k + 1);
        if (Math.max(...run.map((x) => x.hit.d)) >= SIZES.busSlim) {
          const to = (x) => (x ? [x.hit.at] : []);
          runs.push([...to(points[i - 1]), ...run.map((x) => x.p), ...to(points[k + 1])]);
        }
        i = k;
      }
      // A way already added for one of these routes counts as drawn: no spur is hung off it
      // that brings the route no nearer.
      const have = Math.min(reached, ...added.filter((w) => w.station === id && w.routes.split(' ').some((r) => routes.includes(r))).map((w) => nearest(w.path, here).d));
      for (const run of runs) {
        if (length(run) < SIZES.stationWayGain) continue;
        if (have - nearest(run, here).d < gain) continue;
        if (walls.some((w) => run.some((p) => nearest(w.ring, p).d <= SIZES.hallReach))) continue;
        added.push({ cls: light.cls, routes: routes.join(' '), n: routes.length, hw: light.hw, path: simplify(run, 2), station: id });
      }
    }
  }
  return added;
}

// A street's other-time facts (#11), as streets.geojson carries them: its class, wait,
// few-trips mark and not-running mark at the evening, Saturday and Sunday. They ride
// along untouched while the drawing tidies weekday classes between stretches.
const TIME_PROPS = ['ce', 'cs', 'cu', 'te', 'ts', 'tu', 'ne', 'ns', 'nu', 'he', 'hs', 'hu'];
const timesOf = (p) => Object.fromEntries(TIME_PROPS.filter((k) => p?.[k] !== undefined).map((k) => [k, p[k]]));
// A pair's per-time classes (#11): the airport line's and the rest's at each time, and
// whether the street runs at all then.
const PAIR_TIME_PROPS = ['ae', 'as', 'au', 'xe', 'xs', 'xu', 'ne', 'ns', 'nu'];
const pairTimesOf = (p) => Object.fromEntries(PAIR_TIME_PROPS.filter((k) => p?.[k] !== undefined).map((k) => [k, p[k]]));

/**
 * The sheet's bus streets in pixels, `{ cls, routes, path }`. Every street with
 * service is here. Two things are tidied for the scale: a stretch too short to
 * read takes the class of the stretches it joins (a street doesn't blink
 * between weights), and loops and stubs smaller than a few pixels go.
 */
export function busStreets(streets, sheet, walls = [], marks = [], lines = [], guides = null) {
  const guidePaths = new Map();
  const protectedSides = [];
  for (const f of guides?.features ?? []) {
    if (f.properties.mode !== 'bus') continue;
    const parts = f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : f.geometry.type === 'LineString' ? [f.geometry.coordinates] : [];
    for (const path of parts) (guidePaths.get(f.properties.route) ?? guidePaths.set(f.properties.route, []).get(f.properties.route)).push(path.map((c) => toPx(c, sheet.zoom)));
  }
  const edges = streets.features
    // A stretch marked for one set of sheets is drawn only on those; one with no mark is the same on all.
    .filter((f) => (f.properties.zoom ?? sheet.streets) === sheet.streets && f.geometry.type === 'LineString')
    .map((f) => {
      const path = f.geometry.coordinates.map((c) => toPx(c, sheet.zoom));
      return { cls: f.properties.cls, rank: CLASS_ORDER.indexOf(f.properties.cls), routes: f.properties.routes, n: f.properties.n, hw: f.properties.hw, ...(f.properties.tier ? { tier: f.properties.tier } : {}), ...(f.properties.pt ? { pt: f.properties.pt } : {}), ...timesOf(f.properties), path, len: length(path) };
    });
  const key = (p) => `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)}`;
  // A short break in the data between two ends that share a route is bridged, as on the rail.
  const lat = streets.features.find((f) => f.geometry.type === 'LineString')?.geometry.coordinates[0][1] ?? 0;
  const perMetre = 1 / metresPerPixel(lat, sheet.zoom);
  const met = new Map();
  for (const e of edges) for (const end of [e.path[0], e.path.at(-1)]) met.set(key(end), (met.get(key(end)) ?? 0) + 1);
  const loose = edges.flatMap((e) => [0, 1].map((end) => ({ e, end, p: end ? e.path.at(-1) : e.path[0] }))).filter((x) => met.get(key(x.p)) === 1);
  const reach = Math.max(SIZES.busSpeck, SIZES.busBridgeMetres * perMetre);
  // A bridge is drawn only where the route really runs between the two ends: if
  // the guide of a route they share does not pass along it, the bus goes round,
  // not across, and joining would cut a loop short (#955).
  const onGuide = (from, to, routes) => {
    const paths = routes.flatMap((r) => guidePaths.get(r) ?? []);
    if (!paths.length) return true;
    return resample([from, to], 1.5).every((p) => paths.some((g) => nearest(g, p).d <= 2.5));
  };
  const pairs = [];
  for (let i = 0; i < loose.length; i++) for (let j = i + 1; j < loose.length; j++) {
    const [a, b] = [loose[i], loose[j]];
    if (a.e === b.e) continue;
    const d = dist(a.p, b.p);
    if (d > reach) continue;
    const mine = new Set(a.e.routes.split(' '));
    const shared = b.e.routes.split(' ').filter((r) => mine.has(r));
    if (shared.length && onGuide(a.p, b.p, shared)) pairs.push({ a, b, d });
  }
  const joined = new Set();
  for (const { a, b } of pairs.sort((x, y) => x.d - y.d)) {
    if (joined.has(a) || joined.has(b)) continue;
    // A street that already passes the end it would join to is there already:
    // joining draws it out and back along itself, a spike a rider reads as a
    // hairpin (#516). The end is left for the walk below, which agrees.
    if (nearest(a.e.path, b.p).d <= 0.5 || nearest(b.e.path, a.p).d <= 0.5) continue;
    joined.add(a).add(b);
    if (a.end) a.e.path.push(b.p); else a.e.path.unshift(b.p);
    a.e.len = length(a.e.path);
  }
  // A loose end left over, with a street that shares a route a short walk away (and not one this
  // street already meets), is led to the nearest point of it: a turnaround whose data stops short
  // of the street it leaves from is drawn closed.
  const walkTo = SIZES.busBridgeMetres * perMetre;
  if (walkTo >= SIZES.busMerge[sheet.id]) {
    for (const x of loose) {
      if (joined.has(x) || x.e.len < SIZES.busSpeck) continue;
      const mine = new Set(x.e.routes.split(' '));
      const ends = [x.e.path[0], x.e.path.at(-1)];
      let best = null;
      for (const o of edges) {
        if (o === x.e || !o.routes.split(' ').some((r) => mine.has(r))) continue;
        if ([o.path[0], o.path.at(-1)].some((q) => ends.some((p) => dist(p, q) < 1))) continue;
        const hit = nearest(o.path, x.p);
        if (hit.d > walkTo) continue;
        const shared = [...mine].filter((r) => o.routes.split(' ').includes(r));
        if (!onGuide(x.p, hit.at, shared)) continue;
        if (!best || hit.d < best.d) best = hit;
      }
      if (!best) continue;
      // A street that already passes the point it would be led to is there
      // already: leading its end back to it draws the street out and back
      // along itself, a spike a rider reads as a hairpin (#516).
      if (nearest(x.e.path, best.at).d <= 0.5) continue;
      if (x.end) x.e.path.push(best.at); else x.e.path.unshift(best.at);
      x.e.len = length(x.e.path);
    }
  }
  const nodes = new Map();
  for (const e of edges) for (const end of [e.path[0], e.path.at(-1)]) {
    if (!nodes.has(key(end))) nodes.set(key(end), []);
    nodes.get(key(end)).push(e);
  }
  const heading = (e, end) => {
    const pts = e.path;
    const [a, b] = end === 0 ? [pts[0], pts[Math.min(pts.length - 1, 3)]] : [pts.at(-1), pts[Math.max(0, pts.length - 4)]];
    const d = dist(a, b) || 1;
    return [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
  };
  // The stretch that carries straight on from an end of this one, if any.
  const onward = (e, end) => {
    const here = end === 0 ? e.path[0] : e.path.at(-1);
    const mine = heading(e, end);
    let best = null;
    for (const o of nodes.get(key(here)) ?? []) {
      if (o === e) continue;
      const oEnd = dist(o.path[0], here) < 1 ? 0 : 1;
      const theirs = heading(o, oEnd);
      const straight = -(mine[0] * theirs[0] + mine[1] * theirs[1]);
      if (straight > 0.8 && (!best || straight > best.straight)) best = { o, straight };
    }
    return best?.o;
  };
  // A blip takes the class of the stretches either side when they agree; pass twice for blips in a row.
  // A blip is short on the sheet or short on the ground (a block or so), whichever is longer.
  const blip = Math.max(SIZES.busBlip, SIZES.busBlipMetres / metresPerPixel(lat, sheet.zoom));
  for (let pass = 0; pass < 2; pass++) {
    for (const e of edges) {
      if (e.len >= blip) continue;
      const [a, b] = [onward(e, 0), onward(e, 1)];
      if (a && b && a.rank === b.rank && a.rank !== e.rank && a.len + b.len > 2 * e.len) e.rank = a.rank;
    }
  }
  // A line weight holds for a few blocks: a short stretch takes the class of the longest stretch
  // of the same routes it carries on into (straight ahead, or round a corner where only the two
  // meet), so one service is not drawn as dashes of different weights. Never from a stretch with
  // other routes: where the list changes the service does, and a heavy street that ran on past
  // the corner its buses turn at would say they carry on.
  const next = (e, end) => {
    const straight = onward(e, end);
    if (straight) return straight;
    const here = end === 0 ? e.path[0] : e.path.at(-1);
    const met = (nodes.get(key(here)) ?? []).filter((o) => o !== e);
    return met.length === 1 ? met[0] : null;
  };
  const run = Math.max(SIZES.busRun, SIZES.busRunMetres / metresPerPixel(lat, sheet.zoom));
  for (let pass = 0; pass < 3; pass++) {
    for (const e of [...edges].sort((a, b) => a.len - b.len)) {
      if (e.len >= run) continue;
      // Of the two it runs into, the busier one if that is longer than this stretch, else the longer.
      const ways = [next(e, 0), next(e, 1)].filter(Boolean);
      const into = ways.filter((o) => o.routes === e.routes);
      let longest = into.filter((o) => o.len > e.len).sort((a, b) => b.rank - a.rank || b.len - a.len)[0] ?? into.sort((a, b) => b.len - a.len)[0];
      // A scrap a few pixels long with no way straight on takes the weight of the longest street it touches,
      // so the corner of a transfer centre is not a heavy blot.
      if (!ways.length && e.len < 1.5 * SIZES.busSpeck) {
        longest = [e.path[0], e.path.at(-1)].flatMap((q) => nodes.get(key(q)) ?? []).filter((o) => o !== e).sort((a, b) => b.len - a.len)[0];
      }
      if (longest && longest.len > e.len && longest.rank !== e.rank) e.rank = longest.rank;
    }
  }
  // Streets closer together than a line can be told apart are drawn as one: the busier
  // (then the longer) is kept and carries the other's routes. Streets that meet end to end
  // are never folded into each other, so no street gains a gap.
  const cell = mergeDistance(sheet, lat);
  // The tidies below are pixel sizes, tuned on the close drawings. On the wide
  // ones they come to most of a downtown block, so folding merges streets a
  // block apart and welding joins corners that are not there, and the downtown
  // diagonal grid is drawn at angles it does not have (#927). Bound them on the
  // ground wherever a route guide says where the bus really runs, as the pull
  // and rounding already are (#516). Nothing is bounded on the whole-district
  // drawing, a schematic overview where a downtown block is two pixels and the
  // merge distance is deliberately large, or when there is no guide to keep
  // the drawing on the street (the older, looser strip behavior the tests pin).
  const ground = sheet.whole || !guidePaths.size ? Infinity : perMetre;
  const foldMax = Math.min(cell, SIZES.busFoldMetres * ground);
  const snapMax = Math.min(SIZES.busSnap, SIZES.busSnapMetres * ground);
  const weldMax = SIZES.busWeldMetres * ground;
  // The merge-distance rounding's reach on the ground (#82 stage 3, #516).
  // It was bounded only on the zoom 14-15 drawings, where the cut was
  // measured. On the wide sheets the merge distance is most of a downtown
  // block, and averaging across it is what stair-stepped the Market St
  // diagonal (#516 knot): a point may move at most busRoundMetres, never
  // below a pixel, which would switch the rounding off where the tidies
  // downstream are tuned with it on. From zoom 12 to 13 the bound is not
  // applied: there a turn into a station's bays is shorter than the merge
  // distance, and the bay-turn tidies (#308) fold it back on itself unless
  // its corner is smoothed over the full window; the zoom 12 drawing was
  // verified clean at Union Station as it stands (qa/516-chris-view). On
  // the zoom 14-15 drawings the bound is exactly busRoundMetres, as before.
  const roundRadius = Math.min(cell, SIZES.busRoundRadiusMetres * ground);
  const roundMax = sheet.zoom >= 14 && sheet.zoom <= 15 ? SIZES.busRoundMetres * perMetre
    : (sheet.zoom < 12 || sheet.zoom >= 13) ? Math.max(1, SIZES.busRoundMetres * perMetre)
    : Infinity;
  const step = Math.min(2, cell / 3);
  const grid = new Map();
  const at = (p, dx = 0, dy = 0) => `${Math.floor(p[0] / cell) + dx},${Math.floor(p[1] / cell) + dy}`;
  // Each point along a street with the way the street runs there.
  const walked = (path) => {
    const pts = resample(path, step);
    return pts.map((p, i) => {
      const [a, b] = [pts[Math.max(0, i - 2)], pts[Math.min(pts.length - 1, i + 2)]];
      const d = dist(a, b) || 1;
      return { p, t: [(b[0] - a[0]) / d, (b[1] - a[1]) / d] };
    });
  };
  // The kept street running beside this point, the same way, if there is one.
  const beside = (w) => {
    let best = null;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const hit of grid.get(at(w.p, dx, dy)) ?? []) {
        const d = dist(hit.p, w.p);
        // Beside means abreast: a street that carries on from this one's end is ahead of it, not beside it.
        const ahead = Math.abs((hit.p[0] - w.p[0]) * w.t[0] + (hit.p[1] - w.p[1]) * w.t[1]);
        if (d <= foldMax && ahead <= step && Math.abs(hit.t[0] * w.t[0] + hit.t[1] * w.t[1]) > 0.8 && (!best || d < best.d)) best = { ...hit, d };
      }
    }
    return best;
  };
  const kept = [];
  const keep = (e) => {
    kept.push(e);
    e.pts = walked(e.path);
    e.pull = e.pts.map(() => null);
    // The routes folded into this street, point by point: only where the folded street ran beside it.
    e.adds = e.pts.map(() => null);
    e.tails = [];
    e.pts.forEach((w, i) => {
      if (!grid.has(at(w.p))) grid.set(at(w.p), []);
      grid.get(at(w.p)).push({ e, i, p: w.p, t: w.t });
    });
  };
  const long = Math.max(2, Math.round((3 * cell) / step));
  for (const e of [...edges].sort((a, b) => b.rank - a.rank || b.len - a.len)) {
    // A link shorter than the merge distance that carries straight on at both ends only joins two
    // stretches of one street: it is kept as it is. (A rung between the halves of a divided road is not.)
    if (e.len < cell && onward(e, 0) && onward(e, 1)) { keep(e); continue; }
    const pts = walked(e.path);
    const hits = pts.map(beside);
    // Only a long enough run beside another street is folded into it, or a whole short street.
    const folded = pts.map(() => false);
    for (let i = 0; i < pts.length;) {
      let j = i;
      while (j < pts.length && !!hits[j] === !!hits[i]) j++;
      if (hits[i] && (j - i >= long || j - i === pts.length)) folded.fill(true, i, j);
      i = j;
    }
    if (!folded.includes(true)) { keep(e); continue; }
    // The kept street carries the folded one's routes only along the stretch they ran side by side,
    // not on to where it goes alone (a route a block beside a long street is not on all of it).
    const mine = e.routes.split(' ');
    // Run by run: a street beside another at two places is not on it between them.
    for (let i = 0; i < pts.length;) {
      let j = i;
      while (j < pts.length && folded[j] === folded[i]) j++;
      if (folded[i]) for (const into of new Set(hits.slice(i, j).filter(Boolean).map((h) => h.e))) {
        // The points it ran beside, and the few between two of them in a row (never across a loop's far side).
        const at = hits.slice(i, j).flatMap((h) => (h?.e === into ? [h.i] : []));
        at.forEach((k, n) => {
          const prev = n ? at[n - 1] : k;
          const [lo, hi] = Math.abs(k - prev) <= 4 ? [Math.min(k, prev), Math.max(k, prev)] : [k, k];
          for (let q = lo; q <= hi; q++) for (const r of mine) (into.adds[q] ??= new Set()).add(r);
        });
      }
      i = j;
    }
    // The street kept is drawn midway between the two, so the two halves of a divided road
    // make one straight line down its middle and not a line that hops from side to side.
    hits.forEach((h, i) => { if (h && folded[i]) (h.e.pull[h.i] ??= []).push(pts[i].p); });
    // What is left of the street joins the one it was folded into, so nothing ends in mid-air.
    for (let i = 0; i < pts.length;) {
      let j = i;
      while (j < pts.length && folded[j] === folded[i]) j++;
      if (!folded[i]) {
        const piece = pts.slice(i, j).map((w) => w.p);
        if (length(piece) >= SIZES.busSpeck) {
          const rest = { ...e, path: piece, len: length(piece) };
          keep(rest);
          if (i > 0) rest.tails.push({ end: 0, on: hits[i - 1] });
          if (j < pts.length) rest.tails.push({ end: 1, on: hits[j] });
        }
      }
      i = j;
    }
  }
  // Move each kept street to the middle of what was folded into it, then bring the streets
  // that met at a corner back to one point. The move toward the middle is capped on the
  // ground (`busPullMetres`, #516), never below a pixel: a folded neighbour a
  // block away must not pull this street half a block off its own line, which
  // on the wide sheets bent a straight street into a staircase across the
  // blocks; and below a pixel the pull would vanish where the widest sheets
  // draw a divided road as one line by middling it.
  const pullMax = Math.max(1, SIZES.busPullMetres * perMetre);
  for (const e of kept) {
    e.moved = e.pts.map((w, i) => {
      const from = e.pull[i];
      if (!from) return w.p;
      const mid = [from.reduce((x, q) => x + q[0], 0) / from.length, from.reduce((y, q) => y + q[1], 0) / from.length];
      const to = lerp(w.p, mid, 0.5);
      const d = dist(w.p, to);
      return d > pullMax && d > 0 ? lerp(w.p, to, pullMax / d) : to;
    });
  }
  const corners = new Map();
  for (const e of kept) for (const i of [0, e.pts.length - 1]) {
    const k = key(e.pts[i].p);
    if (!corners.has(k)) corners.set(k, []);
    corners.get(k).push(e.moved[i]);
  }
  const endAt = [...corners.values()].map((all) => [all.reduce((x, q) => x + q[0], 0) / all.length, all.reduce((y, q) => y + q[1], 0) / all.length]);
  const endGrid = new Map();
  for (const p of endAt) { const k = `${Math.floor(p[0] / 8)},${Math.floor(p[1] / 8)}`; endGrid.set(k, [...(endGrid.get(k) ?? []), p]); }
  const endsNear = (p, within = 0.5) => [-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => (endGrid.get(`${Math.floor(p[0] / 8) + dx},${Math.floor(p[1] / 8) + dy}`) ?? []).some((q) => dist(p, q) < within)));
  for (const e of kept) {
    const path = [...e.moved];
    for (const i of [0, path.length - 1]) {
      const all = corners.get(key(e.pts[i].p));
      path[i] = [all.reduce((x, q) => x + q[0], 0) / all.length, all.reduce((y, q) => y + q[1], 0) / all.length];
    }
    for (const tail of e.tails) {
      const to = tail.on.e.moved[tail.on.i];
      if (tail.end) path.push(to); else path.unshift(to);
    }
    // An end is free when nothing else meets it: no street at its corner or close by, and it was not joined on.
    e.free = [0, e.pts.length - 1].some((i, end) => {
      if (corners.get(key(e.pts[i].p)).length > 1 || e.tails.some((tl) => tl.end === end)) return false;
      const p = e.pts[i].p;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        if ((grid.get(at(p, dx, dy)) ?? []).some((hit) => hit.e !== e && dist(hit.p, p) <= cell)) return false;
      }
      return true;
    });
    // Rounded in parts between the corners where other streets end on it, so a corner stays put
    // (rounded through, the tip of a street drawn out and back moves off the street it meets there).
    // On the street-level sheets a street that meets this one at a corner it cut, a pixel or so off the line,
    // holds that corner too (else rounding drops the tip of a street drawn out and back, leaving a gap).
    const hold = sheet.streets === 'near' ? 1.6 : 0.5;
    const fixed = path.map((p, i) => (i > 0 && i < path.length - 1 && endsNear(p, hold) ? i : -1)).filter((i) => i > 0);
    e.path = [0, ...fixed].flatMap((from, n) => { const part = rounded(path.slice(from, (n < fixed.length ? fixed[n] : path.length - 1) + 1), roundRadius, roundMax); return n ? part.slice(1) : part; });
    e.len = length(e.path);
    // Where the folded routes start and stop along it, by point (the joined-on tails at either end
    // carry the routes of the point they leave from).
    const lead = e.tails.filter((t) => t.end === 0).length;
    const own = new Set(e.routes.split(' '));
    e.sets = [...Array(lead).fill(0), ...e.pts.map((_, i) => i), ...e.tails.filter((t) => t.end === 1).map(() => e.pts.length - 1)]
      .map((i) => { const add = [...(e.adds[i] ?? [])].filter((r) => !own.has(r)).sort(); return [...own, ...add].join(' '); });
    e.unrounded = path;
  }
  // A kept street cut where its routes change: each piece with the routes that run along it, however
  // short. Each point's routes are what ran beside it, so a short run is real: a route folded in for a
  // short way is drawn there, and one that leaves a street for a block is not drawn along that block.
  const byRoutes = (e) => {
    if (new Set(e.sets).size === 1) return [{ routes: e.sets[0], path: e.path }];
    const runs = [];
    e.sets.forEach((set, i) => { if (runs.at(-1)?.set === set) runs.at(-1).to = i; else runs.push({ set, from: i, to: i }); });
    if (runs.length === 1) return [{ routes: runs[0].set, path: e.path }];
    // Each piece runs to the first point of the next, so the pieces meet.
    return runs.map((r, k) => ({ routes: r.set, path: rounded(e.unrounded.slice(r.from, (k + 1 < runs.length ? runs[k + 1].from : r.to) + 1), roundRadius, roundMax) }))
      .filter((x) => x.path.length > 1);
  };
  // A ring too small to read as one is not drawn: it is the point where its streets meet. A street
  // that met it elsewhere round it is led on round the ring to that point, the way its routes go
  // (else the shorter way), so it does not stop short in mid-air and is not then taken for a spur
  // where the data stops short, and dropped.
  // A short end that leads nowhere is left off, and a terminal loop too small to read as a ring is
  // the point where it meets its street, but only while short on the ground too (busEndKeep).
  const keepEnd = SIZES.busEndKeep * perMetre;
  const stub = Math.min(2.5 * SIZES.busSpeck, keepEnd);
  const ringed = (e) => dist(e.path[0], e.path.at(-1)) < 1 && Math.max(...e.path.map((p) => dist(p, e.path[0]))) < Math.min(2.4 * SIZES.busSpeck, keepEnd);
  for (const ring of kept.filter(ringed)) {
    const to = ring.path[0];
    const round = ring.unrounded;
    for (const e of kept) {
      if (e === ring || ringed(e)) continue;
      for (const end of [0, 1]) {
        const p = end ? e.path.at(-1) : e.path[0];
        if (dist(p, to) < 1 || nearest(ring.path, p).d > SIZES.busSnap) continue;
        const i = round.reduce((b, q, k) => (dist(q, p) < dist(round[b], p) ? k : b), 0);
        const mine = String(e.sets[end ? e.sets.length - 1 : 0]).split(' ');
        const ways = [round.map((_, k) => k).slice(i), round.map((_, k) => k).slice(0, i + 1).reverse()];
        const share = (way) => way.filter((k) => mine.every((r) => String(ring.sets[k]).split(' ').includes(r))).length / way.length;
        const way = ways.sort((a, b) => share(b) - share(a) || length(a.map((k) => round[k])) - length(b.map((k) => round[k])))[0];
        const lead = way.slice(1).map((k) => round[k]);
        lead[lead.length - 1] = to;
        if (end) { e.path = [...e.path, ...lead]; e.unrounded = [...e.unrounded, ...lead]; e.sets = [...e.sets, ...lead.map(() => e.sets.at(-1))]; }
        else { e.path = [...lead.reverse(), ...e.path]; e.unrounded = [...lead, ...e.unrounded]; e.sets = [...lead.map(() => e.sets[0]), ...e.sets]; }
      }
    }
  }
  const drawn = kept
    .filter((e) => {
      if (ringed(e)) return false;
      // A short spur off a street reads as a barb, not a route.
      return !(e.free && e.len < stub);
    })
    .flatMap((e) => byRoutes(e).map(({ routes, path }) => ({ cls: CLASS_ORDER[e.rank], routes, n: Math.max(e.n, routes.split(' ').length), hw: e.hw, ...(e.n === 0 && e.tier ? { tier: e.tier } : {}), ...(e.n === 0 && e.pt ? { pt: e.pt } : {}), ...timesOf(e), path: simplify(rounded(simplify(path, 2), 2), 0.3) })));
  // Corners first, then the rings, strips and loops they show. Taking a side away can leave an
  // end a hair from the street it met, so the round is made twice.
  // A ring gathered to the point where its streets meet takes its routes no farther than busEndKeep
  // from where they run: half round it is its reach at most.
  const ring = Math.min(SIZES.busRing, 2 * keepEnd);
  const separated = [];
  const tidied = (list) => unjogged(unlooped(unslivered(unringed(noded(list, snapMax, cell, { tight: weldMax, onGap: (join) => separated.push(join), guides: guidePaths }), ring), 5 * SIZES.busRing, SIZES.busSlim, SIZES.busSnap, cell + SIZES.rail[sheet.id], guidePaths, protectedSides), SIZES.busSlim, SIZES.busSpeck), 3 * SIZES.busSlim);
  // How far a point is from the nearest rail line or station bar.
  const inked = [...lines.flatMap((l) => l.paths), ...marks.flatMap((m) => [m.ends, ...(m.more ?? [])])];
  const railOff = (p) => inked.reduce((d, path) => (boxed(path, p, d) ? Math.min(d, nearest(path, p).d) : d), 1e9);
  // A sweep stands clear of rail by this much, but stays within busSweepMetres
  // of its street on the ground (#516): the clearance in pixels is ~50 m at
  // zoom 14, and a sweep that far off its street draws the route elsewhere.
  const railClear = SIZES.rail[sheet.id] + 1.5 * SIZES.gap[sheet.id] + SIZES.rail[sheet.id] / 2 + 3;
  const result = gathered(unstubbed(onWalls(toStations(filleted(arced(evened(straightened(pruned(walled(tidied(tidied(drawn)), walls), stub, walls), SIZES.busStraight), SIZES.busRing), railOff, railClear, Math.min(railClear, SIZES.busSweepMetres * perMetre)), Math.min(SIZES.busTurn[sheet.id], SIZES.busCornerMetres * perMetre), SIZES.busBendMetres * perMetre), marks, SIZES.busBridgeMetres * perMetre, walls, SIZES.rail[sheet.id] + SIZES.gap[sheet.id]), walls, SIZES.hallReach), sheet, SIZES.busTick));
  // Restore joins only after the loop/strip cleanup: letting a new link close a strip
  // during that cleanup can move its other routes onto the wrong side. Its source ends
  // were neighbors before welding; find their final ends and keep all existing streets.
  const restored = new Set();
  for (const join of separated.sort((a, b) => b.routes.split(' ').length - a.routes.split(' ').length)) {
    const routes = join.routes.split(' ');
    const on = result.filter((s) => routes.every((r) => s.routes.split(' ').includes(r)));
    const tips = on.flatMap((s) => [s.path[0], s.path.at(-1)]);
    const ends = join.path.map((p) => tips.reduce((best, q) => !best || dist(p, q) < dist(p, best) ? q : best, null));
    if (ends.some((p, i) => !p || dist(p, join.path[i]) > SIZES.busSnap) || dist(...ends) <= 2 * SIZES.busSnap) continue;
    const key = ends.map((p) => p.join()).sort().join('/');
    if (restored.has(key)) continue;
    const points = resample(ends, 1);
    if (points.every((p) => on.some((s) => nearest(s.path, p).d <= SIZES.busSnap))) continue;
    // A join may not take any of its routes off the source corridor.
    if (routes.some((r) => guidePaths.has(r) && points.some((p) => !guidePaths.get(r).some((path) => nearest(path, p).d <= SIZES.busSnap)))) continue;
    restored.add(key);
    result.push(...walled([{ ...join, path: ends }], walls));
  }
  // Retaining a branch changes which corners can be rounded. On a neighboring
  // single-route side, ease the line at most 0.15 px toward its source when it
  // already stands more than 1.5 px away. Keep the endpoints fixed and decline
  // the adjustment if it would move a sampled line point away from its guide
  // or uncover a sampled guide point previously within two pixels.
  return result.map((street) => {
    const paths = guidePaths.get(street.routes);
    const sides = protectedSides.filter((side) => side.route === street.routes);
    if (!paths?.length || !sides.length) return street;
    const points = resample(street.path, 1);
    if (points.filter((p) => sides.some((side) => nearest(side.path, p).d < 0.75)).length < points.length / 2) return street;
    const pulls = points.slice(1, -1).map((p) => ({ p, hit: paths.map((path) => nearest(path, p)).sort((a, b) => a.d - b.d)[0] })).filter((x) => x.hit.d > 1.5);
    if (!pulls.length) return street;
    const vector = pulls.reduce((v, { p, hit }) => [v[0] + (hit.at[0] - p[0]) / hit.d, v[1] + (hit.at[1] - p[1]) / hit.d], [0, 0]);
    const magnitude = Math.hypot(...vector);
    if (magnitude < 1e-6) return street;
    const path = points.map((p, i) => {
      if (!i || i === points.length - 1) return p;
      const shift = 0.15 * Math.sin(Math.PI * i / (points.length - 1));
      return [p[0] + shift * vector[0] / magnitude, p[1] + shift * vector[1] / magnitude];
    });
    const sourceDistance = (p) => Math.min(...paths.map((guide) => nearest(guide, p).d));
    if (points.some((p, i) => sourceDistance(path[i]) > sourceDistance(p) + 1e-6)) return street;
    if (paths.some((guide) => resample(guide, 0.25).some((p) => nearest(street.path, p).d <= 2 && nearest(path, p).d > 2))) return street;
    return { ...street, path };
  });
}

/**
 * A corner beside a hall's wall sits on it. A turnaround that comes back to the hall, or two
 * streets that meet at its door, are drawn to the wall, not to a point a few pixels off it.
 */
export function onWalls(streets, walls, reach) {
  if (!walls.length) return streets;
  const moved = (p) => {
    let best = null;
    for (const w of walls) {
      const h = nearest(w.ring, p);
      if (h.d <= reach && (!best || h.d < best.d)) best = h;
    }
    return best && best.d > 0.5 ? best.at : null;
  };
  return streets.map((st) => {
    let path = st.path;
    for (const end of [0, 1]) {
      const to = moved(end ? path.at(-1) : path[0]);
      if (!to) continue;
      // The last few points go with the end, so the street comes to the wall without a hook.
      const kept = (end ? path.slice(0, -1) : path.slice(1)).filter((q) => dist(q, to) > 1.5 * reach);
      if (!kept.length) continue;
      path = end ? [...kept, to] : [to, ...kept];
    }
    return path === st.path ? st : { ...st, path };
  });
}

/**
 * Where streets gather into one, the one they make is no lighter than any of them: a street
 * with more routes than a street it meets, every one of that street's among them, when those
 * buses have no other street to take at the corner. Each street is judged by its own weight as
 * it came in, so a weight is never handed on down a route from street to street.
 */
export function gathered(streets) {
  const edges = cornered(streets);
  const at = new Map();
  for (const e of edges) for (const k of [e.a, e.b]) at.set(k, [...(at.get(k) ?? []), e]);
  const sets = new Map(edges.map((e) => [e, new Set(String(e.st.routes).split(' '))]));
  return edges.map((e) => {
    let st = e.st;
    for (const k of new Set([e.a, e.b])) for (const o of at.get(k)) {
      if (o === e || sets.get(o).size >= sets.get(e).size) continue;
      const theirs = [...sets.get(o)];
      if (theirs.some((r) => !sets.get(e).has(r))) continue;
      if (at.get(k).some((x) => x !== e && x !== o && theirs.some((r) => sets.get(x).has(r)))) continue;
      if (CLASS_ORDER.indexOf(o.st.cls) > CLASS_ORDER.indexOf(st.cls)) st = { ...st, cls: o.st.cls, hw: o.st.hw };
    }
    return st;
  });
}

/**
 * No bright tick into faint streets. A run of one weight from a corner, shorter than `most`, that
 * ends at a corner where every street going on is drawn at most half its width on this sheet, reads
 * as a stub ending in nothing (on the opening sheet the quiet step is a hairline). It takes the
 * weight of the widest street it goes on into, so the corner it leaves reads as the fork it is. The
 * run must leave a street at least as wide as itself: the stub sticks out of a corridor. Widths are
 * the page's (`busWide`), so the rule finds nothing where the quiet step is drawn wide enough to read.
 */
export function unstubbed(streets, sheet, most) {
  const edges = cornered(streets);
  const at = new Map();
  for (const e of edges) for (const k of [e.a, e.b]) at.set(k, [...(at.get(k) ?? []), e]);
  const wide = (e) => busWide(e.st.cls, sheet);
  const rank = (cls) => CLASS_ORDER.indexOf(cls);
  const out = new Map();
  for (const [near, here] of at) {
    if (here.length < 3) continue;
    for (const first of here) {
      if (first.a === first.b) continue;
      const cls = first.st.cls;
      if (!here.some((o) => o !== first && busWide(o.st.cls, sheet) >= wide(first))) continue;
      // Walk on through corners where nothing else meets, while the weight holds.
      const run = [first];
      let [e, k, len] = [first, first.a === near ? first.b : first.a, first.len];
      while (len < most && at.get(k).length === 2) {
        const next = at.get(k).find((o) => o !== e);
        if (!next || next.st.cls !== cls || run.includes(next) || next.a === next.b) break;
        run.push(next);
        len += next.len;
        [e, k] = [next, next.a === k ? next.b : next.a];
      }
      if (len >= most || k === near) continue;
      const on = at.get(k).filter((o) => o !== e);
      if (!on.length || on.some((o) => busWide(o.st.cls, sheet) > wide(first) / 2)) continue;
      const to = [...on].sort((x, y) => wide(y) - wide(x) || rank(y.st.cls) - rank(x.st.cls))[0].st;
      for (const r of run) out.set(r, to);
    }
  }
  return edges.map((e) => (out.has(e) ? { ...e.st, cls: out.get(e).cls, hw: out.get(e).hw } : e.st));
}

/**
 * Streets cut so that wherever two meet, both have a corner there. A street that ends on the
 * middle of another, or stops a hair short of it or past it, and two streets that cross, all
 * meet at one point. Every later rule reads the drawing by its corners, so it sees what the
 * eye sees: a strip, a ring or a stub is found however the data was cut.
 */
export function noded(streets, snap, reach = snap, { onGap = null, guides = null, tight = snap } = {}) {
  const paths = streets.map((st) => st.path.map((p) => [...p]));
  // Ends within `snap` of each other are one corner, at the first of them. Beyond `tight`
  // (a street's scale on the ground) they are one only when they carry a common route: two
  // unrelated streets a block apart are not a corner, while a branch that rejoins its own
  // source still is (#927).
  const corners = [];
  const cornerRoutes = new Map();
  const routesOf = (si) => new Set(String(streets[si]?.routes ?? '').split(' ').filter(Boolean));
  const shares = (a, b) => !!a && !!b && [...a].some((r) => b.has(r));
  const cornerAt = (p) => corners.find((c) => Math.abs(c[0] - p[0]) <= snap && Math.abs(c[1] - p[1]) <= snap && dist(c, p) <= snap);
  const near = new Map();
  const cellOf = (p) => `${Math.floor(p[0] / 16)},${Math.floor(p[1] / 16)}`;
  // An end within `snap` of one already welded to a corner joins that corner too, so ends a hair
  // apart in a row are one corner, not two a little more than `snap` apart.
  const welded = new Map();
  const weld = (p, mine = null) => {
    const [x, y] = [Math.floor(p[0] / 16), Math.floor(p[1] / 16)];
    const joins = (c) => !mine || dist(c, p) <= tight || shares(cornerRoutes.get(c), mine);
    // The nearest corner, not the first found: an end between two is not taken from the one it is on.
    let best = null;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const c of near.get(`${x + dx},${y + dy}`) ?? []) if (dist(c, p) <= snap && joins(c) && (!best || dist(c, p) < dist(best, p))) best = c;
    if (best) { if (mine) for (const r of mine) cornerRoutes.get(best).add(r); return best; }
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const w of welded.get(`${x + dx},${y + dy}`) ?? []) if (dist(w.p, p) <= snap && dist(w.c, p) <= 2 * snap && joins(w.c)) { if (mine) for (const r of mine) cornerRoutes.get(w.c).add(r); return w.c; }
    const c = [...p];
    near.set(cellOf(c), [...(near.get(cellOf(c)) ?? []), c]);
    cornerRoutes.set(c, new Set(mine));
    corners.push(c);
    return c;
  };
  // One place is one corner: ends at the very same point go to the same corner, whichever street
  // is read first. Else a point on the chain of welded ends reaches one corner for one street and,
  // read after a nearer corner exists, another for the next, and the links between them (each short,
  // each seeming to start and end at one corner) are all dropped, leaving a hole in the street.
  const placed = new Map();
  const weldEnd = (p, mine) => {
    const at = `${p[0]},${p[1]}`;
    if (placed.has(at)) return placed.get(at);
    const c = weld(p, mine);
    welded.set(cellOf(p), [...(welded.get(cellOf(p)) ?? []), { p: [...p], c }]);
    placed.set(at, c);
    return c;
  };
  paths.forEach((path, si) => {
    const mine = routesOf(si);
    path[0] = weldEnd(path[0], mine);
    path[path.length - 1] = weldEnd(path.at(-1), mine);
  });
  // Snapping can move originally neighboring ends to different, distant corners. Keep
  // their join when they carry the same service: a chain of short links must not become
  // a hole just because its two sides reached different bounded clusters of ends.
  if (onGap) {
    const cornerId = new Map(corners.map((c, i) => [c, i]));
    const linkKey = (a, b) => [cornerId.get(a), cornerId.get(b)].sort((x, y) => x - y).join('/');
    const linked = new Set(paths.map((path, si) => `${linkKey(path[0], path.at(-1))}|${streets[si].routes}`));
    const endsAt = new Map();
    const joins = [];
    paths.forEach((path, si) => {
      const st = streets[si];
      for (const end of [0, 1]) {
        const p = end ? st.path.at(-1) : st.path[0];
        const c = end ? path.at(-1) : path[0];
        const [x, y] = [Math.floor(p[0] / 16), Math.floor(p[1] / 16)];
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const other of endsAt.get(`${x + dx},${y + dy}`) ?? []) {
          if (other.si === si || c === other.c || dist(p, other.p) > snap || dist(c, other.c) <= Math.max(reach, 2 * snap)) continue;
          const on = streets[other.si];
          if (!st.routes || st.routes !== on.routes || st.cls !== on.cls || st.hw !== on.hw) continue;
          const k = `${linkKey(c, other.c)}|${st.routes}`;
          if (linked.has(k)) continue;
          linked.add(k);
          joins.push({ ...st, path: [c, other.c] });
        }
        const k = cellOf(p);
        endsAt.set(k, [...(endsAt.get(k) ?? []), { p, c, si }]);
      }
    });
    for (const join of joins) onGap(join);
  }
  const nearCorner = (p) => {
    const [x, y] = [Math.floor(p[0] / 16), Math.floor(p[1] / 16)];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const c of near.get(`${x + dx},${y + dy}`) ?? []) if (dist(c, p) <= snap) return c;
    return null;
  };
  // Every segment, by the squares of ground it passes over.
  const gridded = () => {
    const grid = new Map();
    paths.forEach((path, si) => {
      for (let i = 1; i < path.length; i++) {
        const [a, b] = [path[i - 1], path[i]];
        for (let x = Math.floor(Math.min(a[0], b[0]) / 16); x <= Math.floor(Math.max(a[0], b[0]) / 16); x++) {
          for (let y = Math.floor(Math.min(a[1], b[1]) / 16); y <= Math.floor(Math.max(a[1], b[1]) / 16); y++) {
            const k = `${x},${y}`;
            if (!grid.has(k)) grid.set(k, []);
            grid.get(k).push({ si, i });
          }
        }
      }
    });
    return grid;
  };
  let grid = gridded();
  // A loose end that stops within `reach` of another street is led to it: the gap would read as a slip of the pen.
  const ends = new Map();
  for (const path of paths) for (const c of new Set([path[0], path.at(-1)])) ends.set(c, (ends.get(c) ?? 0) + 1);
  const span = Math.ceil(reach / 16);
  paths.forEach((path, si) => {
    const total = length(path);
    for (const end of [0, 1]) {
      const tip = end ? path.at(-1) : path[0];
      const base = end ? path[0] : path.at(-1);
      if (ends.get(tip) !== 1 || tip === base) continue;
      const [x, y] = [Math.floor(tip[0] / 16), Math.floor(tip[1] / 16)];
      const seen = new Set([si]);
      let best = null;
      for (let dx = -span; dx <= span; dx++) for (let dy = -span; dy <= span; dy++) for (const o of grid.get(`${x + dx},${y + dy}`) ?? []) {
        if (seen.has(o.si)) continue;
        seen.add(o.si);
        const host = paths[o.si];
        // A short street is not bent back onto the street it has just left.
        if ((host[0] === base || host.at(-1) === base) && total < 2 * reach) continue;
        const hit = nearest(host, tip);
        if (hit.d <= reach && (!best || hit.d < best.d)) best = { ...hit, host };
      }
      if (!best) continue;
      // On the middle of the street, the corner is cut into it below. Where the street is about to
      // end there, it is not cut (too near its corner), so the end is led on to that corner itself.
      const fromEnd = Math.min(best.along, length(best.host) - best.along);
      if (best.d <= snap && fromEnd > snap) continue;
      const to = best.d <= snap ? (best.along <= snap ? best.host[0] : best.host.at(-1)) : weld(best.at);
      if (dist(to, tip) < 1e-9) continue;
      if (to === base) continue;
      if (end) path.push(to); else path.unshift(to);
    }
  });
  grid = gridded();
  const before = paths.map((path) => { const run = [0]; for (let i = 1; i < path.length; i++) run.push(run[i - 1] + dist(path[i - 1], path[i])); return run; });
  const cuts = paths.map(() => []);
  // A corner on the middle of a street: the street is cut there and passes through the corner.
  for (const c of corners) {
    const seen = new Set();
    const [x, y] = [Math.floor(c[0] / 16), Math.floor(c[1] / 16)];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const { si } of grid.get(`${x + dx},${y + dy}`) ?? []) {
      if (seen.has(si)) continue;
      seen.add(si);
      const path = paths[si];
      if (path[0] === c || path.at(-1) === c) continue;
      const hit = nearest(path, c);
      if (hit.d > snap || hit.along <= snap || hit.along >= before[si].at(-1) - snap) continue;
      // The corner is on the street: it moves to the first street it lies beside, so that
      // street stays straight, rather than the street bending out to it.
      if (!cuts.some((list) => list.some((cut) => cut.at === c))) [c[0], c[1]] = hit.at;
      cuts[si].push({ along: hit.along, at: c });
    }
  }
  // Two streets that cross: both are cut at the crossing.
  const crossings = new Map();
  for (const segs of grid.values()) {
    for (let m = 0; m < segs.length; m++) for (let n = m + 1; n < segs.length; n++) {
      const [s, t] = [segs[m], segs[n]];
      if (s.si === t.si) continue;
      const k = s.si < t.si ? `${s.si}/${s.i}/${t.si}/${t.i}` : `${t.si}/${t.i}/${s.si}/${s.i}`;
      if (crossings.has(k)) continue;
      const [a, b, c, d] = [paths[s.si][s.i - 1], paths[s.si][s.i], paths[t.si][t.i - 1], paths[t.si][t.i]];
      const den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
      if (Math.abs(den) < 1e-9) { crossings.set(k, null); continue; }
      const u = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den;
      const v = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den;
      crossings.set(k, u >= 0 && u <= 1 && v >= 0 && v <= 1 ? { s, t, u, v, at: lerp(a, b, u) } : null);
    }
  }
  for (const x of crossings.values()) {
    if (!x || nearCorner(x.at)) continue;
    const at = weld(x.at);
    for (const [g, f] of [[x.s, x.u], [x.t, x.v]]) cuts[g.si].push({ along: before[g.si][g.i - 1] + f * (before[g.si][g.i] - before[g.si][g.i - 1]), at });
  }
  const out = [];
  streets.forEach((st, si) => {
    const path = paths[si];
    const total = before[si].at(-1);
    const at = [{ along: 0, at: path[0] }];
    // A corner can move after a street is found to pass it. One that has moved out of reach, to
    // where a route of this street does not go, no longer bends the street through itself.
    const astray = (c) => guides && nearest(path, c).d > snap && String(st.routes).split(' ').some((r) => guides.get(r)?.every((g) => nearest(g, c).d > 2.5));
    for (const cut of cuts[si].sort((p, q) => p.along - q.along)) if (cut.at !== at.at(-1).at && cut.at !== path.at(-1) && !astray(cut.at)) at.push(cut);
    at.push({ along: total, at: path.at(-1) });
    for (let i = 1; i < at.length; i++) {
      const piece = at.length === 2 ? [...path] : partOf(path, at[i - 1].along, at[i].along);
      piece[0] = at[i - 1].at;
      piece[piece.length - 1] = at[i].at;
      // A link shorter than the reach of a corner, both ends at one corner, is the corner itself.
      if (piece[0] === piece.at(-1) && length(piece) <= 2 * snap) continue;
      out.push({ ...st, path: piece });
    }
  });
  return out;
}

/**
 * Where bus lines end. Each loose end (no other street meets it, and it stops on no rail
 * station's bar and no hall) is where a route turns round, and is led to a stop of its routes
 * when one is within `busEndMetres`; nothing is drawn on the end (#309). One with none of its
 * stops near is where the data stops short or wanders off a street: the run from it back to the
 * street it leaves goes, when shorter than `busSpurMetres`. Returns the streets and, as `ends`,
 * the points they were led to.
 */
export function termini(streets, stops, perMetre, bars = [], walls = []) {
  // With no stops to go by, every end is left as the data has it.
  if (!stops.length) return { streets, ends: [] };
  const key = (p) => `${Math.round(p[0])},${Math.round(p[1])}`;
  const near = (p) => [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => `${Math.round(p[0]) + dx},${Math.round(p[1]) + dy}`));
  const onPath = (p, path) => path.length > 1 ? nearest(path, p).d : dist(p, path[0]);
  const room = SIZES.busSnap + 1;
  let live = [...streets];
  const ends = [];
  const looseEnds = () => {
    const at = new Map();
    for (const st of live) for (const e of [st.path[0], st.path.at(-1)]) at.set(key(e), [...(at.get(key(e)) ?? []), st]);
    const out = [];
    for (const st of live) for (const end of [0, 1]) {
      const p = end ? st.path.at(-1) : st.path[0];
      if (near(p).reduce((n, k) => n + (at.get(k)?.length ?? 0), 0) > 1) continue;
      if (live.some((o) => o !== st && onPath(p, o.path) < 1.5)) continue;
      if (bars.some((b) => onPath(p, b) <= room + SIZES.rail[1])) continue;
      if (walls.some((w) => onPath(p, w.ring) <= room)) continue;
      // An end already led to its point is done: a line ended level with one stop isn't led on to the next.
      if (ends.some((e) => dist(e.at, p) < 0.5)) continue;
      out.push({ st, end, p });
    }
    return { out, at };
  };
  const reach = SIZES.busEndMetres * perMetre;
  const spur = SIZES.busSpurMetres * perMetre;
  for (let pass = 0; pass < 3; pass++) {
    const { out, at } = looseEnds();
    const gone = new Set();
    for (const x of out) {
      const mine = new Set(String(x.st.routes).split(' '));
      let stop = null;
      for (const s of stops) if (s.routes.some((r) => mine.has(r)) && dist(s.at, x.p) <= reach && (!stop || dist(s.at, x.p) < dist(stop.at, x.p))) stop = s;
      if (stop) {
        // A last stop behind the end (the line runs on past it, round its turning loop drawn
        // simpler) isn't led back to, which would double the line back on itself in a barb: the
        // line ends level with it instead (#102, the 120 at Eastlake / 124th).
        const path = x.st.path;
        const total = length(path);
        const back = x.end ? partOf(path, Math.max(0, total - SIZES.busBarbLook), total) : partOf(path, 0, Math.min(total, SIZES.busBarbLook)).reverse();
        const u = [back.at(-1)[0] - back[0][0], back.at(-1)[1] - back[0][1]];
        const w = [stop.at[0] - x.p[0], stop.at[1] - x.p[1]];
        const behind = Math.hypot(...u) > 1 && Math.hypot(...w) > 1 && (u[0] * w[0] + u[1] * w[1]) / (Math.hypot(...u) * Math.hypot(...w)) < SIZES.busBarbCos;
        const level = behind ? nearest(path, stop.at) : null;
        const past = level ? (x.end ? total - level.along : level.along) : 0;
        if (level && past > SIZES.busBarbMetres * perMetre) {
          // Farther past it, the bus runs on to turn (the 323 on Olympia Ave): the line ends at its tip.
          const to = ends.find((e) => dist(e.at, x.p) < 2 * SIZES.stopRing) ?? null;
          if (to) { if (CLASS_ORDER.indexOf(x.st.cls) > CLASS_ORDER.indexOf(to.cls)) to.cls = x.st.cls; to.routes = [...new Set([...String(to.routes).split(' '), ...mine])].join(' '); }
          else ends.push({ at: x.p, cls: x.st.cls, routes: x.st.routes });
          continue;
        }
        if (level && (x.end ? level.along : total - level.along) >= SIZES.busBarbLook) {
          x.st.path = x.end ? partOf(path, 0, level.along) : partOf(path, level.along, total);
          const to = ends.find((e) => dist(e.at, level.at) < 2 * SIZES.stopRing) ?? null;
          if (to) { if (CLASS_ORDER.indexOf(x.st.cls) > CLASS_ORDER.indexOf(to.cls)) to.cls = x.st.cls; to.routes = [...new Set([...String(to.routes).split(' '), ...mine])].join(' '); }
          else ends.push({ at: level.at, cls: x.st.cls, routes: x.st.routes });
          continue;
        }
        // Led on to the stop itself, so lines that end at one stop meet at one point.
        const to = ends.find((e) => dist(e.at, stop.at) < 2 * SIZES.stopRing) ?? null;
        const at = to ? to.at : stop.at;
        if (dist(at, x.p) >= 0.5) { if (x.end) x.st.path.push(at); else x.st.path.unshift(at); }
        if (to) { if (CLASS_ORDER.indexOf(x.st.cls) > CLASS_ORDER.indexOf(to.cls)) to.cls = x.st.cls; to.routes = [...new Set([...String(to.routes).split(' '), ...mine])].join(' '); }
        else ends.push({ at, cls: x.st.cls, routes: x.st.routes });
        continue;
      }
      // A stop of its routes a little farther off (its loop drawn simpler took the end that far from
      // it, up to busEndKeep) is still where it ends: the end is drawn as it is.
      if (stops.some((s) => s.routes.some((r) => mine.has(r)) && dist(s.at, x.p) <= reach + SIZES.busEndKeep * perMetre)) continue;
      // Back along the street from the loose end to the first corner where streets part.
      const run = [x.st];
      let far = length(x.st.path);
      let here = x.end ? x.st.path[0] : x.st.path.at(-1);
      let from = x.st;
      while (far < spur) {
        const next = near(here).flatMap((k) => at.get(k) ?? []).filter((o) => o !== from);
        if (next.length !== 1 || run.includes(next[0])) break;
        from = next[0];
        run.push(from);
        far += length(from.path);
        here = dist(from.path[0], here) < 1.5 ? from.path.at(-1) : from.path[0];
      }
      if (far < spur) for (const o of run) gone.add(o);
    }
    if (!gone.size) break;
    live = live.filter((st) => !gone.has(st));
    // A point set on a run that went goes with it.
    for (let i = ends.length - 1; i >= 0; i--) if (!live.some((st) => [st.path[0], st.path.at(-1)].some((q) => dist(q, ends[i].at) < 1))) ends.splice(i, 1);
  }
  return { streets: live, ends };
}

/**
 * Streets without stubs: a short run from a corner to an end where nothing else is (no
 * street, no hall's wall) reads as a barb on the street it leaves, not as a route.
 */
export function pruned(streets, stub, walls = []) {
  const key = (p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
  // The last steps of a street to a hall's wall are drawn as the street they carry on from: cut
  // at the wall, a few pixels of a busier street that ran on through the hall would be a blot.
  const ends = new Map();
  for (const st of streets) for (const p of new Set([key(st.path[0]), key(st.path.at(-1))])) ends.set(p, [...(ends.get(p) ?? []), st]);
  // Where several streets run those last steps from one corner, one is drawn: the one that
  // shares most routes with the streets it carries on from.
  const lastSteps = (st) => {
    if (length(st.path) >= stub) return null;
    const tips = [st.path[0], st.path.at(-1)];
    const wall = tips.findIndex((tip) => ends.get(key(tip)).length === 1 && walls.some((w) => nearest(w.ring, tip).d < 1));
    return wall < 0 ? null : key(tips[1 - wall]);
  };
  const said = new Set();
  for (const [k, list] of ends) {
    const steps = list.filter((st) => lastSteps(st) === k);
    if (steps.length < 2 || steps.length === list.length) continue;
    const on = new Set(list.filter((st) => !steps.includes(st)).flatMap((st) => String(st.routes).split(' ')));
    const shared = (st) => String(st.routes).split(' ').filter((r) => on.has(r)).length;
    steps.sort((x, y) => shared(y) - shared(x) || length(y.path) - length(x.path));
    for (const st of steps.slice(1)) said.add(st);
  }
  if (said.size) {
    streets = streets.filter((st) => !said.has(st));
    ends.clear();
    for (const st of streets) for (const p of new Set([key(st.path[0]), key(st.path.at(-1))])) ends.set(p, [...(ends.get(p) ?? []), st]);
  }
  let left = streets.map((st) => {
    if (length(st.path) >= stub) return st;
    const tips = [st.path[0], st.path.at(-1)];
    const wall = tips.findIndex((tip) => ends.get(key(tip)).length === 1 && walls.some((w) => nearest(w.ring, tip).d < 1));
    const others = wall < 0 ? [] : ends.get(key(tips[1 - wall])).filter((o) => o !== st);
    return others.length === 1 ? { ...st, cls: others[0].cls, hw: others[0].hw } : st;
  });
  for (let pass = 0; pass < 6; pass++) {
    const at = new Map();
    for (const st of left) for (const p of new Set([key(st.path[0]), key(st.path.at(-1))])) at.set(p, [...(at.get(p) ?? []), st]);
    const gone = new Set();
    const onWall = (tip) => walls.some((w) => nearest(w.ring, tip).d < 1);
    for (const st of left) {
      if (gone.has(st)) continue;
      // A scrap along a hall's wall, both ends on it and nothing else at either, goes too.
      if (length(st.path) < stub && [st.path[0], st.path.at(-1)].every((tip) => at.get(key(tip)).length === 1 && onWall(tip))) { gone.add(st); continue; }
      for (const end of [0, 1]) {
        const tip = end ? st.path.at(-1) : st.path[0];
        if (at.get(key(tip)).length !== 1 || onWall(tip)) continue;
        // Along the street from its loose end to the first corner where streets part.
        const run = [st];
        let far = length(st.path);
        let here = key(end ? st.path[0] : st.path.at(-1));
        while (far < stub && at.get(here).length === 2) {
          const next = at.get(here).find((o) => o !== run.at(-1));
          if (run.includes(next)) break;
          run.push(next);
          far += length(next.path);
          here = key(next.path[0]) === here ? key(next.path.at(-1)) : key(next.path[0]);
        }
        if (far < stub) for (const o of run) gone.add(o);
      }
    }
    if (!gone.size) break;
    left = left.filter((st) => !gone.has(st));
  }
  return left;
}

/**
 * Streets with each closed loop drawn as a hand would: where the way out and the way back
 * lie closer than `slim` they are one street down the middle, and a loop that never opens
 * wider than that is all one street, out to its far end.
 */
export function unlooped(streets, slim, speck) {
  const out = [];
  for (const st of streets) {
    if (st.path.length < 3 || dist(st.path[0], st.path.at(-1)) > 1.5) { out.push(st); continue; }
    const pts = resample([...st.path.slice(0, -1), st.path[0]], 2);
    const n = pts.length;
    // The way out and the way back are zipped together from the corner, each step taking
    // whichever next pair lies closest, so a side that wanders a little longer than the other
    // stays paired with it. The loop opens where the two first lie `slim` apart for longer than
    // three times that; a shorter bulge is drawn through.
    const all = [[0, n - 1, 0]];
    for (let [i, j] = [0, n - 1]; j - i > 2;) {
      const steps = [[i + 1, j - 1], [i + 1, j], [i, j - 1]].map(([a, b]) => [a, b, dist(pts[a], pts[b])]);
      [i, j] = steps.reduce((m, x) => (x[2] < m[2] - 0.01 ? x : m));
      all.push([i, j, dist(pts[i], pts[j])]);
    }
    let cut = all.length - 1;
    for (let k = 1, from = -1, run = 0; k < all.length; k++) {
      if (all[k][2] < slim) { from = -1; continue; }
      if (from < 0) { from = k; run = 0; }
      run += Math.max(dist(pts[all[k][0]], pts[all[k - 1][0]]), dist(pts[all[k][1]], pts[all[k - 1][1]]));
      if (run >= 3 * slim) { cut = from - 1; break; }
    }
    const pairs = all.slice(0, cut + 1);
    const [i, j] = pairs.at(-1);
    const mid = ([a, b]) => lerp(pts[a], pts[b], 0.5);
    const stick = pairs.map(mid);
    const eye = pts.slice(i, j + 1);
    let area = 0;
    for (let k = 0; k < eye.length; k++) { const [p, q] = [eye[k], eye[(k + 1) % eye.length]]; area += p[0] * q[1] - q[0] * p[1]; }
    if (j - i <= 2 || Math.abs(area) / (length(eye) || 1) < slim) {
      // Never opens wider than `slim`: all one street, out to its far end.
      const m = eye.length - 1;
      const rest = [];
      for (let k = 1; k <= m / 2; k++) rest.push(lerp(eye[k], eye[m - k], 0.5));
      out.push({ ...st, path: simplify([pts[0], ...stick.slice(1), ...rest], 0.3) });
      continue;
    }
    // A stick too short to draw is left as part of the loop.
    if (length(stick) < speck) { out.push(st); continue; }
    const join = stick.at(-1);
    out.push({ ...st, path: simplify([pts[0], ...stick.slice(1)], 0.3) });
    out.push({ ...st, path: simplify([join, ...eye, join], 0.3) });
  }
  return out;
}

/**
 * Streets with each loose end that stops at a bus station's wall drawn onto the wall, square:
 * route data stops where buses go indoors, and the last few yards of it wander.
 */
function walled(streets, walls) {
  if (!walls.length) return streets;
  const key = (p) => `${Math.round(p[0])},${Math.round(p[1])}`;
  const met = new Map();
  for (const st of streets) for (const p of [st.path[0], st.path.at(-1)]) met.set(key(p), (met.get(key(p)) ?? 0) + 1);
  const reach = SIZES.hallReach;
  // Where a street reaching a wall meets it: of straight on along the way it has come for the
  // last few blocks' worth, and the nearest point of the wall, whichever turns it less, so it
  // arrives without a hook.
  const onWall = (ring, pts) => {
    const tip = pts.at(-1);
    const near = nearest(ring, tip);
    const back = pointAlong([...pts].reverse(), Math.min(24, length(pts)));
    const d = dist(back, tip);
    if (d < 1) return near.at;
    const u = [(tip[0] - back[0]) / d, (tip[1] - back[1]) / d];
    let best = null;
    for (let i = 1; i < ring.length; i++) {
      const [a, b] = [ring[i - 1], ring[i]];
      const e = [b[0] - a[0], b[1] - a[1]];
      const den = u[0] * e[1] - u[1] * e[0];
      if (Math.abs(den) < 1e-9) continue;
      const t = ((a[0] - tip[0]) * e[1] - (a[1] - tip[1]) * e[0]) / den;
      const s = ((a[0] - tip[0]) * u[1] - (a[1] - tip[1]) * u[0]) / den;
      if (t >= -1 && s >= 0 && s <= 1 && (!best || t < best)) best = t;
    }
    if (best === null || best > Math.max(2 * near.d, near.d + 4)) return near.at;
    const ahead = [tip[0] + u[0] * best, tip[1] + u[1] * best];
    const turn = (q) => { const l = dist(tip, q); return l < 0.5 ? 0 : 1 - ((q[0] - tip[0]) * u[0] + (q[1] - tip[1]) * u[1]) / l; };
    return turn(near.at) <= turn(ahead) ? near.at : ahead;
  };
  // No street is drawn inside a hall: one that runs in stops at the wall it meets, and one that
  // runs through is two streets, each ending on its wall.
  const inside = (p, ring) => {
    let on = false;
    for (let i = 1; i < ring.length; i++) {
      const [a, b] = [ring[i - 1], ring[i]];
      if (a[1] > p[1] !== b[1] > p[1] && p[0] < a[0] + ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1])) on = !on;
    }
    return on;
  };
  const outside = [];
  for (const st of streets) {
    const pts = resample(st.path, 1);
    const ring = walls.map((w) => w.ring).find((r) => pts.some((p) => inside(p, r)));
    if (!ring) { outside.push(st); continue; }
    const within = pts.map((p) => inside(p, ring));
    const [first, last] = [within.indexOf(true), within.lastIndexOf(true)];
    // A street that only clips a hall's edge or corner is left as it is; one that runs on
    // through the room is cut at both walls, so the room reads whole.
    const across = !within[0] && !within.at(-1) && within.slice(first, last + 1).every(Boolean) && last - first < SIZES.hallReach;
    if (across) { outside.push(st); continue; }
    let run = [];
    const done = () => { if (run.length > 1 && length(run) > 1) outside.push({ ...st, path: simplify(run, 0.3) }); run = []; };
    for (let i = 0; i < pts.length; i++) {
      if (!within[i]) {
        // A street coming out of a hall leaves its wall the way it carries on.
        if (!run.length && i) run.push(onWall(ring, pts.slice(i, i + 9).reverse()));
        run.push(pts[i]);
      }
      else if (run.length) { run.push(onWall(ring, run)); done(); }
    }
    done();
  }
  streets = outside;
  met.clear();
  for (const st of streets) for (const p of [st.path[0], st.path.at(-1)]) met.set(key(p), (met.get(key(p)) ?? 0) + 1);
  return streets.map((st) => {
    let path = st.path;
    for (const end of [0, 1]) {
      const tip = end ? path.at(-1) : path[0];
      if (met.get(key(tip)) > 1) continue;
      const wall = walls.map((w) => w.ring).sort((a, b) => nearest(a, tip).d - nearest(b, tip).d)[0];
      if (nearest(wall, tip).d > reach) continue;
      // Back along the street to where it is clear of the wall, and past any gentle bend in
      // its last yards (a hook in the data, not a corner), then on to the wall.
      const v = end ? [...path] : [...path].reverse();
      const bend = (a, b, c) => {
        const [p, q] = [[b[0] - a[0], b[1] - a[1]], [c[0] - b[0], c[1] - b[1]]];
        const l = Math.hypot(...p) * Math.hypot(...q);
        return l ? Math.acos(Math.max(-1, Math.min(1, (p[0] * q[0] + p[1] * q[1]) / l))) : 0;
      };
      while (v.length > 2 && nearest(wall, v.at(-2)).d <= 3 * reach && ((t) => t > 0.07 && t < 0.5)(bend(...v.slice(-3)))) v.pop();
      const pts = resample(v, 2);
      while (pts.length > 2 && nearest(wall, pts.at(-1)).d <= reach) pts.pop();
      if (nearest(wall, pts.at(-1)).d > 3 * reach) continue;
      pts.push(onWall(wall, pts));
      path = simplify(end ? pts : pts.reverse(), 0.3);
    }
    return path === st.path ? st : { ...st, path };
  });
}

/**
 * A closed ring drawn as a room: the tightest rectangle round it, along its own lie, brought in
 * about its middle until it covers the ground the ring does. A surveyed outline has a notch
 * and a slant for every doorway and bay; at a sheet's size they read as a torn scrap.
 */
export function squared(ring) {
  let area = 0;
  for (let i = 1; i < ring.length; i++) area += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1];
  area = Math.abs(area) / 2;
  let best = null;
  for (let i = 1; i < ring.length; i++) {
    const d = dist(ring[i - 1], ring[i]);
    if (d < 1e-9) continue;
    const u = [(ring[i][0] - ring[i - 1][0]) / d, (ring[i][1] - ring[i - 1][1]) / d];
    const along = ring.map((p) => p[0] * u[0] + p[1] * u[1]);
    const across = ring.map((p) => p[1] * u[0] - p[0] * u[1]);
    const box = [Math.min(...along), Math.max(...along), Math.min(...across), Math.max(...across)];
    const size = (box[1] - box[0]) * (box[3] - box[2]);
    if (!best || size < best.size) best = { u, box, size };
  }
  if (!best || !best.size || !area) return ring;
  const { u, box } = best;
  const k = Math.sqrt(area / best.size);
  const mid = [(box[0] + box[1]) / 2, (box[2] + box[3]) / 2];
  const half = [((box[1] - box[0]) / 2) * k, ((box[3] - box[2]) / 2) * k];
  const at = (a, c) => [(mid[0] + a * half[0]) * u[0] - (mid[1] + c * half[1]) * u[1], (mid[0] + a * half[0]) * u[1] + (mid[1] + c * half[1]) * u[0]];
  return [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), at(-1, -1)];
}

/**
 * The halls of bus stations wide enough to draw on this sheet, `{ id, name, ring }` in pixels
 * (the ring closed). Streets end on a hall's wall: it is where their buses go.
 */
export function halls(terminals, sheet) {
  const out = [];
  for (const f of terminals?.features ?? []) {
    const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [];
    for (const rings of polygons) {
      const ring = rings[0].map((c) => toPx(c, sheet.zoom));
      if (dist(ring[0], ring.at(-1)) > 1e-6) ring.push(ring[0]);
      let area = 0;
      for (let i = 1; i < ring.length; i++) area += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1];
      // How wide it is: its area over its longest reach, in this drawing's pixels and in
      // metres on the ground (the same width at any zoom, so a real room is drawn from
      // hallFrom however few pixels wide it is there: #568).
      const far = Math.max(...ring.map((p) => Math.max(...ring.map((q) => dist(p, q)))));
      const wide = Math.abs(area) / 2 / (far || 1);
      const wideMetres = wide * metresPerPixel(toLonLat(ring[0], sheet.zoom)[1], sheet.zoom);
      if (wide >= SIZES.hallWide || (sheet.zoom >= SIZES.hallFrom && wideMetres >= SIZES.hallMinMetres)) out.push({ id: f.properties.id, name: f.properties.name, underground: !!f.properties.underground, ring: squared(ring) });
    }
  }
  return out;
}

/** A hall's long axis: through its middle, the way its longest wall runs, three fifths of its length, reading left to right. */
export function hallAxis(ring) {
  let wall = [ring[0], ring[1]];
  for (let i = 1; i < ring.length; i++) if (dist(ring[i - 1], ring[i]) > dist(...wall)) wall = [ring[i - 1], ring[i]];
  const d = dist(...wall) || 1;
  let u = [(wall[1][0] - wall[0][0]) / d, (wall[1][1] - wall[0][1]) / d];
  if (u[0] < 0) u = [-u[0], -u[1]];
  const along = ring.map((p) => p[0] * u[0] + p[1] * u[1]);
  const across = ring.map((p) => p[1] * u[0] - p[0] * u[1]);
  const [a, c] = [(Math.min(...along) + Math.max(...along)) / 2, (Math.min(...across) + Math.max(...across)) / 2];
  const len = Math.max(...along) - Math.min(...along);
  return [-0.3, 0.3].map((k) => [(a + len * k) * u[0] - c * u[1], (a + len * k) * u[1] + c * u[0]]);
}

/**
 * Streets as they run on through their corners. A street is cut into a piece at every corner;
 * at each corner the pieces pair off with the one most nearly straight ahead, and pieces paired
 * end to end are one street. Returns `{ chain, paths }` for each: its pieces' indices in order,
 * and their paths, each turned to run on from the one before.
 */
export function through(streets) {
  const key = (p) => `${Math.round(p[0])},${Math.round(p[1])}`;
  const at = new Map();
  streets.forEach((st, i) => { for (const end of [0, 1]) { const k = key(end ? st.path.at(-1) : st.path[0]); at.set(k, [...(at.get(k) ?? []), { i, end }]); } });
  const away = (st, end) => {
    const [a, b] = end ? [st.path.at(-1), pointAlong([...st.path].reverse(), 6)] : [st.path[0], pointAlong(st.path, 6)];
    const d = dist(a, b) || 1;
    return [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
  };
  // At each corner the pieces pair off with the one most nearly straight ahead.
  const on = new Map();
  for (const meet of at.values()) {
    const pairs = [];
    for (let a = 0; a < meet.length; a++) for (let b = a + 1; b < meet.length; b++) {
      if (meet[a].i === meet[b].i) continue;
      const [u, v] = [away(streets[meet[a].i], meet[a].end), away(streets[meet[b].i], meet[b].end)];
      const straight = -(u[0] * v[0] + u[1] * v[1]);
      if (straight > 0.8) pairs.push({ a: meet[a], b: meet[b], straight });
    }
    const used = new Set();
    for (const { a, b } of pairs.sort((x, y) => y.straight - x.straight)) {
      const [ka, kb] = [`${a.i}/${a.end}`, `${b.i}/${b.end}`];
      if (used.has(ka) || used.has(kb)) continue;
      used.add(ka).add(kb);
      on.set(ka, b);
      on.set(kb, a);
    }
  }
  const seen = new Set();
  const out = [];
  const walk = (i, end, list) => {
    // From piece `i`, leaving by its `end`: the pieces after it, in order.
    for (let next = on.get(`${i}/${end}`); next && !seen.has(next.i); next = on.get(`${next.i}/${next.end ? 0 : 1}`)) { seen.add(next.i); list.push(next.i); }
    return list;
  };
  streets.forEach((_, i) => {
    if (seen.has(i)) return;
    seen.add(i);
    const chain = [...walk(i, 0, []).reverse(), i, ...walk(i, 1, [])];
    // Each piece turned to run on from the one before.
    const paths = [];
    chain.forEach((j, n) => {
      let path = streets[j].path;
      const next = n === 0 && chain.length > 1 ? streets[chain[1]].path : null;
      const far = (p, q) => Math.min(dist(p, q[0]), dist(p, q.at(-1)));
      if (next ? far(path[0], next) < far(path.at(-1), next) : n > 0 && dist(path.at(-1), paths[n - 1].at(-1)) < dist(path[0], paths[n - 1].at(-1))) path = [...path].reverse();
      paths.push(path);
    });
    out.push({ chain, paths });
  });
  return out;
}

/** A list's identity for a wider drawing's prior: one token order however the rows, commas
 * or non-breaking spaces spell it. Routes are already in `inOrder`, and a street name is
 * keyed the same way `labelRuns` keys its run (`inOrder` of its words), so a copy matches. */
const priorKey = (text) => inOrder(String(text).replace(/\u00a0/g, ' ').split(/[\s,]+/).filter(Boolean)).join(' ');

// A label's box as the page draws it, for the route-list gap and station-name checks below
// (the same geometry qa/1100-count.mjs measures: a box `w` by `h` turned `angle` radians).
const labelCorners = ({ x, y, w, h, angle }) => {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]
    .map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]);
};
const boxAxis = (pts, [ax, ay]) => pts.map(([x, y]) => x * ax + y * ay);
const boxesTouch = (a, b) => {
  const [ca, cb] = [labelCorners(a), labelCorners(b)];
  for (const pts of [ca, cb]) {
    for (let i = 0; i < 4; i++) {
      const [p, q] = [pts[i], pts[(i + 1) % 4]];
      const ax = [-(q[1] - p[1]), q[0] - p[0]];
      const [a0, a1] = [Math.min(...boxAxis(ca, ax)), Math.max(...boxAxis(ca, ax))];
      const [b0, b1] = [Math.min(...boxAxis(cb, ax)), Math.max(...boxAxis(cb, ax))];
      if (a1 <= b0 + 1e-9 || b1 <= a0 + 1e-9) return false;
    }
  }
  return true;
};
const boxSpan = (box) => {
  const cs = labelCorners(box), xs = cs.map((p) => p[0]), ys = cs.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
const boxesGap = (a, b) => {
  const [A, B] = [boxSpan(a), boxSpan(b)];
  return Math.hypot(Math.max(B[0] - A[2], 0, A[0] - B[2]), Math.max(B[1] - A[3], 0, A[1] - B[3]));
};

/**
 * Where streets carry their label, each a stretch of street for the label to run along. A
 * label is the street's whole list of routes, never part of one. Pieces that carry straight on
 * from each other are one street (through), and along it neighbours with the same list are one
 * run. A run long enough for its list is labelled, the longest first, no two labels of a street
 * closer than `every`. A label sits within one block where a block holds it, and runs on across
 * cross streets only where none does. Returns `{ path, rows, routes, cls, n }` for each;
 * `width(street, rows)` is the room a list needs in one row or stacked in two, and
 * `ok(path, rows, run)` can turn a stretch down (no room beside it); `run` is the
 * label's own run, so a caller can tell the street it names from the ones around it. With `slide`, a label turned
 * down where it would sit is moved along its run, a few pixels at a time, nearest first and
 * within a block before across one, to the first place `ok` takes. With `repeats: { apart,
 * share }`, a label is left off where at least `share` of its routes are already named by
 * labels within `apart` pixels of it (route lists: the same numbers do not repeat block after
 * block); labels are weighed as they are set, so the first to claim a number keeps it.
 */
export function labelRuns(streets, every, width = () => 0, ok = () => true, { slide = false, shorter = null, expand = null, clear = () => true, repeats = null, prior = null, gap = 0, measure = null, avoid = null } = {}) {
  const out = [];
  // Every route list set, with its screen box, so no two different lists sit nearer than
  // `gap` and no list lands on a station name (the page draws these labels at their places).
  // The set boxes in a screen grid, so a list is checked against the few near it, not all of them.
  const CELL = 96;
  const cellsOf = (box, pad = 0) => {
    const [x0, y0, x1, y1] = boxSpan(box);
    const out = [];
    for (let gx = Math.floor((x0 - pad) / CELL); gx <= Math.floor((x1 + pad) / CELL); gx++)
      for (let gy = Math.floor((y0 - pad) / CELL); gy <= Math.floor((y1 + pad) / CELL); gy++) out.push(`${gx},${gy}`);
    return out;
  };
  const placedGrid = new Map();
  const keepPlaced = (box, list) => {
    const o = { box, list };
    for (const k of cellsOf(box)) placedGrid.set(k, [...(placedGrid.get(k) ?? []), o]);
  };
  const nearPlaced = (box, pad) => {
    const seen = new Set();
    for (const k of cellsOf(box, pad)) for (const o of placedGrid.get(k) ?? []) seen.add(o);
    return seen;
  };
  // A route list reads at a glance up to this many numbers; a street carrying more is
  // lettered in pieces along it (place, below) instead of one wall of digits.
  const MAX_LIST = 6;
  const named = [];
  const list = (st) => inOrder(String(st.routes).split(' ')).join(' ');
  for (const { chain, paths } of through(streets)) {
    // Runs of one list, each with where it starts along the street.
    const runs = [];
    let along = 0;
    chain.forEach((j, n) => {
      const len = length(paths[n]);
      const last = runs.at(-1);
      if (last && last.list === list(streets[j])) { last.pieces.push({ from: last.len, len }); last.len += len; last.path.push(...paths[n].slice(1)); last.of.push(streets[j]); }
      else runs.push({ list: list(streets[j]), at: along, len, path: [...paths[n]], pieces: [{ from: 0, len }], of: [streets[j]] });
      along += len;
    });
    const set = [];
    // Each placed label's glyph stretch along the street, where a homeless label's
    // glyph must not run into one already placed (#321).
    const glyphs = [];
    const place = (run, { coverage = false, covered = null } = {}) => {
      const top = run.of.reduce((a, b) => (CLASS_ORDER.indexOf(b.cls) > CLASS_ORDER.indexOf(a.cls) ? b : a));
      // One street's list is split into pieces that each read at a glance (no list over
      // MAX_LIST numbers); the copies along the run take the pieces in turn, so every
      // route the street carries is still named, and none is left out of the wall.
      const whole = run.list.split(' ').filter(Boolean);
      // A piece must fit the run it is set on: when six numbers do not, the street is cut
      // into shorter pieces, down to what its room holds (never a size picked by hand).
      let each = MAX_LIST;
      if (whole.length > MAX_LIST) while (each > 1) {
        const probe = { ...top, routes: whole.slice(0, each).join(' ') };
        if ([1, 2].some((r) => run.len >= width(probe, r))) break;
        each--;
      }
      const pieces = whole.length > each ? Array.from({ length: Math.ceil(whole.length / each) }, (_, i) => whole.slice(i * each, (i + 1) * each)) : [whole];
      const runKey = {};
      const split = pieces.length > 1;
      const placedRoutes = new Set();
      // In one row where the run holds the list that way; in two, stacked, where it holds it too.
      const rowsFor = (list) => [1, 2].filter((r) => run.len >= width({ ...top, routes: list }, r));
      // One try at setting `list` in `rows` rows, as near `want` along the run as it fits.
      // True once it is set; every later try keeps off it (set, placed, glyphs below).
      const attempt = (list, rows, want, most = Infinity) => {
        const label = { ...top, routes: list };
        const need = width(label, rows);
        // A little slack past the figures, so the page's own measure of them still fits.
        const span = Math.min(run.len, need * 1.15);
        let why = null;
        const was = out.length;
        const blocks = run.pieces.filter((q) => q.len >= span).sort((a, b) => Math.abs(a.from + a.len / 2 - want) - Math.abs(b.from + b.len / 2 - want));
        const [lo, hi] = blocks.length ? [blocks[0].from, blocks[0].from + blocks[0].len] : [0, run.len];
        const first = Math.min(hi - span / 2, Math.max(lo + span / 2, want));
        // A copy of this list on the wider drawing (#331): where it stood there is within half
        // this drawing's spacing of the free choice, try that same place first, so a shared copy
        // keeps one place across the band edge instead of jumping to a fresh chainage. It goes
        // through every check below like any other try; where it no longer fits, the drawing's
        // own choice is the fallback and nothing is lost (the snap is within half a spacing).
        let snap = null;
        if (prior) {
          let best = null;
          for (const a of prior.get(priorKey(list)) ?? []) {
            const near = nearest(run.path, a);
            if (near.d > 2) continue;
            const d = Math.abs(near.along - first);
            if (d * 2 <= every && (!best || d < best.d)) best = { d, mid: near.along };
          }
          // Keep it inside the block this drawing already chose: the prior may adjust the
          // chainage along that block, never relocate the list to another one and take
          // room a street name there needed (a lost name is worse than a moved list).
          if (best && best.mid >= lo + span / 2 && best.mid <= hi - span / 2) snap = best.mid;
        }
        // Where it may go: its place, then (sliding) every few pixels of each block that holds it,
        // nearest first, then anywhere along the run.
        const tries = snap == null ? [first] : [snap, first];
        if (slide || split) {
          const along = (from, to) => { const xs = []; for (let x = from; x <= to + 1e-6; x += SIZES.labelSlide) xs.push(x); if (xs.at(-1) < to - 1e-6) xs.push(to); return xs; };
          const near = (xs) => xs.sort((x, y) => Math.abs(x - want) - Math.abs(y - want));
          tries.push(...near(blocks.flatMap((q) => along(q.from + span / 2, q.from + q.len - span / 2))), ...near(along(span / 2, run.len - span / 2)));
          // A retry after the main pass keeps only the positions nearest where it wants to be:
          // the whole run is thousands of tries and a short leftover gains little from the far ones.
          if (tries.length > most) tries.length = most;
        }
        for (const mid of tries) {
          const at = run.at + mid;
          if (coverage) {
            // A homeless label (#321) may stand within `every` of a neighbour, but
            // only where its glyph carries every route it names and its figures
            // clear the neighbours' glyphs, so it belongs to the street it is on.
            if (glyphs.some(([a, b]) => at - span / 2 < b + 4 && a - 4 < at + span / 2)) continue;
            const seen = new Set();
            run.pieces.forEach((q, k) => {
              if (q.from < mid + span / 2 && q.from + q.len > mid - span / 2) String(run.of[k]?.routes ?? '').split(/[ ,]+/).forEach((r) => seen.add(r));
            });
            if (String(covered ?? run.list).split(' ').some((r) => !seen.has(r))) continue;
          } else {
            const blocker = set.find((o) => (o.runKey === runKey
              // Pieces of one street may sit closer than a repeat: their boxes must not touch,
              // and at least `gap` apart where the caller measures them.
              ? Math.abs(o.at - at) < (o.need + need) / 2 + gap
              : Math.abs(o.at - at) < every));
            if (blocker) { why = `clash:${blocker.list}`; continue; }
          }
          let path = partOf(run.path, mid - span / 2, mid + span / 2);
          if (path.length < 2) { why ??= 'short-path'; continue; }
          // Read left to right; a stretch straight up the sheet, bottom to top.
          const [a, b] = [path[0], path.at(-1)];
          if (a[0] > b[0] + 1e-6 || (Math.abs(a[0] - b[0]) <= 1e-6 && a[1] < b[1])) path = [...path].reverse();
          // Stacked rows are set straight, so they go only where the street is.
          if (rows > 1 && path.some((q) => toSegment(q, path[0], path.at(-1)).d > 2)) { why ??= 'bend'; continue; }
          if (!ok(path, rows, run)) { why ??= 'street'; continue; }
          if (coverage && !clear(path, rows)) { why ??= 'coverage-clear'; continue; }
          // Measured on screen where the page will draw it: a list keeps off every station
          // name and `gap` from every different list, whatever street each is on.
          let box = null;
          if (measure) {
            box = measure(path, rows, list, need);
            if (avoid?.some((a) => boxesTouch(box, a))) { why ??= 'name'; continue; }
            if (gap > 0) {
              const hit = [...nearPlaced(box, gap)].find((o) => (o.list === list ? boxesTouch(box, o.box) : boxesTouch(box, o.box) || boxesGap(box, o.box) < gap));
              if (hit) { why ??= `box:${hit.list}`; continue; }
            }
          }
          // The same numbers do not repeat within sight of each other: where every route
          // this list names is already named by a label nearby, it is left off (repeats).
          if (repeats) {
            const here = pointAlong(run.path, mid);
            const tokens = list.split(' ').filter(Boolean);
            const near = new Set();
            for (const o of named) if (dist(o.at, here) <= repeats.apart) for (const t of o.tokens) near.add(t);
            if (tokens.length && tokens.filter((t) => near.has(t)).length / tokens.length >= (repeats.share ?? 1)) { why ??= 'repeat'; continue; }
            named.push({ at: here, tokens });
          }
          set.push({ at, span, need, list, runKey });
          if (box) keepPlaced(box, list);
          glyphs.push([at - span / 2, at + span / 2]);
          out.push({ path, rows, routes: list, cls: top.cls, ...timesOf(top), homeless: coverage, n: Math.max(...run.of.map((o) => o.n ?? 0)), ...(split ? { full: whole.length } : {}), run: { path: run.path, pieces: run.pieces, mid } });
          return true;
        }
        if (out.length === was && split && process.env.PLACEMENT_LOG) { const pt = pointAlong(run.path, first); console.error(`BLOCKED\t${list}\t${Math.round(pt[0])},${Math.round(pt[1])}\t${why ?? 'none'}`); }
        return false;
      };
      const count = Math.max(pieces.length, Math.floor(run.len / every));
      for (let c = 0; c < count; c++) {
        const piece = pieces[c % pieces.length];
        const list = piece.join(' ');
        const want = (run.len * (c + 0.5)) / count;
        if (rowsFor(list).some((rows) => attempt(list, rows, want))) for (const t of piece) placedRoutes.add(t);
      }
      // Whatever of the run's routes no piece named (a blocked piece, or a run too short for
      // all of them) is tried again in shorter pieces, down to one number: a route is left
      // nameless only where nothing fits it anywhere on its street.
      let left = split ? whole.filter((r) => !placedRoutes.has(r)) : [];
      // A few short retries only: enough to pick up a blocked piece's routes beside the ones
      // that placed, without sliding the whole run once per route of a long list.
      for (let round = 0; left.length && round < 8; round++) {
        let took = 0;
        for (let take = Math.min(MAX_LIST, left.length); take >= 1 && !took; take--) {
          const list = left.slice(0, take).join(' ');
          if (rowsFor(list).some((rows) => attempt(list, rows, run.len / 2, 240))) took = take;
        }
        if (took) { for (const t of left.slice(0, took)) placedRoutes.add(t); left = left.slice(took); }
        else left = left.slice(1);
      }
    };
    // A list that can't be set anywhere on its run may still be set in a shorter form (`shorter`).
    const setRun = (run) => {
      const before = out.length;
      place(run);
      const short = out.length === before && shorter ? shorter(run.list) : run.list;
      if (short !== run.list) place({ ...run, list: short });
    };
    // A street's split pieces claim their places first, the one naming the most routes ahead
    // of the rest: a short piece of a long list must not give way to a one-route run that can
    // slide elsewhere (#1100). Everything else keeps the longest-first order (#321).
    const routesIn = (r) => r.list.split(' ').filter(Boolean).length;
    const priority = (a, b) => {
      const [ap, bp] = [routesIn(a) > MAX_LIST, routesIn(b) > MAX_LIST];
      if (ap !== bp) return ap ? -1 : 1;
      return ap ? routesIn(b) - routesIn(a) || b.len - a.len : b.len - a.len;
    };
    for (const run of [...runs].sort(priority)) setRun(run);
    // Where routes join and leave a street block by block (downtown's one-way pairs), no run of
    // one list may hold it. There a label runs on across runs and lists every route on the
    // stretch it is lettered along, grown from the longest unlabelled run a run at a time,
    // taking the neighbour that adds the fewest routes, until the stretch holds its list.
    const union = (lo, hi) => inOrder([...new Set(runs.slice(lo, hi + 1).flatMap((r) => r.list.split(' ')))]).join(' ');
    const span = (lo, hi) => runs.slice(lo, hi + 1).reduce((s, r) => s + r.len, 0);
    // One row along the street where the stretch can grow to hold it, as every other street reads;
    // two stacked only where it can't.
    const fits = (lo, hi, rows, form) => span(lo, hi) >= width({ routes: form(union(lo, hi)) }, rows);
    const grow = (from, rows, form) => {
      let [lo, hi] = [from, from];
      while (!fits(lo, hi, rows, form)) {
        const ways = [lo > 0 && [lo - 1, hi], hi < runs.length - 1 && [lo, hi + 1]].filter(Boolean);
        if (!ways.length) return null;
        [lo, hi] = ways.sort((x, y) => union(...x).length - union(...y).length || span(...y) - span(...x))[0];
      }
      return [lo, hi];
    };
    // Each seed with its list in full, and where that sets nothing, in its shorter form.
    const forms = [(list) => list, ...(shorter ? [shorter] : [])];
    const grownPlace = (seed, opts = {}) => {
      const before = out.length;
      for (const form of forms) {
        const [lo, hi] = grow(runs.indexOf(seed), 1, form) ?? grow(runs.indexOf(seed), 2, form) ?? [];
        if (lo === undefined || lo === hi) continue;
        const part = runs.slice(lo, hi + 1);
        place({
          list: form(union(lo, hi)), at: part[0].at, len: span(lo, hi),
          path: part.flatMap((r, k) => (k ? r.path.slice(1) : r.path)),
          pieces: part.flatMap((r) => r.pieces.map((q) => ({ from: q.from + r.at - part[0].at, len: q.len }))),
          of: part.flatMap((r) => r.of),
        }, { ...opts, covered: union(lo, hi) });
        if (out.length > before) return true;
      }
      return false;
    };
    for (const seed of [...runs].sort((a, b) => b.len - a.len)) {
      if (set.some((o) => Math.abs(o.at - (seed.at + seed.len / 2)) < every)) continue;
      grownPlace(seed);
    }
    // A run no label sits on, whose place is within `every` of a neighbour's, is
    // homeless (#321): the spacing leaves it nowhere, though its own stretch may
    // carry its whole list clear of the neighbour's glyph. It is set grown, with
    // coverage (place, above), only after every spaced label is placed.
    for (const seed of [...runs].sort((a, b) => b.len - a.len)) {
      if (glyphs.some(([a, b]) => a < seed.at + seed.len && seed.at < b)) continue;
      if (!set.some((o) => Math.abs(o.at - (seed.at + seed.len / 2)) < every)) continue;
      grownPlace(seed, { coverage: true });
    }
  }
  // A list set beside a fuller list would read as the street's whole list: mark it with
  // the routes it leaves out (`+N` on the page). Measured where each is actually set, in
  // the drawing's pixels, so a grown list counts at its own place and two lists on
  // neighbouring lines of one street are read together.
  const routeSet = (text) => new Set(String(expand ? expand(text) : text).split(' ').filter(Boolean));
  const middle = (q) => pointAlong(q.path, length(q.path) / 2);
  for (const q of out) {
    const own = routeSet(q.routes), at = middle(q), more = new Set();
    for (const o of out) {
      if (o === q) continue;
      const other = routeSet(o.routes);
      if (other.size <= own.size || [...own].some((r) => !other.has(r))) continue;
      if (dist(at, middle(o)) > SIZES.busLabelNear) continue;
      for (const r of other) if (!own.has(r)) more.add(r);
    }
    // A piece of a split list is complete for its own subset: it does not count the
    // rest, because the pieces together carry the street's whole list (#1100).
    if (!q.full && more.size) q.omitted = more.size;
  }
  return out;
}

// Whether any segment of `path` comes nearer `p` than `d` (nearest(path, p).d < d), stopping at the
// first that does. A segment whose box is more than d + 1 px from p can't, so it isn't measured.
function nearerThan(path, p, d) {
  const far = d + 1;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    if (p[0] < Math.min(a[0], b[0]) - far || p[0] > Math.max(a[0], b[0]) + far || p[1] < Math.min(a[1], b[1]) - far || p[1] > Math.max(a[1], b[1]) + far) continue;
    if (toSegment(p, a, b).d < d) return true;
  }
  return false;
}

// Streets filed by the cells their points fall in. `near(box)` gives, in their order in `streets`,
// every street with a point in a cell the box touches: all that have a point inside it, and a few more.
export function streetIndex(streets, size = 64) {
  const cells = new Map();
  streets.forEach((st, i) => {
    for (const p of st.path) {
      const k = `${Math.floor(p[0] / size)},${Math.floor(p[1] / size)}`;
      const here = cells.get(k) ?? cells.set(k, []).get(k);
      if (here.at(-1) !== i) here.push(i);
    }
  });
  const near = (box) => {
    const found = new Set();
    for (let x = Math.floor(box[0] / size); x <= Math.floor(box[2] / size); x++) {
      for (let y = Math.floor(box[1] / size); y <= Math.floor(box[3] / size); y++) for (const i of cells.get(`${x},${y}`) ?? []) found.add(i);
    }
    return [...found].sort((a, b) => a - b).map((i) => streets[i]);
  };
  return { near };
}

/**
 * Which side of its street a block's route numbers go on: 1 for the side above the upright
 * figures (as the page sets them by default), -1 for the side below, 0 where neither has room.
 * A side is crowded where another street runs within the figures' reach of the street along
 * a quarter or more of the block (a parallel street, the other half of a one-way pair): there
 * the numbers would sit on that street. The page sets figures upright, so which side is above
 * them follows the way the block runs across the screen.
 */
function sideCrowding(street, streets, size, rows = 1, index = null) {
  const len = length(street.path);
  // Near its corners a block meets its cross streets; a short block is judged at its middle.
  const margin = Math.min(size + 2, len / 2);
  const a = street.path[0];
  const b = street.path.at(-1);
  // Upright: figures run left to right, so a block running leftward is read from its far end.
  const run = a[0] > b[0] ? [a[0] - b[0], a[1] - b[1]] : [b[0] - a[0], b[1] - a[1]];
  const l = Math.hypot(...run) || 1;
  const up = [run[1] / l, -run[0] / l];
  // The figures' height off the street: one row, or two stacked.
  const reach = [2.5, 2.5 + (0.72 + SIZES.busRowHeight * (rows - 1)) * size + 2];
  const box = street.path.reduce((m, p) => [Math.min(m[0], p[0]), Math.min(m[1], p[1]), Math.max(m[2], p[0]), Math.max(m[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
  const pad = reach[1] + 2;
  const inside = (o) => o !== street && o.path.some((p) => p[0] > box[0] - pad && p[0] < box[2] + pad && p[1] > box[1] - pad && p[1] < box[3] + pad);
  // With an index of `streets` (streetIndex), only the streets with a point near the block are tested.
  const others = index ? index.near([box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad]).filter(inside) : streets.filter(inside);
  // Every 2 px across the band the lettering takes, not a few samples of it: a street
  // between two samples is still under the figures (a two-row stack spans 20 px, and
  // its neighbour 7 px off the middle fell between the old probes).
  const band = [];
  for (let r = reach[0]; r < reach[1]; r += 2) band.push(r);
  band.push(reach[1]);
  const crowded = (sign) => {
    let hits = 0;
    let probes = 0;
    for (let at = margin; at <= len - margin; at += 3) {
      const p = pointAlong(street.path, at);
      probes++;
      if (band.some((r) => {
        const q = [p[0] + sign * up[0] * r, p[1] + sign * up[1] * r];
        return others.some((o) => nearerThan(o.path, q, 1.5));
      })) hits++;
    }
    return probes && hits / probes >= 0.25;
  };
  return crowded;
}

/** The sides of its street a block's lettering can take at this zoom: 1, -1, both, or neither. */
export function labelFeasibleSides(street, streets, size, rows = 1, index = null) {
  const crowded = sideCrowding(street, streets, size, rows, index);
  const feasible = [];
  if (!crowded(1)) feasible.push(1);
  if (!crowded(-1)) feasible.push(-1);
  return feasible;
}

export function labelSide(street, streets, size, rows = 1, index = null, preferred = 0) {
  const crowded = sideCrowding(street, streets, size, rows, index);
  // A side chosen across zooms (#331) wins wherever it is clear here; where it is
  // crowded, the clear side is taken and the caller records why it left the chosen one.
  if (preferred === -1) {
    if (!crowded(-1)) return -1;
    return crowded(1) ? 0 : 1;
  }
  if (!crowded(1)) return 1;
  return crowded(-1) ? 0 : -1;
}

/**
 * The bus stops a sheet draws as rings. A stop the build counted as a bus station's is left
 * off (its hall stands for it), and so is one only trains call at (its station's bar does).
 */
export function busStops(stops, routes) {
  if (!stops) return [];
  const rail = new Set(routes.features.filter((f) => f.properties.mode === 'rail').map((f) => f.properties.route));
  return stops.features.filter((f) => {
    const q = f.properties;
    const served = String(q.lines ?? q.routes ?? '').split(/[ ,]+/).filter(Boolean);
    return !q.terminal && served.some((r) => !rail.has(r));
  });
}

/** The street a stop is on, from its name ("S Broadway & W Florida Ave" is on S Broadway); none for a station's gate. */
export function stopStreet(name) {
  const m = String(name).replace(/\s*\[[^\]]*\]/g, '').match(/^(.+?) & /);
  return m ? m[1].trim() : null;
}

// A street's kind at the end of its name ("Ave"), which RTD's stop names sometimes leave off
// ("Colfax & Elati" beside "Colfax Ave & Bannock").
const STREET_KIND = / (Ave|St|Blvd|Pkwy|Rd|Dr|Pl|Ct|Ln|Hwy|Cir|Way|Trl|Ter|Loop)$/;
// Each street name RTD's stops give without its kind, to the commonest form with it, for one
// sheet's stops: a sheet names a street one way (#174, "Colfax" beside "Colfax Ave").
const fullForms = new WeakMap();
function fullForm(stops) {
  if (fullForms.has(stops)) return fullForms.get(stops);
  const counts = new Map();
  for (const s of stops) if (s.street && STREET_KIND.test(s.street)) {
    const bare = s.street.replace(STREET_KIND, '');
    const forms = counts.get(bare) ?? counts.set(bare, new Map()).get(bare);
    forms.set(s.street, (forms.get(s.street) ?? 0) + 1);
  }
  const full = new Map([...counts].map(([bare, forms]) => [bare, [...forms].sort((a, b) => b[1] - a[1])[0][0]]));
  fullForms.set(stops, full);
  return full;
}

/**
 * The street a labelled run is on, from the stops beside it that its routes serve: the name most
 * of them give (a "S" or "W" before it, or an "Ave" after it left off, doesn't make another
 * street), in its commonest form with its kind ("Colfax Ave", not "Colfax"). None where fewer
 * than two stops agree, or under 60% of them do. `stops` are `{ at, routes, street }` in the
 * sheet's pixels.
 */
export function runStreet(run, stops, reach, ahead = 0) {
  const mine = new Set(String(run.routes).split(' '));
  // A run is often one block, with a stop or none: the street carries straight on past each end.
  const on = (path, d) => { const [a, b] = path; const l = dist(a, b) || 1; return [a[0] + ((a[0] - b[0]) / l) * d, a[1] + ((a[1] - b[1]) / l) * d]; };
  const path = ahead ? [on(run.path, ahead), ...run.path, on([...run.path].reverse(), ahead)] : run.path;
  const votes = new Map();
  let total = 0;
  for (const s of stops) {
    if (!s.routes.some((r) => mine.has(r)) || !boxed(path, s.at, reach) || nearest(path, s.at).d > reach) continue;
    total++;
    if (!s.street) continue;
    const key = s.street.replace(/^[NSEW] /, '').replace(STREET_KIND, '');
    const v = votes.get(key) ?? { n: 0, forms: new Map() };
    v.n++;
    v.forms.set(s.street, (v.forms.get(s.street) ?? 0) + 1);
    votes.set(key, v);
  }
  const best = [...votes.values()].sort((a, b) => b.n - a.n)[0];
  if (!best || best.n < 2 || best.n < 0.6 * total) return null;
  const forms = [...best.forms].sort((a, b) => STREET_KIND.test(b[0]) - STREET_KIND.test(a[0]) || b[1] - a[1]);
  const form = forms[0][0];
  return STREET_KIND.test(form) ? form : fullForm(stops).get(form) ?? form;
}

/** A route list in two rows of about the same length, the first ending in its comma. */
export function stacked(routes) {
  const list = inOrder(String(routes).split(' '));
  if (list.length < 2) return [list.join(', ')];
  const rows = (k) => [`${list.slice(0, k).join(', ')},`, list.slice(k).join(', ')];
  let best = 1;
  for (let k = 2; k < list.length; k++) if (Math.max(...rows(k).map((r) => r.length)) < Math.max(...rows(best).map((r) => r.length))) best = k;
  return rows(best);
}

/** Routes in one order everywhere: numbers by their value, then names by the alphabet. */
export function inOrder(routes) {
  const key = (r) => { const n = parseInt(r, 10); return Number.isNaN(n) ? [1, 0, r] : [0, n, r]; };
  return [...routes].sort((a, b) => { const [x, y] = [key(a), key(b)]; return x[0] - y[0] || x[1] - y[1] || (x[2] < y[2] ? -1 : x[2] > y[2] ? 1 : 0); });
}

/**
 * Where each stop's ring goes: on the street its buses are drawn on. The streets are drawn,
 * not traced, so a stop at its true place can sit off its line, or between two. Each is moved
 * to the nearest point of the nearest street within `reach` pixels that carries one of its
 * routes, by default twice the sheet's merge distance or SIZES.stopReach metres, whichever is
 * farther, so a stop in a bay or set back from the road still lands on its line (#168).
 * Stops that land ring on ring (the two sides of one street) are one ring with the routes of all.
 * So is a pair either side of a crossing on a free route: two stops RTD names for the same
 * crossing, on the same street, with the same routes, all of them in `paired`, within
 * SIZES.stopPair metres (a stop each way, one before the crossing and one after it) are one ring
 * between them, at the crossing (Chris, 2026-11-20: "The pair of free ride stops aren't helpful.
 * Those should just be a single stop at the intersection"; 2026-11-23: FreeRide only, not every
 * route). `paired` is the routes RTD names free (freeRoutes).
 */
/** The bus routes RTD names free ("16th Street FreeRide", "Free MetroRide"). */
export function freeRoutes(routes) {
  return new Set(routes.features.filter((f) => f.properties.mode !== 'rail' && /\bfree/i.test(f.properties.name ?? '')).map((f) => f.properties.route));
}
export function stopCrossing(name) {
  // Without RTD's marks after a name: a stop's letter ("[ X Stop ]"), a second call at it ("{2nd Pass}").
  const parts = String(name ?? '').replace(/\s*\[[^\]]*\]|\s*\{[^}]*\}/g, '').split(' & ').map((s) => s.trim().replace(/^[NSEW] /, ''));
  return parts.length === 2 && parts.every(Boolean) ? parts.join(' & ') : null;
}
export function stopRings(stops, streets, sheet, reach = null, paired = new Set()) {
  const cell = 64;
  const grid = new Map();
  const key = (p) => `${Math.floor(p[0] / cell)},${Math.floor(p[1] / cell)}`;
  streets.forEach((st, i) => {
    for (const p of resample(st.path, 16)) {
      const k = key(p);
      if (!grid.has(k)) grid.set(k, new Set());
      grid.get(k).add(i);
    }
  });
  const sets = streets.map((st) => new Set(String(st.routes).split(' ')));
  const rings = [];
  const apart = 2 * SIZES.stopRing + 1.5;
  for (const f of stops) {
    const q = f.properties;
    const p = toPx(f.geometry.coordinates, sheet.zoom);
    const mine = String(q.lines ?? q.routes ?? '').split(/[ ,]+/).filter(Boolean);
    // Metres to the sheet's pixels where the stop is.
    const perMetre = world(sheet.zoom) / (40075016.7 * Math.cos((f.geometry.coordinates[1] * Math.PI) / 180));
    const far = reach ?? Math.max(2 * SIZES.busMerge[sheet.id], SIZES.stopReach * perMetre);
    const span = Math.ceil(far / cell);
    let best = null;
    const tried = new Set();
    for (let dx = -span; dx <= span; dx++) for (let dy = -span; dy <= span; dy++) {
      for (const i of grid.get(key([p[0] + dx * cell, p[1] + dy * cell])) ?? []) {
        if (tried.has(i) || !mine.some((r) => sets[i].has(r))) continue;
        tried.add(i);
        const h = nearest(streets[i].path, p);
        if (h.d <= far && (!best || h.d < best.d)) best = { ...h, path: streets[i].path };
      }
    }
    let at = best ? best.at : p;
    // The street's way at the stop, for the stop's direction mark (stopBearing).
    let tangent = null;
    if (best) {
      const [a, b] = [pointAlong(best.path, Math.max(0, best.along - 4)), pointAlong(best.path, best.along + 4)];
      const run = dist(a, b);
      if (run > 0) tangent = [(b[0] - a[0]) / run, (b[1] - a[1]) / run];
    }
    // Two stops one way round that land ring on ring but are not one stop (a station's gates, Gate A
    // and Gate B, where the line ends level with the first) are rings in a row along their street,
    // so each says its own name and routes: the one ring took the first gate's name with the
    // second's routes (#102, the 120L's Gate B at Eastlake / 124th).
    const over = best && rings.find((r) => dist(r.at, at) < apart);
    if (over && q.heading && over.heading === q.heading && stopName(over.name) !== stopName(q.name) && stopCrossing(over.name) !== stopCrossing(q.name)) {
      const len = length(best.path);
      const ways = [best.along - apart, best.along + apart].filter((x) => x >= 0 && x <= len).map((x) => pointAlong(best.path, x))
        .filter((x) => !rings.some((r) => dist(r.at, x) < apart)).sort((x, y) => dist(x, p) - dist(y, p));
      if (ways.length) at = ways[0];
    }
    const bearing = stopBearing(tangent, q.travel);
    const crossing = mine.length && mine.every((r) => paired.has(r)) ? stopCrossing(q.name) : null;
    const served = inOrder(mine).join(' ');
    const pairPx = SIZES.stopPair * perMetre;
    const pair = crossing && rings.find((r) => !r.paired && r.crossing === crossing && r.served === served && dist(r.at, at) <= pairPx);
    if (pair) {
      pair.at = lerp(pair.at, at, 0.5);
      pair.paired = true;
      if (pair.heading !== (q.heading ?? '')) pair.heading = '';
      if (pair.bearing !== bearing) pair.bearing = null;
      if (pair.letter !== stopLetter(q.name)) pair.letter = null;
      continue;
    }
    const same = rings.find((r) => dist(r.at, at) < apart);
    if (same) {
      same.routes = inOrder([...new Set([...same.routes, ...mine])]);
      same.served = same.routes.join(' ');
      if (same.crossing !== crossing) same.crossing = null;
      if (same.heading !== (q.heading ?? '')) same.heading = '';
      if (same.bearing !== bearing) same.bearing = null;
      // A ring says a letter only where every stop in it has that letter.
      if (same.letter !== stopLetter(q.name)) same.letter = null;
    } else rings.push({ id: q.id, name: q.name, heading: q.heading ?? '', bearing, routes: inOrder(mine), at, letter: stopLetter(q.name), crossing, served });
  }
  return rings;
}

// --- RTD's stop groups -----------------------------------------------------------

/** The letter of a stop RTD names by its group ("15th St & Welton St [ Z Stop ]" is a Z stop); none for any other. */
const LETTERED = /\s*\[\s*([A-Z])\s+Stop\s*\]\s*/;
export function stopLetter(name) {
  const m = String(name ?? '').match(LETTERED);
  return m ? m[1] : null;
}
/** A stop's name without its letter's mark ("15th St & Welton St"): the page shows the letter on its own. */
export const stopName = (name) => String(name ?? '').replace(LETTERED, ' ').trim();

const routesOf = (q) => String(q.lines ?? q.routes ?? '').split(/[ ,]+/).filter(Boolean);
const byLetter = (letters) => [...letters].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([letter, routes]) => ({ letter, routes: inOrder([...routes]) }));

/**
 * RTD's stop groups. Where a street's stops carry a letter (RTD names them "... [ X Stop ]"), a bus
 * stops only at its letter's stops along it. Streets whose lettered stops share a letter and a
 * route under it are one table (the two halves of a one-way pair). Each table is `{ title,
 * streets, rows, byStreet, stops }`: `rows` is `{ letter, routes }` for each letter, every route
 * on the streets under it; `byStreet` each street's own rows; `stops` the lettered stops, each
 * `{ feature, street, letter, routes }`. Nothing here knows a street, a route or a letter.
 */
export function stopGroups(stops) {
  const streets = new Map();
  for (const f of stops?.features ?? []) {
    const letter = stopLetter(f.properties.name);
    const street = letter && stopStreet(f.properties.name);
    if (!street) continue;
    const s = streets.get(street) ?? { street, letters: new Map(), stops: [] };
    const routes = routesOf(f.properties);
    s.letters.set(letter, new Set([...(s.letters.get(letter) ?? []), ...routes]));
    s.stops.push({ feature: f, street, letter, routes });
    streets.set(street, s);
  }
  const list = [...streets.values()];
  const group = list.map((_, i) => i);
  const root = (i) => (group[i] === i ? i : (group[i] = root(group[i])));
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const shared = [...list[i].letters].some(([l, rs]) => [...(list[j].letters.get(l) ?? [])].some((r) => rs.has(r)));
    if (shared) group[root(j)] = root(i);
  }
  const tables = new Map();
  list.forEach((s, i) => tables.set(root(i), [...(tables.get(root(i)) ?? []), s]));
  return [...tables.values()].map((members) => {
    members.sort((a, b) => a.street.localeCompare(b.street, 'en', { numeric: true }));
    const all = new Map();
    for (const m of members) for (const [l, rs] of m.letters) all.set(l, new Set([...(all.get(l) ?? []), ...rs]));
    return {
      title: groupTitle(members.map((m) => m.street)), streets: members.map((m) => m.street), rows: byLetter(all),
      byStreet: Object.fromEntries(members.map((m) => [m.street, byLetter(m.letters)])), stops: members.flatMap((m) => m.stops),
    };
  });
}

/** A table's title from its streets, in their short forms: "15th St" and "17th St" are "15th & 17th St". */
export function groupTitle(streets) {
  const words = streets.map((s) => shortened(s).split(' '));
  const last = words[0].at(-1);
  if (words.length > 1 && words.every((w) => w.length > 1 && w.at(-1) === last)) return `${words.map((w) => w.slice(0, -1).join(' ')).join(' & ')} ${last}`;
  return words.map((w) => w.join(' ')).join(' & ');
}

/**
 * A letter's place among its table's rows (0 for the first): the page gives each its own colour,
 * the same in the table, on the streets and on the stops (style.js, GROUP_INK), so a stop's letter
 * is told apart by its colour as well as by its small letter (Chris, 2026-11-20).
 */
export function letterIndex(table, letter) {
  return Math.max(0, table?.rows.findIndex((r) => r.letter === letter) ?? 0);
}

/** Each lettered stop's routes by its letter, as a tap shows them: "X 15 15L" rows joined by " | ". */
export function groupRows(rows) {
  return rows.map((r) => `${r.letter} ${r.routes.join(' ')}`).join(' | ');
}

/**
 * Where a table's streets are on a sheet. Each lettered stop is set on the nearest street drawn
 * with one of its routes (as a stop's ring is), and the street (through) most of one street's
 * stops land on is that street. Along it, the stretch from its first lettered stop to its last is
 * the table's, and so are the blocks past each end that carry only the table's routes, out to a
 * walk. Returns `{ streets, covered }`: for each street `{ street, path, chain, stops }` (the
 * table's stretch, the pieces of `bus` the whole street is drawn as, and its stops' places), and
 * for each piece of street on a stretch, the street it is on.
 */
export function groupStretches(table, bus, sheet, chains = through(bus)) {
  const reach = 2 * SIZES.busMerge[sheet.id];
  const sets = bus.map((s) => new Set(String(s.routes).split(' ')));
  const where = new Map();
  chains.forEach((c, k) => c.chain.forEach((i, n) => where.set(i, { k, n })));
  const starts = chains.map((c) => { let run = 0; return c.paths.map((p) => { const at = run; run += length(p); return at; }); });
  const all = new Set(table.rows.flatMap((r) => r.routes));
  const covered = new Map();
  const streets = [];
  for (const street of table.streets) {
    const hits = [];
    for (const s of table.stops.filter((x) => x.street === street)) {
      const p = toPx(s.feature.geometry.coordinates, sheet.zoom);
      let best = null;
      bus.forEach((b, i) => {
        if (!s.routes.some((r) => sets[i].has(r)) || !boxed(b.path, p, reach)) return;
        const h = nearest(b.path, p);
        if (h.d <= reach && (!best || h.d < best.d)) best = { at: h.at, d: h.d, i };
      });
      if (best && where.has(best.i)) hits.push({ ...best, stop: s, ...where.get(best.i) });
    }
    const votes = new Map();
    for (const h of hits) votes.set(h.k, (votes.get(h.k) ?? 0) + 1);
    const k = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (k === undefined) continue;
    const { chain, paths } = chains[k];
    const on = hits.filter((h) => h.k === k).map((h) => ({ ...h, along: starts[k][h.n] + nearest(paths[h.n], h.at).along }));
    const lo = Math.min(...on.map((h) => h.along));
    const hi = Math.max(...on.map((h) => h.along));
    const ends = paths.map((p, n) => [starts[k][n], starts[k][n] + length(p)]);
    const mine = chain.map((_, n) => ends[n][1] >= lo && ends[n][0] <= hi);
    // Out past each end, block by block, while a block carries only the table's routes and is within a walk.
    const walk = SIZES.walk / metresPerPixel(table.stops[0].feature.geometry.coordinates[1], sheet.zoom);
    const only = (n) => [...sets[chain[n]]].every((r) => all.has(r));
    for (let n = mine.indexOf(true) - 1; n >= 0 && only(n) && lo - ends[n][0] <= walk; n--) mine[n] = true;
    for (let n = mine.lastIndexOf(true) + 1; n < chain.length && only(n) && ends[n][1] - hi <= walk; n++) mine[n] = true;
    const first = mine.indexOf(true);
    const last = mine.lastIndexOf(true);
    const whole = paths.slice(first, last + 1).flatMap((p, n) => (n ? p.slice(1) : p));
    const from = ends[first][0];
    for (let n = first; n <= last; n++) covered.set(chain[n], street);
    streets.push({
      street, path: whole, chain,
      stops: on.map((h) => ({ at: h.at, letter: h.stop.letter, along: h.along - from })),
    });
  }
  return { streets, covered };
}

// A bus street's ink as the page draws it (public/js/sheets/style.js, BUS_WIDTH): the busiest step as wide as
// rail, the middle step rail over 1.4, the quiet step rail over 1.6 twice (a hairline on the opening sheet).
const BUS_STEP = { c60: 0, c30: 0, c15: 1, c10: 2, c5: 2, c3: 2 };
// The busiest (a bus every 5 minutes or better) a size up on sheets 1 to 3 (style.js, BUSIEST_OVER_RAIL).
const BUSIEST = { c5: true, c3: true };
// The routes RTD files under a service category (its routes layer's `category`).
const inCategory = (routes, category) => new Set((routes?.features ?? [])
  .filter((f) => String(f.properties.category ?? '').trim().toUpperCase() === category).map((f) => String(f.properties.route)));
// The express (DESIGN.md, "Five sheets"): the routes in the service category RTD files the Flatiron
// Flyer under (today the FF alone). Their streets are marked `express` and drawn in rose; a route RTD
// adds to that category is drawn so with no change here. The map calls it an express, not by RTD's name.
export const EXPRESS_CATEGORY = 'BUS RAPID TRANSIT';
export const expressRoutes = (routes) => inCategory(routes, EXPRESS_CATEGORY);
// The airport buses (DESIGN.md, "Five sheets"): the routes in the service category RTD files its
// airport buses under (SkyRide). Their streets are marked `airport` and drawn in indigo with a plane.
export const AIRPORT_CATEGORY = 'SKYRIDE';
export const airportRoutes = (routes) => inCategory(routes, AIRPORT_CATEGORY);
export const isExpress = (routes, express) => String(routes ?? '').split(/[ ,]+/).some((r) => express.has(r));
export const busWide = (cls, sheet) => {
  const w = SIZES.rail[sheet.id];
  const quiet = sheet.zoom < SIZES.quietHairlineUntil ? 1 : w / 1.6 ** 2;
  const busy = BUSIEST[cls] ? w * SIZES.busiestOverRail[sheet.id] : w;
  return [quiet, w / 1.4, busy][BUS_STEP[cls] ?? 0];
};

/**
 * Where bus streets cross rail (#519, bridge mockups only; the page draws a crossing only
 * under `?bridge=under|over|tick`, and `off` keeps today's order). Geometric, per drawing:
 * a bus street's drawn path (screen px at the sheet's zoom) against every rail line's drawn
 * path, segment against segment on a grid. A crossing counts only where the two run at
 * least 20 degrees apart, so a bus street running beside or along a track is not a bridge.
 * Crossings a bus street makes with the several lines of one shared-track pack (or a fan
 * where they are still close) chain into one span, widened past the outer rail's rim along
 * the bus street; a very long chain splits at its largest gap, so no span hides a whole
 * street. Each result is the bus sub-path across the span plus, at each end, the short
 * segment square across the bus street for the `tick` mockup's end caps. Nothing here
 * names a place, a route or a street: `busStreets` are `{ path, cls }` in the sheet's
 * pixels (any further properties are the caller's to copy onto the feature).
 */
export function bridgeCrossings(busStreets, railLineList, sheet) {
  const railW = SIZES.rail[sheet.id];
  const gap = SIZES.gap[sheet.id];
  const pitch = railW + gap;
  const cell = 32;
  const key = (x, y) => `${x},${y}`;
  const grid = new Map();
  const railSegs = [];
  for (const line of railLineList) for (const path of line.paths) {
    const pts = simplify(path, 0.6);
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      if (dist(a, b) < 0.5) continue;
      const at = railSegs.length;
      railSegs.push([a, b]);
      for (let cx = Math.floor(Math.min(a[0], b[0]) / cell); cx <= Math.floor(Math.max(a[0], b[0]) / cell); cx++)
        for (let cy = Math.floor(Math.min(a[1], b[1]) / cell); cy <= Math.floor(Math.max(a[1], b[1]) / cell); cy++)
          (grid.get(key(cx, cy)) ?? grid.set(key(cx, cy), []).get(key(cx, cy))).push(at);
    }
  }
  if (!railSegs.length) return [];
  const sinMin = Math.sin((20 * Math.PI) / 180);
  const out = [];
  busStreets.forEach((st, bi) => {
    const path = st.path ?? [];
    if (path.length < 2) return;
    const total = length(path);
    if (total < 2) return;
    const cum = [0];
    for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + dist(path[i - 1], path[i]));
    const hits = [];
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1], path[i]];
      const [rx, ry] = [b[0] - a[0], b[1] - a[1]];
      const rLen = Math.hypot(rx, ry);
      if (!rLen) continue;
      const seen = new Set();
      for (let cx = Math.floor(Math.min(a[0], b[0]) / cell); cx <= Math.floor(Math.max(a[0], b[0]) / cell); cx++)
        for (let cy = Math.floor(Math.min(a[1], b[1]) / cell); cy <= Math.floor(Math.max(a[1], b[1]) / cell); cy++)
          for (const k of grid.get(key(cx, cy)) ?? []) seen.add(k);
      for (const k of seen) {
        const [c, d] = railSegs[k];
        const [sx, sy] = [d[0] - c[0], d[1] - c[1]];
        const sLen = Math.hypot(sx, sy);
        if (!sLen) continue;
        const den = rx * sy - ry * sx;
        const sin = Math.abs(den) / (rLen * sLen);
        if (sin < sinMin) continue;
        const [qx, qy] = [c[0] - a[0], c[1] - a[1]];
        const t = (qx * sy - qy * sx) / den;
        const u = (qx * ry - qy * rx) / den;
        if (t < 0 || t > 1 || u < 0 || u > 1) continue;
        hits.push({ along: cum[i - 1] + t * rLen, at: [a[0] + rx * t, a[1] + ry * t], sin });
      }
    }
    if (!hits.length) return;
    hits.sort((x, y) => x.along - y.along);
    const deduped = hits.filter((h, i) => !i || h.along - hits[i - 1].along > 1.5);
    // One span per pack the street crosses: crossings chain while the next is within a few
    // pitches along the street, and an over-long chain splits at its largest gap.
    const chainGap = 3.5 * pitch;
    const clusters = [];
    for (const h of deduped) {
      const last = clusters.at(-1);
      if (last && h.along - last.at(-1).along <= chainGap) last.push(h); else clusters.push([h]);
    }
    const spans = [];
    const splitLong = (cluster) => {
      if (cluster.length < 2 || cluster.at(-1).along - cluster[0].along <= 16 * pitch) return spans.push(cluster);
      let widest = 1;
      for (let i = 2; i < cluster.length; i++) if (cluster[i].along - cluster[i - 1].along > cluster[widest].along - cluster[widest - 1].along) widest = i;
      splitLong(cluster.slice(0, widest));
      splitLong(cluster.slice(widest));
    };
    clusters.forEach(splitLong);
    for (const cluster of spans) {
      const sin = Math.max(sinMin, Math.min(1, cluster.reduce((sum, h) => sum + h.sin, 0) / cluster.length));
      // Past the outer rail's rim (rail half width and its ground gap) by half a pixel of
      // air, measured along the bus street, so the span ends just clear of the tracks it
      // crosses. Was +2.5: with the halo's old round cap that stacked ~8.7 CSS px of ground
      // between bus ink and rail ink at a crossing (audit F4, measured at Decatur–Federal
      // 2026-12-15) — more than the rail rim alone, which is all that should show there.
      const margin = (railW / 2 + gap + 0.5) / sin;
      const from = Math.max(0, cluster[0].along - margin);
      const to = Math.min(total, cluster.at(-1).along + margin);
      if (to - from < 2) continue;
      const span = partOf(path, from, to);
      if (span.length < 2) continue;
      // A span that runs to the street's own end is the street arriving at the station it
      // ends at, not passing under the rail on its way somewhere: the ground halo must not
      // erase that last approach (the station's mark covers the crossing).
      // ...and only when no other piece of the street carries on from that end: pieces split
      // at junctions and route-list changes, so a piece's end is not always the street's.
      // A closed street's own opposite end carries on too (its start is an arbitrary place on the loop).
      const continues = (pt) => dist(path[0], path.at(-1)) <= 3
        || busStreets.some((o, oi) => oi !== bi && (o.path ?? []).length > 1
          && [o.path[0], o.path.at(-1)].some((q) => dist(q, pt) <= 3));
      out.push({ bus: bi, path: span, props: st,
        freeStart: from <= 0 && !continues(path[0]), freeEnd: to >= total && !continues(path.at(-1)) });
    }
  });
  // A street through a junction on the tracks is several pieces in the data, each owing a
  // stub of span from the junction point: join spans that meet end to end and run on in
  // roughly the same direction into the one span the street makes, in the wider piece's
  // properties. Stubs shorter than a crossing's own width are dropped first: they are a
  // piece ending on the rail, not a span across it.
  const kept = out.filter((s) => length(s.path) >= Math.max(4, 0.6 * pitch));
  const wideOf = (s) => busWide(s.props.xcls ?? s.props.cls, sheet);
  const inward = (path, atStart) => {
    const [p, q] = atStart ? [path[0], path[1] ?? path[0]] : [path.at(-1), path.at(-2) ?? path[0]];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [(q[0] - p[0]) / d, (q[1] - p[1]) / d];
  };
  let merged = true;
  while (merged) {
    merged = false;
    join: for (let i = 0; i < kept.length; i++) for (let j = i + 1; j < kept.length; j++) {
      for (const aStart of [true, false]) for (const bStart of [true, false]) {
        const [a, b] = [kept[i], kept[j]];
        const [pa, pb] = [aStart ? a.path[0] : a.path.at(-1), bStart ? b.path[0] : b.path.at(-1)];
        if (dist(pa, pb) > 3) continue;
        const [ta, tb] = [inward(a.path, aStart), inward(b.path, bStart)];
        if (ta[0] * tb[0] + ta[1] * tb[1] > -0.75) continue;
        const first = aStart ? [...a.path].reverse() : a.path;
        const second = bStart ? b.path : [...b.path].reverse();
        const dom = wideOf(a) === wideOf(b) ? (length(a.path) >= length(b.path) ? a : b) : (wideOf(a) > wideOf(b) ? a : b);
        kept[i] = { bus: dom.bus, props: dom.props, path: [...first, ...second.slice(1)],
          freeStart: aStart ? a.freeEnd : a.freeStart, freeEnd: bStart ? b.freeEnd : b.freeStart };
        kept.splice(j, 1);
        merged = true;
        break join;
      }
    }
  }
  return kept.map((s) => {
    // A tick caps a true bridge end only: the casing edge, not past it. The old
    // wide/2 + 3.5 overshot the casing by ~2.5px each side, and where the span ends
    // sit just outside a rail pack (the I-25 E/T/R pack) the overshoot stabbed past
    // the bus street as a transverse mark parallel to — and slicing — the pack lines
    // (audit F3, #541). And where the span runs to the street's own end there is no
    // bridge end to cap: the street arrives at its station there, so no tick.
    const tickHalf = wideOf(s) / 2 + (SIZES.bridgeCasing[sheet.id] ?? 0.8);
    const ticks = [true, false].flatMap((atStart) => {
      if (atStart ? s.freeStart : s.freeEnd) return [];
      const p = atStart ? s.path[0] : s.path.at(-1);
      const dir = inward(s.path, atStart).map((v) => -v);
      const perp = [-dir[1], dir[0]];
      return [[[p[0] - perp[0] * tickHalf, p[1] - perp[1] * tickHalf], [p[0] + perp[0] * tickHalf, p[1] + perp[1] * tickHalf]]];
    });
    return { bus: s.bus, path: s.path, ticks, at: pointAlong(s.path, length(s.path) / 2), terminal: s.freeStart || s.freeEnd };
  });
}

/** A sheet's pixels around a place, each set where something is drawn (lines, dots, boxes, rooms), grown by a margin. */
export class Raster {
  constructor([x0, y0, x1, y1]) {
    this.x0 = Math.floor(x0);
    this.y0 = Math.floor(y0);
    this.w = Math.ceil(x1) - this.x0 + 1;
    this.h = Math.ceil(y1) - this.y0 + 1;
    this.px = new Uint8Array(this.w * this.h);
  }
  // Each pixel whose middle is within `r` of a segment, a point, or inside a box.
  #fill(box, hit) {
    const [i0, i1] = [Math.max(0, Math.floor(box[0] - this.x0)), Math.min(this.w - 1, Math.ceil(box[2] - this.x0))];
    const [j0, j1] = [Math.max(0, Math.floor(box[1] - this.y0)), Math.min(this.h - 1, Math.ceil(box[3] - this.y0))];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (!this.px[j * this.w + i] && hit([this.x0 + i + 0.5, this.y0 + j + 0.5])) this.px[j * this.w + i] = 1;
    this.sums = null;
  }
  line(path, r) {
    for (let k = 1; k < path.length; k++) {
      const [a, b] = [path[k - 1], path[k]];
      this.#fill([Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r], (p) => toSegment(p, a, b).d <= r);
    }
  }
  dot(p, r) { this.#fill([p[0] - r, p[1] - r, p[0] + r, p[1] + r], (q) => dist(p, q) <= r); }
  box([x0, y0, x1, y1], r = 0) { this.#fill([x0 - r, y0 - r, x1 + r, y1 + r], () => true); }
  room(ring, r = 0) {
    this.#fill([Math.min(...ring.map((p) => p[0])), Math.min(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[1]))], (p) => within(p, ring));
    if (r) this.line(ring, r);
  }
  at([x, y]) {
    const [i, j] = [Math.floor(x - this.x0), Math.floor(y - this.y0)];
    return i >= 0 && j >= 0 && i < this.w && j < this.h ? this.px[j * this.w + i] : 0;
  }
  #sum(i0, j0, i1, j1) {
    const W = this.w + 1;
    if (!this.sums) {
      this.sums = new Int32Array(W * (this.h + 1));
      for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) this.sums[(j + 1) * W + i + 1] = this.px[j * this.w + i] + this.sums[j * W + i + 1] + this.sums[(j + 1) * W + i] - this.sums[j * W + i];
    }
    return this.sums[j1 * W + i1] - this.sums[j0 * W + i1] - this.sums[j1 * W + i0] + this.sums[j0 * W + i0];
  }
  /** Whether nothing is set in the box `w` by `h` with its top-left at (x, y) (whole pixels). */
  clear(x, y, w, h) {
    const [i0, j0] = [x - this.x0, y - this.y0];
    if (i0 < 0 || j0 < 0 || i0 + w > this.w || j0 + h > this.h) return false;
    return this.#sum(i0, j0, i0 + w, j0 + h) === 0;
  }
  /** How many pixels are set in that box (outside the raster counts as clear). */
  count(x, y, w, h) {
    const [i0, j0] = [Math.max(0, x - this.x0), Math.max(0, y - this.y0)];
    const [i1, j1] = [Math.min(this.w, x - this.x0 + w), Math.min(this.h, y - this.y0 + h)];
    return i1 > i0 && j1 > j0 ? this.#sum(i0, j0, i1, j1) : 0;
  }
}

/** Where other lines cross a path (or end on it), in pixels along it, in order. */
function crossingsAlong(path, others) {
  const out = [];
  let run = 0;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const e = [b[0] - a[0], b[1] - a[1]];
    const len = Math.hypot(...e);
    for (const o of others) for (let k = 1; k < o.length; k++) {
      // Each of the other's pieces a pixel and a half longer at each end, so one that ends on the path meets it.
      const [c0, d0] = [o[k - 1], o[k]];
      const f = [d0[0] - c0[0], d0[1] - c0[1]];
      const fl = Math.hypot(...f) || 1;
      const c = [c0[0] - (f[0] / fl) * 1.5, c0[1] - (f[1] / fl) * 1.5];
      const g = [f[0] * (1 + 3 / fl), f[1] * (1 + 3 / fl)];
      const den = e[0] * g[1] - e[1] * g[0];
      if (Math.abs(den) < 1e-9) continue;
      const w = [c[0] - a[0], c[1] - a[1]];
      const t = (w[0] * g[1] - w[1] * g[0]) / den;
      const u = (w[0] * e[1] - w[1] * e[0]) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) out.push(run + t * len);
    }
    run += len;
  }
  return out.sort((x, y) => x - y);
}

/**
 * Where a street's lettered stops show their letters on a sheet that draws no stops: each in the
 * table's square, on the street's line at the stop's place, as a line's letter sits on its line.
 * A square keeps off everything set in `solid` (cross streets, rail and lettering), moving along
 * its street as little as it must, at most `groupStreetNudge`, and never past a cross street
 * (`across`, where each crosses the stretch, in pixels along it) into the next block; and it keeps
 * `groupStreetApart` off the squares beside it. None is dropped: where no place is clear, a
 * square takes the one least in the way. `stops` are each `{ px, ... }`; returns each with `at`
 * and `box` ([x0, y0, x1, y1]) in the sheet's pixels, how far it moved (`nudge`) and how many of
 * its pixels are in the way (`hit`), in order along the street.
 */
export function placeStreetLetters(stretch, stops, solid, across = []) {
  if (!stops.length) return [];
  const side = SIZES.group.badge + 2 * SIZES.groupStreetRim;
  const reach = SIZES.groupStreetNudge;
  const total = length(stretch.path);
  const places = stops.map((stop) => ({ stop, t: nearest(stretch.path, stop.px).along })).sort((a, b) => a.t - b.t);
  const corner = (p) => [Math.round(p[0] - side / 2), Math.round(p[1] - side / 2)];
  const options = places.map(({ t }) => {
    const lo = Math.max(0, t - reach, ...across.filter((c) => c < t));
    const hi = Math.min(total, t + reach, ...across.filter((c) => c > t));
    const us = [t];
    for (let u = Math.ceil(lo); u <= hi; u++) if (u !== t) us.push(u);
    return us.map((u) => {
      const p = pointAlong(stretch.path, u);
      const [x, y] = corner(p);
      const hit = solid.count(x, y, side, side);
      // A pixel in the way costs far more than a pixel's move.
      return { u, p, hit, nudge: Math.abs(u - t), cost: 1000 * hit + Math.abs(u - t) };
    });
  });
  // Squares side by side, in order along the street, each a square's side and its air off the last.
  const apart = side + SIZES.groupStreetApart;
  const touch = (p, q) => Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])) < apart;
  const best = options.map((list) => list.map(() => ({ cost: Infinity, from: -1 })));
  options[0].forEach((o, j) => { best[0][j].cost = o.cost; });
  for (let i = 1; i < options.length; i++) options[i].forEach((o, j) => {
    options[i - 1].forEach((q, k) => {
      if (q.u > o.u) return;
      const cost = best[i - 1][k].cost + o.cost + (touch(q.p, o.p) ? 1e7 : 0);
      if (cost < best[i][j].cost) best[i][j] = { cost, from: k };
    });
  });
  const last = best.at(-1);
  let j = last.indexOf(last.reduce((m, x) => (x.cost < m.cost ? x : m)));
  const out = [];
  for (let i = options.length - 1; i >= 0; i--) {
    const { p, hit, nudge } = options[i][j];
    const [x, y] = corner(p);
    out.unshift({ ...places[i].stop, at: p, box: [x, y, x + side, y + side], hit, nudge });
    j = best[i][j].from;
  }
  return out;
}

function airportPlaneMarks(lines, airport, stops, sheet) {
  if (!airport.size || !lines.length || !stops.length) return [];
  const clear = AIRPORT_PLANE / 2 + 14;
  const reach = 90;
  const hubReach = 110;
  const shortest = 36;
  const airportStops = stops.filter((s) => s.routes.some((r) => airport.has(r)));
  if (!airportStops.length) return [];
  const hubs = [];
  const grouped = new Set();
  for (const stop of airportStops) {
    if (grouped.has(stop)) continue;
    const group = airportStops.filter((s) => dist(s.at, stop.at) < hubReach);
    const routes = [...new Set(group.flatMap((s) => s.routes.filter((r) => airport.has(r))))];
    if (routes.length < 2) continue;
    hubs.push({ at: [group.reduce((n, s) => n + s.at[0], 0) / group.length, group.reduce((n, s) => n + s.at[1], 0) / group.length], routes });
    group.forEach((s) => grouped.add(s));
  }
  const ends = lines.flatMap((l) => [l.path[0], l.path.at(-1)]);
  const stopPts = stops.map((s) => s.at);
  const marks = [];
  for (const route of airport) {
    const mine = lines.filter((l) => l.routes.includes(route));
    if (!mine.length) continue;
    const parent = mine.map((_, i) => i);
    const find = (i) => { while (parent[i] !== i) i = parent[i]; return i; };
    const join = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
    // Pieces trimmed at a junction or terminal can end a few pixels short of
    // the next piece (#663 review F3): join within a line-width-ish gap, not
    // only on exact shared endpoints, or one corridor fragments per drawing.
    const touches = (a, b) => [a[0], a.at(-1)].some((p) => b.some((q) => dist(p, q) <= 8));
    for (let i = 0; i < mine.length; i++) for (let j = i + 1; j < mine.length; j++) {
      if (touches(mine[i].path, mine[j].path) || touches(mine[j].path, mine[i].path)) join(i, j);
    }
    const groups = new Map();
    mine.forEach((l, i) => { const root = find(i); (groups.get(root) ?? groups.set(root, []).get(root)).push(l); });
    const minDist = (pts, at) => { let m = Infinity; for (const p of pts) { const d = dist(p, at); if (d < m) m = d; } return m; };
    for (const group of groups.values()) {
      let best = null;
      for (const l of group) {
        // Candidate points are sampled along the whole path (#663 review
        // F1/F2): scoring a single vertex-to-vertex segment rejected every
        // finely segmented straight (sheet 0 got no plane at all). What
        // counts is the clear straight run containing the point: the
        // distance along the path between the nearest bends (direction
        // change over ~25 degrees) or path ends either side of it.
        const cum = [0];
        for (let i = 1; i < l.path.length; i++) cum.push(cum[i - 1] + dist(l.path[i - 1], l.path[i]));
        const bends = [0];
        for (let i = 1; i < l.path.length - 1; i++) {
          const [p, q, r] = [l.path[i - 1], l.path[i], l.path[i + 1]];
          const [ux, uy] = [q[0] - p[0], q[1] - p[1]];
          const [vx, vy] = [r[0] - q[0], r[1] - q[1]];
          const lu = Math.hypot(ux, uy); const lv = Math.hypot(vx, vy);
          if (lu && lv && (ux * vx + uy * vy) / (lu * lv) < 0.906) bends.push(cum[i]);
        }
        bends.push(cum.at(-1));
        for (let i = 1; i < l.path.length; i++) {
          const [a, b] = [l.path[i - 1], l.path[i]];
          const segLen = cum[i] - cum[i - 1];
          if (!segLen) continue;
          const steps = Math.max(1, Math.ceil(segLen / 15));
          for (let k = 0; k < steps; k++) {
            const t = (k + 0.5) / steps;
            const at = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
            const s = cum[i - 1] + segLen * t;
            let lo = 0; let hi = cum.at(-1);
            for (const bend of bends) { if (bend <= s) lo = bend; if (bend >= s) { hi = bend; break; } }
            const span = hi - lo;
            let near = 0;
            for (const stop of airportStops) if (dist(stop.at, at) < reach) near++;
            const stopClear = minDist(stopPts, at);
            const endClear = minDist(ends, at);
            const hub = hubs.some((h) => h.routes.includes(route) && dist(h.at, at) < hubReach * 1.6);
            // Hard passes outrank every soft score; among misses the least
            // bad point still wins, so a drawn stretch never silently loses
            // its plane (F1). Soft terms reward a long run, airport-stop
            // company and clearance, and penalise crowding a stop or an end.
            const hard = span >= shortest && near > 0 && stopClear >= clear && endClear >= 18;
            const score = (hard ? 1e12 : 0) + (hub ? 1e9 : 0) + Math.min(span, 500) * 1000 + near * 10
              + Math.min(stopClear, 100) * 10 + Math.min(endClear, 60) * 5;
            if (!best || score > best.score) best = { score, at, angle: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI, routes: [route], acls: l.acls, xcls: l.xcls, ...pairTimesOf(l) };
          }
        }
      }
      if (best) marks.push(best);
    }
  }
  marks.sort((a, b) => b.score - a.score);
  const gap = sheet.id >= 4 ? 320 : 200;
  const kept = [];
  for (const mark of marks) {
    const same = kept.find((k) => dist(k.at, mark.at) < gap);
    if (!same) { kept.push(mark); continue; }
    for (const route of mark.routes) if (!same.routes.includes(route)) same.routes.push(route);
  }
  return kept;
}

// --- One sheet, as GeoJSON -------------------------------------------------------

/**
 * The anchor a hall's name is baked with (#331, #158): the plan owns the place, so the
 * side is chosen once here, against the bus and rail ink already drawn, instead of the
 * page re-picking it per viewport. Candidates are tried in the plan's preferred order
 * (right of the hall first, as the plan has always assumed); the name's wrapped box is
 * scored by how many drawn segments pass through it. When every side is held, returns
 * null: the feature then carries no anchor and the page keeps today's variable-anchor
 * behaviour for that hall alone, so a bake can never lose a name.
 */
export function hallAnchorFor(mid, r, text, size, paths) {
  const rows = [''];
  for (const word of String(text).split(/\s+/)) {
    const cand = `${rows.at(-1)} ${word}`.trim();
    if (rows.at(-1) && cand.length * size * 0.62 > 9 * size) rows.push(word); else rows[rows.length - 1] = cand;
  }
  const w = Math.max(...rows.map((x) => x.length)) * size * 0.62, h = rows.length * size * 1.12;
  const off = r + size * 0.5;
  // anchor -> [dx, dy, boxX0 factor, boxY0 factor] in units of the box, from the anchor point.
  const cand = [
    ['left', off, 0, 0, -w / 2, -h / 2], ['right', -off, 0, -w, -h / 2],
    ['bottom-left', off * 0.7071, off * 0.7071, 0, -h], ['top-left', off * 0.7071, -off * 0.7071, 0, 0],
    ['bottom-right', -off * 0.7071, off * 0.7071, -w, -h], ['top-right', -off * 0.7071, -off * 0.7071, -w, 0],
    ['bottom', 0, off, -w / 2, -h], ['top', 0, -off, -w / 2, 0],
  ];
  const segHits = (a, b, box) => {
    // distance from segment to box (0 when they meet); sampled ends plus box corners via clamping
    const close = (p) => Math.hypot(Math.max(box[0] - p[0], 0, p[0] - box[2]), Math.max(box[1] - p[1], 0, p[1] - box[3]));
    if (close(a) < 1.5 || close(b) < 1.5) return true;
    for (let t = 0.25; t < 1; t += 0.25) if (close([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]) < 1.5) return true;
    return false;
  };
  let best = null;
  for (const [anchor, dx, dy, fx, fy] of cand) {
    const box = [mid[0] + dx + fx, mid[1] + dy + fy, mid[0] + dx + fx + w, mid[1] + dy + fy + h];
    let score = 0;
    for (const path of paths) for (let i = 1; i < path.length; i++) if (segHits(path[i - 1], path[i], box)) score++;
    if (!score) return anchor;
    if (!best || score < best.score) best = { anchor, score };
  }
  return null;
}

/** Everything one sheet draws, as a FeatureCollection the page loads. */
export function drawSheet(data, sheet, { continuous = false, wider = null, nameSides = null, sidePlan = null, wantLabelOptions = false } = {}) {
  // A zoom draws the sheet between the two it falls between (#155): `drawSheet(data, 13)`.
  if (typeof sheet === 'number') sheet = sheetAt(sheet);
  const { routes, stations, streets, terminals, stops } = data;
  const walls = halls(terminals, sheet);
  const markStations = (lines) => stationMarks(stations, lines, sheet, walls);
  const rail = continuous ? railDrawing(railTracks(routes, sheet), sheet, markStations) : null;
  const lines = rail?.lines ?? railLines(routes, sheet);
  const marks = markStations(lines);
  const railIds = new Set((stations?.features ?? []).map((f) => String(f.properties.id)));
  const lat0 = streets.features.find((f) => f.geometry.type === 'LineString')?.geometry.coordinates[0][1] ?? 0;
  const endStops = (stops?.features ?? []).map((f) => ({ at: toPx(f.geometry.coordinates, sheet.zoom), routes: String(f.properties.lines ?? f.properties.routes ?? '').split(/[ ,]+/).filter(Boolean) }));
  const { streets: tidy } = termini(busStreets(streets, sheet, walls, marks, lines, routes), endStops, 1 / metresPerPixel(lat0, sheet.zoom),
    marks.flatMap((m) => [m.ends, ...(m.more ?? [])]), walls);
  const turnsIn = stationWays(tidy, streets, stations, marks, endStops, sheet, walls);
  const bus = [...tidy, ...turnsIn.map(({ station, ...street }) => street)];
  // On the whole district a line's letter is under its far end's name, not on the line (names).
  const lettered = sheet.zoom < SIZES.nameFarUntil ? new Set([...farEnds(marks)].filter(([, x]) => x.named).map(([route]) => route)) : new Set();
  let discs = letters(lines, marks, sheet, wider ? letterPriors(wider, sheet.zoom) : null).filter((d) => !lettered.has(d.route));
  // The opening sheet's discs must not sit half off the opening phone's edge (#114 items
  // 21/33: the W and R discs clipped by the 402px-wide opening view). Principle 4: a label
  // that can't be tied to its line at a glance is dropped, not nudged. The opening view is
  // defined in main.js (centre: the hub, 0.035° south, lifted by the search bar's height;
  // zoom: this sheet's + 0.25) on the 402x655 phone the screen checks use (qa/screen):
  // a disc whose centre falls within its radius + rim + 2px of that view's edge would be
  // drawn clipped there, so it is dropped here; the line keeps its other discs.
  if (sheet.opens) {
    const hubMark = marks.find((m) => m.hub);
    if (hubMark) {
      discs = dropOpeningEdgeDiscs(discs, lerp(hubMark.ends[0], hubMark.ends[1], 0.5), sheet);
    }
  }
  const express = expressRoutes(routes);
  const airport = airportRoutes(routes);
  const back = (p) => toLonLat(p, sheet.zoom);
  // Where an airport bus shares a street with the express, the two are drawn side by side (#346), each
  // as wide as its own buses: the classes the street graph measured for the airport routes alone and for
  // the rest (`split`), read from the nearest measured street carrying the same airport routes.
  const measured = streets.features.filter((f) => f.properties.split && f.geometry.type === 'LineString')
    .map((f) => ({ split: f.properties.split, splitEve: f.properties.splitEve, splitSat: f.properties.splitSat, splitSun: f.properties.splitSun, routes: new Set(String(f.properties.routes).split(' ')), path: f.geometry.coordinates.map((c) => toPx(c, sheet.zoom)) }));
  const pairOf = (st) => {
    const mine = String(st.routes).split(/[ ,]+/);
    const air = mine.filter((r) => airport.has(r));
    if (!air.length || !mine.some((r) => express.has(r))) return {};
    const mid = st.path[Math.floor(st.path.length / 2)];
    let best = null;
    for (const m of measured) {
      if (!air.every((r) => m.routes.has(r))) continue;
      const d = nearest(m.path, mid).d;
      if (!best || d < best.d) best = { d, m };
    }
    // Each line at each time (#11), capped at the street's class at that time as at
    // weekday: neither line is drawn busier than the street it splits.
    const capAt = (cls, streetCls) => (!streetCls || CLASS_ORDER.indexOf(cls) <= CLASS_ORDER.indexOf(streetCls) ? cls : streetCls);
    const otherTimes = (m) => ({
      ...(m?.splitEve ? { ae: capAt(m.splitEve.a, st.ce), xe: capAt(m.splitEve.x, st.ce) } : st.ce ? { ae: st.ce, xe: st.ce } : {}),
      ...(m?.splitSat ? { as: capAt(m.splitSat.a, st.cs), xs: capAt(m.splitSat.x, st.cs) } : st.cs ? { as: st.cs, xs: st.cs } : {}),
      ...(m?.splitSun ? { au: capAt(m.splitSun.a, st.cu), xu: capAt(m.splitSun.x, st.cu) } : st.cu ? { au: st.cu, xu: st.cu } : {}),
    });
    const x = best?.m.split;
    if (!x) return { pair: true, acls: st.cls, ahw: st.hw, xcls: st.cls, xhw: st.hw, ...otherTimes(null) };
    // Neither line is drawn busier than the street it splits (the measured street may be a neighbour).
    const cap = (cls, hw) => (CLASS_ORDER.indexOf(cls) > CLASS_ORDER.indexOf(st.cls) ? [st.cls, Math.max(hw ?? 0, st.hw ?? 0) || null] : [cls, hw]);
    const [acls, ahw] = cap(x.a, x.ahw);
    const [xcls, xhw] = cap(x.x, x.xhw);
    return { pair: true, acls, ahw, xcls, xhw, ...otherTimes(best.m) };
  };
  // A list beside such a street is set clear of both lines (the page lifts it by the airport line too).
  const labelPair = (run) => { const p = pairOf({ routes: run.routes, path: run.path, cls: run.cls, ...timesOf(run) }); return p.pair ? { acls: p.acls, xcls: p.xcls, ...pairTimesOf(p) } : {}; };
  const feature = (properties, geometry) => ({ type: 'Feature', properties, geometry });
  const features = [];
  for (const h of walls) {
    features.push(feature({ kind: 'hall', id: h.id, name: h.name }, { type: 'Polygon', coordinates: [h.ring.map(back)] }));
    // What the room is, lettered down its length where it is long enough to hold the words.
    const text = h.underground ? 'Bus concourse' : 'Bus station';
    const axis = hallAxis(h.ring);
    if (dist(...axis) >= text.length * SIZES.hallLetter * 1.1) features.push(feature({ kind: 'hall-name', text }, { type: 'LineString', coordinates: axis.map(back) }));
    // From the street sheet, a bus station that is no rail station's is named beside its hall, as a
    // station is (#174: Wade Blank Civic Center, Downtown Boulder). `r` is the hall's reach from its
    // middle in px, so the page sets the name just clear of it, on whichever side has room. A hall
    // that is a rail station's (Union Station's concourse) has that station's name already.
    if (sheet.zoom >= SIZES.hallNameFrom && h.name && !railIds.has(String(h.id))) {
      const xs = h.ring.map((p) => p[0]), ys = h.ring.map((p) => p[1]);
      const mid = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
      const r = Math.round(Math.max(...h.ring.map((p) => Math.max(Math.abs(p[0] - mid[0]), Math.abs(p[1] - mid[1])))) * 10) / 10;
      const hallText = h.name.replace(/ Station$/, '');
      const anchor = hallAnchorFor(mid, r, hallText, SIZES.name[sheet.id] - 2, [...bus.map((s) => s.path), ...lines.flatMap((l) => l.paths ?? [])]);
      features.push(feature({ kind: 'hall-label', text: hallText, r, ...(anchor ? { anchor, side: anchor } : {}) }, { type: 'Point', coordinates: back(mid) }));
    }
  }
  // RTD's stop groups: where a street's stops carry a letter, a table says which routes stop at
  // which letter, and the table's streets carry no numbers for its routes (stopGroups).
  const tables = sheet.zoom >= SIZES.groupFrom ? stopGroups(stops) : [];
  const chains = tables.length ? through(bus) : [];
  const grouped = tables.map((table) => ({ table, all: new Set(table.rows.flatMap((r) => r.routes)), ...groupStretches(table, bus, sheet, chains) }));
  const groupOf = new Map();
  for (const g of grouped) for (const [i, street] of g.covered) groupOf.set(bus[i], { g, street });
  // A tap on a block of one: its routes by the letter of the stops they use on its street.
  const blockRows = (s, { g, street }) => {
    const mine = new Set(String(s.routes).split(' '));
    const letters = new Map();
    for (const rows of [g.table.byStreet[street] ?? [], g.table.rows]) for (const r of rows) for (const x of r.routes) {
      if (!mine.has(x) || [...letters.values()].some((set) => set.has(x))) continue;
      letters.set(r.letter, (letters.get(r.letter) ?? new Set()).add(x));
    }
    return byLetter(letters);
  };
  // Along a street: every route on it, in full. A stretch too short for its list is not
  // labelled on this sheet; a tap gives the list anywhere.
  const size = SIZES.busLabelSize[sheet.id];
  const listed = (routes) => inOrder(String(routes).split(' ')).join(', ');
  const planeLines = [];
  for (const s of bus) {
    const on = groupOf.get(s);
    const more = on ? { street: shortened(on.street), groups: groupRows(blockRows(s, on)), others: listed(String(s.routes).split(' ').filter((r) => !on.g.all.has(r)).join(' ')) } : {};
    const pair = pairOf(s);
    features.push(feature({ kind: 'bus', cls: s.cls, routes: listed(s.routes), n: s.n, hw: s.hw, ...(s.tier ? { tier: s.tier } : {}), ...(s.pt ? { pt: s.pt } : {}), ...timesOf(s), ...(isExpress(s.routes, airport) ? { airport: true } : {}), ...(isExpress(s.routes, express) ? { express: true, shield: inOrder(String(s.routes).split(/[ ,]+/).filter((r) => express.has(r))).join(' ') } : {}), ...pair, ...more }, { type: 'LineString', coordinates: s.path.map(back) }));
    const mine = String(s.routes).split(/[ ,]+/).filter((r) => airport.has(r));
    if (mine.length && !pair.pair) planeLines.push({ path: s.path, routes: mine });
  }
  // The airport buses' own line beside the express, composed into long runs (pairs.mjs).
  const pairRuns = [];
  {
    const shared = [];
    const alone = [];
    for (const s of bus) {
      const p = pairOf(s);
      const mine = String(s.routes).split(/[ ,]+/).filter((r) => airport.has(r));
      if (p.pair) shared.push({ path: s.path, acls: p.acls, xcls: p.xcls, ...pairTimesOf(p), ...Object.fromEntries(['ne', 'ns', 'nu'].filter((k) => s[k] !== undefined).map((k) => [k, s[k]])), routes: mine });
      else if (mine.length) alone.push(s.path);
    }
    for (const run of sideLines(shared, alone)) {
      pairRuns.push(run);
      features.push(feature({ kind: 'bus-pair', routes: listed(run.routes.join(' ')), acls: run.acls, xcls: run.xcls, ...pairTimesOf(run) }, { type: 'LineString', coordinates: run.path.map(back) }));
      const mine = run.routes.filter((r) => airport.has(r));
      if (mine.length) planeLines.push({ path: run.path, routes: mine, acls: run.acls, xcls: run.xcls, ...pairTimesOf(run) });
    }
  }
  for (const mark of airportPlaneMarks(planeLines, airport, endStops, sheet)) {
    features.push(feature({ kind: 'airport-plane', routes: listed(mark.routes.join(' ')), angle: Math.round(mark.angle * 10) / 10, ...(mark.acls ? { acls: mark.acls, xcls: mark.xcls, ...pairTimesOf(mark) } : {}) }, { type: 'Point', coordinates: back(mark.at) }));
  }
  // Each route's picked line: its streets on this sheet composed into one clean path (routeLine).
  const byRoute = new Map();
  const guides = new Map();
  for (const f of routes.features) {
    if (f.properties.mode !== 'bus') continue;
    const parts = f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : f.geometry.type === 'LineString' ? [f.geometry.coordinates] : [];
    for (const part of parts) (guides.get(f.properties.route) ?? guides.set(f.properties.route, []).get(f.properties.route)).push(part.map((c) => toPx(c, sheet.zoom)));
  }
  for (const s of bus) for (const r of String(s.routes).split(' ').filter(Boolean)) (byRoute.get(r) ?? byRoute.set(r, []).get(r)).push(s.path);
  const pickLines = new Map();
  for (const [r, paths] of byRoute) {
    const made = routeLine(paths, { snap: SIZES.pickSnap, stub: SIZES.pickStub[sheet.id], apart: SIZES.pickApart[sheet.id], bridge: SIZES.pickBridge[sheet.id], sigma: SIZES.pickSmooth[sheet.id],
      guide: guides.get(r) ?? [], far: SIZES.pickFar[sheet.id], maxDrift: 1,
      stops: endStops.flatMap((st) => (st.routes.includes(r) ? [st.at] : [])),
      stopReach: SIZES.busEndMetres / metresPerPixel(lat0, sheet.zoom) });
    pickLines.set(r, made);
    for (const path of made.paths) features.push(feature({ kind: 'route-line', routes: r }, { type: 'LineString', coordinates: path.map(back) }));
  }
  // The marked dash on top of the solid line (2026-12-15): stamp it stitched per route through
  // junctions, from frequent segments only, so its phase runs continuous instead of restarting
  // (and stubbing at connectors) on every street segment. routeLine joins the route's own
  // frequent pieces along its guide shape and drops stubs shorter than it drops for the pick.
  {
    const FREQUENT = new Set(['c15', 'c10', 'c5', 'c3']);
    const dashByRoute = new Map();
    for (const s of bus) {
      if (!FREQUENT.has(s.cls)) continue;
      for (const r of String(s.routes).split(/[ ,]+/).filter((x) => x && (express.has(x) || airport.has(x))))
        (dashByRoute.get(r) ?? dashByRoute.set(r, []).get(r)).push(s.path);
    }
    const dashOpts = (r) => ({ snap: SIZES.pickSnap, stub: SIZES.pickStub[sheet.id], apart: SIZES.pickApart[sheet.id], bridge: SIZES.pickBridge[sheet.id], sigma: SIZES.pickSmooth[sheet.id], guide: guides.get(r) ?? [], far: SIZES.pickFar[sheet.id], maxDrift: 1 });
    for (const [r, paths] of dashByRoute) {
      const made = routeLine(paths, dashOpts(r));
      for (const path of made.paths) features.push(feature({ kind: 'bus-dash', routes: r, cls: 'c15', ...(express.has(r) ? { express: true } : { airport: true }) }, { type: 'LineString', coordinates: path.map(back) }));
    }
    // Paired airport line: stitch its frequent runs per airport route the same way, so the
    // offset dash does not restart where the frequency step changes along the shared street.
    const pairDashByRoute = new Map();
    for (const run of pairRuns) {
      if (!FREQUENT.has(run.acls)) continue;
      for (const r of run.routes.filter((x) => airport.has(x)))
        (pairDashByRoute.get(r) ?? pairDashByRoute.set(r, []).get(r)).push(run);
    }
    for (const [r, runs] of pairDashByRoute) {
      const made = routeLine(runs.map((x) => x.path), dashOpts(r));
      for (const path of made.paths) features.push(feature({ kind: 'bus-pair-dash', routes: r, cls: 'c15', acls: 'c15', airport: true }, { type: 'LineString', coordinates: path.map(back) }));
    }
  }
  // What is labelled along the streets: on a table's streets, only the routes it doesn't name.
  const common = commonNames(routes.features);
  // A list giving a common name says which routes it is, for a pick or a tap.
  const allRoutes = (list) => (common.full(list) === String(list) ? {} : { routes: listed(common.full(list)) });
  const toLabel = bus.flatMap((s) => {
    const on = groupOf.get(s);
    if (!on) return [s];
    const rest = String(s.routes).split(' ').filter((r) => !on.g.all.has(r));
    return rest.length ? [{ ...s, routes: rest.join(' ') }] : [];
  });
  // The figures and their halo, with clear air at each end so they stop short of a cross street.
  // The `+N` tail a partial list carries is not counted here: it is a few figures in the air the
  // list already keeps, and counting it pushed the S Broadway list out of its short block.
  const width = (s, rows = 1) => Math.max(...(rows > 1 ? stacked(s.routes) : [listed(s.routes)]).map((row) => row.length)) * size * 0.5 + 2 * SIZES.busLabelAir;
  const sides = new Map();
  const nearBus = streetIndex(bus);
  // The side chosen across zooms for a stretch like this one (#331): the nearest entry
  // the joint choice made, in reference-zoom pixels, within 24 of this stretch's middle.
  // (Stretches picked at neighbouring zooms can sit a few dozen reference pixels apart.)
  // It is a preference, not a lock: labelSide takes it only where it is clear here.
  const sideGrid = sidePlan?.length ? (() => {
    const grid = new Map(), cell = 16;
    for (const e of sidePlan) {
      const k = `${Math.floor(e.at[0] / cell)},${Math.floor(e.at[1] / cell)}`;
      grid.set(k, [...(grid.get(k) ?? []), e]);
    }
    return { grid, cell };
  })() : null;
  const chosenSideFor = (path) => {
    if (!sideGrid) return 0;
    const mid = pointAlong(path, length(path) / 2), scale = 2 ** (12 - sheet.zoom);
    const at = [mid[0] * scale, mid[1] * scale];
    let best = 0, bestD = 24;
    const { grid, cell } = sideGrid;
    for (let gx = Math.floor(at[0] / cell) - 2; gx <= Math.floor(at[0] / cell) + 2; gx++)
      for (let gy = Math.floor(at[1] / cell) - 2; gy <= Math.floor(at[1] / cell) + 2; gy++)
        for (const e of grid.get(`${gx},${gy}`) ?? []) {
          const d = Math.hypot(e.at[0] - at[0], e.at[1] - at[1]);
          if (d < bestD) [best, bestD] = [e.side, d];
        }
    return best;
  };
  const sideInfo = (path, rows = 1) => {
    if (!sides.has(path)) {
      const preferred = chosenSideFor(path);
      sides.set(path, { side: labelSide({ path }, bus, size, rows, nearBus, preferred), preferred });
    }
    return sides.get(path);
  };
  const side = (path, rows) => sideInfo(path, rows).side;
  // Why this stretch left the side chosen across zooms, where it had to (#331).
  const sideWhyFor = (path, rows = 1) => {
    const { side: placed, preferred } = sideInfo(path, rows);
    return preferred && placed && placed !== preferred
      ? `the side chosen across zooms (${preferred === 1 ? 'above' : 'below'}) is not clear here; placed ${placed === 1 ? 'above' : 'below'}` : null;
  };
  const preferredSide = nameSides ? (m, bi, picked) => nameSides.get(`${m.id} ${bi}${picked ? ' picked' : ''}`) ?? null : null;
  // Where the build set each station's line-end sign (labels.mjs): station id -> anchor.
  // The sides are chosen once for all signs together, so the sheet only lays the chips
  // out on them (signChips); a build without the labels file centres them as before.
  const signSides = new Map();
  if (data.labels?.features?.length) {
    const place = (p) => p.map((v) => Math.round(v * 1e5)).join(',');
    const byPlace = new Map((stations?.features ?? []).map((f) => [place(f.geometry.coordinates), f.properties.id]));
    for (const f of data.labels.features) {
      const p = f.properties ?? {};
      if (p.kind !== 'end' || !p.anchor) continue;
      const id = byPlace.get(place(f.geometry?.coordinates ?? []));
      if (id !== undefined) signSides.set(id, p.anchor);
    }
  }
  // The wider drawing's place still wins within the side chosen across zooms: it keeps a name
  // where it was and clear of its own line letters (#331). The chosen side outranks it.
  const stationNames = names(marks, lines, discs, sheet, bus, wider ? namePriors(wider, sheet.zoom) : null,
    rail ? (at, routes) => rail.attach(at, routes).center : undefined, endStops, preferredSide, signSides);
  // On the sheets between the table's and the stops', each lettered stop's letter in a square on
  // its street, placed before the route lists and street names, which keep off it (placeStreetLetters).
  let squares = [];
  const letterings = [];
  if (sheet.zoom >= SIZES.groupStreetFrom && sheet.zoom < SIZES.stopFrom) for (const [ti, g] of grouped.entries()) for (const s of g.streets) {
    const pad = SIZES.groupStreetNudge + 30;
    const window = [Math.min(...s.path.map((p) => p[0])) - pad, Math.min(...s.path.map((p) => p[1])) - pad, Math.max(...s.path.map((p) => p[0])) + pad, Math.max(...s.path.map((p) => p[1])) + pad];
    const near = (path, r) => path.some((p) => p[0] > window[0] - r && p[0] < window[2] + r && p[1] > window[1] - r && p[1] < window[3] + r);
    const solid = new Raster(window);
    const own = new Set(s.chain);
    const across = [];
    bus.forEach((b, i) => { if (!own.has(i) && near(b.path, 12)) { solid.line(b.path, busWide(b.cls, sheet) / 2 + 0.5); across.push(b.path); } });
    for (const l of lines) for (const path of l.paths) if (near(path, 12)) { solid.line(path, SIZES.rail[sheet.id] / 2 + SIZES.gap[sheet.id] + 0.5); across.push(path); }
    for (const m of marks) for (const bar of [m.ends, ...(m.more ?? [])]) if (near(bar, 20)) solid.line(bar, SIZES.rail[sheet.id] + 2.5);
    for (const d of discs) solid.dot(d.at, SIZES.letterDisc[sheet.id] + 0.5);
    for (const n of stationNames) {
      if (n.railAlt.length) continue;
      solid.box(n.box, 0.5);
      for (const b of n.letters) solid.dot(b.at, SIZES.nameLetter[sheet.id] + 0.5);
    }
    for (const hall of walls) solid.room(hall.ring, 0.5);
    for (const q of squares) solid.box(q.box, SIZES.groupStreetApart);
    const stops = g.table.stops.filter((x) => x.street === s.street).map((x) => ({ ...x, group: ti, px: toPx(x.feature.geometry.coordinates, sheet.zoom) }));
    const lettering = { s, stops, solid, across: crossingsAlong(s.path, across) };
    letterings.push(lettering);
    squares.push(...placeStreetLetters(s, stops, solid, lettering.across));
  }
  // Lettering keeps off the squares: a list's or a name's stretch with its lettering on its side
  // (labelSide's `up`, or below) and its halo, off each square.
  const squareRoom = SIZES.group.badge / 2 + SIZES.groupStreetRim + 2;
  // The room beside a stretch that its lettering takes, as points.
  const beside = (path, rows = 1) => {
    const [a, b] = [path[0], path.at(-1)];
    const run = a[0] > b[0] ? [a[0] - b[0], a[1] - b[1]] : [b[0] - a[0], b[1] - a[1]];
    const l = Math.hypot(...run) || 1;
    const k = side(path, rows) < 0 ? -1 : 1;
    const up = [(k * run[1]) / l, (-k * run[0]) / l];
    const tall = 4 + 2.5 + (0.72 + SIZES.busRowHeight * (rows - 1)) * size + 2;
    return resample(path, 2).flatMap((p) => [0, 0.25, 0.5, 0.75, 1].map((f) => [p[0] + up[0] * tall * f, p[1] + up[1] * tall * f]));
  };
  const onSquare = (path, rows = 1) => {
    if (!squares.length) return false;
    const pts = beside(path, rows);
    return squares.some((q) => pts.some((p) => Math.abs(p[0] - q.at[0]) < squareRoom && Math.abs(p[1] - q.at[1]) < squareRoom));
  };
  // Nor across another street's line (#952): a list laid over a crossing street reads as that
  // street's numbers (Principle 4), and a two-row stack there is a wall across several lines
  // (Principle 5). The whole band the figures take is tested exactly, as a turned rectangle
  // against each segment of the bus streets near it, never against the one it names (a list
  // sits beside its own street).
  const crossesStreet = (path, rows, run) => {
    const own = (run?.of ?? []).map((s) => s.path);
    const [a, b] = [path[0], path.at(-1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    const k = side(path, rows) < 0 ? -1 : 1;
    const up = [(k * dy) / l, (-k * dx) / l];
    const tall = 4 + 2.5 + (0.72 + SIZES.busRowHeight * (rows - 1)) * size + 2;
    // A pixel of air round the figures, so a line that grazes the box counts as under them.
    const pad = 1.5;
    const u = [dx / l, dy / l];
    const a2 = [a[0] - u[0] * pad, a[1] - u[1] * pad], b2 = [b[0] + u[0] * pad, b[1] + u[1] * pad];
    const up2 = [up[0] * (tall + pad), up[1] * (tall + pad)];
    const box = [a2, b2, [b2[0] + up2[0], b2[1] + up2[1]], [a2[0] + up2[0], a2[1] + up2[1]]];
    const xs = box.map((p) => p[0]), ys = box.map((p) => p[1]);
    const near = nearBus.near([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]).filter((o) => !own.includes(o.path));
    // Separating axes: two convex shapes miss if an edge of either leaves a gap.
    const separated = (A, B) => {
      for (const poly of [A, B]) for (let i = 0; i < poly.length; i++) {
        const p = poly[i], q = poly[(i + 1) % poly.length];
        const ax = [-(q[1] - p[1]), q[0] - p[0]];
        const proj = (pts) => pts.map(([x, y]) => x * ax[0] + y * ax[1]);
        const [pa, pb] = [proj(A), proj(B)];
        if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return true;
      }
      return false;
    };
    return near.some((o) => o.path.some((p, i) => i > 0 && !separated(box, [o.path[i - 1], p])));
  };
  // A route number reads along its street, so it goes only where the stretch it is set on is
  // straight enough to turn its figures by one angle: no segment may swing past the page's
  // own line limit (`text-max-angle`, 25°) from the stretch's chord (#597). Below the figures
  // a bend is a hairline; above them the words would fan round it.
  const TURN_LIMIT = 25;
  const straightEnough = (path) => {
    const [a, b] = [path[0], path.at(-1)];
    const chord = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (let i = 1; i < path.length; i++) {
      const [dx, dy] = [path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]];
      if (dx * dx + dy * dy < 1e-9) continue;
      let turn = Math.atan2(dy, dx) - chord;
      while (turn > Math.PI / 2) turn -= Math.PI;
      while (turn < -Math.PI / 2) turn += Math.PI;
      if (Math.abs((turn * 180) / Math.PI) > TURN_LIMIT) return false;
    }
    return true;
  };
  // Nor on a hall's floor: the number belongs to the street beside it, and there it would read
  // as the room's own label (#597, Civic Center z15).
  const onHall = (path, rows = 1) => {
    if (!walls.length) return false;
    const pts = beside(path, rows).filter((_, i) => i % 5 >= 1);
    return walls.some((w) => pts.some((p) => within(p, w.ring)));
  };
  // Bus stops with the street each is on, in the sheet's pixels, asked for once.
  let stopsPx = null;
  const onStreets = () => (stopsPx ??= busStops(stops, routes).map((f) => ({ at: toPx(f.geometry.coordinates, sheet.zoom),
    routes: String(f.properties.lines ?? f.properties.routes ?? '').split(/[ ,]+/).filter(Boolean), street: stopStreet(f.properties.name) })));
  // The stops' rings, from the sheet that draws them. A ring half under a rail line can't be read
  // as a stop: one that close to a line is not drawn.
  const clear = SIZES.rail[sheet.id] / 2 + SIZES.stopRing;
  const rings = sheet.zoom < SIZES.stopFrom ? [] : stopRings(busStops(stops, routes), bus, sheet, undefined, freeRoutes(routes))
    .filter((r) => !lines.some((l) => l.paths.some((path) => boxed(path, r.at, clear) && nearest(path, r.at).d < clear)));
  // A name or a list keeps off each stop's ring, where the page keeps lettering off it.
  const cell = 64;
  const ringGrid = new Map();
  for (const r of rings) { const k = `${Math.floor(r.at[0] / cell)},${Math.floor(r.at[1] / cell)}`; ringGrid.set(k, [...(ringGrid.get(k) ?? []), r.at]); }
  // The ring's room and the lettering's own padding, less the air already at each end of its stretch.
  const room = SIZES.stopRoom + SIZES.nameListPad - SIZES.busLabelAir;
  const onStop = (path) => {
    const xs = path.map((p) => p[0]), ys = path.map((p) => p[1]);
    for (let gx = Math.floor((Math.min(...xs) - room) / cell); gx <= Math.floor((Math.max(...xs) + room) / cell); gx++)
      for (let gy = Math.floor((Math.min(...ys) - room) / cell); gy <= Math.floor((Math.max(...ys) + room) / cell); gy++)
        for (const p of ringGrid.get(`${gx},${gy}`) ?? []) if (nearest(path, p).d < room) return true;
    return false;
  };
  // Nor across an edge of the page's tiles: there MapLibre may not set it.
  const oneTile = (path) => [0, 1].every((k) => {
    const xs = path.map((p) => Math.floor(p[k] / SIZES.sourceTile));
    return Math.min(...xs) === Math.max(...xs);
  });
  const naming = sheet.zoom >= SIZES.streetNameFrom;
  const reach = Math.max(SIZES.busMerge[sheet.id], 8);
  // Mixed-case words run wider than route figures: about 0.58 em a letter.
  const wordsWide = (text) => String(text).length * size * 0.58;
  const named = [];
  const listedRuns = [];
  // Each list with what it takes to set it elsewhere on its own line (makeWay, below).
  const lists = [];
  // What a name carried in from the wider drawing is placed against (carryNames, at the end).
  let carrying = null;
  // Every list set, as drawn: its stretch, its rows and its street's class (the tables keep off them).
  const numbered = [];
  // A homeless list (#321, labelRuns) is set only where its figures clear every
  // station name's box: the page then lets it stand over the name's padding alone.
  const homelessClear = (path, rows) => {
    if (!stationNames.length) return true;
    // beside's first fraction is the street's centreline, which may itself pass
    // a name's box; the figures sit in the band from a quarter of its reach out.
    const pts = beside(path, rows).filter((_, i) => i % 5 >= 1);
    return stationNames.every((n) => !pts.some((p) => p[0] > n.box[0] && p[0] < n.box[2] && p[1] > n.box[1] && p[1] < n.box[3]));
  };
  // Every station name as the page measures it: the text box and the chips beside it (the
  // same reach `bx` writes for the plan and qa/1100-count.mjs checks). A route list keeps off it.
  const nameChip = SIZES.nameLetter[sheet.id] + SIZES.nameLetterRim;
  const nameBoxes = stationNames.filter((n) => !n.railAlt.length).map((n) => {
    const boxes = [n.box, ...n.letters.map((b) => [b.at[0] - nameChip, b.at[1] - nameChip, b.at[0] + nameChip, b.at[1] + nameChip])];
    const [x0, y0, x1, y1] = [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0, angle: 0 };
  });
  // A route list's screen box where it is set: one row along the street's chord, two stacked
  // centred on its stretch and turned as the street runs (style.js, bus-number / bus-stack).
  const measure = (path, rows, text, need) => {
    const [a, b] = [path[0], path.at(-1)];
    const [x, y] = rows > 1 ? pointAlong(path, length(path) / 2) : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    // The page sets a list off its line (style.js, text-offset): this far, on the side the
    // street had room. Without it the box is on the line, and two lists on crossing streets
    // look farther apart here than they do on screen.
    const lift = (size / 2 + 1.5) + (0.36 - (rows > 1 ? 1.15 / 2 : 0)) * size;
    const off = (side(path, rows) < 0 ? lift : -lift);
    return { x: x - Math.sin(angle) * off, y: y + Math.cos(angle) * off, w: need, h: rows * size * 1.15, angle };
  };
  // The wider drawing's anchors for route lists and street names (#331), so a shared copy
  // keeps its place across the band edge. Null on the widest drawing, which has none.
  const listPrior = wider ? listPriors(wider, sheet.zoom) : null;
  for (const run of labelRuns(toLabel, SIZES.busLabelEvery[sheet.id], width, (path, rows, own) => side(path, rows) !== 0 && !onSquare(path, rows) && !onHall(path, rows) && straightEnough(path) && !crossesStreet(path, rows, own), { shorter: common.shorter, expand: common.full, clear: homelessClear, repeats: { apart: SIZES.nameScreen, share: 1 }, prior: listPrior, gap: SIZES.busLabelGap, measure, avoid: nameBoxes })) {
    listedRuns.push(run.path);
    const below = side(run.path, run.rows) < 0 ? { side: -1 } : {};
    const whySide = sideWhyFor(run.path, run.rows);
    if (run.rows === 1) {
      // From the sheet that names bus streets, the street's name leads its list where the block
      // the list sits in holds both, clear of stops and of a tile's edge: the list itself is
      // never moved off a place it had.
      let lead = null;
      if (naming) {
        const name = runStreet({ path: run.path, routes: common.full(run.routes) }, onStreets(), reach, SIZES.streetAhead[sheet.id]);
        const piece = run.run.pieces.find((q) => q.from <= run.run.mid && run.run.mid <= q.from + q.len) ?? { from: 0, len: length(run.run.path) };
        const span = (wordsWide(name ?? '') + size * SIZES.nameGap + listed(run.routes).length * size * 0.5 + 2 * SIZES.busLabelAir) * 1.15;
        if (name && span <= piece.len) {
          const mid = Math.min(piece.from + piece.len - span / 2, Math.max(piece.from + span / 2, run.run.mid));
          let path = partOf(run.run.path, mid - span / 2, mid + span / 2);
          const [a, b] = [path[0], path.at(-1)];
          if (a[0] > b[0] + 1e-6 || (Math.abs(a[0] - b[0]) <= 1e-6 && a[1] < b[1])) path = [...path].reverse();
          if (path.length > 1 && oneTile(path) && !onStop(path) && side(path, 1) === side(run.path, 1) && !onSquare(path, 1)) lead = { name, path };
        }
      }
      if (lead) named.push({ name: lead.name, at: pointAlong(lead.path, length(lead.path) / 2) });
      lists.push({ run, rows: 1, path: lead?.path ?? run.path, on: run.path, lead: lead?.name ?? null, at: features.length });
      numbered.push({ path: lead?.path ?? run.path, rows: 1, cls: run.cls, side: below.side ?? 1 });
      features.push(feature({ kind: 'bus-label', cls: run.cls, ...timesOf(run), label: listed(run.routes), ...allRoutes(run.routes), ...(run.omitted ? { omitted: run.omitted } : {}), n: run.n, ...(run.homeless ? { homeless: true } : {}), ...below, ...(whySide ? { sideWhy: whySide } : {}), ...labelPair(run), ...(lead ? { street: lead.name } : {}) },
        { type: 'LineString', coordinates: (lead?.path ?? run.path).map(back) }));
      continue;
    }
    // Two rows stacked beside the street: one piece of lettering, turned the way the street runs.
    lists.push({ run, rows: run.rows, path: run.path, on: run.path, lead: null, at: features.length });
    numbered.push({ path: run.path, rows: run.rows, cls: run.cls, side: below.side ?? 1 });
    const [a, b] = [run.path[0], run.path.at(-1)];
    features.push(feature({ kind: 'bus-stack', cls: run.cls, ...timesOf(run), label: stacked(run.routes).join('\n'), ...allRoutes(run.routes), ...(run.omitted ? { omitted: run.omitted } : {}), n: run.n, ...(run.homeless ? { homeless: true } : {}), ...(whySide ? { sideWhy: whySide } : {}), ...labelPair(run), angle: Math.round((Math.atan2(b[1] - a[1], b[0] - a[0]) * 1800) / Math.PI) / 10, ...below },
      { type: 'Point', coordinates: back(pointAlong(run.path, length(run.path) / 2)) }));
  }
  // A list's lettering, on the side of its street the page sets it (labelSide's `up`, or below):
  // a band `reach` either side of `band`, and its street's half width.
  const listInk = (q) => {
    const half = busWide(q.cls, sheet) / 2;
    const reach = (half + 2.5 + (0.72 + SIZES.busRowHeight * (q.rows - 1)) * size + 2) / 2;
    const [a, b] = [q.path[0], q.path.at(-1)];
    const run = a[0] > b[0] ? [a[0] - b[0], a[1] - b[1]] : [b[0] - a[0], b[1] - a[1]];
    const l = Math.hypot(...run) || 1;
    const up = [(q.side * run[1]) / l, (-q.side * run[0]) / l];
    return { half, reach, band: q.path.map((p) => [p[0] + up[0] * reach, p[1] + up[1] * reach]) };
  };
  // The letters on the streets again, with the lists that now keep off them in their way: a
  // letter moves only if a list's lettering came nearer it than the lists' own check saw.
  for (const c of letterings) {
    const r = c.solid;
    for (const q of numbered) if (q.path.some((p) => p[0] > r.x0 - 30 && p[0] < r.x0 + r.w + 30 && p[1] > r.y0 - 30 && p[1] < r.y0 + r.h + 30)) {
      const { reach, band } = listInk(q);
      c.solid.line(band, reach + 0.5);
    }
    c.base = placeStreetLetters(c.s, c.stops, c.solid, c.across);
  }
  if (letterings.length) squares = letterings.flatMap((c) => c.base);
  // Each stop-group table is a key the page sets on the screen, not on the ground (main.js,
  // placeKey): on each sheet that draws its streets, the build says where its lettered stops are,
  // and the page shows the key whenever one of them is in view. scripts/sheets.mjs moves these
  // into sheets.json.
  for (const [ti, g] of grouped.entries()) {
    const at = g.streets.flatMap((s) => s.stops.map((q) => q.at));
    if (at.length) features.push(feature({ kind: 'group-key', group: ti, title: g.table.title, rows: groupRows(g.table.rows) }, { type: 'MultiPoint', coordinates: at.map(back) }));
  }
  // Each lettered stop's square on its street: its letter, and for a tap its name and routes.
  for (const q of squares) {
    const p = q.feature.properties;
    features.push(feature({ kind: 'group-stop', group: q.group, letter: q.letter, li: letterIndex(grouped[q.group].table, q.letter), name: stopName(p.name), heading: p.heading ?? '', routes: inOrder(q.routes).join(', ') }, { type: 'Point', coordinates: back(q.at) }));
  }
  // From sheet 3 the bus streets are named, from their stops (runStreet): each piece takes the name its
  // stops give, and pieces that carry straight on under one name are one run, labelled like route lists.
  // The page sets these after the route numbers, so a name takes only room the numbers left.
  if (naming) {
    const NONE = '-';
    const byName = bus.map((st) => ({ ...st, routes: runStreet(st, onStreets(), reach, SIZES.streetAhead[sheet.id])?.replace(/ /g, ' ') ?? NONE }));
    const wide = (st) => wordsWide(st.routes) + 2 * SIZES.busLabelAir;
    // A name takes a stretch no route list is on: it keeps half a line of its type off every list's
    // street, along its length and at its ends (both stretches already carry air at their ends; the
    // page, which places lists first, drops a name that would still touch one). The lists' streets
    // are on a grid, every two pixels, so each try asks only the lists near it.
    const clearOf = size / 2;
    const listGrid = new Map();
    const filed = (q) => resample(q, 2).map((p) => { const k = `${Math.floor(p[0] / cell)},${Math.floor(p[1] / cell)}`; const here = listGrid.get(k) ?? listGrid.set(k, []).get(k); here.push(p); return [k, p]; });
    const onGrid = listedRuns.map(filed);
    // A list moved along its line is on its new stretch, not its old one.
    const relist = (i, path) => { for (const [k, p] of onGrid[i]) listGrid.get(k).splice(listGrid.get(k).indexOf(p), 1); onGrid[i] = filed(path); };
    const listedOn = (path) => resample(path, 2).some(([x, y]) => {
      for (let gx = Math.floor((x - clearOf) / cell); gx <= Math.floor((x + clearOf) / cell); gx++)
        for (let gy = Math.floor((y - clearOf) / cell); gy <= Math.floor((y + clearOf) / cell); gy++)
          for (const q of listGrid.get(`${gx},${gy}`) ?? []) if (Math.hypot(q[0] - x, q[1] - y) < clearOf) return true;
      return false;
    });
    // A street named at the head of a list nearby is not named again there.
    const again = (name, path) => { const m = pointAlong(path, length(path) / 2); return named.some((o) => o.name === name && dist(o.at, m) < SIZES.streetEvery[sheet.id]); };
    // Nor on a stop: a name slides along its street to a stretch between stops.
    // `spare`: a name that only fills free room (fillNames), as it stays on closer drawings.
    const nameStreet = (run, label, spare = false) => {
      const below = side(run.path, 1) < 0 ? { side: -1 } : {};
      // The routes on the street it names (`lines`, a list as labels give one), so the page shows
      // the name with them while one is picked, as it shows their numbers.
      const mid = pointAlong(run.path, length(run.path) / 2);
      const lines = inOrder([...new Set(bus.filter((st) => boxed(st.path, mid, 1) && nearest(st.path, mid).d < 1).flatMap((st) => String(st.routes).split(' ').filter(Boolean)))]).join(', ');
      const whySide = sideWhyFor(run.path, 1);
      features.push(feature({ kind: 'bus-street', cls: run.cls, ...timesOf(run), label, lines, ...below, ...(whySide ? { sideWhy: whySide } : {}), ...(spare ? { spare: true } : {}) }, { type: 'LineString', coordinates: run.path.map(back) }));
    };
    const namedStreets = byName.filter((st) => st.routes !== NONE);
    const fits = (path) => oneTile(path) && side(path, 1) !== 0 && !listedOn(path) && !onStop(path) && !onSquare(path, 1);
    // A bus can follow a straight alignment through a change of street name.
    // Use the repeat spacing separately for each name on that alignment.
    for (const [name, streets] of Map.groupBy(namedStreets, (st) => st.routes)) {
      const label = name.replace(/\u00a0/g, ' ');
      for (const run of labelRuns(streets, SIZES.streetEvery[sheet.id], wide, fits, { slide: true, prior: listPrior })) {
        if (!again(label, run.path)) nameStreet(run, label);
      }
    }
    carrying = { streets: namedStreets, wide, listedOn, relist, nameStreet };
  }
  if (rail) features.push(...rail.features);
  else for (const l of lines) {
    features.push(feature({ kind: 'rail', route: l.route, color: l.color, ...(l.railKind ? { railKind: l.railKind } : {}), ...runsProps(l) }, { type: 'MultiLineString', coordinates: l.paths.map((p) => p.map(back)) }));
  }
  features.push(...railKeepout(features, sheet));
  // Bus/rail crossings (#519, bridgeCrossings, above): the short span of each bus street
  // across the rail it crosses, in that street's own properties so the page inks it as the
  // street, plus the two end ticks. From the zoom-12 sheet up, wherever both draw.
  if (sheet.zoom >= 12) {
    const streetsForBridge = bus.map((s) => ({ path: s.path, cls: s.cls,
      ...(s.tier ? { tier: s.tier } : {}), ...timesOf(s), ...(isExpress(s.routes, airport) ? { airport: true } : {}),
      ...(isExpress(s.routes, express) ? { express: true } : {}), ...pairOf(s) }));
    for (const crossing of bridgeCrossings(streetsForBridge, lines, sheet)) {
      const s = bus[crossing.bus];
      const mine = streetsForBridge[crossing.bus];
      const { path: _path, ...props } = mine;
      features.push(feature({ kind: 'bridge', cls: s.cls, routes: listed(s.routes), n: s.n, ...props, ...(crossing.terminal ? { terminal: true } : {}) },
        { type: 'LineString', coordinates: crossing.path.map(back) }));
      for (const tick of crossing.ticks) features.push(feature({ kind: 'bridge-tick' }, { type: 'LineString', coordinates: tick.map(back) }));
    }
  }
  for (const m of marks) {
    // The walk between a station's platform groups: a row of dots from mark to mark,
    // so two marks read as one station and a hall between them is not a blank slab
    // (DESIGN.md, "Platform groups").
    for (const [a, b] of m.walks ?? []) features.push(feature({ kind: 'walk' }, { type: 'LineString', coordinates: [back(a), back(b)] }));
    const properties = { kind: 'station', shape: 'bar', id: m.id, name: m.name, hub: m.hub, end: m.end, lines: m.lines };
    // A bar is drawn as a short round-ended line; a single stop is a bar of no length: a dot.
    for (const [i, [a, b]] of [m.ends, ...m.more].entries()) {
      const single = dist(a, b) < 0.5;
      const fat = !i && m.fat;
      if (!rail) {
        features.push(feature({ ...properties, single, fat }, { type: 'LineString', coordinates: [back(a), back(single ? [a[0] + 0.5, a[1]] : b)] }));
        continue;
      }
      const mid = lerp(a, b, 0.5);
      const { center, shift } = rail.attach(mid, String(m.lines).split(' '));
      const angle = single ? 0 : Math.atan2(b[1] - a[1], b[0] - a[0]);
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const markOffset = [shift[0] * cos + shift[1] * sin, shift[1] * cos - shift[0] * sin].map((v) => Math.round(v * 100) / 100);
      const w = SIZES.rail[sheet.id];
      const thin = single ? w + 1.4 : w * 0.72 + (m.hub ? 2.2 : 0);
      const width = fat ? 1.6 * thin + 1 : thin;
      const mark = `station-bar-${Math.round(dist(a, b) * 2)}-${Math.round(width * 4)}`;
      features.push(feature({ ...properties, single, fat, angle: angle * 180 / Math.PI, markOffset, mark }, { type: 'Point', coordinates: back(center) }));
    }
  }
  for (const b of discs) {
    const { center, shift } = rail ? rail.attach(b.at, [b.route]) : { center: b.at, shift: [0, 0] };
    const size = (SIZES.letterDisc[sheet.id] - 1.5) * SIZES.letterText;
    const attached = rail ? { px: shift.map((v) => Math.round(v * 100) / 100),
      em: [shift[0] / size, shift[1] / size + SIZES.letterLift].map((v) => Math.round(v * 1000) / 1000) } : {};
    features.push(feature({ kind: 'letter', route: b.route, color: b.color, ink: b.ink, ...(b.railKind ? { railKind: b.railKind, square: b.railKind === 'commuter' } : {}), ...runsProps(b), ...attached }, { type: 'Point', coordinates: back(center) }));
  }
  // A name with a second place for a picked route (names) says which picks it gives way to
  // (`under`), and each second place which picks show it (`alt`), as "|28|0|"; a name with no
  // place off a route says which picks run under it (`cover`): style.js, name.
  const bars = (routes) => `|${routes.join('|')}|`;
  // Each placing carries a stable id and measured box for checking the printed drawing.
  const fixed = (v) => Math.round(v * 10) / 10;
  for (const [ni, n] of stationNames.entries()) {
    const m = n.mark;
    const railTag = { ...(n.railAlt.length ? { railAlt: bars(n.railAlt) } : {}), ...(n.railUnder.length ? { railUnder: bars(n.railUnder) } : {}) };
    const under = { ...railTag, ...(n.alts.length ? { under: bars(n.alts.flatMap((a) => a.routes)) } : {}), ...(n.left.length ? { cover: bars(n.left) } : {}) };
    for (const [k, [place, tag]] of [[n, under], ...n.alts.map((a) => [a, { ...railTag, alt: bars(a.routes) }])].entries()) {
      const nid = `${ni}.${k}`;
      const attachment = rail && !place.arrow ? rail.attach(n.at, String(m.lines).split(' ')) : { center: n.at, shift: [0, 0] };
      // The measured box follows the chips as drawn (held, below): an end station's
      // row is its line-end sign, or centred on the station across its end.
      const chip = SIZES.nameLetter[sheet.id];
      const signRow = m.end && place.letters.length && sheet.whole
        ? signChips(attachment.center, place.letters.length, signSides?.get(m.id), chip) : null;
      const signAt = (i) => signRow[i];
      // The chips as drawn (held, below): the end sign on its side, unless that would
      // lay the row over the name's text, in which case they stay where the name was
      // scored with them (#547). On the closer sheets there is no end sign: the name's
      // own row is the only row, so it is never re-centred on the station behind it.
      const textBox = (() => { const tb = place.textBox ?? place.box; return [tb[0] - 2, tb[1] - 2, tb[2] + 2, tb[3] + 2]; })();
      const overText = signRow && place.letters.some((b, i) => { const c = signAt(i); return c[0] + chip > textBox[0] && c[0] - chip < textBox[2] && c[1] + chip > textBox[1] && c[1] - chip < textBox[3]; });
      const chipAt = (b, i) => (signRow && !overText ? signAt(i) : b.at);
      const chipR = chip + SIZES.nameLetterRim;
      const reach = [place.box, ...place.letters.map((b, i) => { const c = chipAt(b, i); return [c[0] - chipR, c[1] - chipR, c[0] + chipR, c[1] + chipR]; })];
      const bx = [Math.min(...reach.map((b) => b[0])) - n.at[0], Math.min(...reach.map((b) => b[1])) - n.at[1], Math.max(...reach.map((b) => b[2])) - n.at[0], Math.max(...reach.map((b) => b[3])) - n.at[1]].map(fixed).join(',');
      // The words alone, without the row of letters below them: the page keeps a name on the
      // screen by this box, so a long terminus row at a phone's edge does not take the name
      // with it (#947, Union Station at the z14 hub). The row is still in `bx` for its chips.
      // Like `bx`, it is the measured box without the halo air the page adds.
      const words = place.textBox ?? place.box;
      const tx = [words[0] - n.at[0], words[1] - n.at[1], words[2] - n.at[0], words[3] - n.at[1]].map(fixed).join(',');
      const nameSize = n.minor ? SIZES.nameMinor : SIZES.name[sheet.id];
      const offset = rail ? place.offset.map((v, i) => v + attachment.shift[i] / nameSize) : place.offset;
      features.push(feature({ kind: 'station', shape: 'name', id: m.id, name: m.name, hub: m.hub, end: m.end, lines: m.lines, minor: n.minor, text: place.text, anchor: place.anchor, side: place.anchor, offset, justify: place.justify, nid,
        ...((place.sideWhy ?? (k === 0 ? n.sideWhy : null)) ? { sideWhy: place.sideWhy ?? n.sideWhy } : {}),
        bx: rail ? bx.split(',').map((v, i) => fixed(Number(v) + attachment.shift[i % 2])).join(',') : bx,
        tx: rail ? tx.split(',').map((v, i) => fixed(Number(v) + attachment.shift[i % 2])).join(',') : tx, ...tag },
        { type: 'Point', coordinates: back(attachment.center) }));
      // On the whole district a name's letters are held to it in pixels, at its station: the page
      // rests that sheet closer than it is drawn on a wider screen (#152, main.js), and a letter
      // placed on the ground would drift off its name there. `px` places the disc, `em` its letter
      // (in the letter's own size), and `held` marks it (style.js: letter-chip).
      const held = (b, row = [b], i = 0) => {
        // A line-end station's chip is the end sign on the whole district: one row as
        // wide as the discs are drawn, set just past the end on the side the build
        // chose for it (labels.mjs), so no chip sits on the line or its tick and no two
        // overlap (#924). Where the sign would lie over the name's own text, the row
        // stays where the name was scored with it (#547). On the closer sheets there is
        // no end sign: the name's own row stands where it was scored, never re-centred
        // on the station behind it.
        const at = signRow && !overText ? signRow[i] : b.at;
        const d = at.map((v, k) => v - attachment.center[k]);
        const size = SIZES.nameLetter[sheet.id] * SIZES.letterText;
        return { held: true, px: d.map(fixed), em: [d[0] / size, d[1] / size + SIZES.letterLift].map((v) => Math.round(v * 1000) / 1000) };
      };
      const rows = [[place.letters, tag], ...(n.railOthers?.length ? [[n.bare, { railAlt: bars(n.railOthers) }]] : [])];
      for (const [row, shown] of rows) row.forEach((b, i) => features.push(feature({ kind: 'letter', small: true, route: b.route, color: b.color, ink: b.ink, ...((lines.find((l) => l.route === b.route)?.railKind) ? { railKind: lines.find((l) => l.route === b.route).railKind, square: lines.find((l) => l.route === b.route).railKind === 'commuter' } : {}), ...runsProps(b), nid, ...(rail ? { stationId: m.id } : {}), ...shown, ...(sheet.whole || rail ? held(b, row, i) : {}) }, { type: 'Point', coordinates: back(sheet.whole || rail ? attachment.center : b.at) })));
      // A pointing name's arrow, held to it in pixels like its letters (style.js: pointer).
      if (place.arrow) features.push(feature({ kind: 'pointer', name: m.name, nid, ...tag, held: true, px: [place.arrow.at[0] - n.at[0], place.arrow.at[1] - n.at[1]].map(fixed), turn: place.arrow.turn }, { type: 'Point', coordinates: back(n.at) }));
    }
  }
  // A stop RTD letters by its group says its letter where its ring would be.
  for (const r of rings) features.push(feature({ kind: 'stop', id: r.id, name: r.letter ? stopName(r.name) : r.name, heading: r.heading, ...(r.bearing != null ? { bearing: r.bearing } : {}), routes: r.routes.join(', '), ...(r.letter ? { letter: r.letter, li: letterIndex(tables.find((t) => t.streets.includes(stopStreet(r.name))), r.letter) } : {}) }, { type: 'Point', coordinates: back(r.at) }));
  // What is left for the street lettering once everything else is set (#159): a list the page
  // cannot set slides along its line; then, where bus streets are named, the wider drawing's names
  // are carried in, and long stretches still unnamed are named. Placed last, so each also keeps off
  // this drawing's station names and line letters, which the page sets before it.
  let nameHandover = null;
  {
    const boxes = features.flatMap(({ properties: p, geometry }) => {
      if (p.kind === 'station' && p.shape === 'name' && !p.alt && !p.railAlt) {
        const at = toPx(geometry.coordinates, sheet.zoom);
        const [x0, y0, x1, y1] = String(p.bx).split(',').map(Number);
        return [[at[0] + x0, at[1] + y0, at[0] + x1, at[1] + y1]];
      }
      if (p.kind === 'letter' && !p.small) {
        const at = toPx(geometry.coordinates, sheet.zoom).map((v, i) => v + (p.px?.[i] ?? 0));
        const r = SIZES.letterDisc[sheet.id];
        return [[at[0] - r, at[1] - r, at[0] + r, at[1] + r]];
      }
      return [];
    });
    const boxGrid = new Map();
    for (const b of boxes) for (let gx = Math.floor(b[0] / cell); gx <= Math.floor(b[2] / cell); gx++)
      for (let gy = Math.floor(b[1] / cell); gy <= Math.floor(b[3] / cell); gy++) { const k = `${gx},${gy}`; (boxGrid.get(k) ?? boxGrid.set(k, []).get(k)).push(b); }
    const onLettering = (path, rows = 1) => beside(path, rows).some(([x, y]) =>
      boxGrid.get(`${Math.floor(x / cell)},${Math.floor(y / cell)}`)?.some(([x0, y0, x1, y1]) => x > x0 && x < x1 && y > y0 && y < y1));
    // A route list gives a carried name its stretch by moving along its own line (#159), if
    // there is a legible spot for it there: within its own share of the list spacing, showing
    // the same routes, on one tile, and clear of everything a name keeps off, of rail, and of
    // every other list and name. Where there is none, the list stays and the name gives way.
    const clearOf = size / 2;
    const inked = (path, rows) => {
      const pts = [...resample(path, 2), ...beside(path, rows)];
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      return { pts, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
    };
    const touching = (a, b) => a.box[0] < b.box[2] + clearOf && b.box[0] < a.box[2] + clearOf && a.box[1] < b.box[3] + clearOf && b.box[1] < a.box[3] + clearOf
      && a.pts.some((p) => b.pts.some((q) => Math.abs(p[0] - q[0]) < clearOf && Math.abs(p[1] - q[1]) < clearOf));
    const inkOfList = (q) => (q.ink ??= inked(q.path, q.rows));
    const nameInk = new Map();
    const inkOfName = (f) => nameInk.get(f) ?? nameInk.set(f, inked(f.geometry.coordinates.map((c) => toPx(c, sheet.zoom)), 1)).get(f);
    // Whether a stretch's lettering would touch a street name already set: the names are on a grid,
    // taken in as they are added to the drawing.
    const nameGrid = new Map();
    let filedNames = 0;
    const cells = ([x0, y0, x1, y1]) => {
      const keys = [];
      for (let gx = Math.floor((x0 - clearOf) / cell); gx <= Math.floor((x1 + clearOf) / cell); gx++)
        for (let gy = Math.floor((y0 - clearOf) / cell); gy <= Math.floor((y1 + clearOf) / cell); gy++) keys.push(`${gx},${gy}`);
      return keys;
    };
    const onName = (ink) => {
      for (; filedNames < features.length; filedNames++) {
        const f = features[filedNames];
        if (f.properties.kind === 'bus-street') for (const k of cells(inkOfName(f).box)) (nameGrid.get(k) ?? nameGrid.set(k, []).get(k)).push(f);
      }
      return cells(ink.box).some((k) => nameGrid.get(k)?.some((f) => touching(ink, inkOfName(f))));
    };
    const railRoom = SIZES.rail[sheet.id] / 2 + 1;
    // Rail's segments on a grid, so each point asks only the ones near it.
    let railGrid = null;
    const filedRail = () => {
      const grid = new Map();
      for (const l of lines) for (const path of l.paths) for (let i = 1; i < path.length; i++) {
        const seg = [path[i - 1], path[i]];
        for (const k of cells([Math.min(seg[0][0], seg[1][0]), Math.min(seg[0][1], seg[1][1]), Math.max(seg[0][0], seg[1][0]), Math.max(seg[0][1], seg[1][1])])) (grid.get(k) ?? grid.set(k, []).get(k)).push(seg);
      }
      return grid;
    };
    const onRail = (pts) => pts.some((p) => (railGrid ??= filedRail()).get(`${Math.floor(p[0] / cell)},${Math.floor(p[1] / cell)}`)?.some(([a, b]) => toSegment(p, a, b).d < railRoom));
    const nearList = streetIndex(toLabel);
    // The routes of the streets a stretch runs along (a cross street touches it only once).
    const routesAlong = (path) => {
      const pts = resample(path, 4);
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const near = nearList.near([Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) + 1, Math.max(...ys) + 1]);
      return inOrder([...new Set(near.filter((st) => pts.filter((p) => boxed(st.path, p, 1) && nearest(st.path, p).d < 1).length >= Math.min(3, pts.length))
        .flatMap((st) => String(st.routes).split(' ').filter(Boolean)))]).join(' ');
    };
    const middle = (path) => pointAlong(path, length(path) / 2);
    const relocated = (q, name, rows = q.rows, twins = SIZES.busLabelEvery[sheet.id]) => {
      const { path: line, pieces, mid } = q.run.run;
      const total = length(line), every = SIZES.busLabelEvery[sheet.id];
      const span = rows === q.rows ? length(q.path) : Math.min(total, width({ routes: q.run.routes }, rows) * 1.15);
      if (total < span || span < width({ routes: q.run.routes }, rows)) return null;
      const shows = routesAlong(q.path);
      const peers = lists.filter((o) => o !== q && o.run.routes === q.run.routes).map((o) => middle(o.path));
      const tries = [];
      for (let x = span / 2; x <= total - span / 2 + 1e-6; x += SIZES.labelSlide) {
        if (Math.abs(x - mid) > every / 2) continue;
        const block = pieces.some((p) => p.from <= x - span / 2 + 1e-6 && x + span / 2 <= p.from + p.len + 1e-6);
        // A list led by its street's name stays within one block, as it was set.
        if (q.lead && !block) continue;
        tries.push({ x, block });
      }
      for (const { x } of tries.sort((a, b) => b.block - a.block || Math.abs(a.x - mid) - Math.abs(b.x - mid))) {
        let path = partOf(line, x - span / 2, x + span / 2);
        if (path.length < 2) continue;
        const [a, b] = [path[0], path.at(-1)];
        if (a[0] > b[0] + 1e-6 || (Math.abs(a[0] - b[0]) <= 1e-6 && a[1] < b[1])) path = [...path].reverse();
        if (rows > 1 && path.some((p) => toSegment(p, path[0], path.at(-1)).d > 2)) continue;
        if (!oneTile(path) || side(path, rows) === 0 || onStop(path) || onSquare(path, rows) || onLettering(path, rows)) continue;
        const m = middle(path);
        if (peers.some((o) => dist(m, o) < Math.min(twins, dist(middle(q.path), o)) - 1e-6)) continue;
        const ink = inked(path, rows);
        if (name && touching(ink, name) || onRail(ink.pts)) continue;
        if (lists.some((o) => o !== q && touching(ink, inkOfList(o)))) continue;
        if (onName(ink)) continue;
        if (shows !== routesAlong(path)) continue;
        if (q.lead && runStreet({ path, routes: common.full(q.run.routes) }, onStreets(), reach, SIZES.streetAhead[sheet.id]) !== q.lead) continue;
        return { path, ink, rows };
      }
      return null;
    };
    // Sets a list on a stretch of its line: the feature, and everything that asks where it is.
    const setList = (q, { path, ink, rows }) => {
      const i = lists.indexOf(q);
      const f = features[q.at];
      const below = side(path, rows) < 0;
      const { side: _, ...properties } = f.properties;
      if (below) properties.side = -1;
      let geometry = { type: 'LineString', coordinates: path.map(back) };
      if (rows > 1) {
        Object.assign(properties, { kind: 'bus-stack', label: stacked(q.run.routes).join('\n') });
        const [a, b] = [path[0], path.at(-1)];
        properties.angle = Math.round((Math.atan2(b[1] - a[1], b[0] - a[0]) * 1800) / Math.PI) / 10;
        geometry = { type: 'Point', coordinates: back(pointAlong(path, length(path) / 2)) };
      }
      features[q.at] = feature(properties, geometry);
      Object.assign(q, { path, on: path, ink, rows });
      carrying?.relist(i, path);
    };
    // The page sets a one-row list along its line one tile at a time, the line cut at the tile's
    // edge: a list cut into pieces that each fall short of its figures is never drawn. It slides
    // along its line to a stretch within one tile, where there is a legible one.
    const cut = (q) => {
      if (q.rows > 1 || oneTile(q.path)) return false;
      const tile = (p) => p.map((v) => Math.floor(v / SIZES.sourceTile)).join();
      let longest = 0, run = 0, last = null;
      for (const p of resample(q.path, 1)) {
        run = last && tile(p) === tile(last) ? run + dist(p, last) : 0;
        longest = Math.max(longest, run);
        last = p;
      }
      return longest < width({ routes: q.run.routes }) - 2 * SIZES.busLabelAir;
    };
    for (const q of lists.filter(cut)) {
      // The page draws nothing where it is, so it may come nearer a twin: to half the spacing.
      const to = relocated(q, null, 1, SIZES.busLabelEvery[sheet.id] / 2);
      if (to) setList(q, to);
    }
    // Moves every list on a name's stretch out of its way, or none of them. `holds(renamed)` says
    // whether the names already settled stay so with a list's leading name at its new place.
    // A one-row list with nowhere to slide may stack its rows, which frees the length of its line.
    const makeWay = (path, holds) => {
      const name = inked(path, 1);
      const along = resample(path, 2);
      const inWay = lists.filter((q) => resample(q.on, 2).some((p) => along.some((o) => Math.hypot(o[0] - p[0], o[1] - p[1]) < clearOf)));
      const done = [];
      const undo = () => { for (const { q, was, feature: f } of done.reverse()) { features[q.at] = f; carrying.relist(lists.indexOf(q), was.on); Object.assign(q, was); } return false; };
      for (const q of inWay) {
        const stacks = q.rows === 1 && !q.lead && String(q.run.routes).includes(' ');
        // First as far from a twin as it was set; failing that in either form, to half the spacing.
        const to = [SIZES.busLabelEvery[sheet.id], SIZES.busLabelEvery[sheet.id] / 2].reduce((found, twins) =>
          found ?? relocated(q, name, q.rows, twins) ?? (stacks ? relocated(q, name, 2, twins) : null), null);
        if (!to) return undo();
        done.push({ q, was: { path: q.path, on: q.on, ink: q.ink, rows: q.rows }, feature: features[q.at] });
        setList(q, to);
      }
      const renamed = done.filter(({ q }) => q.lead).map(({ q, was }) => ({ name: q.lead, from: middle(was.path), to: middle(q.path) }));
      if (!inWay.length || carrying.listedOn(path) || !holds(renamed)) return undo();
      const stackedNow = done.filter(({ q, was }) => q.rows > was.rows).length;
      return { moved: done.length, stacked: stackedNow, renamed };
    };
    const blocked = carrying && [
      ['a tile edge', (path) => !oneTile(path)],
      ['no clear side of the street', (path) => side(path, 1) === 0],
      ['a route list', carrying.listedOn],
      ["a stop's ring", onStop],
      ["a lettered stop's square", (path) => onSquare(path, 1)],
      ['a station name or line letter', (path) => onLettering(path)],
    ];
    if (wider && carrying) {
    const handover = carryNames(namesOn(wider, sheet.zoom), namesOn({ features }, sheet.zoom), carrying.streets, {
      within: SIZES.streetEvery[sheet.id] / 2,
      width: carrying.wide,
      blocked,
      makeWay,
    });
    for (const { run, label, spare } of handover.add) carrying.nameStreet(run, label, spare);
    nameHandover = handover.log.map((e) => ({ ...e, from: wider.zoom, to: sheet.zoom, at: back(e.at).map((v) => Math.round(v * 1e6) / 1e6) }));
    }
    if (carrying) {
      fillNames(namesOn({ features }, sheet.zoom), carrying.streets, {
        screen: SIZES.nameScreen, width: carrying.wide, set: (run, label) => carrying.nameStreet(run, label, true),
        ok: (path) => !blocked.some(([, test]) => test(path)) && !onName(inked(path, 1)),
      });
    }
  }
  const hub = marks.find((m) => m.hub);
  const nameOptions = stationNames.map((n) => ({
    key: `${n.mark.id} ${n.barIndex}${n.railAlt.length ? ' picked' : ''}`,
    side: n.side, options: n.options, ...(n.sideWhy ? { sideWhy: n.sideWhy } : {}),
  }));
  // What the joint side choice needs from this drawing (#331): each route list and street
  // name actually set, where its stretch's middle sits in this drawing's pixels, the side
  // it took and every side this drawing could have set. Only when asked (the build's first
  // pass); never written to a sheet.
  const labelOptions = wantLabelOptions ? features.flatMap((f) => {
    const p = f.properties;
    if (p.kind === 'bus-label' || p.kind === 'bus-street') {
      const path = f.geometry.coordinates.map((c) => toPx(c, sheet.zoom));
      if (path.length < 2) return [];
      return [{
        kind: p.kind === 'bus-street' ? 'street-name' : 'route-list', text: p.label,
        mid: pointAlong(path, length(path) / 2), side: p.side === -1 ? -1 : 1,
        feasible: labelFeasibleSides({ path }, bus, size, 1, nearBus),
      }];
    }
    if (p.kind === 'bus-stack') return [{
      kind: 'route-list', text: p.label, mid: toPx(f.geometry.coordinates, sheet.zoom),
      side: p.side === -1 ? -1 : 1, feasible: [p.side === -1 ? -1 : 1],
    }];
    return [];
  }) : null;
  // Every feature's feature id (#1137): a station's `nid` where it has one (its name, letters,
  // chips and arrow share it, as the held states do), else an id of its own. `nid` alone left
  // the allow-overlap labels (route numbers, a rail letter with no station) with no id at all,
  // so feature-state could not keep them off the page's controls; style.js promotes `fid`.
  features.forEach((f, i) => { const p = f.properties; if (p.fid == null) p.fid = p.nid != null && p.nid !== '' ? p.nid : `f${i}`; });
  return { type: 'FeatureCollection', hub: hub ? back(lerp(hub.ends[0], hub.ends[1], 0.5)) : null, features,
    nameOptions, ...(labelOptions ? { labelOptions } : {}), ...(nameHandover ? { nameHandover } : {}) };
}

/**
 * The side each station's name stands on in a wider drawing, as a lookup for `names`: given a
 * mark and a bar's middle in the pixels of `zoom`, the anchor of that station's own name nearest
 * the bar, or null. A platform's name shown under a rail pick (`picked`) takes its side only from
 * such a name, and the ordinary name only from an ordinary one: they stand at different bars.
 * Second places for a picked route and pointing names are not carried.
 */
export function namePriors(wider, zoom) {
  const byId = new Map();
  for (const { properties: p, geometry } of wider.features) {
    if (p.kind !== 'station' || p.shape !== 'name' || p.alt || p.edge) continue;
    if (!byId.has(p.id)) byId.set(p.id, []);
    byId.get(p.id).push({ at: toPx(geometry.coordinates, zoom), anchor: p.anchor, picked: Boolean(p.railAlt) });
  }
  return (m, mid, picked = false) => {
    let best = null;
    for (const o of byId.get(m.id) ?? []) {
      if (o.picked !== picked) continue;
      const d = Math.hypot(o.at[0] - mid[0], o.at[1] - mid[1]);
      if (!best || d < best.d) best = { d, anchor: o.anchor };
    }
    return best && best.d < 60 ? best.anchor : null;
  };
}

/** The wider drawing's line-letter disc places, per route, in the pixels of `zoom` (#331):
 * the places `letters` prefers within half a spacing, so a disc keeps its place across the
 * fractional gap instead of jumping to a fresh chainage at the band edge. */
export function letterPriors(wider, zoom) {
  const byRoute = new Map();
  for (const { properties: p, geometry } of wider.features) {
    if (p.kind !== 'letter' || p.small || geometry.type !== 'Point') continue;
    if (!byRoute.has(p.route)) byRoute.set(p.route, []);
    byRoute.get(p.route).push(toPx(geometry.coordinates, zoom));
  }
  return byRoute;
}

/** The wider drawing's route-list and street-name anchors, per list identity, in the pixels of
 * `zoom` (#331): where each shared copy stood, so `labelRuns` can try the same place first within
 * half a spacing. A bus list's anchor is its stretch's middle; a stack's is its point. */
export function listPriors(wider, zoom) {
  const out = new Map();
  const add = (text, at) => {
    const key = priorKey(text);
    out.set(key, [...(out.get(key) ?? []), at]);
  };
  for (const { properties: p, geometry } of wider.features) {
    if (p.kind === 'bus-label' && geometry.type === 'LineString') {
      const path = geometry.coordinates.map((c) => toPx(c, zoom));
      add(p.label, pointAlong(path, length(path) / 2));
    } else if (p.kind === 'bus-stack' && geometry.type === 'Point') {
      add(p.label, toPx(geometry.coordinates, zoom));
    } else if (p.kind === 'bus-street' && geometry.type === 'LineString') {
      const path = geometry.coordinates.map((c) => toPx(c, zoom));
      add(p.label, pointAlong(path, length(path) / 2));
    }
  }
  return out;
}

/** The street names a drawing shows, alone or leading a route list, each at its stretch's
 * middle in the pixels of `zoom`. */
export function namesOn(drawing, zoom) {
  return drawing.features.flatMap(({ properties: p, geometry }) => {
    const name = p.kind === 'bus-street' ? p.label : p.kind === 'bus-label' ? p.street : null;
    if (!name) return [];
    const path = geometry.coordinates.map((c) => toPx(c, zoom));
    return [{ name, at: pointAlong(path, length(path) / 2), ...(p.spare ? { spare: true } : {}) }];
  });
}

// One street however a drawing's stops spell it: without its direction or its kind.
const bareStreet = (name) => String(name).replace(/\s+/g, ' ').replace(/^[NSEW] /, '').replace(STREET_KIND, '');

/**
 * Names the long unnamed stretches of named streets (#159): wherever a street runs so far without
 * a name (`placed`, each `{ name, at }`) that a screen `screen` pixels wide could lie along it and
 * show no whole one, it is named there, at the stretch `ok` takes nearest the middle of the gap.
 * Only free room is used: nothing moves for these. `streets` and `width` are as carryNames'.
 * Each is handed to `set(run, label)` as it is placed, so `ok` sees it from then on. Returns
 * `[{ run, label }]`.
 */
export function fillNames(placed, streets, { screen, width, ok, set: setName = () => {} }) {
  const names = placed.map((o) => ({ key: bareStreet(o.name), at: o.at }));
  const byStreet = new Map();
  for (const st of streets) {
    const key = bareStreet(st.routes);
    byStreet.set(key, [...(byStreet.get(key) ?? []), st]);
  }
  const add = [];
  for (const [key, mine] of byStreet) {
    for (const { chain, paths } of through(mine)) {
      const path = paths.flatMap((p, k) => (k ? p.slice(1) : p));
      const total = length(path);
      const pieceAt = (d) => { let s = 0; for (const [i, p] of paths.entries()) { s += length(p); if (d <= s) return mine[chain[i]]; } return mine[chain.at(-1)]; };
      // Where along this street each of its names already is.
      const along = (at) => {
        let s = 0, best = null;
        for (let i = 1; i < path.length; i++) {
          const near = toSegment(at, path[i - 1], path[i]);
          const l = dist(path[i - 1], path[i]);
          if (near.d <= 2 && (!best || near.d < best.d)) best = { d: near.d, x: s + Math.min(l, dist(path[i - 1], at)) };
          s += l;
        }
        return best?.x;
      };
      const same = names.filter((o) => o.key === key).map((o) => ({ at: o.at, x: boxed(path, o.at, 2) ? along(o.at) : undefined }));
      const set = same.filter((o) => o.x !== undefined).map((o) => o.x).sort((a, b) => a - b);
      // A street broken at a junction runs on unnamed past this way's end, as far as the next
      // name of it elsewhere, where one is within a screen.
      const beyond = (end) => {
        const d = Math.min(...same.filter((o) => o.x === undefined).map((o) => dist(o.at, end) - width(pieceAt(0)) / 2));
        return d < screen ? Math.max(0, d) : 0;
      };
      const gaps = [];
      let from = -beyond(path[0]);
      for (const x of set) {
        const half = width(pieceAt(x)) / 2;
        gaps.push([from, x - half]);
        from = x + half;
      }
      gaps.push([from, total + beyond(path.at(-1))]);
      while (gaps.length) {
        const [lo, hi] = gaps.shift();
        const middle = (lo + hi) / 2;
        const tries = [];
        for (let x = Math.max(0, lo); x <= Math.min(total, hi) + 1e-6; x += SIZES.labelSlide) tries.push(x);
        for (const x of tries.sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))) {
          const street = pieceAt(x);
          const need = width(street);
          if (hi - lo <= screen - need) continue;
          const [low, high] = [Math.max(0, lo), Math.min(total, hi)];
          const span = Math.min(high - low, need * 1.15);
          if (span < need || x - span / 2 < low - 1e-6 || x + span / 2 > high + 1e-6) continue;
          let part = partOf(path, x - span / 2, x + span / 2);
          if (part.length < 2) continue;
          const [a, b] = [part[0], part.at(-1)];
          if (a[0] > b[0] + 1e-6 || (Math.abs(a[0] - b[0]) <= 1e-6 && a[1] < b[1])) part = [...part].reverse();
          const at = pointAlong(part, length(part) / 2);
          // Nor again beside a name of this street on another of its ways (a one-way pair).
          if (names.some((o) => o.key === key && dist(o.at, at) < screen / 2) || !ok(part)) continue;
          const label = street.routes.replace(/\u00a0/g, ' ');
          add.push({ run: { path: part, cls: street.cls }, label });
          setName(add.at(-1).run, label);
          names.push({ key, at });
          gaps.push([lo, x - span / 2], [x + span / 2, hi]);
          break;
        }
      }
    }
  }
  return add;
}

/**
 * Carries street names from a wider drawing into a closer one. A `wanted` name (`{ name, at }`)
 * is `kept` where `placed` already names that street within `within` pixels. Otherwise it is set
 * again (`carried`) on this drawing's own pieces of that street (`streets`, each with the name its
 * stops give as `routes`), at the clear stretch nearest its old place; a name is never put on a
 * piece the closer drawing's stops don't name so. Names that find no clear stretch then try again,
 * where a route list is all that holds one: `makeWay(path, holds)` moves the lists there along
 * their own lines and says `{ moved, renamed }`, or false and leaves them (`holds(renamed)` turns
 * down a move that would take a leading name away from where it is counted on). Where no stretch
 * will do it `gave-way`, with what stood in the way. `blocked` lists `[reason, test(path)]`;
 * `width(street)` is a name's room. Returns `{ add: [{ run, label }], log }`.
 */
export function carryNames(wanted, placed, streets, { within, width, blocked, makeWay = null }) {
  const names = placed.map((o) => ({ key: bareStreet(o.name), at: o.at }));
  const byStreet = new Map();
  for (const st of streets) {
    const key = bareStreet(st.routes);
    byStreet.set(key, [...(byStreet.get(key) ?? []), st]);
  }
  const chains = new Map();
  const add = [], log = [], stuck = [];
  const shown = (key, at) => names.some((o) => o.key === key && dist(o.at, at) <= within);
  const carry = (entry, key, t, spare, extra = {}) => {
    const label = t.street.routes.replace(/\u00a0/g, ' ');
    add.push({ run: { path: t.path, cls: t.street.cls }, label, ...(spare ? { spare: true } : {}) });
    names.push({ key, at: pointAlong(t.path, length(t.path) / 2) });
    Object.assign(entry, { outcome: 'carried', ...extra });
  };
  for (const { name, at, spare } of wanted) {
    const key = bareStreet(name);
    const entry = { name, at };
    log.push(entry);
    if (shown(key, at)) { entry.outcome = 'kept'; continue; }
    const mine = byStreet.get(key) ?? [];
    if (!chains.has(key)) chains.set(key, through(mine).map(({ chain, paths }) => ({ of: chain.map((j) => mine[j]), paths, path: paths.flatMap((p, k) => (k ? p.slice(1) : p)) })));
    const tries = [];
    let near = false, held = false;
    for (const c of chains.get(key)) {
      if (!boxed(c.path, at, within) || nearest(c.path, at).d > within) continue;
      near = true;
      const total = length(c.path);
      // The piece at a distance along the chain: its name and class are the label's.
      const pieceAt = (d) => { let s = 0; for (const [i, p] of c.paths.entries()) { s += length(p); if (d <= s) return c.of[i]; } return c.of.at(-1); };
      for (let x = 0; x <= total + 1e-6; x += SIZES.labelSlide) {
        const street = pieceAt(x);
        const need = width(street);
        if (total < need) continue;
        held = true;
        const span = Math.min(total, need * 1.15);
        const mid = Math.min(total - span / 2, Math.max(span / 2, x));
        const d = dist(pointAlong(c.path, mid), at);
        if (d <= within) tries.push({ d, mid, span, path: c.path, street });
      }
    }
    const why = new Map();
    const stretches = [];
    let set = false;
    for (const t of tries.sort((a, b) => a.d - b.d)) {
      let path = partOf(t.path, t.mid - t.span / 2, t.mid + t.span / 2);
      if (path.length < 2) continue;
      const [a, b] = [path[0], path.at(-1)];
      if (a[0] > b[0] + 1e-6 || (Math.abs(a[0] - b[0]) <= 1e-6 && a[1] < b[1])) path = [...path].reverse();
      const stretch = { path, street: t.street };
      const stop = blocked.find(([, test]) => test(path));
      if (stop) { why.set(stop[0], (why.get(stop[0]) ?? 0) + 1); stretches.push(stretch); continue; }
      carry(entry, key, stretch, spare);
      set = true;
      break;
    }
    if (set) continue;
    const reason = !near ? "no street here takes this name from this drawing's stops"
      : !held ? 'the street takes this name on too short a stretch to hold it'
        : !why.size ? 'no stretch that holds the name comes near enough'
          : `every stretch near it is taken by ${[...why].sort((a, b) => b[1] - a[1]).map(([r]) => r).join(', ')}`;
    Object.assign(entry, { outcome: 'gave-way', reason });
    if (stretches.length) stuck.push({ entry, key, stretches, spare });
  }
  // The lists move only once every name that needs no move is set, so none is set on a name's room.
  if (makeWay) for (const { entry, key, stretches, spare } of stuck) {
    const done = (outcome, extra) => { delete entry.reason; Object.assign(entry, { outcome, ...extra }); };
    if (shown(key, entry.at)) { done('kept'); continue; }
    const holds = (renamed) => {
      const after = names.map((o) => {
        const r = renamed.find((m) => bareStreet(m.name) === o.key && dist(m.from, o.at) < 0.01);
        return r ? { key: o.key, at: r.to } : o;
      });
      return log.every((e) => e.outcome === 'gave-way' || after.some((o) => o.key === bareStreet(e.name) && dist(o.at, e.at) <= within));
    };
    let asked = false;
    for (const stretch of stretches) {
      const holding = blocked.filter(([, test]) => test(stretch.path));
      if (holding.length !== 1 || holding[0][0] !== 'a route list') continue;
      asked = true;
      const way = makeWay(stretch.path, holds);
      if (!way) continue;
      for (const m of way.renamed) { const o = names.find((n) => n.key === bareStreet(m.name) && dist(m.from, n.at) < 0.01); if (o) o.at = m.to; }
      delete entry.reason;
      carry(entry, key, stretch, spare, { listsMoved: way.moved, ...(way.stacked ? { listsStacked: way.stacked } : {}) });
      break;
    }
    if (asked && entry.outcome === 'gave-way') entry.reason += '; no route list in the way has another legible spot on its line';
  }
  return { add, log };
}
