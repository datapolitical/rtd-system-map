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
const LANDMARK_INK = { dark: '#cdb88c', light: '#7a5a1c' };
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
 * Adds the landmarks to a style, one copy per drawing band, before that band's first symbol layer.
 * MapLibre places symbols last layer first, so within the drawing on screen a landmark is placed
 * after every name and mark and gives way; and because the copy sits after that drawing's road and
 * line layers, the paint order cannot strike its glyphs through (#581: a single copy before the
 * first symbol of the first drawing was painted over by every later drawing's ground lines).
 * Only one band is on screen at a time (bands are disjoint zoom ranges), so the copies never show
 * twice. The keep-off marks stay where their drawing put them, inside their band.
 */
export function withLandmarks(style, c, theme, deepestZoom) {
  style.sources.landmarks = landmarkSource();
  const base = landmarkLayers(c, theme, deepestZoom);
  const out = [];
  let group = -1;
  let lastBand = null;
  for (const layer of style.layers) {
    const band = layer.minzoom != null || layer.maxzoom != null ? `${layer.minzoom ?? 0}|${layer.maxzoom ?? 24}` : null;
    if (band !== lastBand) { group += 1; lastBand = band; }
    if (band && layer.type === 'symbol' && !out.some((l) => l.__landmarkGroup === group)) {
      const [min, max] = band.split('|').map(Number);
      for (const copy of base) {
        const lo = Math.max(copy.minzoom, min);
        if (lo >= max) continue;
        out.push({ ...copy, id: `${copy.id}-${group}`, minzoom: lo, maxzoom: max > 0 ? max : undefined, __landmarkGroup: group });
      }
    }
    out.push(layer);
  }
  style.layers = out.map(({ __landmarkGroup, ...l }) => l);
  return style;
}
