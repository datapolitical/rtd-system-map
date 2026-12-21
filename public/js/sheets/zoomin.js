// Street level, zoom 15 and up (#387): bolder street names, a mark for the way a stop's buses go,
// and RTD's landmarks by name. Chris picked these from photographed options on real data.
const FONT = { semibold: ['Overpass SemiBold'], bold: ['Overpass Bold'], italic: ['Overpass Italic'] };
const zoomed = (...pairs) => ['interpolate', ['linear'], ['zoom'], ...pairs.flat()];

/** The first drawing (by its id) that has the street-level street names: the one serving zoom 15 and up. */
export const STREET_LEVEL = 3.5;

// Street names: bold, a size up and bright, so a rider reads the streets around a stop at a glance.
// Names still sit beside their street and give way to the line labels and station names.
const STREET_NAME = { size: zoomed([15, 12], [17, 14]), font: FONT.bold, spacing: 340, padding: 8, halo: 2.2, ink: { dark: '#b4bed3', light: '#3f434d' } };
/** Layout and paint for the ground's street names, and for a bus street's own name. */
export function streetNames(theme) {
  const s = STREET_NAME;
  return { layout: { 'text-font': s.font, 'text-size': s.size, 'symbol-spacing': s.spacing, 'text-padding': s.padding },
    paint: { 'text-color': s.ink[theme], 'text-halo-width': s.halo }, bus: { 'text-font': s.font, 'text-size': s.size } };
}

// A stop's mark for the way its buses go: `bearing` from the build (scripts/lib/stops.mjs, stopBearing),
// a screen angle in 15 degree steps, east 0 and clockwise. A match per step gives the offset ahead
// of the ring, since an offset can't be computed from a number in a style.
const STEPS = Array.from({ length: 24 }, (_, i) => i * 15);
const ahead = (reach) => ['match', ['get', 'bearing'], ...STEPS.flatMap((deg) => [deg,
  ['literal', [Math.round(Math.cos((deg * Math.PI) / 180) * reach * 100) / 100, Math.round(Math.sin((deg * Math.PI) / 180) * reach * 100) / 100]]]), ['literal', [0, 0]]];
export const DIRECTION_MARK = { image: 'pointer-arrow', size: 0.75, reach: 13 };
/** The direction mark's layer: a small arrow ahead of the ring (the page draws it, main.js, pointer-arrow). */
export function directionLayer(c, theme, layer, kind) {
  const m = DIRECTION_MARK;
  layer('stop-direction', 'symbol', { filter: kind('stop', ['has', 'bearing']),
    layout: { 'icon-image': m.image, 'icon-size': m.size, 'icon-rotate': ['get', 'bearing'], 'icon-rotation-alignment': 'map',
      'icon-offset': ahead(m.reach / m.size), 'icon-allow-overlap': true, 'icon-ignore-placement': true },
    paint: { 'icon-color': theme === 'dark' ? '#e6ebf5' : '#2a3140', 'icon-halo-color': c.ground, 'icon-halo-width': 1.4 } });
}

// Landmarks, RTD's own list (public/data/landmarks.geojson, scripts/lib/landmarks.mjs: the ones the map
// does not already name, each with a `tier` by how many buses serve it): names only, in a warm italic,
// the best served from zoom 15, the next from 16, the rest from the deepest drawing
// (`deepestZoom`, the sheet's own zoom: the map's maxZoom is that plus the 0.6 the page allows past the last sheet,
// so a tier gated above it would never show at all, #160). Their layers come before every
// other symbol layer, and the map places symbols last layer first, so a landmark's name is placed
// after every station, stop, street and line name and is the one that gives way.
export const LANDMARK_INK = { dark: '#cdb88c', light: '#6f5218' };
export function landmarkSource() {
  return { type: 'geojson', data: new URL('../../data/landmarks.geojson', import.meta.url).href };
}
export function landmarkLayers(c, theme, deepestZoom) {
  return [[1, 15], [2, 16], [3, deepestZoom]].map(([tier, minzoom]) => ({
    id: `landmark-${tier}`, type: 'symbol', source: 'landmarks', minzoom, filter: ['==', ['get', 'tier'], tier],
    layout: { 'text-field': ['get', 'name'], 'text-font': FONT.italic, 'text-size': 11.5, 'text-max-width': 7, 'text-padding': 2,
      // Tries the point itself, then each side of it, up to 2.4 ems off (DESIGN.md allows a name 3.4 ems), before giving the name up.
      'text-variable-anchor': ['center', 'top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right'], 'text-radial-offset': 2.4 },
    paint: { 'text-color': LANDMARK_INK[theme], 'text-halo-color': c.ground, 'text-halo-width': 1.8 },
  }));
}

