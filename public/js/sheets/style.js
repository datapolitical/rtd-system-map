// What each sheet draws, and at what size (DESIGN.md, "Five sheets"). One
// table per sheet; nothing here depends on the zoom except which sheet shows.
// The build draws the geometry for each sheet (scripts/lib/sheets.mjs); this
// file is only ink.
import { directionLayer, streetNames, STREET_LEVEL, LANDMARK_KEEP_OFF } from './zoomin.js';
import { contrast, darkenTo, lightenTo, liftTo, lightness, toOklch, fromOklch } from '../color.js';

// Sheet 0 is the whole district on one screen (#152), one step wider than the sheet the page opens
// on: stepping out to it frames the whole network (main.js), and it names only the towns in RTD's district.
// It is drawn at 8.75, the zoom a phone's width holds the rail network at; a wider screen rests on it
// a little closer, as close as fits the network, up to just short of the next sheet's band (main.js, rests).
export const SHEETS = [
  { id: 0, zoom: 8.75, whole: true },
  { id: 1, zoom: 10, opens: true },
  { id: 2, zoom: 12 },
  { id: 3, zoom: 14 },
  { id: 4, zoom: 16 },
];
/** Each production drawing serves from its own zoom to the next drawing. */
export const DRAWINGS = [
  ...SHEETS,
  ...[11, 13, 15].map((zoom) => ({ id: (zoom - 8) / 2, zoom })),
].sort((a, b) => a.zoom - b.zoom);
export const drawingAt = (zoom) => DRAWINGS.findLast((drawing) => drawing.zoom <= zoom) ?? DRAWINGS[0];
// The place classes each drawing letters (#235, #331): cities and towns on the
// wide drawings, a city's own districts and neighbourhoods closer in. The
// build's basenames plan uses this same split, so a name is checked only on
// the drawings that letter it.
export const CITY_PLACE_CLASSES = ['city', 'town'];
export const AREA_PLACE_CLASSES = ['suburb', 'quarter', 'neighbourhood'];
export const placeClassesAt = (n, continuous = true) => (n < (continuous ? 2.5 : 3) ? CITY_PLACE_CLASSES : AREA_PLACE_CLASSES);
/** The sheet (id) from which the page letters the buses' route lists and their street names. */
export const BUS_NUMBER_FROM = 2;
export const BUS_STREET_FROM = 3;
export const drawingTileZooms = (drawing) => {
  // Tiles a level finer for the wide drawings (zoom 12 and out): cut one under
  // their own zoom and the browser overzooms them up to two levels between
  // drawings, so tile simplification's chords read as jagged rail (#523).
  // Closer drawings keep the old cut: a level finer everywhere takes the
  // publish past Cloudflare Pages' 20,000-file limit.
  const i = DRAWINGS.findIndex((d) => d.id === drawing.id && d.zoom === drawing.zoom);
  const next = DRAWINGS[i + 1];
  const maxzoom = drawing.zoom <= 12 && next ? Math.ceil(next.zoom) - 1 : Math.floor(drawing.zoom) - 1;
  return { minzoom: drawing.whole ? 0 : Math.floor(drawing.zoom) - 1, maxzoom };
};

export const sample = (table, index) => {
  const lo = Math.floor(index);
  const hi = Math.ceil(index);
  return table[lo] + (table[hi] - table[lo]) * (index - lo);
};
/** Express-shield spacing (px) by drawing id, piecewise at its knots (#114 item 39 residual).
 * The z11 drawing is id 1.5: interpolating straight from sheet 1 (320) to sheet 2 (200)
 * lands it at 260, which erased most of the sheets 0–1 doubling there — the shield count
 * in frame at z11 was much as before PR797. Holding the overview spacing flat through
 * id 1.5 (every drawing before sheet 2 is an overview) keeps z11 as calm as the opening. */
export const shieldSpacing = (id) => {
  const knots = [[0, 300], [1, 320], [1.5, 320], [2, 200], [3, 260], [4, 320]];
  if (id <= knots[0][0]) return knots[0][1];
  for (let i = 1; i < knots.length; i++) {
    if (id <= knots[i][0]) {
      const [x0, y0] = knots[i - 1]; const [x1, y1] = knots[i];
      return y0 + (y1 - y0) * (id - x0) / (x1 - x0);
    }
  }
  return knots.at(-1)[1];
};
const zoomCurve = (stops) => ['interpolate', ['linear'], ['zoom'], ...stops.flat()];
const pitch = (id) => sample(RAIL, id) + sample(GAP, id);

// Only properties with continuous camera evaluation belong here. Offsets, wording,
// alignment and placement remain those of the active drawing.
const SIZE_PROPERTIES = {
  paint: ['line-width', 'circle-radius', 'circle-stroke-width'],
  layout: ['text-size', 'icon-size'],
};
const growsAt = (id) => {
  if (/^(stop|stop-letter|pick-stop|pick-letter|keep-off-stop)$/.test(id)) return 16;
  if (/^(street-name|bus-street|picked-street|group-stop)$/.test(id)) return 14;
  // A hall's name is gated to the zoom-13 drawing (HALL_NAME_FROM, #578); 12 is the band
  // before it, so the name appears at full size rather than fading in over 13 to 14.
  if (id === 'hall-label' || id === 'hall-label-var') return 12;
  if (/^(bus-number|bus-stack|picked-number|picked-stack)$/.test(id)) return 12;
};
function smoothLayer(layer, nextLayer, drawing, next) {
  const id = layer.id.slice(0, layer.id.lastIndexOf('-'));
  const entry = growsAt(id);
  const newStation = drawing.zoom > SHEETS[OPENING].zoom && ['station', 'station-divider', 'name', 'letter-chip'].includes(id);
  const grow = entry === drawing.zoom || newStation;
  const whenNew = (small, full) => newStation ? ['case', ['boolean', ['get', 'introduced'], false], small, full] : small;
  const result = { ...layer };
  for (const [key, props] of Object.entries(SIZE_PROPERTIES)) for (const prop of props) {
    const start = layer[key]?.[prop] ?? (grow && prop === 'icon-size' && layer.layout?.['icon-image'] ? 1 : undefined);
    if (start === undefined || start?.[0] === 'interpolate') continue;
    const end = nextLayer?.[key]?.[prop] ?? start;
    if (!grow && JSON.stringify(start) === JSON.stringify(end)) continue;
    const stops = [[drawing.zoom, start]];
    if (grow) {
      const at = drawing.zoom;
      const half = next ? ['+', start, ['*', 0.5 / (next.zoom - at), ['-', end, start]]] : start;
      stops.splice(0, 1, [at, whenNew(['*', 0.75, start], start)], [at + 0.5, half]);
    }
    if (next) stops.push([next.zoom, end]);
    result[key] = { ...result[key], [prop]: zoomCurve(stops) };
  }
  if (id === 'rail' || id === 'rail-casing' || id === 'rail-rim') {
    result.paint = { ...result.paint, 'line-offset': zoomCurve(SHEETS.map(({ zoom, id }) => [zoom, ['*', ['get', 'slot'], pitch(id)]])) };
    // Eased slots are split at small increments. Round joins and ends cover the
    // sub-pixel step between adjacent pieces.
    result.layout = ROUND;
  }
  return result;
}

/** Where sheet `i`'s band meets the next one's: halfway between their zooms. */
export const edge = (i) => (SHEETS[i].zoom + SHEETS[i + 1].zoom) / 2;
/** The index in SHEETS of the sheet a plain visit opens on. */
export const OPENING = SHEETS.findIndex((s) => s.opens);
/** The zoom a plain visit opens at (#115): a quarter-step inside the opening
 * drawing's band, never on its boundary. Opening exactly on a drawing zoom
 * put the first view on a threshold where the sheet below drops the full
 * names and line chips, and phones of different sizes could disagree. */
export const OPENING_ZOOM = SHEETS[OPENING].zoom + 0.25;
/** Half-width, in zooms, of the crossfade at a drawing edge (#331): a copy
 * that exists in only one drawing fades in/out over this span either side of the edge
 * instead of popping at it. Copies present in both drawings (snapped by the build,
 * letterPriors) sit at the same place and crossfade in place. */
export const LETTER_FADE = 0.5;
/** Layer bases that crossfade at a drawing edge (#331: line letters in PR #806; station names
 * likewise) instead of popping at full size in the new band. Bus route lists are not here: at
 * a drawing edge their crossfade left the numbers at half opacity in the band they belong to,
 * which took them under the 4.5:1 text floor (#921). A list appears once, whole, in its own
 * drawing, so a rider reads it at full contrast wherever the camera rests. */
const FADE_BASES = new Set(['letter', 'letter-chip', 'picked-number', 'picked-stack',
  'name', 'hall-label', 'hall-label-var']);
/** Whether a layer crossfades at a drawing edge (#331), by its id before the drawing number.
 * The drawing handoff (drawing-handoff.js) uses this to let a neighbouring drawing's fading
 * layers show during the fade window; every other layer stays gated to its own drawing. */
export const fadesAtEdge = (id) => FADE_BASES.has(id.slice(0, id.lastIndexOf('-')));
export function fadeLetterLayer(layer, drawing, prev, next) {
  if (!fadesAtEdge(layer.id)) return layer;
  // One zoom interpolate only: MapLibre rejects an expression holding two zoom-based
  // subexpressions, so the in/out ramps are stops on a single curve (flat at 1 between
  // them) rather than a product of two curves.
  const stops = [];
  if (prev) stops.push([drawing.zoom - LETTER_FADE, 0], [drawing.zoom + LETTER_FADE, 1]);
  if (next) stops.push([next.zoom - LETTER_FADE, 1], [next.zoom + LETTER_FADE, 0]);
  if (!stops.length) return layer;
  const fade = zoomCurve(stops.filter((s, i) => i === 0 || s[0] !== stops[i - 1][0]));
  const withFade = (prior) => prior === undefined ? fade : ['*', prior, fade];
  const result = { ...layer, paint: { ...layer.paint, 'icon-opacity': withFade(layer.paint?.['icon-opacity']), 'text-opacity': withFade(layer.paint?.['text-opacity']) } };
  // An explicit floor (a hall name's HALL_NAME_FROM, #578) still holds the fade window open no
  // earlier than the layer's own first zoom.
  if (prev) result.minzoom = Math.max(result.minzoom ?? 0, prev.zoom, drawing.zoom - LETTER_FADE);
  if (next) result.maxzoom = next.zoom + LETTER_FADE;
  return result;
}
// How far out and in the map goes (main.js); the ground's tiles reach as far (scripts/basemap.mjs).
export const LOWEST = SHEETS[0].zoom - 0.6;
export const HIGHEST = SHEETS.at(-1).zoom + 0.6;
// Whole-district rail reserves lettering space with built points. Line-placement
// glyphs can vanish on clipped/coarse rail pieces and leave city halos on rail.
export const RAIL_KEEPOUT = { spacing: 4.5, size: 8, padding: 1, offsetScale: 3 };

// Must match SIZES in scripts/lib/sheets.mjs: the build places lines side by side at these widths.
// Exported for the Key (#492), whose swatches are these widths at the current drawing, never copies.
export const RAIL = { 0: 3, 1: 3.6, 2: 4.4, 3: 5.6, 4: 8 };
export const GAP = { 0: 1.2, 1: 1.4, 2: 1.6, 3: 2, 4: 2.5 };
/** The gap between lines side by side, per sheet: also the air between a paired
 * street's two lines, which its route list's lift clears (liftBeside below). */
export const RAIL_GAP = GAP;
// SIZES.letterText and SIZES.letterLift: a line letter's size on its disc, and its drop below the middle.
export const [LETTER_TEXT, LETTER_LIFT] = [1.42, 0.06];
// A line letter's disc radius and the smaller chip by a station name, per sheet (Key #492).
export const LETTER_DISC = { 0: 7, 1: 7.4, 2: 8.2, 3: 9.4, 4: 10.6 };
export const LETTER_CHIP = { 0: 5.2, 1: 5.6, 2: 6, 3: 6.6, 4: 7.4 };

