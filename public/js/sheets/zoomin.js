// Street-level treatments for the design round of #387 (zoom 15 and up): street names, a stop's
// direction and the landmarks. Each is chosen by a URL switch (`?street=`, `?dir=`, `?lm=`) so the
// treatments can be photographed side by side on real data; without a switch the map is as it was.
// When a treatment is picked it becomes the one drawing and the switches go.
const query = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
export const PICK = { street: query.get('street'), dir: query.get('dir'), lm: query.get('lm') };

const FONT = { regular: ['Overpass Regular'], medium: ['Overpass Medium'], semibold: ['Overpass SemiBold'], bold: ['Overpass Bold'], italic: ['Overpass Italic'] };
const zoomed = (...pairs) => ['interpolate', ['linear'], ['zoom'], ...pairs.flat()];

// Street names: size, weight, contrast and how often a name repeats along its street. `a` reads
// louder at the same weight; `b` is bold and bigger; `c` repeats the names on every block.
export const STREET_NAMES = {
  a: { size: [[15, 11.5], [17, 13]], font: FONT.medium, spacing: 300, padding: 6, halo: 2, ink: { dark: '#98a3bb', light: '#585c66' } },
  b: { size: [[15, 12], [17, 14]], font: FONT.bold, spacing: 340, padding: 8, halo: 2.2, ink: { dark: '#b4bed3', light: '#3f434d' } },
  c: { size: [[15, 11], [17, 12.5]], font: FONT.semibold, spacing: 150, padding: 2, halo: 2, ink: { dark: '#a4aec4', light: '#4b4f59' } },
};
/** Layout and paint overrides for the ground's street names under `?street=`, or null. */
export function streetNames(theme) {
  const s = STREET_NAMES[PICK.street];
  if (!s) return null;
  const size = zoomed(...s.size);
  return { layout: { 'text-font': s.font, 'text-size': size, 'symbol-spacing': s.spacing, 'text-padding': s.padding },
    paint: { 'text-color': s.ink[theme], 'text-halo-width': s.halo }, bus: { 'text-font': s.font, 'text-size': size } };
}

// The direction a stop serves comes with the stop (`heading`, "Northbound"). Rotation for an arrow
// that points east at 0, and the unit step toward it on screen (y grows downward).
const COMPASS = { Northbound: -90, 'Northeast-bound': -45, Eastbound: 0, 'Southeast-bound': 45, Southbound: 90, 'Southwest-bound': 135, Westbound: 180, 'Northwest-bound': -135 };
const INITIALS = { Northbound: 'N', 'Northeast-bound': 'NE', Eastbound: 'E', 'Southeast-bound': 'SE', Southbound: 'S', 'Southwest-bound': 'SW', Westbound: 'W', 'Northwest-bound': 'NW' };
const byHeading = (table, fallback) => ['match', ['get', 'heading'], ...Object.entries(table).flatMap(([k, v]) => [k, v]), fallback];
const step = (deg, reach) => [Math.round(Math.cos((deg * Math.PI) / 180) * reach * 100) / 100, Math.round(Math.sin((deg * Math.PI) / 180) * reach * 100) / 100];
const stepOf = (reach) => byHeading(Object.fromEntries(Object.entries(COMPASS).map(([k, d]) => [k, ['literal', step(d, reach)]])), ['literal', [0, 0]]);

/**
 * Stop-direction marks over the stop rings and lettered stops. `layer(id, type, spec)` is the
 * drawing's own layer helper and `kind` its filter for a kind of feature.
 * a: a small arrow beside the ring, pointing the way the bus goes.
 * b: the heading's initial beside the ring ("N", "SW").
 * c: a larger arrow, and from zoom 16.5 the initial beyond it.
 */