/** The id (before the drawing's number) of the unseen marks along every bus line that landmark names keep off. */
export const LANDMARK_KEEP_OFF = 'keep-off-landmark';
/**
 * Adds the landmarks to a style, one copy per drawing band, after that band's last line layer
 * and before its first placed symbol. MapLibre places symbols last layer first, so within the
 * drawing on screen a landmark is placed after every name and mark and gives way; and because the
 * copy sits after that drawing's road and line layers, the paint order cannot strike its glyphs
 * through (#581: a single copy before the first symbol of the first drawing was painted over by
 * every later drawing's ground lines; and the deepest drawing's first symbol precedes its
 * bus-over/rail/pick lines, so "before the first symbol" still left those lines over the glyphs).
 * The keep-off marks stay where their drawing put them, inside their band, after the copy.
 * Only one band is on screen at a time (bands are disjoint zoom ranges), so the copies never show
 * twice. A copy's id carries its band's own minzoom, so an opening-only style (one drawing
 * installed first, the rest staged in later) names the same layer the full style does.
 */
export function withLandmarks(style, c, theme, deepestZoom) {
  style.sources.landmarks = landmarkSource();
  const base = landmarkLayers(c, theme, deepestZoom);
  const isLandmark = (l) => /^landmark-\d+(-\d+(\.\d+)?)?$/.test(l.id) && l.id !== 'landmark-airport';
  const bandOf = (l) => (l.minzoom != null || l.maxzoom != null ? `${l.minzoom ?? 0}|${l.maxzoom ?? 24}` : null);
  // Insert after the band's last line but before its first placed symbol: overlapped,
  // placement-ignored symbols (stop letters, direction arrows) before the lines keep the
  // drawing's own order, the lines moving after them is the drawing's own stacking, and a
  // landmark placed among them would paint under those lines, so lines come first.
  const insertAt = (band, min) => {
    let at = -1;
    style.layers.forEach((l, i) => { if (bandOf(l) === band && l.type === 'line') at = i + 1; });
    const placed = (l) => l.type === 'symbol' && !isLandmark(l)
      && l.layout?.['text-ignore-placement'] !== true && l.layout?.['icon-ignore-placement'] !== true;
    const firstPlaced = style.layers.findIndex((l) => bandOf(l) === band && placed(l));
    const firstLine = style.layers.findIndex((l) => bandOf(l) === band && l.type === 'line');
    if (at < 0) at = style.layers.findIndex((l) => bandOf(l) === band);
    if (firstPlaced >= 0 && (firstLine < 0 || firstPlaced < firstLine)) at = firstPlaced;
    return at < 0 ? style.layers.length : at;
  };
  const bands = [...new Set(style.layers.map(bandOf).filter(Boolean))];
  for (const band of bands) {
    // A band with no line layers is a fade-extended letter sub-band (#331): the
    // drawing band it overlaps already carries a copy, and a copy here would sit
    // before that band's lines in layer order.
    if (!style.layers.some((l) => bandOf(l) === band && l.type === 'line')) continue;
    const [min, max] = band.split('|').map(Number);
    const copies = base.flatMap((copy) => {
      const lo = Math.max(copy.minzoom, min);
      return lo < max ? [{ ...copy, id: `${copy.id}-${min}`, minzoom: lo, maxzoom: max > 0 ? max : undefined }] : [];
    });
    if (!copies.length) continue;
    style.layers.splice(insertAt(band, min), 0, ...copies);
  }
  return style;
}