// The build's six headway classes are drawn as three steps: a bus every 10 minutes or better,
// every 15, and every 30 or less often. More steps than three don't read as steps (DESIGN.md, "Five sheets").
export const BUS_STEP = { c60: 0, c30: 0, c15: 1, c10: 2, c5: 2, c3: 2 };
// Widths, per sheet. The busiest step is as wide as the sheet's rail, never wider: where frequent
// streets lie a block apart downtown, anything wider fills the grid. It reads first among the bus
// streets by its spine (BUS_SPINE), not by width. The middle step (a bus every 15 minutes) is a
// little under it, so a corridor such as the Flatiron Flyer reads as a corridor; the quiet step is
// rail's width over 1.6 twice, and on the opening sheet a one-pixel hairline (there it is the whole
// outer street grid).
export const MID_UNDER_TOP = 1.4;
// The busiest streets, a bus every 5 minutes or better (the build's two top classes), are a size
// up on sheets 1 to 3: wider than rail by this much, core and all, so the city's busiest street
// reads above the frequent grid. They are a few streets, not a district (downtown on sheet 3, about
// an eighth of the bus ink), so they do not make a mat. Sheet 4 keeps them at rail's width, under
// a stop's ring. Rail still reads first by its colour.
export const BUSIEST = ['c5', 'c3'];
export const BUSIEST_OVER_RAIL = { 0: 1.3, 1: 1.3, 2: 1.3, 3: 1.3, 4: 1 };
const QUIET = Object.fromEntries(Object.entries(RAIL).map(([n, w]) => [n, n <= 1 ? 1 : w / 1.6 ** 2]));
// The frequent steps (a bus every 15 minutes or better) are a tinted band with a spine down the
// middle: the band is the street's width in a pale wash of the bus blue, the spine this share of
// it in the step's own ink. The quiet step is a plain line in its ink.
export const BUS_SPINE = { mid: 0.45, top: 0.42 };
// The express (the streets the build marks `express`: today the Flatiron Flyer) is drawn as any bus street of its frequency,
// band, spine, width and order alike, in a rose (OKLCh hue, degrees) in place of the blue: clear of
// the purple lines and the red one, and never red.
export const EXPRESS_HUE = 355;
// The dashed line down the express's and the airport buses' spine.
export const DASH = { light: '#232936', dark: '#f1eef3' };
// The casing under that dash ink, and why the ink flips by theme: in light the dash is dark
// navy — at the overview the spine can be thinner than the dash, so a white dash spills onto
// pale ground and vanishes (seen on I-25 at z11.75, 2026-12-15), while navy reads on the rose,
// blue and indigo spines and on the pale band alike. In dark the dash is near-white on the dark
// spine. The casing is the ground in light (it washes the navy dash off the pale band edges)
// and near-ground dark in dark.
export const DASH_CASING = { dark: '#10141c' };
// That dash's pattern and width (a share of the sheet's rail width): wide and long enough
// to read at the opening sheet, where the express runs beside the rail lines it must not
// be mistaken for (#114 item 16). The part-time streets'
// dashes at the overview, and the hall edge's width: exported so the Key (#492) shows the
// same patterns the layers below draw, from these values.
export const MARKED_DASH = { dasharray: [3, 2], width: (railWidth) => Math.max(1.1, railWidth * 0.34), casing: 1.5 };
export const PART_TIME_DASH = [4, 3];
export const LIMITED_DASH = [0.1, 2.2];
export const WIDTH_FLOOR = { 0: 1.6, 1: 1.8, 2: 2, 3: 2.2, 4: 2.6 };
export const HALL_EDGE = { 0: 0, 1: 0, 2: 1, 3: 1.2, 4: 1.6 };
// From this zoom a bus station's name stands beside its hall: the zoom-13 drawing is the
// earliest that can carry it, because the map redraws at whole zooms and 12.5 and 13 give the
// same picture (scripts/lib/sheets.mjs, SIZES.hallNameFrom is 13; #578).
export const HALL_NAME_FROM = 13;
// A station mark's sizes, as shares of the rail width: a one-line station's dot is wider than
// its line by this much, a tick across lines is this share as thick, a hub's tick is this much
// more, and lines meeting back to back get a fat mark (this share, plus this much).
export const STATION_DOT_OVER = 1.4;
export const STATION_TICK = 0.72;
export const STATION_HUB_OVER = 2.2;
export const STATION_FAT = 1.6;
export const STATION_FAT_OVER = 1;
// Airport buses (the streets the build marks `airport`: the routes RTD files as SkyRide) are drawn the
// same way again, in an indigo: between the bus blue and the violet rail purple, a little stronger than
// the blue so the colour shows even on a quiet street, and a little lighter than that purple in the
// light theme. Its tones: chroma × `chroma` (× `quiet` more on the quiet step, a thin line), and each
// tone lifted by `lift` in OKLab L. The quiet step is a thin plain line — no band, spine or dash to
// strengthen it — so in the dark, where a violet rail ink is lifted toward its lightness, its tone
// takes a hue derived from RTD's rail colours (`airportQuietHue`: the bus hue warmed toward the
// violet hue bounding the widest rail gap, never within `railHueOff` of it) and sits `quietLift`
// darker, so a quiet airport street (a part-time one included) stands clear of every drawn rail
// line where they meet. The frequent steps keep `hue`; their band, spine, dash and plane carry them.
export const AIRPORT = { hue: 278, chroma: 1.5, quiet: 1.8, lift: { light: 0.02, dark: 0.04 }, quietLift: { light: 0, dark: -0.02 }, quietHueShift: 5, railHueOff: 25 };
const steps = (quiet, mid, top) => Object.fromEntries(Object.entries(BUS_STEP).map(([k, s]) => [k, [quiet, mid, top][s]]));

// The bus blue's hue: the middle of the widest gap RTD's rail colours leave round the colour
// wheel, so no bus street reads as a rail line (DESIGN.md, "Five sheets"). Greys don't count.
// With no line colours to go by (a test), a blue.
export const BUS_HUE_FALLBACK = (267 * Math.PI) / 180;
/** The widest gap between RTD's rail hues: `{ start, gap }` in radians, or null with no hues to go by. */
function widestRailGap(colors = []) {
  const turn = 2 * Math.PI;
  const hues = colors.map(toOklch).filter(([, C]) => C >= 0.04).map(([, , h]) => h).sort((a, b) => a - b);
  let best = null;
  hues.forEach((h, i) => {
    const gap = (i + 1 < hues.length ? hues[i + 1] : hues[0] + turn) - h;
    if (!best || gap > best.gap) best = { gap, start: h };
  });
  return best;
}
export function busHue(colors = []) {
  const best = widestRailGap(colors);
  return best ? (best.start + best.gap / 2) % (2 * Math.PI) : BUS_HUE_FALLBACK;
}
/**
 * The quiet airport step's hue, derived from the rail colours: the bus hue (the widest gap's
 * middle) warmed `quietHueShift` degrees toward the hue bounding that gap at its far end,
 * never within `railHueOff` of it — so the thin quiet line keeps clear of that rail line's
 * drawn ink, whatever colour RTD gives it. With no colours to go by, the fallback bus hue
 * warmed the same way.
 */
export function airportQuietHue(colors = []) {
  const deg = Math.PI / 180;
  const best = widestRailGap(colors);
  if (!best) return BUS_HUE_FALLBACK + AIRPORT.quietHueShift * deg;
  const shift = Math.min(AIRPORT.quietHueShift * deg, Math.max(0, best.gap / 2 - AIRPORT.railHueOff * deg));
  return (best.start + best.gap / 2 + shift) % (2 * Math.PI);
}

export const PALETTES = {
  dark: {
    ground: '#0e141d', water: '#15202f', park: '#101a1c', landmark: '#1d1724', freeway: '#1b2535', road: '#131a25', street: '#151d2a', building: '#121924',
    // Bus streets, quietest to busiest, as OKLCh [lightness, chroma] in the bus hue (busHue): a quiet
    // blue, lighter and a little stronger each step. Every step stands at least 3:1 against the ground
    // and against a road (#585; test/bus-tier-contrast.test.mjs), the quiet step included, so a quiet
    // street reads as a route on the road it runs on, not as the road. The quiet step on the opening
    // sheet (hairline) sits nearer the ground: there it is the whole outer street grid, which should
    // sit back.
    busTone: { hairline: [0.4, 0.045], quiet: [0.53, 0.05], mid: [0.66, 0.07], top: [0.74, 0.085] },
    // The #519 bridge mockups' deck casing and end ticks: a dark slate in both themes, darker
    // than the rail colours it cuts in the light, a muted steel over them in the dark.
    bridge: '#39465e',
    // The frequent steps' band, and how strongly it is laid over the ground (it is mixed, not see-through,
    // so streets that cross show no darker knot).
    busWash: { mid: [0.55, 0.09], top: [0.6, 0.11], strength: 0.7 },
    // Rail stands RAIL_OVER_BUS above this grey's contrast with the ground (railInk): the weight the
    // busiest bus street had when bus streets were grey. Rail's own inks were set against it.
    railFloor: '#79818d',
    hall: '#243147', hallEdge: '#6a7a98',
    // Basemap lettering inks clear 4.5:1 on every ground they sit on in both themes (#948): place and
    // street names stay quieter than city names and transit, and the hall's length label stands
    // stronger on the hall fill.
    mark: '#ffffff', markEdge: '#0e141d', name: '#f3f5f9', place: '#a0abc0', city: '#bcc6d8', streetName: '#a0abc0', busStreetName: '#aab6cf', hallName: '#c5cfe0', number: '#c9d2e4', stop: '#aab6cf', waterName: '#90a4c0',
    // A picked bus route: the brightest ink on the sheet, nearly the station names', and no rail line's hue.
    pick: '#eef1f6',
  },
  light: {
    ground: '#f5f3ef', water: '#d3e1ec', park: '#e7ecdf', landmark: '#ece4d2', freeway: '#e0dcd4', road: '#e9e6e0', street: '#ebe8e3', building: '#ebe8e2',
    busTone: { hairline: [0.79, 0.045], quiet: [0.59, 0.055], mid: [0.53, 0.08], top: [0.47, 0.095] },
    bridge: '#1b2230',
    busWash: { mid: [0.78, 0.07], top: [0.72, 0.09], strength: 0.9 },
    railFloor: '#70757c',
    hall: '#dcd8cf', hallEdge: '#979ba3',
    mark: '#ffffff', markEdge: '#1b2230', name: '#161c28', place: '#4a4f59', city: '#424751', streetName: '#4a4f59', busStreetName: '#444953', hallName: '#333842', number: '#3a4560', stop: '#566179', waterName: '#3d5c73',
    pick: '#1d2433',
  },
};

// A badge rim colour for non-cased lines: the theme's ground colour adjusted to
// clear 3:1 against both water and hall (WCAG 1.4.11). Light theme needs a dark
// rim; dark theme needs a light rim. Computed once at module load.
for (const theme of ['dark', 'light']) {
  const c = PALETTES[theme];
  const target = contrast(c.ground, c.hall) > contrast(c.ground, c.water) ? c.hall : c.water;
  c.badgeRim = theme === 'dark'
    ? lightenTo(c.ground, target, 3)
    : darkenTo(c.ground, target, 3);
}

// Landmark grounds (DESIGN.md, "Basemap"): the areas tinted so a rider can find the places people
// give directions by. The rule is over OpenStreetMap's tags as OpenMapTiles reads them into the
// ground tiles, never a list of places. An OpenMapTiles `landuse` area counts when its `class` is
// one of the OSM tags for a hospital (`amenity=hospital`), a campus (`amenity=university`,
// `amenity=college`) or a stadium (`leisure=stadium`); an `aeroway` area counts when its class is
// `aerodrome` (the airport). Nothing else is named here: a new hospital or campus RTD serves is
// picked up the next time the ground tiles are rebuilt.
export const LANDMARK_GROUNDS = ['hospital', 'university', 'college', 'stadium'];
export const AIRPORT_GROUND = 'aerodrome';
// A building is kept (ordinary building outlines are dropped) only when it is this tall in the
// ground tiles' `render_height`, OpenMapTiles' approximation of OSM's `height`/`building:levels`
// tags, in metres: the towers and other tall buildings people use as points of reference.
export const MAJOR_BUILDING_HEIGHT = 24;

// Bus street widths by class, per sheet.
export const BUS_WIDTH = Object.fromEntries(Object.entries(RAIL).map(([n, w]) => [n,
  Object.fromEntries(Object.entries(BUS_STEP).map(([k, s]) => [k, Math.round([QUIET[n], w / MID_UNDER_TOP, BUSIEST.includes(k) ? w * BUSIEST_OVER_RAIL[n] : w][s] * 100) / 100]))]));
/** A bus street's drawn width at drawing `n` (sampled between sheets as the layers sample it). */
export const busStreetWidth = (n, cls) => sample(SHEETS.map(({ id }) => BUS_WIDTH[id][cls]), n);

// Rail stands out from the busiest bus street by at least this much more contrast with the ground.
export const RAIL_OVER_BUS = 1.15;
// In the light, a colour is darkened no more than this (OKLab L) to reach the floor; past it,
// orange turns brown and lime olive, so the line keeps RTD's colour and gets a casing instead.
export const LIGHT_SHADE_MOST = 0.12;
// A cased line's casing, each side, per sheet: it sits in the gap between lines that share track.
export const CASING = { 0: 0.5, 1: 0.6, 2: 0.7, 3: 0.8, 4: 1 };
// A letter disc's halo widths (px): the ground rim that keeps every disc off its line,
// and the wider casing rim a cased disc needs for a solid band to survive antialiasing
// at chip size (sheetStyle). Exported so the Key (#492) swatches the rim the layer draws.
export const BADGE_RIM = 1.5;
export const BADGE_CASING_RIM = 2.75;

/** The same, in the express's rose, and in the airport buses' indigo. */
export const expressInk = (theme, n) => busInk(theme, n, [], (EXPRESS_HUE * Math.PI) / 180);
export const expressWash = (theme) => busWash(theme, [], (EXPRESS_HUE * Math.PI) / 180);
const AIRPORT_TINT = (theme, colors = []) => ({ chroma: AIRPORT.chroma, quiet: AIRPORT.quiet, lift: AIRPORT.lift[theme], quietLift: AIRPORT.quietLift[theme], quietHue: airportQuietHue(colors) });
export const airportInk = (theme, n, colors = []) => busInk(theme, n, colors, (AIRPORT.hue * Math.PI) / 180, AIRPORT_TINT(theme, colors));
export const airportWash = (theme, colors = []) => busWash(theme, colors, (AIRPORT.hue * Math.PI) / 180, AIRPORT_TINT(theme, colors));
// The express shield and the airport plane, as main.js draws them (markImage)
// and key.js swatches them: sizes and the plane's path live here, in the
// already-static style module, so the missing-image resolver never depends on
// deferred key.js having loaded (a blank plane would cache for the session).
export const EXPRESS_SHIELD = { w: 18, h: 10 };
export const AIRPORT_PLANE = 13;
export const PLANE_PATH = 'M5.2 0 Q5 -0.9 3.6 -0.9 L1 -0.9 L-1.6 -5 L-2.8 -5 L-1.2 -0.9 L-3.6 -0.9 '
  + 'Q-4.6 -2.4 -5.4 -2.4 L-4.8 0 L-5.4 2.4 Q-4.6 2.4 -3.6 0.9 L-1.2 0.9 L-2.8 5 L-1.6 5 L1 0.9 L3.6 0.9 Q5 0.9 5.2 0 Z';
const PLAIN = { chroma: 1, quiet: 1, lift: 0, quietLift: 0, quietHue: null };
/** Each bus class's ink on one sheet (a frequent step's spine): the opening sheet draws its quiet step as a faint hairline. A tint may set the quiet step apart (`quietLift` in L, `quietHue` in place of `h`); the airport buses do, above. */
export const busInk = (theme, n, colors = [], h = busHue(colors), { chroma, quiet, lift, quietLift = 0, quietHue = null } = PLAIN) => {
  const t = PALETTES[theme].busTone;
  return steps(...[n <= 1 ? t.hairline : t.quiet, t.mid, t.top].map(([L, C], j) => fromOklch(L + lift + (j === 0 ? quietLift : 0), C * chroma * (j === 0 ? quiet : 1), j === 0 && quietHue != null ? quietHue : h)));
};
/** The frequent steps' band, laid over the ground: `{ c15, c10, c5, c3 }`. */
export const busWash = (theme, colors = [], h = busHue(colors), { chroma } = PLAIN) => {
  const c = PALETTES[theme];
  const [mid, top] = [c.busWash.mid, c.busWash.top].map(([L, C]) => mix(fromOklch(L, C * chroma, h), c.ground, 1 - c.busWash.strength));
  return Object.fromEntries(Object.entries(BUS_STEP).filter(([, s]) => s > 0).map(([k, s]) => [k, s === 1 ? mid : top]));
};

/**
 * Every line colour's ink in a theme, with close pairs told apart (#114 item 12
 * residual): lifting two colours that sit within 25° of hue in OKLCh to the same
 * contrast floor can land them at almost the same lightness, where at the whole-
 * district sheet's narrow widths the pair reads as one colour (the two purples
 * through downtown at full-system zoom). When two drawn lines are within 25° of
 * hue and 0.04 of lightness, the lighter of the pair is lifted further from the
 * ground, keeping its hue: Principle 2, everything can be read, without renaming
 * a colour RTD owns. No colour is named here; the rule is over the colours given.
 */