export function directionLayers(c, theme, layer, kind) {
  if (!['a', 'b', 'c'].includes(PICK.dir)) return;
  const stop = kind('stop', ['has', 'heading']);
  const ink = theme === 'dark' ? '#e6ebf5' : '#2a3140';
  const arrow = (size, reach) => ({ filter: stop, layout: { 'icon-image': 'pointer-arrow', 'icon-size': size, 'icon-rotate': byHeading(COMPASS, 0), 'icon-rotation-alignment': 'map',
    'icon-offset': stepOf(reach / size), 'icon-allow-overlap': true, 'icon-ignore-placement': true },
  paint: { 'icon-color': ink, 'icon-halo-color': c.ground, 'icon-halo-width': 1.4 } });
  const initial = (reach, from) => ({ filter: stop, layout: { 'text-field': byHeading(INITIALS, ''), 'text-font': FONT.bold, 'text-size': 9.5, 'text-offset': stepOf(reach / 9.5),
    'text-allow-overlap': true, 'text-ignore-placement': true },
  paint: { 'text-color': ink, 'text-opacity': ['step', ['zoom'], from ? 0 : 1, from || 99, 1], 'text-halo-color': c.ground, 'text-halo-width': 1.6 } });
  if (PICK.dir === 'a') layer('stop-direction', 'symbol', arrow(0.75, 11.5));
  if (PICK.dir === 'b') layer('stop-direction', 'symbol', initial(11, 0));
  if (PICK.dir === 'c') { layer('stop-direction', 'symbol', arrow(0.9, 13.5)); layer('stop-direction-initial', 'symbol', initial(23, 16.5)); }
}

// Landmarks: RTD's own list (public/data/landmarks.geojson: the build keeps the ones the map does not
// already name, with `tier` 1 to 3 by how many buses serve them). Drawn below the other lettering,
// so any name or line that needs the room takes it.
// a: names only, in a warm italic, best-served first as the map comes in.
// b: a small diamond pin and the name beside it.
// c: the best-served only, in capitals.
const LANDMARK_INK = { dark: '#cdb88c', light: '#7a5a1c' };
export function landmarkSource() {
  return { type: 'geojson', data: new URL('../../data/landmarks.geojson', import.meta.url).href };
}
export function landmarkLayers(c, theme) {
  if (!['a', 'b', 'c'].includes(PICK.lm)) return [];
  const ink = LANDMARK_INK[theme];
  const halo = { 'text-halo-color': c.ground, 'text-halo-width': 1.8 };
  const tiers = PICK.lm === 'c' ? [[1, 15], [2, 16]] : [[1, 15], [2, 16], [3, 17]];
  return tiers.map(([tier, minzoom]) => {
    const common = { id: `landmark-${PICK.lm}-${tier}`, type: 'symbol', source: 'landmarks', minzoom, filter: ['==', ['get', 'tier'], tier] };
    const name = ['get', 'name'];
    if (PICK.lm === 'a') return { ...common, layout: { 'text-field': name, 'text-font': FONT.italic, 'text-size': 11, 'text-max-width': 7, 'text-padding': 3, 'text-anchor': 'center' }, paint: { 'text-color': ink, ...halo } };
    if (PICK.lm === 'b') return { ...common, layout: { 'text-field': name, 'text-font': FONT.medium, 'text-size': 10.5, 'text-max-width': 8, 'text-anchor': 'left', 'text-offset': [0.9, 0], 'text-padding': 3,
      'icon-image': `landmark-pin-${theme}`, 'icon-optional': false, 'icon-padding': 2 }, paint: { 'text-color': ink, ...halo } };
    return { ...common, layout: { 'text-field': ['upcase', name], 'text-font': FONT.semibold, 'text-size': 10, 'text-letter-spacing': 0.08, 'text-max-width': 8, 'text-padding': 4 }, paint: { 'text-color': ink, ...halo } };
  });
}
/** The pin the `b` treatment draws: a diamond, drawn by the page like the other marks. */
export function pinImage(theme, ratio, c) {
  const w = 9;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.round(w * ratio);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.scale(ratio, ratio);
  ctx.beginPath(); ctx.moveTo(w / 2, 0.5); ctx.lineTo(w - 0.5, w / 2); ctx.lineTo(w / 2, w - 0.5); ctx.lineTo(0.5, w / 2); ctx.closePath();
  ctx.fillStyle = LANDMARK_INK[theme]; ctx.fill(); ctx.lineWidth = 1.4; ctx.strokeStyle = c.ground; ctx.stroke();
  return { width: canvas.width, height: canvas.height, data: ctx.getImageData(0, 0, canvas.width, canvas.height).data };
}