export function railInks(theme, colors) {
  const inks = colors.map((color) => ({ color, ...railInk(theme, color) }));
  if (theme !== 'dark') return inks;
  const ground = PALETTES[theme].ground;
  const seen = inks.map((x) => toOklch(x.line));
  for (let i = 0; i < inks.length; i++) {
    for (let j = i + 1; j < inks.length; j++) {
      const [Li, , hi] = seen[i], [Lj, , hj] = seen[j];
      const turn = 2 * Math.PI;
      const dh = Math.min(Math.abs(hi - hj), turn - Math.abs(hi - hj));
      if (dh >= (25 * Math.PI) / 180 || Math.abs(Li - Lj) >= 0.04) continue;
      const k = Li >= Lj ? i : j;
      const lifted = liftTo(inks[k].line, ground, contrast(inks[k].line, ground) * 1.45);
      inks[k] = { ...inks[k], line: lifted, ink: inkOn(lifted) };
      seen[k] = toOklch(lifted);
    }
  }
  return inks;
}

/** How each theme inks one of RTD's line colours: `{ line, casing, ink }`. No colour is named here. */
export function railInk(theme, color) {
  const c = PALETTES[theme];
  const floor = contrast(c.railFloor, c.ground) * RAIL_OVER_BUS;
  if (theme === 'dark') return withInk({ line: liftTo(color, c.ground, floor), casing: null });
  const darker = darkenTo(color, c.ground, floor);
  if (lightness(color) - lightness(darker) <= LIGHT_SHADE_MOST) return withInk({ line: darker, casing: null });
  return withInk({ line: color, casing: darker });
}
const withInk = (x) => ({ ...x, ink: inkOn(x.line) });
/** The near-black the discs letter in where that reads better than white (say.js has the same). */
export const DARK_INK = '#10151d';
// Dark or white lettering on a disc of this colour, whichever reads better (DESIGN.md, "Rail line
// colors": "Each bullet's letter is white or ink, whichever has more contrast"). A fixed
// brightness threshold is not that rule: a colour just under it took white at 3.4:1 where the
// dark ink gives 4.7:1, and the dark theme lifts several of RTD's colours into that range.
export function inkOn(color) {
  return contrast(color, DARK_INK) >= contrast(color, '#ffffff') ? DARK_INK : '#ffffff';
}

// Route number size per sheet, and how far off its street's middle a number is set, in ems:
// the street's half width, a pixel and a half of air, and half the figures' height.
export const NUMBER_SIZE = { 0: 0, 1: 0, 2: 8.5, 3: 10, 4: 11.5 };
export const numberOffset = (n, width) => -((width / 2 + 1.5) / sample(NUMBER_SIZE, n) + 0.36);

// A stop's ring: radius and stroke on sheet 4, and the type size of the unseen mark that keeps
// lettering off it (a letter's box is about as tall as its size: the ring's width and some air).
// Stacked rows of route numbers are this far apart, in ems (scripts/lib/sheets.mjs, SIZES.busRowHeight).
export const ROW_HEIGHT = 1.15;
// The ring is wider than the busiest street on that sheet (BUS_WIDTH[4].c3), so it reads as a mark on it, not a hole in it.
export const STOP_RING = { radius: 4, stroke: 1.5 };
export const STOP_ROOM = 2 * (STOP_RING.radius + STOP_RING.stroke / 2) + 2;

// A stop-group table is a key on the screen (main.js, placeKey; index.html, #key): a plate in the
// ground's colour with a hairline edge in the numbers' ink, a title, and a row per letter, its
// letter in a small square `badge` wide of the letter's ink (GROUP_INK). On sheet 3, which draws
// no stops, each lettered stop's letter sits on its street in that square, with a rim of ground
// `streetRim` wide, as a line's letter sits on its line (SIZES.groupStreetRim). On sheet 4 a
// lettered stop shows its letter in a square `stopBadge` wide, with a rim of ground `stopRim` wide
// so it stands off its street as a stop's ring does.
export const GROUP = { letter: 8.5, badge: 12, badgeCorner: 3, streetRim: 1.5, stopBadge: 11, stopRim: 1, stopLetter: 8 };
const GROUP_FONT = { title: ['Overpass Bold'], row: ['Overpass SemiBold'] };
// Each letter of a table its own colour, by its row (the build's `li`), the same in the table, on
// the streets, on the stops and in the card (index.html, --g0...), so a rider matches a stop to its
// row by colour as well as by its small letter (Chris, 2026-11-20: "make the XYZ stops different
// colors or something so that they're easy to distinguish because the letters are small"). Slate,
// rust and green: apart from each other and from the blue bus streets they sit on, and dark enough
// in light (light enough in dark) for the letter in the ground's colour. A fourth letter takes the
// first colour again.
export const GROUP_INK = { light: ['#3a4560', '#b4441c', '#22775a'], dark: ['#c9d2e4', '#f4a57d', '#7fd0a6'] };
const groupInk = ['to-string', ['%', ['coalesce', ['get', 'li'], 0], GROUP_INK.light.length]];

// Station name size per sheet (SIZES.name in the build).
export const NAME_SIZE = { 0: 11, 1: 11.5, 2: 11.5, 3: 13, 4: 14.5 };

// A city at or under this rank in the tiles (Denver, Boulder, Aurora) is set a size up and a little brighter.
export const PLACE_MAJOR_RANK = 8;
export const PLACE_SIZE = { 0: 10.5, 1: 10.5, 2: 10.5, 3: 10, 4: 10.5 };

// Neighbourhood and district names (#242): set in sentence case and spread across their
// ground, the way a printed map letters an area rather than marks a point. The letters grow
// apart with the sheet; a long name wraps at AREA_MAX_WIDTH instead of running off a phone.
export const AREA_SPACING = { 0: 0.22, 1: 0.22, 2: 0.22, 3: 0.5, 4: 0.65 };
export const AREA_MAX_WIDTH = 8;

// River and lake names (#242): set in italic along the water, the way a printed map letters
// water, with the sheet's size and the letters a little apart. A name repeats along a long
// river every WATER_SPACING pixels at most.
export const WATER_SIZE = { 0: 9.5, 1: 9.5, 2: 9.5, 3: 10, 4: 11 };
export const WATER_SPACING = { 0: 300, 1: 320, 2: 360, 3: 420, 4: 480 };
export const WATER_LETTER_SPACING = 0.08;
// A street's name in the short form a map sets it in: "West Colfax Avenue" is "W Colfax Ave".
const STREET_PREFIX = { 'North ': 'N ', 'South ': 'S ', 'East ': 'E ', 'West ': 'W ' };
const STREET_SUFFIX = { ' Avenue': ' Ave', ' Street': ' St', ' Boulevard': ' Blvd', ' Parkway': ' Pkwy', ' Road': ' Rd', ' Drive': ' Dr',
  ' Place': ' Pl', ' Court': ' Ct', ' Lane': ' Ln', ' Highway': ' Hwy', ' Circle': ' Cir', ' Way': ' Way' };
export function shortStreet(name) {
  const n = ['var', 'n'];
  const head = ['case', ...Object.entries(STREET_PREFIX).flatMap(([long, short]) => [
    ['==', ['slice', name, 0, long.length], long], ['concat', short, ['slice', name, long.length]]]), name];
  const tail = ['case', ...Object.entries(STREET_SUFFIX).flatMap(([long, short]) => [
    ['all', ['>', ['length', n], long.length], ['==', ['slice', n, ['-', ['length', n], long.length]], long]],
    ['concat', ['slice', n, 0, ['-', ['length', n], long.length]], short]]), n];
  return ['let', 'n', head, tail];
}

// --- A picked route (DESIGN.md, "Five sheets": tap a route to highlight it) ----------------
// The page sets MapLibre global state `bus` or `rail` to the route the reader picked ('' for
// none; main.js). It is a layer of state over the drawing: every sheet's layers carry the rule
// once, so a pick is one property write, holds on every sheet, and no tile is made again.
// Everything not on the route is inked nearer the ground rather than made see-through, so
// pieces that overlap at a corner do not show darker knots.
export const STATE = { bus: { default: '' }, rail: { default: '' }, busFallbackSheet: { default: -1 }, time: { default: 'weekday' } };
const BUS = ['global-state', 'bus'];
const RAIL_PICK = ['global-state', 'rail'];
export const PICKED = ['any', ['!=', BUS, ''], ['!=', RAIL_PICK, '']];
// The picked route is one of a list: "0, 1, 15L" (a stacked list breaks a row after a comma).
const listed = (value, pick) => ['any',
  ['in', ['concat', ' ', pick, ','], ['concat', ' ', value, ',']],
  ['in', ['concat', '\n', pick, ','], ['concat', ' ', value, ',']]];
// A street's list that gives separated lines by their common name (#306) carries the routes it
// is as `routes`; any other list is its own.
export const onBus = (prop = 'routes') => ['all', ['!=', BUS, ''], listed(prop === 'label' ? ['coalesce', ['get', 'routes'], ['get', 'label']] : ['get', prop], BUS)];
// A station's name and its letters where a picked bus route would run under them have a second
// place off that route (scripts/lib/sheets.mjs, names): the first gives way to the picks it names
// (`under`, "|28|0|"), the second shows only for them (`alt`).
const tagged = (prop) => ['coalesce', ['get', prop], ''];
const picks = (prop) => ['in', ['concat', '|', BUS, '|'], tagged(prop)];
// A nearby platform's own placement appears only for the lines ending there.
const railPicks = (prop) => ['in', ['concat', '|', RAIL_PICK, '|'], tagged(prop)];
export const namePlace = ['all',
  ['case', ['!=', tagged('alt'), ''], picks('alt'), ['!', picks('under')]],
  ['case', ['!=', tagged('railAlt'), ''], railPicks('railAlt'), ['!', railPicks('railUnder')]]];
// Where a name has no place off a picked route (`cover`), its halo widens to knock the route out
// under the lettering, as a printed map does, so both read.
export const nameCovers = picks('cover');
// Older cached drawings include alternate places for screen edges. Never show those:
// a name keeps its built position while panning, including at the screen boundary.
export const fixedName = ['==', tagged('edge'), ''];
export const onRail = ['all', ['!=', RAIL_PICK, ''], ['==', ['get', 'route'], RAIL_PICK]];
// Another line's letter on its line while a route is picked (#153): it goes, since a disc on
// shared track or a shared street would sit on the picked route. The small letters beside
// station names stay.
export const otherLineLetter = ['all', PICKED, ['!', onRail], ['!=', ['coalesce', ['get', 'small'], false], true]];
// A station on the picked line ("A B C").
export const atStation = ['all', ['!=', RAIL_PICK, ''], ['in', ['concat', ' ', RAIL_PICK, ' '], ['concat', ' ', ['get', 'lines'], ' ']]];
// How far toward the ground what is off the route goes: lines to about a fifth of their
// strength, lettering a little less so the streets and stations around the route still read.
export const FADE = { line: 0.8, text: 0.68, station: 0.72, stationNearBus: 0.45 };
/** `color` a fraction `t` of the way to `ground` (sRGB), as #rrggbb. */
export function mix(color, ground, t) {
  const rgb = (h) => [1, 3, 5].map((at) => parseInt(String(h).slice(at, at + 2), 16));
  const [a, b] = [rgb(color), rgb(ground)];
  return `#${a.map((x, k) => Math.round(x + (b[k] - x) * t).toString(16).padStart(2, '0')).join('')}`;
}
// Ink that stays whole on the route (or when nothing is picked) and fades off it. `full` and
// `faded` are the same expression with each colour mixed toward the ground.
const unless = (hit, full, faded) => ['case', ['any', ['!', PICKED], hit], full, faded];

const FONT = { regular: ['Overpass Regular'], medium: ['Overpass Medium'], semibold: ['Overpass SemiBold'], bold: ['Overpass ExtraBold'], italic: ['Overpass Italic'] };
const byKey = (key, table) => ['match', key, ...Object.entries(table).flat(), Object.values(table)[0]];
const kind = (k, ...more) => ['all', ['==', ['get', 'kind'], k], ...more];
const ROUND = { 'line-cap': 'round', 'line-join': 'round' };
// Rail ends square, so a line stops at its last station's mark and doesn't poke past it.
const FLAT = { 'line-cap': 'butt', 'line-join': 'round' };

// The picked route's two ends, named on the map (DESIGN.md, "Highlight, don't list").
// The page fills the source from the route's directory entry; nothing about RTD is named
// here. The layer sits above the drawings' names and below the page controls' keep-out
// (main.js, mapStyle), and `text-overlap` is cooperative: placed first, it claims its space,
// so a city or station name beneath gives way instead of showing through the end label.
// It may still overlap another label that allows it, such as a route's other end.
export const ROUTE_END = { size: 12, padding: 3, halo: 2.2, offset: 0.9 };
export function routeEndLayers(c) {
  return [{ id: 'route-ends', type: 'symbol', source: 'route-ends', filter: ['==', ['get', 'kind'], 'end'],
    layout: {
      'text-field': ['get', 'name'], 'text-font': FONT.semibold, 'text-size': ROUTE_END.size,
      'text-max-width': 9, 'text-line-height': 1.12, 'text-justify': 'auto',
      // Around the end, never over the line's own tip: the label says where the route stops.
      // The build's lettering plan chose the side clear of the sheet's lettering (#331).
      'text-anchor': ['coalesce', ['get', 'side'], 'top'],
      'text-radial-offset': ROUTE_END.offset, 'text-padding': ROUTE_END.padding,
      'text-overlap': 'cooperative', 'symbol-sort-key': -2000,
    },
    paint: { 'text-color': c.name, 'text-halo-color': c.ground, 'text-halo-width': ROUTE_END.halo } }];
}

/**
 * Where a tile set's tiles are: each sheet (`sheet-N`), its route lines (`routes-N`) and the ground,
 * cut when the site is published (scripts/tiles.mjs), so the phone only reads them (DESIGN.md,
 * "Quality floor"). The sheets are cut as MapLibre itself would cut their GeoJSON (TILING).
 */
export const tilesUrl = (name) => new URL(`../../tiles/${name}/{z}/{x}/{y}.pbf`, import.meta.url).href.replace(/%7B/g, '{').replace(/%7D/g, '}');
/** How a sheet is cut: MapLibre's GeoJSON source options, which the drawing was tuned with. */
export const TILING = { tolerance: 0.1, buffer: 256 };
/** A sheet's tiles: from its band's first whole zoom (0 for the widest) to its last, one under its own zoom. */
export const tileZooms = (i) => {
  const maxzoom = Math.floor(SHEETS[i].zoom) - 1;
  return { minzoom: i ? Math.min(maxzoom, Math.floor(edge(i - 1))) : 0, maxzoom };
};
/**
 * A tile's properties can't hold a list, so a feature's list (a label's offset) goes into its
 * tiles as this text, and the style looks the list up from the build's table of them
 * (sheets.json, `lists`).
 */
export const listKey = (list) => list.join(',');

/**
 * The whole style: the ground, then each sheet's layers, each shown only around its own zoom.
 * A sheet's tiles load only when the map is at its zoom. `routeLines`: whether the picked bus
 * route's lines show (they load only then, #193). `lists`: the build's lists by property
 * (sheets.json), which the tiles name by listKey.
 */
export function sheetStyle(theme, stations = [], colors = [], { district = null, routeLines = false, lists = {}, drawingLists, continuous = false, only = null, bridge = 'under' } = {}) {
  // A place that shares a station's name is not lettered twice where the station stands at it:
  // the station's own name says it. The ground's bake records that as `place_station`
  // (scripts/lib/basenames.mjs); a station of the same name elsewhere is another place, and
  // the town keeps its name (#1147). A tile with no bake keeps the old name-only rule.
  const named = stations.map((s) => s.toUpperCase());
  const c = PALETTES[theme];
  // Each line's ink in this theme, from the colours the build found in RTD's data (sheets.json).
  const inks = railInks(theme, colors);
  const byColor = (key, fallback, t = 0) => (inks.length ? ['match', ['get', 'color'], ...inks.flatMap((x) => [x.color, t ? mix(x[key] ?? x.line, c.ground, t) : x[key] ?? x.line]), fallback] : fallback);
  const lineInk = byColor('line', ['get', 'color']);
  const fadeTo = (color, t) => mix(color, c.ground, t);
  const fadeTable = (table, t) => Object.fromEntries(Object.entries(table).map(([k, x]) => [k, fadeTo(x, t)]));
  // Off the picked line, a rail line or letter disc takes its faded ink.
  const railLine = unless(onRail, lineInk, byColor('line', ['get', 'color'], FADE.line));
  const railCasing = unless(onRail, byColor('casing', c.ground), byColor('casing', c.ground, FADE.line));
  const textInk = (color, hit) => unless(hit, color, fadeTo(color, FADE.text));
  // A station's mark: whole on the picked line; off it, faded with the lines, and only half
  // as far when a bus is picked, so the stations it passes still read as places.
  const stationInk = (color) => ['case', ['any', ['!', PICKED], atStation], color, ['!=', BUS, ''], fadeTo(color, FADE.stationNearBus), fadeTo(color, FADE.station)];
  const letterInk = byColor('ink', ['get', 'ink']);
  const cased = inks.filter((x) => x.casing);
  // A pale line the light theme cases keeps RTD's colour; its letter disc takes the same
  // casing as a rim, so the disc stands off the ground beside it (the line's own outline,
  // railInk), fading with the line off a pick. A line with no casing keeps an adjusted ground
  // colour as its rim (badgeRim), so the disc clears 3:1 against water and hall in both themes
  // (WCAG 1.4.11). The rim the eye actually sees is the pure-casing band left after the SDF's
  // antialiased edges eat into the halo (about a pixel at each edge), so a cased disc's halo
  // is wider: the 1.5 px halo left a one-device-pixel blended edge on the small station chips,
  // under 3:1 against every light ground, even though the casing colour itself is 3.8:1 or
  // better. Fading (a pick) keeps the width rule but blends the colour, so a faded rim is a
  // deliberate wash, not a hard ring.
  const badgeRim = (t) => (inks.length
    ? ['match', ['get', 'color'], ...inks.flatMap((x) => [x.color, x.casing ? (t ? fadeTo(x.casing, t) : x.casing) : c.badgeRim]), c.badgeRim]
    : c.badgeRim);
  const badgeCasing = unless(onRail, badgeRim(0), badgeRim(FADE.line));
  const badgeRimWidth = inks.length && cased.length
    ? ['match', ['get', 'color'], ...cased.flatMap((x) => [x.color, BADGE_CASING_RIM]), BADGE_RIM]
    : BADGE_RIM;
  const layers = [
    { id: 'ground', type: 'background', paint: { 'background-color': c.ground } },
    { id: 'park', type: 'fill', source: 'ground', 'source-layer': 'park', paint: { 'fill-color': c.park } },
    // Landmark grounds under everything, over park: a hospital, campus or stadium's grounds (its
    // `landuse` class) and the airport (`aeroway` class aerodrome), tinted the same in both themes.
    { id: 'landmark', type: 'fill', source: 'ground', 'source-layer': 'landuse', filter: ['in', ['get', 'class'], ['literal', LANDMARK_GROUNDS]], paint: { 'fill-color': c.landmark } },
    { id: 'landmark-airport', type: 'fill', source: 'ground', 'source-layer': 'aeroway', filter: ['==', ['get', 'class'], AIRPORT_GROUND], paint: { 'fill-color': c.landmark } },
    { id: 'water', type: 'fill', source: 'ground', 'source-layer': 'water', paint: { 'fill-color': c.water } },
    { id: 'river', type: 'line', source: 'ground', 'source-layer': 'waterway', filter: ['==', ['get', 'class'], 'river'], paint: { 'line-color': c.water, 'line-width': 1.2 } },
  ];
  const drawings = continuous ? DRAWINGS : SHEETS;
  const layersFor = (sheet, i, sizing) => {
    const layers = [];
    const n = sheet.id;
    const source = `sheet-${n}`;
    // Historical callers can still render the five anchored sheets.
    const band = continuous ? { minzoom: i ? sheet.zoom : 0, maxzoom: drawings[i + 1]?.zoom ?? 24, metadata: { 'rtd:drawing': n } } :
      { minzoom: i ? edge(i - 1) : 0, maxzoom: i < SHEETS.length - 1 ? edge(i) : 24 };
    const layer = (id, type, rest) => layers.push({ id: `${id}-${n}`, type, source, ...band, ...rest });
    const w = sample(RAIL, sizing);
    const gap = sample(GAP, sizing);
    const widths = Object.fromEntries(Object.entries(BUS_WIDTH[0]).map(([cls]) =>
      [cls, sample(SHEETS.map(({ id }) => BUS_WIDTH[id][cls]), sizing)]));
    const numberSize = sample(NUMBER_SIZE, sizing);
    const numberLift = (width) => -((width / 2 + 1.5) / numberSize + 0.36);

    // The ground's own lines: freeways only on the first sheet, more as the sheets get closer.
    const roads = n <= 1 ? ['motorway'] : n < 3 ? ['motorway', 'trunk', 'primary'] : ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service'];
    layers.push({ id: `roads-${n}`, type: 'line', source: 'ground', 'source-layer': 'transportation', ...band,
      filter: ['all', ['in', ['get', 'class'], ['literal', roads]], ['!=', ['get', 'brunnel'], 'tunnel']], layout: ROUND,
      paint: { 'line-color': ['match', ['get', 'class'], 'motorway', n <= 2 ? c.freeway : c.road, ['trunk', 'primary'], c.road, c.street],
        'line-width': ['match', ['get', 'class'], 'motorway', sample({ 0: 1.6, 1: 2.2, 2: 3, 3: 5, 4: 12 }, sizing), ['trunk', 'primary'], sample({ 0: 0, 1: 0, 2: 1.2, 3: 4, 4: 10 }, sizing), sample({ 0: 0, 1: 0, 2: 0, 3: 2.4, 4: 7 }, sizing)] } });
    // Only the major buildings, not the ordinary ones (DESIGN.md, "Basemap"): the tall buildings
    // people use as points of reference. The rule is over `render_height`, not a list of places.
    if (n === 4) layers.push({ id: 'buildings-4', type: 'fill', source: 'ground', 'source-layer': 'building', ...band,
      filter: ['>=', ['to-number', ['get', 'render_height'], 0], MAJOR_BUILDING_HEIGHT], paint: { 'fill-color': c.building } });


    // A bus station's hall: a quiet room edged like a quiet street, which the streets of its buses
    // end on. Drawn UNDER every transit line (audit F2): over the bus streets its fill and edge
    // sliced each converging street flat at the wall, so the pack read as chopped pieces ending
    // mid-air at the slab, and an express street passing a hall corner picked up a false ground
    // gap. Under them, a street clipped at the wall by the build still ends on the wall, but
    // nothing draws a ground-coloured cut across it there (P6: lines that end together; P2:
    // readable in light and dark).
    layer('hall', 'fill', { filter: kind('hall'), paint: { 'fill-color': c.hall } });
    layer('hall-edge', 'line', { filter: kind('hall'), layout: ROUND, paint: { 'line-color': ['case', PICKED, fadeTo(c.hallEdge, FADE.text), c.hallEdge], 'line-width': sample(HALL_EDGE, sizing) } });

    // Bus streets, quietest first so the busiest are on top; the frequent steps get a rim of ground to sit clear.
    const order = ['c60', 'c30', 'c15', 'c10', 'c5', 'c3'];
    // Where an airport bus shares a street with the express (`pair`), the two are drawn side by side (#346):
    // the street's line is then as wide as its buses without the airport's (`xcls`, from the build).
    // At another time (#11) each class is that time's (`ce`/`cs`/`cu`, `xe`/`xs`/`xu` for a pair):
    // the reader picks the time in the Key and the page sets the `time` global state; weekday
    // daytime is the default and the classes above. A street not running then (`ne`/`ns`/`nu`)
    // or running only a few trips then (`te`/`ts`/`tu`) takes the quiet class here and fades
    // under `idleOpacity` below; a build without those measures keeps the weekday class.
    const TIME = ['global-state', 'time'];
    const timeClass = (weekday, evening, saturday, sunday) => ['case',
      ['==', TIME, 'evening'], evening,
      ['==', TIME, 'saturday'], saturday,
      ['==', TIME, 'sunday'], sunday,
      weekday];
    const quietThere = (none, tier, timeCls, pairCls) => ['case',
      ['==', ['coalesce', ['get', none], false], true], 'c60',
      ['has', tier], 'c60',
      ['coalesce', ['get', pairCls], ['get', timeCls], ['get', 'xcls'], ['get', 'cls']]];
    const rc = timeClass(
      ['coalesce', ['get', 'xcls'], ['get', 'cls']],
      quietThere('ne', 'te', 'ce', 'xe'),
      quietThere('ns', 'ts', 'cs', 'xs'),
      quietThere('nu', 'tu', 'cu', 'xu'));
    const notRunning = ['case',
      ['==', TIME, 'evening'], ['==', ['coalesce', ['get', 'ne'], false], true],
      ['==', TIME, 'saturday'], ['==', ['coalesce', ['get', 'ns'], false], true],
      ['==', TIME, 'sunday'], ['==', ['coalesce', ['get', 'nu'], false], true],
      false];
    // A street with no bus at the chosen time: the quiet hairline, faint (DESIGN.md tiers).
    const idleOpacity = ['case', notRunning, 0.3, 1];
    // A rail line that does not run at the chosen time (`rw`/`re`/`rs`/`ru`, from the
    // build): faded, its letter not drawn. Missing on an older build: the line runs.
    const railNotRunning = ['case',
      ['==', TIME, 'evening'], ['==', ['coalesce', ['get', 're'], true], false],
      ['==', TIME, 'saturday'], ['==', ['coalesce', ['get', 'rs'], true], false],
      ['==', TIME, 'sunday'], ['==', ['coalesce', ['get', 'ru'], true], false],
      ['==', ['coalesce', ['get', 'rw'], true], false]];
    const railOpacity = ['case', railNotRunning, 0.35, 1];
    const frequent = ['in', rc, ['literal', ['c15', 'c10', 'c5', 'c3']]];
    const ink = busInk(theme, n, colors);
    const rose = expressInk(theme, n);
    const air = airportInk(theme, n, colors);
    // A quiet street is a line in its ink; a frequent one is its band (busWash), with its spine on top.
    // An express street is the same in rose, an airport bus's in indigo (the express wins where both run).
    // At the overview (drawings before sheet 2: 0, 1 and the zoom-11 one) the pale wash band reads as a
    // highway ribbon (#349, #350): a frequent street is drawn instead as one solid line in its
    // saturated ink, at the band's width. The band and spine return from sheet 2 up, unchanged.
    // The overview is every drawing before sheet 2 (zoom 12), so the z11 drawing (id 1.5) keeps it:
    // the band must not come back between z10 and z11 (the gate saw it at z11).
    const overview = n < 2;
    // Express and airport buses that run less often than every 15 minutes (the build's quiet
    // classes) are a one-pixel hairline in the pale quiet ink, which fades between the airplane
    // marks along a road. At the overview they take the mid ink, as part-time streets do, and
    // a width that reads as a route (#350).
    const quietKeys = Object.keys(BUS_STEP).filter((k) => BUS_STEP[k] === 0);
    const solid = (tone) => (overview ? { ...tone, ...Object.fromEntries(quietKeys.map((k) => [k, tone.c15])) } : tone);
    const body = overview ? ink : { ...ink, ...busWash(theme, colors) };
    const roseBody = overview ? solid(rose) : { ...rose, ...expressWash(theme) };
    const airBody = overview ? solid(air) : { ...air, ...airportWash(theme, colors) };
    // A street only part-time routes run on (`tier`, from the build: rush hours dashed, a few
    // trips dotted) is not drawn as a solid quiet street: at every zoom it takes its own dashed
    // or dotted line in the mid bus ink, wide enough to read as a route (#349). Its `n` is 0.
    // Part-time at the chosen time (#11): weekday `tier`, else that time's few-trips mark.
    const ptTier = timeClass(
      ['coalesce', ['get', 'tier'], ''],
      ['coalesce', ['get', 'te'], ''],
      ['coalesce', ['get', 'ts'], ''],
      ['coalesce', ['get', 'tu'], '']);
    const onPartTime = ['!=', ptTier, ''];
    const ptInkTable = (tone) => Object.fromEntries(Object.keys(BUS_STEP).map((k) => [k, tone]));
    const ptBody = (blue, red, indigo) => ['case', PICKED,
      inks(fadeTable(ptInkTable(blue.c15), FADE.line), fadeTable(ptInkTable(red.c15), FADE.line), fadeTable(ptInkTable(indigo.c15), FADE.line)),
      inks(ptInkTable(blue.c15), ptInkTable(red.c15), ptInkTable(indigo.c15))];
    const widthFloor = sample(WIDTH_FLOOR, sizing);
    const ptWidth = ['max', byKey(rc, widths), widthFloor];
    const onExpress = ['==', ['get', 'express'], true];
    const onAirport = ['all', ['==', ['get', 'airport'], true], ['!', onExpress]];
    const inks = (blue, red, indigo) => ['case', onExpress, byKey(rc, red), onAirport, byKey(rc, indigo), byKey(rc, blue)];
    const whole = (blue, red, indigo) => ['case', PICKED,
      inks(fadeTable(blue, FADE.line), fadeTable(red, FADE.line), fadeTable(indigo, FADE.line)), inks(blue, red, indigo)];
    layer('bus-rim', 'line', { filter: kind('bus', overview ? ['any', frequent, ['any', onExpress, onAirport]] : frequent), layout: ROUND,
      paint: { 'line-color': c.ground, 'line-width': ['+', overview ? ['case', ['any', onExpress, onAirport], ptWidth, byKey(rc, widths)] : byKey(rc, widths), 1.6], 'line-opacity': idleOpacity } });
    // The airport buses' own line beside a street they share with the express: on the right of
    // the street's direction, a rail gap of ground from it, as wide as the airport buses alone.
    const ac = timeClass(['get', 'acls'],
      ['case', ['==', ['coalesce', ['get', 'ne'], false], true], 'c60', ['has', 'te'], 'c60', ['coalesce', ['get', 'ae'], ['get', 'acls']]],
      ['case', ['==', ['coalesce', ['get', 'ns'], false], true], 'c60', ['has', 'ts'], 'c60', ['coalesce', ['get', 'as'], ['get', 'acls']]],
      ['case', ['==', ['coalesce', ['get', 'nu'], false], true], 'c60', ['has', 'tu'], 'c60', ['coalesce', ['get', 'au'], ['get', 'acls']]]);
    const airFrequent = ['in', ac, ['literal', ['c15', 'c10', 'c5', 'c3']]];
    // At the overview an airport bus's own line is as wide as a quiet one can read (#350), so a pair is never a hairline.
    const acWidth = overview ? ['max', byKey(ac, widths), widthFloor] : byKey(ac, widths);
    const airOffset = ['+', ['/', byKey(rc, widths), 2], gap, ['/', acWidth, 2]];
    const airWhole = (table) => ['case', PICKED, byKey(ac, fadeTable(table, FADE.line)), byKey(ac, table)];
    layer('pair-rim', 'line', { filter: kind('bus-pair'), layout: ROUND,
      paint: { 'line-color': c.ground, 'line-width': ['+', acWidth, 1.6], 'line-offset': airOffset, 'line-opacity': idleOpacity } });
    layer('bus', 'line', { filter: kind('bus', ['!', onPartTime]), layout: { ...ROUND, 'line-sort-key': ['match', rc, ...order.flatMap((k, j) => [k, j]), 0] },
      // The picked route's own streets are drawn again on top (pick-bus, below), so all of them fade here.
      paint: { 'line-color': whole(body, roseBody, airBody), 'line-width': overview ? ['case', ['any', onExpress, onAirport], ptWidth, byKey(rc, widths)] : byKey(rc, widths), 'line-opacity': idleOpacity } });
    layer('pair-air', 'line', { filter: kind('bus-pair'), layout: ROUND,
      paint: { 'line-color': airWhole(airBody), 'line-width': acWidth, 'line-offset': airOffset, 'line-opacity': idleOpacity } });
    // The frequent steps' spine: the step's ink down the band's middle, a share of its width, so the
    // busiest streets keep their extra width in spine and band alike.
    const spine = Object.fromEntries(Object.entries(widths).map(([k, x]) => [k, x * (BUS_STEP[k] === 1 ? BUS_SPINE.mid : BUS_SPINE.top)]));
    layer('bus-spine', 'line', { filter: kind('bus', frequent), layout: ROUND,
      paint: { 'line-color': whole(ink, rose, air), 'line-width': byKey(rc, spine), 'line-opacity': idleOpacity } });
    // Part-time-only streets (#349, #82): rush hours dashed, a few trips dotted, in the mid bus ink
    // (rose for the express, indigo for the airport buses), over a rim of ground like the
    // frequent streets. Solid quiet streets keep their look; these never read as roads.
    // At every drawing, not only the overview: the snapped part-time geometry is already
    // correct in the tiles (P1, no false information), so the defect at street zooms was
    // readability only (P5) — a part-time street drawn solid, in the same ink and width as
    // an all-day one, could not be told apart. The `bus` layer above excludes these
    // features at every drawing, so the dash gaps are ground, not a solid line showing
    // through (and where a snapped excursion shares its all-day street's geometry, the
    // dash sits on exactly those coordinates and does not wander beside them).
    layer('bus-part-time-rim', 'line', { filter: kind('bus', onPartTime), layout: ROUND,
      paint: { 'line-color': c.ground, 'line-width': ['+', ptWidth, 1.6] } });
    layer('bus-part-time', 'line', { filter: kind('bus', ['all', onPartTime, ['==', ptTier, 'peak']]), layout: ROUND,
      paint: { 'line-color': ptBody(ink, rose, air), 'line-width': ptWidth, 'line-dasharray': PART_TIME_DASH } });
    layer('bus-limited', 'line', { filter: kind('bus', ['all', onPartTime, ['!=', ptTier, 'peak']]), layout: { ...ROUND, 'line-cap': 'round' },
      paint: { 'line-color': ptBody(ink, rose, air), 'line-width': ptWidth, 'line-dasharray': LIMITED_DASH } });
    layer('pair-air-spine', 'line', { filter: kind('bus-pair', airFrequent), layout: ROUND,
      paint: { 'line-color': airWhole(air), 'line-width': byKey(ac, spine), 'line-offset': airOffset, 'line-opacity': idleOpacity } });
    // The express and the airport buses where they run often: contrasting dashes ON TOP of the
    // solid bus line (Chris, 2026-12-15), so both read at once — the solid line says a bus runs
    // there, the dashes say a frequent express/airport bus runs there. A ground casing under the
    // dash ink keeps the near-white dash legible where the spine ink is pale, in both themes.
    // The build stamps this geometry stitched per route through junctions (kind 'bus-dash' /
    // 'bus-pair-dash', frequency-gated there), so the dash phase runs continuous instead of
    // restarting — and stubbing — at every street segment. A quiet one stays a plain line.
    const dashPaint = (extra = {}) => ({ 'line-width': MARKED_DASH.width(w), 'line-dasharray': MARKED_DASH.dasharray, ...extra });
    layer('marked-dash-casing', 'line', { filter: kind('bus-dash'), layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': unless(onBus(), theme === 'light' ? c.ground : DASH_CASING[theme], fadeTo(theme === 'light' ? c.ground : DASH_CASING[theme], FADE.line)), ...dashPaint({ 'line-width': MARKED_DASH.width(w) * MARKED_DASH.casing }) } });
    layer('marked-dash', 'line', { filter: kind('bus-dash'), layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': unless(onBus(), DASH[theme], fadeTo(DASH[theme], FADE.line)), ...dashPaint() } });
    layer('pair-air-dash-casing', 'line', { filter: kind('bus-pair-dash'), layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': unless(onBus(), theme === 'light' ? c.ground : DASH_CASING[theme], fadeTo(theme === 'light' ? c.ground : DASH_CASING[theme], FADE.line)), ...dashPaint({ 'line-width': MARKED_DASH.width(w) * MARKED_DASH.casing, 'line-offset': airOffset }) } });
    layer('pair-air-dash', 'line', { filter: kind('bus-pair-dash'), layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': unless(onBus(), DASH[theme], fadeTo(DASH[theme], FADE.line)), ...dashPaint({ 'line-offset': airOffset }) } });

    // Bus stops: each one a ring, on the closest sheet.
    if (n >= 4) layers.push({ id: `stop-${n}`, type: 'circle', source: `sheet-${n}`, filter: ['all', ['==', ['get', 'kind'], 'stop'], ['!', ['has', 'letter']]], ...band,
      paint: { 'circle-radius': STOP_RING.radius, 'circle-color': c.ground, 'circle-stroke-color': ['case', PICKED, fadeTo(c.stop, FADE.line), c.stop], 'circle-stroke-width': STOP_RING.stroke } });
    // A stop RTD letters (one of a street's stop groups, scripts/lib/sheets.mjs, stopGroups) shows
    // its letter in place of the ring: a small square in the stops' grey, the letter in the ground's.
    // Off a picked route it fades with the stops; on it, pick-letter sets it again over the line.
    const stopLetter = (filter, opacity) => ({ filter,
      layout: { 'icon-image': ['concat', `stopgroup-stop-${theme}-i`, groupInk], 'icon-allow-overlap': true, 'icon-ignore-placement': true,
        'text-field': ['get', 'letter'], 'text-font': GROUP_FONT.title, 'text-size': GROUP.stopLetter, 'text-allow-overlap': true, 'text-ignore-placement': true },
      paint: { 'text-color': c.ground, 'icon-opacity': opacity, 'text-opacity': opacity } });
    if (n >= 4) layer('stop-letter', 'symbol', stopLetter(kind('stop', ['has', 'letter']), unless(onBus(), 1, 1 - FADE.line)));
    if (n >= 4) directionLayer(c, theme, layer, kind);

    // A coloured named service (the express) keeps its own line where it runs in the rail corridor, so it
    // is not lost under the tracks on the way to its station (#348): drawn again over rail, on a rim of
    // ground, below the stations and their marks. Ink buses stay under rail. From the third sheet (zoom 12):
    // further out the express across the rail fan is a knot. (The #519 `under` mockup puts rail over
    // every bus street at crossings, so there this redraw is drawn before the rail instead, and the
    // crossing halo below cuts it where it meets the tracks.)
    const expressOverRail = () => {
      layer('bus-over-rim', 'line', { filter: kind('bus', onExpress), layout: ROUND,
        paint: { 'line-color': c.ground, 'line-width': ['+', byKey(rc, widths), 1.6], 'line-opacity': idleOpacity } });
      layer('bus-over', 'line', { filter: kind('bus', ['all', onExpress, ['!', onPartTime]]), layout: ROUND,
        paint: { 'line-color': whole(body, roseBody, airBody), 'line-width': byKey(rc, widths), 'line-opacity': idleOpacity } });
      layer('bus-over-spine', 'line', { filter: kind('bus', ['all', onExpress, frequent]), layout: ROUND,
        paint: { 'line-color': whole(ink, rose, air), 'line-width': byKey(rc, spine), 'line-opacity': idleOpacity } });
    };
    if (n >= 2 && bridge === 'under') expressOverRail();
    // The #519 mockups' `under`: at each bus/rail crossing (the build's `bridge` spans) a
    // ground-colour halo over the bus street, under the rail drawn whole over it, so the bus
    // reads as passing under. The halo is the bus street's own rim only (1.6, as `bus-rim`):
    // a wider one (was +5) left a visible margin of ground around the rail wherever a bus
    // ran under it (Chris, 2026-12-15) — the rail's own rim below already keeps the tracks
    // apart and legible. The halo ends square (FLAT, not ROUND): a round cap would run half
    // the halo's width past the span end along the street, stacking a second ground band on
    // the rail rim at every crossing (audit F4, measured 2026-12-15: ~8.7 CSS px of ground
    // between bus ink and rail ink at Decatur–Federal, wider than the rail line itself).
    // A span that runs to
    // the street's own end is not a pass-under: the line arrives at its station there, and the
    // station's mark covers the rail, so the halo would leave a gap before the mark (#586).
    if (bridge === 'under' && n >= 2) layer('bridge-under', 'line', { filter: kind('bridge', ['!=', ['get', 'terminal'], true]), layout: FLAT,
      paint: { 'line-color': c.ground, 'line-width': ['+', byKey(rc, widths), 1.6], 'line-opacity': ['case', notRunning, 0, 1] } });
    // Rail: every line whole, with a rim of ground so lines side by side stay apart.
    layer('rail-rim', 'line', { filter: kind('rail'), layout: FLAT, paint: { 'line-color': c.ground, 'line-width': w + 2 * gap, 'line-opacity': railOpacity } });
    // A pale line that can't stand off the ground in its own hue has a thin casing of its own colour, darker.
    if (cased.length) layer('rail-casing', 'line', { filter: kind('rail', ['in', ['get', 'color'], ['literal', cased.map((x) => x.color)]]), layout: FLAT,
      paint: { 'line-color': railCasing, 'line-width': w + 2 * sample(CASING, sizing), 'line-opacity': railOpacity } });
    layer('rail', 'line', { filter: kind('rail'), layout: FLAT, paint: { 'line-color': railLine, 'line-width': w, 'line-opacity': railOpacity } });
    if (n >= 2 && bridge !== 'under') expressOverRail();
    // The #519 mockups' `over` and `tick`: the crossing span of each bus street redrawn over
    // the rail on a dark bridge casing (the rail-casing idiom: the street's width plus a
    // casing each side), so the rail is cut only under the casing and the bus reads as
    // crossing on a bridge. `tick` adds the build's short square end caps at the casing ends.
    // Below the stations and lettering, as the express redraw above, so no name is covered.
    if (n >= 3 && (bridge === 'over' || bridge === 'tick')) {
      layer('bridge-casing', 'line', { filter: kind('bridge'), layout: ROUND,
        paint: { 'line-color': c.bridge, 'line-width': ['+', byKey(rc, widths), 2 * sample(CASING, sizing)], 'line-opacity': idleOpacity } });
      layer('bridge-over', 'line', { filter: kind('bridge'), layout: ROUND,
        paint: { 'line-color': whole(body, roseBody, airBody), 'line-width': byKey(rc, widths), 'line-opacity': idleOpacity } });
      layer('bridge-over-spine', 'line', { filter: kind('bridge', frequent), layout: ROUND,
        paint: { 'line-color': whole(ink, rose, air), 'line-width': byKey(rc, spine), 'line-opacity': idleOpacity } });
      if (bridge === 'tick') layer('bridge-tick', 'line', { filter: kind('bridge-tick'), layout: FLAT,
        paint: { 'line-color': c.bridge, 'line-width': 1.4 } });
    }

    // The picked bus route, whole, over everything but the stations: one weight and one ink from
    // end to end on a rim of ground, drawn from its route line (the build's routeLine: its streets
    // composed into one smoothed path, stubs and a one-way pair's second street dropped, gaps
    // closed, round ends), so it reads as one line however many streets it takes. Its stops are
    // ringed again on top of it.
    const pickBus = ['all', ['==', ['get', 'kind'], 'route-line'], onBus()];
    const pickStreet = kind('bus', onBus(), ['==', ['global-state', 'busFallbackSheet'], n]);
    const routes = `routes-${n}`; // the route lines' own source (#193)
    const pickRim = { 'line-color': c.ground, 'line-width': w + 2 * gap };
    const pickInk = { 'line-color': c.pick, 'line-width': w };
    layer('pick-street-rim', 'line', { filter: pickStreet, layout: ROUND, paint: pickRim });
    layer('pick-street', 'line', { filter: pickStreet, layout: ROUND, paint: pickInk });
    layer('pick-bus-rim', 'line', { source: routes, filter: pickBus, layout: ROUND, paint: pickRim });
    layer('pick-bus', 'line', { source: routes, filter: pickBus, layout: ROUND, paint: pickInk });
    if (n >= 4) layers.push({ id: `pick-stop-${n}`, type: 'circle', source, ...band, filter: ['all', ['==', ['get', 'kind'], 'stop'], onBus()],
      paint: { 'circle-radius': STOP_RING.radius, 'circle-color': c.ground, 'circle-stroke-color': c.pick, 'circle-stroke-width': STOP_RING.stroke } });
    // A lettered stop on the picked route keeps its square over the line, as it reads off the route:
    // the square stop-letter draws sits under the line, so it is set again here.
    if (n >= 4) layer('pick-letter', 'symbol', stopLetter(['all', ['==', ['get', 'kind'], 'stop'], ['!=', ['coalesce', ['get', 'letter'], ''], ''], onBus()], 1));

    // The walk between a station's platform groups (scripts/lib/sheets.mjs): a row of
    // dots from mark to mark, down the middle of the hall between them where there is
    // one (Union Station's bus concourse). DESIGN.md sizes them 1.4 px at zoom 10, 2 at
    // 13 and 2.6 at 16, a little over two dots apart; the dash is in line widths, so
    // the dots keep their spacing as they grow. Round caps make each dash a dot. The
    // ink is whichever of the station's two colours clears the hall it runs on.
    layer('walk', 'line', { filter: kind('walk'), layout: ROUND,
      paint: { 'line-color': theme === 'dark' ? c.mark : c.markEdge,
        'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 10, 1.4, 13, 2, 16, 2.6],
        'line-dasharray': [0.01, 2.2] } });

    // Stations: one white bar across the lines that stop there; the hub's is heavier.
    const bar = kind('station', ['==', ['get', 'shape'], 'bar']);
    // A station on one line is a dot a little wider than its line, so it reads as a station.
    const thin = ['case', ['get', 'single'], w + STATION_DOT_OVER, ['get', 'hub'], w * STATION_TICK + STATION_HUB_OVER, w * STATION_TICK];
    // Lines that meet back to back at a bar get a fat one, about half again as thick, with a divider down it.
    const mark = ['case', ['get', 'fat'], ['+', ['*', STATION_FAT, thin], STATION_FAT_OVER], thin];
    if (continuous) {
      const size = pitch(sizing) / pitch(n);
      const icon = { 'icon-size': size, 'icon-rotate': ['get', 'angle'], 'icon-offset': ['get', 'markOffset'], 'icon-rotation-alignment': 'map',
        'icon-allow-overlap': true };
      layer('station', 'symbol', { filter: bar, layout: { ...icon, 'icon-image': ['get', 'mark'] },
        paint: { 'icon-color': stationInk(c.mark), 'icon-halo-color': stationInk(c.markEdge), 'icon-halo-width': 1.3 } });
      layer('station-divider', 'symbol', { filter: ['all', bar, ['get', 'fat']],
        layout: { ...icon, 'icon-image': ['concat', 'divider-', ['get', 'mark']], 'icon-ignore-placement': true },
        paint: { 'icon-color': stationInk(c.markEdge) } });
    } else {
      layer('station-edge', 'line', { filter: bar, layout: ROUND, paint: { 'line-color': stationInk(c.markEdge), 'line-width': ['+', mark, 2.6] } });
      layer('station', 'line', { filter: bar, layout: ROUND, paint: { 'line-color': stationInk(c.mark), 'line-width': mark } });
      layer('station-divider', 'line', { filter: ['all', bar, ['==', ['get', 'fat'], true]], layout: FLAT, paint: { 'line-color': stationInk(c.markEdge), 'line-width': 1.2 } });
    }

    // Lettering, least important first (MapLibre places the last layer first).
    if (n <= 2) layers.push({ id: `freeway-${n}`, type: 'symbol', source: 'ground', 'source-layer': 'transportation_name', ...band, filter: ['all', ['==', ['get', 'class'], 'motorway'], ['has', 'ref'], ['==', ['geometry-type'], 'LineString']],
      layout: { 'symbol-placement': 'line', 'symbol-spacing': 260, 'text-field': ['concat', ['match', ['get', 'network'], 'us-interstate', 'I-', 'us-highway', 'US ', ['case', ['>=', ['to-number', ['get', 'ref'], -1], 0], 'Hwy ', '']], ['get', 'ref']], 'text-font': FONT.medium, 'text-size': 9, 'text-letter-spacing': 0.04, 'text-rotation-alignment': 'viewport', 'text-padding': 6 },
      paint: { 'text-color': c.place, 'text-halo-color': c.ground, 'text-halo-width': 1.6 } });
    // The ground's street names from sheet 3, in short forms ("W 13th Ave"), on the street's centreline,
    // the main streets first. A bus street's name leads its route label (bus-number, below), so these keep
    // off the busier bus streets and name the streets between them.
    if (n >= 3) {
      const roadClasses = n < 4 ? ['trunk', 'primary', 'secondary', 'tertiary'] : ['trunk', 'primary', 'secondary', 'tertiary', 'minor'];
      layers.push({ id: `street-name-${n}`, type: 'symbol', source: 'ground', 'source-layer': 'transportation_name', ...band,
        filter: ['in', ['get', 'class'], ['literal', roadClasses]],
        layout: { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': shortStreet(['let', 'label', ['to-string', ['coalesce', ['get', 'name'], '']], ['case', ['==', ['var', 'label'], ''], ['to-string', ['coalesce', ['get', 'ref'], '']], ['var', 'label']]]), 'text-font': FONT.regular, 'text-size': 9.5 + Math.max(0, sizing - 3),
          'text-max-angle': 25, 'text-padding': 10, 'symbol-sort-key': ['index-of', ['get', 'class'], ['literal', roadClasses]] },
        paint: { 'text-color': c.streetName, 'text-halo-color': c.ground, 'text-halo-width': 1.4 } });
      // Bolder at street level, from the drawing that begins at zoom 15 (#387): the drawing for zoom 14 stays as tuned.
      if (n >= STREET_LEVEL) {
        const loud = streetNames(theme);
        const l = layers[layers.length - 1];
        Object.assign(l.layout, loud.layout);
        Object.assign(l.paint, loud.paint);
      }
    }
    // Water names (#242): a river's name set along its line, and a lake's along the
    // centreline OpenMapTiles gives a lake big enough for one. Italic, as a printed map
    // letters water, and quiet: placed before the place names, so a town's name wins the
    // room. A lake OpenMapTiles names only by a point (Sloan's Lake and most ponds:
    // 505 of the metro's 519 distinct lake names in the pack) is set at its point, in the
    // same italic, wrapped so a long name stays near its water. Which point lakes are
    // worth a name is already ranked in the tiles: OpenMapTiles admits a lake to
    // water_name only from the zoom its size earns (none below tile zoom 13, the great
    // reservoirs from 12, Sloan's Lake from 14), and the ground source serves those
    // tiles at those zooms, so the names arrive as the rider zooms in and MapLibre's
    // collision drops the rest where they do not fit. Point names give way like the
    // line names: this block sits before the place names and every transit label. From
    // the 1.5 drawing (zoom 11) the same rule letters the great rivers where they run
    // in the open (the South Platte past Chatfield); the whole-district drawings stay
    // unlettered, and downtown the rail corridor still takes the room (qa/242-point-lakes/).
    if (n >= 1.5) {
      const water = { 'text-font': FONT.italic, 'text-size': sample(WATER_SIZE, sizing), 'text-letter-spacing': WATER_LETTER_SPACING,
        'symbol-placement': 'line', 'symbol-spacing': sample(WATER_SPACING, sizing), 'text-max-angle': 30, 'text-padding': 4, 'text-keep-upright': true };
      const waterPaint = { 'text-color': c.waterName, 'text-halo-color': c.ground, 'text-halo-width': 1.4, 'text-halo-blur': 0.3 };
      layers.push({ id: `water-name-${n}`, type: 'symbol', source: 'ground', 'source-layer': 'waterway', ...band,
        filter: ['all', ['==', ['get', 'class'], 'river'], ['has', 'name']],
        layout: { ...water, 'text-field': ['get', 'name'] },
        paint: waterPaint });
      layers.push({ id: `water-lake-${n}`, type: 'symbol', source: 'ground', 'source-layer': 'water_name', ...band,
        filter: ['all', ['==', ['geometry-type'], 'LineString'], ['has', 'name'], ['!=', ['get', 'intermittent'], 1]],
        layout: { ...water, 'text-field': ['get', 'name'] },
        paint: waterPaint });
      layers.push({ id: `water-point-${n}`, type: 'symbol', source: 'ground', 'source-layer': 'water_name', ...band,
        filter: ['all', ['==', ['geometry-type'], 'Point'], ['has', 'name'], ['!=', ['get', 'intermittent'], 1]],
        layout: { 'text-font': FONT.italic, 'text-size': sample(WATER_SIZE, sizing), 'text-letter-spacing': WATER_LETTER_SPACING,
          'text-field': ['get', 'name'], 'text-max-width': 7, 'text-padding': 4, 'text-anchor': 'center' },
        paint: waterPaint });
    }
    // Route numbers along each bus street, from the second sheet.
    const unseen = { layout: { 'symbol-placement': 'line', 'symbol-spacing': 6, 'text-field': 'o', 'text-font': FONT.medium, 'text-size': 7, 'text-allow-overlap': true, 'text-padding': 0, 'text-rotation-alignment': 'viewport' }, paint: { 'text-opacity': 0 } };
    // Landmark names keep off the lines that read as lines (#387): the frequent buses, the express and the airport
    // buses. (Keeping off the quiet streets too left nowhere for a name among downtown's blocks.) Withdrawn from here
    // and put straight after the landmark layers (zoomin.js, withLandmarks), so only a landmark gives way to it.
    if (n >= STREET_LEVEL) layer(LANDMARK_KEEP_OFF, 'symbol', { filter: ['all', ['in', ['get', 'kind'], ['literal', ['bus', 'bus-pair']]],
      ['any', ['in', rc, ['literal', ['c15', 'c10', 'c5', 'c3']]], ['==', ['get', 'express'], true], ['==', ['get', 'airport'], true]]], ...unseen });
    // Place names: on the first two sheets cities and towns, closer in a city's own neighbourhoods. They are
    // placed by rank (the tiles' importance, cities before towns, a city's statistical neighbourhoods before
    // OSM's smaller ones), before route numbers and station names but below the marks that keep lettering off
    // the busiest streets and rail: a town's name gives way to a frequent bus's line rather than the line
    // running through it (PR709 evidence, residual 41: DENVER, AURORA, EDGEWATER crossed by bus lines), and
    // it never covers rail or a station. A listing such as "Quality Hill Historic District" is a register
    // entry, not a name people use for where they are, so it is not set.
    const classes = placeClassesAt(n, continuous);
    // An area's name is set across its ground, not as a point label (#242): sentence case, its
    // letters spread with the sheet, and a wide wrap so it reads as one line of area lettering.
    const area = ['in', ['get', 'class'], ['literal', ['suburb', 'quarter', 'neighbourhood']]];
    const areaDrawing = !classes.includes('city');
    const major = ['all', ['==', ['get', 'class'], 'city'], ['<=', ['to-number', ['get', 'rank'], 99], PLACE_MAJOR_RANK]];
    // Baked places carry `side`; `place_station` says a station of this name stands at the
    // place. Only unbaked tiles still hide every same-named station's place.
    const baked = ['has', 'side'];
    const stationSaysIt = ['==', ['coalesce', ['get', 'place_station'], false], true];
    const placeNamedTwice = ['any',
      ['all', baked, stationSaysIt],
      ['all', ['!', baked], ['in', ['upcase', ['get', 'name']], ['literal', named]]]];
    const placeFilter = ['all', ['in', ['get', 'class'], ['literal', classes]], ['!', placeNamedTwice],
      ['!', ['in', 'historic district', ['downcase', ['get', 'name']]]],
      // The whole district names its own towns, not the next county's (#152): district is from sheets.json.
      ...(sheet.whole && district ? [['within', district]] : [])];
    // Shared by the planned and fallback layers below, so the two set a place alike in every way but its side.
    const placeLayout = { 'text-field': ['case', area, ['get', 'name'], ['upcase', ['get', 'name']]], 'text-font': ['case', major, ['literal', FONT.semibold], ['literal', FONT.medium]],
      'text-size': ['case', major, sample(PLACE_SIZE, sizing) + 2, sample(PLACE_SIZE, sizing)], 'text-letter-spacing': ['case', major, 0.26, area, sample(AREA_SPACING, sizing), 0.22], 'text-padding': 4, 'text-max-width': ['case', area, AREA_MAX_WIDTH, 8],
      'symbol-sort-key': ['+', ['*', 100, ['index-of', ['get', 'class'], ['literal', classes]]], ['to-number', ['get', 'rank'], 99]] };
    const placePaint = { 'text-color': ['case', major, c.city, c.place], 'text-halo-color': c.ground, 'text-halo-width': 2.2, 'text-halo-blur': 0.4 };
    // A place whose tile carries the basenames plan's bake (#331) stands where the plan put it:
    // its recorded side (centre included), and for a moved centre (#331 stage 3) on the
    // emitted planned point, since bakePlaces rewrote its geometry to `place_lon`/`place_lat`.
    // The plan checked it against every drawing that letters its class, so MapLibre no longer
    // re-decides it per viewport. A tile with no bake at all keeps the fallback below exactly.
    // Pushed in every drawing, immediately before the fallback, so smoothLayer's by-index match
    // to the next drawing holds.
    const plannedPlace = ['has', 'side'];
    layers.push({ id: `place-${n}-planned`, type: 'symbol', source: 'ground', 'source-layer': 'place', ...band,
      filter: [...placeFilter, plannedPlace],
      // The plan already proved this name clear of every reserved label and line,
      // so MapLibre must not drop it again for the ink the plan cannot see (an
      // invisible keep-off mark, a station's own collision box). Without this,
      // DENVER is placed in the plan but never drawn at the widest zooms (#949).
      layout: { ...placeLayout, 'text-anchor': ['get', 'side'], 'text-radial-offset': areaDrawing ? 0.4 : 0.9, 'text-allow-overlap': true },
      paint: placePaint });
    layers.push({ id: `place-${n}`, type: 'symbol', source: 'ground', 'source-layer': 'place', ...band,
      filter: [...placeFilter, ['!', plannedPlace]],
      layout: { ...placeLayout,
        // On the whole district Denver and Aurora sit among the lines: there a name may stand to a side of its point.
        // An area name may do the same near a sheet edge, so a spread name is moved rather than cut off.
        ...(sheet.whole ? { 'text-variable-anchor': ['center', 'top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right'], 'text-radial-offset': 0.9 } : areaDrawing ? { 'text-variable-anchor': ['center', 'top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right'], 'text-radial-offset': 0.4 } : { 'text-anchor': 'center' }) },
      paint: placePaint });
    layer('keep-off-bus', 'symbol', { filter: kind('bus', ['in', rc, ['literal', ['c15', 'c10', 'c5', 'c3']]]), ...unseen });
    // Repeated along them: the express's slanted shield with its name from RTD's data (`shield`), and the
    // airport buses' small plane, pointing along the line. Above keep-off-bus so they are placed first and
    // the labels below keep clear of them; they keep clear of each other.
    const markOpacity = unless(onBus(), 1, 1 - FADE.line);
    // On the two overview sheets the shield sits on the line itself, where too close a
    // repeat reads as a knot or a station mark along the express (#114 items 16/39):
    // there it repeats at twice the closer sheets' spacing, so it names the line
    // without studding it.
    const along = { 'symbol-placement': 'line', 'symbol-spacing': shieldSpacing(sizing), 'symbol-sort-key': -1000, 'icon-padding': 6 };
    const planeAt = byKey(rc, Object.fromEntries(Object.entries(widths).map(([x, wx]) =>
      [x, byKey(ac, Object.fromEntries(Object.entries(widths).map(([y, wy]) => [y, ['literal', [0, wx / 2 + gap + wy / 2]]])))])));
    const planePoint = { 'symbol-sort-key': -1000, 'icon-padding': 6, 'icon-allow-overlap': true, 'icon-rotation-alignment': 'map', 'icon-rotate': ['get', 'angle'], 'icon-keep-upright': false };
    // One plane for each stretch the build placed (scripts/lib/sheets.mjs): it can sit beside an
    // express's line, where the airport bus's own line runs, by the classes the build gave it.
    layer('pair-plane', 'symbol', { filter: kind('airport-plane', ['has', 'acls']),
      layout: { ...planePoint, 'icon-image': `airport-plane-${theme}`, 'icon-offset': planeAt },
      paint: { 'icon-opacity': markOpacity } });
    layer('express-shield', 'symbol', { filter: kind('bus', onExpress),
      layout: { ...along, 'icon-image': `express-shield-${theme}`, 'icon-rotation-alignment': 'viewport',
        'text-field': ['get', 'shield'], 'text-font': FONT.bold, 'text-size': 7, 'text-letter-spacing': -0.02, 'text-rotation-alignment': 'viewport', 'text-padding': 6 },
      paint: { 'text-color': theme === 'dark' ? c.ground : '#ffffff', 'icon-opacity': markOpacity, 'text-opacity': markOpacity } });
    layer('airport-plane', 'symbol', { filter: kind('airport-plane', ['!', ['has', 'acls']]),
      layout: { ...planePoint, 'icon-image': `airport-plane-${theme}` },
      paint: { 'icon-opacity': markOpacity } });
    // Bus streets' names from sheet 3, beside the street like its route numbers and placed after them
    // (scripts/lib/sheets.mjs names them from their stops), quieter than the numbers.
    const besideStreet = (shift = 0) => {
      const lift = (sign) => byKey(rc, Object.fromEntries(Object.entries(widths).map(([k, w]) => [k, ['literal', [0, sign * (numberLift(w) - shift)]]])));
      return ['case', ['==', ['get', 'side'], -1], lift(-1), lift(1)];
    };
    const loud = n >= STREET_LEVEL ? streetNames(theme) : null;
    const busStreet = (filter) => ({ filter,
      layout: { 'symbol-placement': 'line', 'symbol-spacing': 520, 'text-field': ['get', 'label'], 'text-font': FONT.regular, 'text-size': numberSize, 'text-max-angle': 25, 'text-padding': 6,
        'text-offset': besideStreet(), 'text-letter-spacing': 0.02, ...loud?.bus },
      paint: { 'text-color': loud ? loud.paint['text-color'] : c.busStreetName, 'text-halo-color': c.ground, 'text-halo-width': 1.6 } });
    // A name on the picked route's own street is set by picked-street below, as its numbers are.
    if (n >= BUS_STREET_FROM) layer('bus-street', 'symbol', busStreet(kind('bus-street', ['!', onBus('lines')])));
    // A list naming the picked route is set by picked-number and picked-stack below, placed before the
    // marks that keep lettering off the picked route; here it gives way while that route is picked.
    const notPicked = ['!', onBus('label')];
    // Beside the street, on the side the build chose (`side` -1: below), `more` ems farther for a stack's
    // middle. Beside a pair, clear of both lines: the street's line, the gap and the airport line.
    const liftBeside = (more) => {
      const one = (sign) => byKey(rc, Object.fromEntries(Object.entries(widths).map(([k, w]) => [k, ['literal', [0, sign * (numberLift(w) - more)]]])));
      const two = (sign) => byKey(rc, Object.fromEntries(Object.entries(widths).map(([x, wx]) =>
        [x, byKey(ac, Object.fromEntries(Object.entries(widths).map(([a, wa]) => [a, ['literal', [0, sign * (numberLift(wx + 2 * gap + 2 * wa) - more)]]])))])));
      const side = (sign) => ['case', ['has', 'acls'], two(sign), one(sign)];
      return ['case', ['==', ['get', 'side'], -1], side(-1), side(1)];
    };
    // A list that leaves routes out says so: `+N` after it, so it never reads as the street's
    // whole list (scripts/lib/sheets.mjs, labelRuns `omitted`).
    const omittedTail = ['case', ['has', 'omitted'], ['concat', ' +', ['to-string', ['get', 'omitted']]], ''];
    const busNumber = (filter) => ({ filter,
      // Set just beside the street, not on it: on it, the line shows between the figures and a
      // comma reads as a dash. The offset is the street's half width and a little air, in ems.
      // Where the build found room, the street's name leads its list, in the names' quieter grey and weight.
      // Sheet 4 (#582/#583): its tiles are cut one zoom under the drawing (drawingTileZooms), so
      // spacing and collision boxes baked at the tile zoom scale up on screen (×2 at z16, ×3 at
      // 16.6): instances landed twice as far apart as designed and lists lost placement wholesale
      // to the unseen keep-off marks around crowded hubs. Halve the spacing so instances land at
      // the design spacing at z16, and let the build's lists overlap like the homeless ones
      // below: the build placed every one clear (check:plan audits every pair), so a collision
      // must never silently drop it. One-row lists do this on every drawing: the #952
      // verification found the planned one-row list `1, 6, 10, 23, 43` dropped at one z15 hub
      // view, leaving routes 6, 10 and 43 with no number (Mac jobs 2491/2492/2513). Two-row
      // stacks keep the narrower sheet-4 rule: with overlap forced on every drawing, stacks at
      // z15 drew over station letters and names (Principle 4), and none of them was a
      // regression - every stacked list dropped at z15 was already dropped before.
      // A list still steps aside when its place falls outside the frame (at 16.6 the frame is
      // 1.52× narrower than at 16.0); pan or zoom out and it returns. That is geography, stated.
      layout: { 'symbol-placement': 'line', 'symbol-spacing': n === 4 ? 160 : sample({ 0: 0, 1: 0, 2: 200, 3: 260, 4: 320 }, sizing),
        'text-allow-overlap': true,
        'text-field': ['case', ['has', 'street'], ['format', ['get', 'street'], { 'text-color': c.busStreetName, 'text-font': ['literal', FONT.regular] }, '\u2003', {}, ['concat', ['get', 'label'], omittedTail], {}], ['concat', ['get', 'label'], omittedTail]],
        'text-font': FONT.semibold, 'text-size': numberSize, 'text-max-angle': 25, 'text-padding': 4,
        // The build says which side has room (`side` -1: below the figures, where a street runs close above).
        'text-offset': liftBeside(0),
        'text-letter-spacing': 0.02, 'symbol-sort-key': ['-', 0, ['get', 'n']] },
      paint: { 'text-color': textInk(c.number, onBus('label')), 'text-halo-color': c.ground, 'text-halo-width': 1.8 } });
    if (n >= BUS_NUMBER_FROM) layer('bus-number', 'symbol', busNumber(kind('bus-label', notPicked, ['!', ['has', 'homeless']])));
    // A list too long for its stretch in one row is stacked in two (scripts/lib/sheets.mjs, labelRuns): one piece
    // of lettering turned the way its street runs, so both rows show or neither does. Its middle sits half a row
    // farther off the street than a single row's, so the nearer row is where a single row would be.
    const busStack = (filter) => ({ filter,
      layout: { 'text-field': ['concat', ['get', 'label'], omittedTail], 'text-font': FONT.semibold, 'text-size': numberSize, 'text-max-width': 100, 'text-line-height': ROW_HEIGHT, 'text-justify': 'center', 'text-padding': 2,
        ...(n === 4 ? { 'text-allow-overlap': true } : {}),
        'text-rotate': ['get', 'angle'], 'text-rotation-alignment': 'map', 'text-letter-spacing': 0.02, 'symbol-sort-key': ['-', 0, ['get', 'n']],
        'text-offset': liftBeside(ROW_HEIGHT / 2) },
      paint: { 'text-color': textInk(c.number, onBus('label')), 'text-halo-color': c.ground, 'text-halo-width': 1.8 } });
    if (n >= BUS_NUMBER_FROM) layer('bus-stack', 'symbol', busStack(kind('bus-stack', notPicked, ['!', ['has', 'homeless']])));
    // A picked bus route holds its ground like rail: placed before the place names, so a town's
    // name and its halo move off the route instead of cutting it.
    layer('keep-off-pick', 'symbol', { source: routes, filter: pickBus, ...unseen });
    // A bus station's name beside its hall, on whichever side has room (#174), the size of a
    // lesser station's name, and before the street names, which give way to it. It stands after
    // keep-off-pick too: a picked route that loops its hall (AB at Downtown Boulder, z15) would
    // otherwise keep the name off every side, and the station would lose its name while its own
    // bus is picked. The picked route's numbers below still come first, so its lists keep their
    // room before the name; a plain route list at the hall mouth may give way to the name instead,
    // which happens only at the halls and leaves the list set along the rest of its street.
    // The zoom-13 drawing is the first that carries the name (#578): at 12.5 to 13 the hall is
    // drawn but stays unnamed. The handoff rewrites every band layer's minzoom, so the zoom is
    // also in the layer's metadata (rtd:from).
    if (n >= 2) {
      const size = sample(NAME_SIZE, sizing) - 2;
      const hallPaint = { 'text-color': ['case', PICKED, fadeTo(c.name, FADE.text), c.name], 'text-halo-color': c.ground, 'text-halo-width': 2 };
      const hallLayout = { 'text-field': ['get', 'text'], 'text-font': FONT.semibold, 'text-size': size, 'text-max-width': 9, 'text-line-height': 1.12,
        'text-radial-offset': ['+', ['/', ['coalesce', ['get', 'r'], 0], size], 0.5], 'text-justify': 'auto', 'text-padding': 3 };
      const hallGate = sheet.zoom < HALL_NAME_FROM ? { minzoom: HALL_NAME_FROM, metadata: { ...(band.metadata ?? {}), 'rtd:from': HALL_NAME_FROM } } : {};
      // A hall whose side the build baked (#331) is drawn at that one place, from the
      // common lettering plan; a hall with no clear side keeps the variable anchors.
      layer('hall-label', 'symbol', { ...hallGate, filter: kind('hall-label', ['has', 'anchor']),
        layout: { ...hallLayout, 'text-anchor': ['get', 'anchor'] }, paint: hallPaint });
      layer('hall-label-var', 'symbol', { ...hallGate, filter: kind('hall-label', ['!', ['has', 'anchor']]),
        layout: { ...hallLayout, 'text-variable-anchor': ['left', 'right', 'top', 'bottom', 'top-left', 'top-right', 'bottom-left', 'bottom-right'] }, paint: hallPaint });
    }
    // The picked route's own numbers, and the street's name leading them, placed before the marks
    // above: otherwise those marks, which keep other lettering off the route, keep its own off too.
    // The picked route's street names too (#174: on sheet 4 its lists show only its number, the
    // street named between them), placed after its numbers so a list keeps its room first.
    if (n >= BUS_STREET_FROM) layer('picked-street', 'symbol', busStreet(kind('bus-street', onBus('lines'))));
    if (n >= BUS_NUMBER_FROM) layer('picked-number', 'symbol', busNumber(kind('bus-label', onBus('label'))));
    if (n >= BUS_NUMBER_FROM) layer('picked-stack', 'symbol', busStack(kind('bus-stack', onBus('label'))));
    // Lettering keeps off the lines: unseen marks along rail and the busiest streets hold their
    // ground. MapLibre places the last layer first: rail's marks, then the route numbers (which
    // sit on their own streets but never on rail), then the streets' marks, then everything above.
    layer('keep-off', 'symbol', sheet.whole ? { filter: kind('rail-room'), metadata: { ...band.metadata, 'rtd:collision-only': true },
      layout: { 'symbol-placement': 'point', 'text-field': 'O', 'text-font': FONT.medium,
        // The O's half-width covers the corridor's offset, plus air for the halo.
        'text-size': ['+', RAIL_KEEPOUT.size, ['*', RAIL_KEEPOUT.offsetScale, ['get', 'room']]],
        'text-padding': RAIL_KEEPOUT.padding, 'text-allow-overlap': true, 'text-rotation-alignment': 'viewport' },
      paint: { 'text-opacity': 0 } } : { filter: kind('rail'), ...unseen });
    // What a hall is, down its length; placed first, so a street's name gives way to it.
    // One halo, in the ground's ink: it keeps the walk's dots (the station's row of dots,
    // above) off its letters and its ink clears 4.5:1 on the hall fill (#948).
    layer('hall-name', 'symbol', { filter: kind('hall-name'),
      layout: { 'symbol-placement': 'line-center', 'text-field': ['upcase', ['get', 'text']], 'text-font': FONT.medium, 'text-size': 9.5, 'text-letter-spacing': 0.18, 'text-padding': 6 },
      paint: { 'text-color': c.hallName, 'text-halo-color': c.ground, 'text-halo-width': 1.2 } });
    // A stop's ring holds its ground too: a route number never sits on a stop. One unseen
    // mark the size of the ring and a little air, placed before the numbers.
    if (n >= 4) layers.push({ id: `keep-off-stop-${n}`, type: 'symbol', source: `sheet-${n}`, filter: ['==', ['get', 'kind'], 'stop'], ...band,
      layout: { 'text-field': 'O', 'text-font': FONT.medium, 'text-size': STOP_ROOM, 'text-allow-overlap': true, 'text-padding': 1.5, 'text-rotation-alignment': 'viewport' },
      paint: { 'text-opacity': 0 } });
    // RTD's stop groups: the table itself is a key on the screen (main.js, placeKey), not on the map.
    // The squares exist only from sheet 3 (scripts/lib/sheets.mjs, groupStreetFrom, where the
    // stops' own letters take over at stopFrom): no layer before it, so its band is the markers'
    // threshold the key follows (#521).
    if (n >= 3) {
      // A lettered stop's letter on its street, in the table's square: placed first of all, so
      // nothing is set over it (the build kept route numbers and names off it).
      layer('group-stop', 'symbol', { filter: kind('group-stop'),
        layout: { 'icon-image': ['concat', `stopgroup-street-${theme}-i`, groupInk], 'icon-allow-overlap': true, 'text-allow-overlap': true,
          'text-field': ['get', 'letter'], 'text-font': GROUP_FONT.title, 'text-size': GROUP.letter },
        // A picked route keeps its own stops' letters whole; the others fade as far as the lines,
        // so the route reads unbroken where it passes a stop it doesn't use.
        paint: { 'text-color': c.ground, 'icon-opacity': unless(onBus(), 1, 1 - FADE.line), 'text-opacity': unless(onBus(), 1, 1 - FADE.line) } });
    }
    // Station names and line letters last of all (#550): placed and painted above every
    // line layer of the drawing, so no bus street or rail line paints over their glyphs
    // (nightly label-covered: B/R/W badges, Union Stn, Denver Airport, RidgeGate,
    // Eastlake). Only text moves (Principle 4); lines and vehicles never do.
    // Station names: the build has chosen each one's side of its mark (scripts/lib/sheets.mjs, names).
    // A name the picked route runs under keeps a tight halo, so the line reads unbroken up to its
    // letters, and its line letters step aside while that route is picked. Panning keeps
    // the built name in place, even when the screen edge cuts it.
    layer('name', 'symbol', { filter: kind('station', ['==', ['get', 'shape'], 'name'], ['all', namePlace, fixedName]),
      layout: { 'text-field': ['get', 'text'], 'text-font': ['case', ['get', 'minor'], ['literal', FONT.medium], ['literal', FONT.semibold]], 'text-size': ['case', ['get', 'minor'], 10, sample(NAME_SIZE, sizing)], 'text-max-width': 40, 'text-line-height': 1.12,
        'text-anchor': ['get', 'anchor'], 'text-offset': ['get', 'offset'], 'text-justify': ['get', 'justify'], 'text-allow-overlap': true, 'text-padding': 3 },
      paint: { 'text-color': textInk(c.name, ['any', atStation, ['!=', BUS, '']]), 'text-halo-color': c.ground, 'text-halo-width': ['case', nameCovers, 1.2, 2] } });
    // Line letters, placed by the build where each line runs alone: a disc in the line's colour.
    const disc = sample(LETTER_DISC, sizing);
    // Beside a station's name the letters are smaller (scripts/lib/sheets.mjs, SIZES.nameLetter).
    const small = sample(LETTER_CHIP, sizing);
    const chipRadius = sample(LETTER_CHIP, n);
    // Its letter is LETTER_TEXT times the disc's radius, a little below the middle (LETTER_LIFT ems).
    const held = ['==', ['coalesce', ['get', 'held'], false], true];
    const loose = ['!', held];
    const letterFilter = kind('letter', ['all', loose, namePlace, fixedName, ['!', nameCovers], ['!', otherLineLetter], ['!', railNotRunning]]);
    const letterPaint = { 'text-color': unless(onRail, letterInk, byColor('ink', ['get', 'ink'], FADE.line)) };
    const discRadius = sample(LETTER_DISC, n);
    // Commuter rail discs are rounded squares (#507 from #316); light rail keeps the circle.
    // On the sheet drawings the square is an icon layer (its shape is not a circle); the
    // circle layer below serves light rail only, unchanged.
    const isSquare = ['to-boolean', ['get', 'square']];
    if (!continuous) layer('letter-square', 'symbol', { filter: ['all', letterFilter, isSquare],
      layout: { 'icon-image': `letter-square-${discRadius}`, 'icon-size': disc / discRadius, 'icon-allow-overlap': true, 'icon-ignore-placement': true },
      paint: { 'icon-color': railLine, 'icon-halo-color': badgeCasing, 'icon-halo-width': badgeRimWidth } });
    if (!continuous) layer('letter-disc', 'circle', { filter: ['all', letterFilter, ['!', isSquare]],
      paint: { 'circle-radius': ['case', ['to-boolean', ['get', 'small']], small, disc], 'circle-color': railLine, 'circle-stroke-color': badgeCasing, 'circle-stroke-width': badgeRimWidth } });
    layer('letter', 'symbol', { filter: letterFilter,
      layout: { 'text-field': ['get', 'route'], 'text-font': FONT.bold, 'text-size': ['case', ['to-boolean', ['get', 'small']], small * LETTER_TEXT, disc * LETTER_TEXT],
        'text-allow-overlap': true, 'text-offset': continuous ? ['get', 'em'] : [0, LETTER_LIFT],
        ...(continuous ? { 'icon-image': ['case', ['to-boolean', ['get', 'square']], `letter-square-${discRadius}`, `letter-disc-${discRadius}`], 'icon-offset': ['get', 'px'], 'icon-size': disc / discRadius, 'icon-allow-overlap': true } : {}) },
      paint: { ...letterPaint, ...(continuous ? { 'icon-color': railLine, 'icon-halo-color': badgeCasing, 'icon-halo-width': badgeRimWidth } : {}) } });
    // On the whole district a name's letters are held to the name in pixels (`px`, `em`: the
    // build), so they stay under it at whatever zoom the sheet rests at on this screen (#152,
    // main.js). The disc is an image the page draws (main.js, letter-disc-R), inked like the
    // circle above, its edge the line's casing (or the ground where the line has none).
    if (sheet.whole || continuous) layer('letter-chip', 'symbol', { filter: kind('letter', ['all', held, namePlace, fixedName, ['!', nameCovers], ['!', railNotRunning]]),
      layout: { 'icon-image': ['case', ['to-boolean', ['get', 'square']], `letter-square-${chipRadius}`, `letter-disc-${chipRadius}`], 'icon-size': small / chipRadius, 'icon-offset': ['get', 'px'], 'icon-allow-overlap': true, 'icon-ignore-placement': true,
        'text-field': ['get', 'route'], 'text-font': FONT.bold, 'text-size': small * LETTER_TEXT, 'text-offset': ['get', 'em'], 'text-allow-overlap': true, 'text-ignore-placement': true },
      // A held chip belongs to the station name, as the name layer above reads: full while a bus
      // is picked (Go) or its own line is, faded only under another picked rail line (#495).
      paint: { 'icon-color': unless(['any', onRail, ['!=', BUS, '']], lineInk, byColor('line', ['get', 'color'], FADE.line)), 'icon-halo-color': badgeCasing, 'icon-halo-width': badgeRimWidth, 'text-color': unless(['any', onRail, ['!=', BUS, '']], letterInk, byColor('ink', ['get', 'ink'], FADE.line)) } });
    // A far end named where its line goes off a phone's screen carries an arrow at the end itself
    // (`pointer`: the build), held to the name in pixels and turned toward it; the font has no
    // arrows, so the page draws it (main.js, pointer-arrow), inked as the name is.
    if (sheet.whole) layer('pointer', 'symbol', { filter: kind('pointer', ['all', namePlace, fixedName]),
      layout: { 'icon-image': 'pointer-arrow', 'icon-offset': ['get', 'px'], 'icon-rotate': ['get', 'turn'], 'icon-rotation-alignment': 'viewport', 'icon-allow-overlap': true, 'icon-ignore-placement': true },
      paint: { 'icon-color': textInk(c.name, ['any', atStation, ['!=', BUS, '']]), 'icon-halo-color': c.ground, 'icon-halo-width': 1.5 } });
    // Homeless lists the build tagged (#321): set only where the glyph carries every
    // route it names, clear of neighbouring lists and station-name ink. Placed here,
    // after the names, with overlap allowed, so padding alone against a name or a
    // rail mark does not drop a list the build verified. All other lists keep off.
    if (n >= BUS_NUMBER_FROM) {
      const homelessNumber = busNumber(kind('bus-label', notPicked, ['has', 'homeless']));
      layer('bus-number-homeless', 'symbol', { ...homelessNumber, layout: { ...homelessNumber.layout, 'text-allow-overlap': true } });
      const homelessStack = busStack(kind('bus-stack', notPicked, ['has', 'homeless']));
      layer('bus-stack-homeless', 'symbol', { ...homelessStack, layout: { ...homelessStack.layout, 'text-allow-overlap': true } });
    }
    return layers;
  };
  for (const [i, drawing] of drawings.entries()) {
    if (only !== null && !only.includes(drawing.id)) continue;
    const base = layersFor(drawing, i, drawing.id);
    if (!continuous) {
      layers.push(...base);
      continue;
    }
    const next = drawings[i + 1];
    const end = next ? layersFor(drawing, i, next.id) : [];
    layers.push(...base.map((layer, j) => fadeLetterLayer(smoothLayer(layer, end[j], drawing, next), drawing, drawings[i - 1], next)));
  }
  // One GL program per kind of layer. MapLibre builds a program for each mix of paint values that
  // are the same for the whole layer and that vary by feature, and building one holds up the
  // first drawing (17 at the opening, about a third of the main thread's work before it on a
  // phone without a fast GPU). So every line, circle and symbol layer gives these values per
  // feature, with the value it had: the same drawing from 10 programs.
  const SAME = {
    line: { 'line-color': '#000000', 'line-width': 1 },
    circle: { 'circle-radius': 5, 'circle-color': '#000000', 'circle-stroke-color': '#000000' },
    symbol: { 'text-color': '#000000', 'text-halo-width': 0, 'text-opacity': 1, 'icon-opacity': 1 },
  };
  const perFeature = (v) => ['case', ['==', ['geometry-type'], 'Nothing'], v, v];
  for (const l of layers) {
    for (const [prop, initial] of Object.entries(SAME[l.type] ?? {})) {
      if (l.type === 'symbol' && !l.layout?.[prop.startsWith('text') ? 'text-field' : 'icon-image']) continue;
      // Constant zero skips painting these dense invisible points; placement still
      // reserves their boxes. Other symbol layers retain the shared-program rule.
      if (prop === 'text-opacity' && l.metadata?.['rtd:collision-only']) continue;
      const v = l.paint?.[prop] ?? initial;
      // A value that follows the zoom can't sit inside a per-feature choice; one that already varies stays.
      if (typeof v === 'object' && !Array.isArray(v)) continue;
      if (/"(zoom|get|has|properties|geometry-type|feature-state)"/.test(JSON.stringify(v))) continue;
      l.paint = { ...l.paint, [prop]: perFeature(v) };
    }
  }
  return {
    version: 8,
    state: STATE,
    glyphs: new URL('../../vendor/glyphs/{fontstack}/{range}.pbf', import.meta.url).href.replace(/%7B/g, '{').replace(/%7D/g, '}'),
    sources: {
      ground: { type: 'vector', tiles: [tilesUrl('ground')], maxzoom: 14 },
      // `promoteId` gives each sheet feature its feature id (#1076, #1137): a station's `nid` for
      // its name, letters, chips and arrow (held together), and an id of its own for every other
      // feature (the route numbers and loose letters the keepout holds by the same state).
      ...Object.fromEntries(drawings.flatMap((s, i) => ['sheet', 'routes'].map((set) => [`${set}-${s.id}`, { type: 'vector', tiles: [tilesUrl(`${set}-${s.id}`)], ...(set === 'sheet' ? { promoteId: 'fid' } : {}), ...(continuous ? drawingTileZooms(s) : tileZooms(i)) }]))),
    },
    // Every sheet's layers read their tiles' one layer; a list is looked up by its text (listKey).
    // The route lines' layers show, and so load their tiles, only for a pick (routeLines).
    layers: layers.map((l) => {
      if (!/^(sheet|routes)-/.test(l.source ?? '')) return l;
      const tiled = { ...heldByChrome(l), 'source-layer': TILE_LAYER };
      const listed = withLists(tiled, drawingLists?.[l.source.slice(l.source.indexOf('-') + 1)] ?? lists);
      return l.source.startsWith('routes-') ? { ...listed, layout: { ...listed.layout, visibility: routeLines ? 'visible' : 'none' } } : listed;
    }),
  };
}
/** The one layer each sheet tile holds (vt-pbf's name for a cut GeoJSON's). */
export const TILE_LAYER = '_geojsonTileLayer';
// Which feature-state keys each station-name layer reads to stay off the controls and the
// screen's edge (#1076). One key per part, set once on the station's `nid`, so a change hides
// every layer that reads it in one state update - no filter, no tile reload, no placement pass.
// `offLabel` is the same hold for the allow-overlap labels that have no station `nid` (route
// numbers, a rail letter with no station, #1137): it is read alongside the name's own keys,
// never in their place, so the two passes cannot overwrite each other's decisions.
const CHROME_HELD = { name: ['offName'], letter: ['offLetter', 'offLabel'], 'letter-chip': ['offChip', 'offLabel'], 'letter-square': ['offChip', 'offLabel'], pointer: ['offPointer'],
  'bus-number': ['offLabel'], 'bus-stack': ['offLabel'], 'bus-number-homeless': ['offLabel'], 'bus-stack-homeless': ['offLabel'], 'picked-number': ['offLabel'], 'picked-stack': ['offLabel'], 'express-shield': ['offLabel'] };
const CHROME_PAINT = ['text-color', 'text-halo-color', 'icon-color', 'icon-halo-color'];
/** Hide a name layer's ink and halo while its feature-state says it is held off. Colour, not
 * opacity, so the drawing handoff's crossfade (which owns text- and icon-opacity) is untouched. */
function heldByChrome(layer) {
  const base = layer.id.slice(0, layer.id.lastIndexOf('-'));
  const keys = layer.source?.startsWith('sheet-') ? CHROME_HELD[base] : undefined;
  if (!keys?.length || !layer.paint) return layer;
  const held = keys.length === 1 ? ['boolean', ['feature-state', keys[0]], false] : ['any', ...keys.map((key) => ['boolean', ['feature-state', key], false])];
  const paint = { ...layer.paint };
  for (const prop of CHROME_PAINT) {
    if (paint[prop] === undefined) continue;
    paint[prop] = ['case', held, 'rgba(0,0,0,0)', paint[prop]];
    paint[`${prop}-transition`] = { duration: 0 };
  }
  return { ...layer, paint };
}
// ['get', 'offset'] for a list the tiles hold as its text: the list, from the build's table.
function withLists(x, lists) {
  if (Array.isArray(x)) {
    if (x[0] === 'get' && x.length === 2 && lists[x[1]]) return ['match', ['get', x[1]], ...lists[x[1]].flatMap((v) => [listKey(v), ['literal', v]]), ['literal', [0, 0]]];
    return x.map((y) => withLists(y, lists));
  }
  return x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, withLists(v, lists)])) : x;
}
