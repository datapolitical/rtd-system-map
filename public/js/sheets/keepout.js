// Names keep out from under the map's controls (#366). The search bar, zoom pill, locate and
// theme buttons and the Live button are HTML over the map, so a name drawn beneath one is cut off
// or covered. Each control's rectangle is covered with invisible marks laid on the map at the
// spots the control occupies on screen; MapLibre places symbols last layer first, so these marks
// (the top layer) are placed before every name, and a name that would run under a control is
// not placed there. Nothing here names a place: the rectangles come from the page's own controls.

export const KEEPOUT_SOURCE = 'keep-off-controls';
export const KEEPOUT_LAYER = 'keep-off-controls';
/** The cell: an unseen "O" this size, plus its padding, is wider and taller than STEP, so cells overlap and no gap is left. */
export const STEP = 12;
const TEXT = 16, PAD = 2;
/** Air around a control, in px, so a name stops short of its edge rather than touching it. */
export const MARGIN = 4;

/** The unseen marks' layer. `font` is the style's own medium face. */
export function keepoutLayer(font) {
  return { id: KEEPOUT_LAYER, type: 'symbol', source: KEEPOUT_SOURCE,
    layout: { 'text-field': 'O', 'text-font': font, 'text-size': TEXT, 'text-allow-overlap': true, 'text-ignore-placement': false,
      'text-padding': PAD, 'text-rotation-alignment': 'viewport', 'text-pitch-alignment': 'viewport' },
    paint: { 'text-opacity': 0 } };
}

/** Screen points (px, within the map) that cover `rect` and `margin` around it, one every STEP px. */
export function cellsFor(rect, margin = MARGIN) {
  const left = rect.left - margin, top = rect.top - margin, right = rect.right + margin, bottom = rect.bottom + margin;
  const w = right - left, h = bottom - top;
  if (!(w > 0 && h > 0)) return [];
  const nx = Math.ceil(w / STEP) + 1, ny = Math.ceil(h / STEP) + 1;
  const out = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) out.push([left + (nx === 1 ? w / 2 : (i * w) / (nx - 1)), top + (ny === 1 ? h / 2 : (j * h) / (ny - 1))]);
  return out;
}

/** GeoJSON for the rectangles, positioned by `unproject([x, y]) -> {lng, lat}` (map.unproject). */
export function keepoutData(rects, unproject) {
  const features = [];
  for (const rect of rects) for (const [x, y] of cellsFor(rect)) {
    const { lng, lat } = unproject([x, y]);
    features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] }, properties: {} });
  }
  return { type: 'FeatureCollection', features };
}

// A control that is faded out (the stop-group key, the Live status line) or not displayed is not in the way.
const shows = (el) => {
  if (typeof getComputedStyle !== 'function' || !el.ownerDocument) return true;
  const c = getComputedStyle(el);
  return c.display !== 'none' && c.visibility !== 'hidden' && Number(c.opacity) > 0.05;
};

/** Air around a station name's measured box, for its halo. */
const NAME_PAD = 3;

/**
 * The `nid`s of the given station-name features whose measured box runs under one of `rects`
 * (screen px, as from `controlRects`). The build writes each name's box as `bx` (px from the
 * name's point, covering the name and its letters). `project([lon, lat]) -> {x, y}` places the
 * point on screen. A covered name is dropped by filter (main.js), not half-hidden: the name
 * layer lets its names overlap every other symbol, so the keepout marks above cannot hold
 * them back (#435).
 *
 * `scale` is how far the ground has spread since the drawing was built (2^(zoom -
 * drawing.zoom)): `bx` offsets are in the drawing's own pixels, so between drawings
 * the box on screen is wider than `bx` alone and a name could run under a control at
 * z10.84 while its unscaled box missed it (#445). Offsets scale about the name's point.
 */
export function coveredLabels(features, rects, project, scale = 1) {
  const covered = [];
  for (const f of features) {
    const nid = f.properties?.nid;
    if (nid == null || f.geometry?.type !== 'Point') continue;
    const bx = String(f.properties.bx ?? '').split(',').map(Number);
    if (bx.length !== 4 || bx.some((v) => !Number.isFinite(v))) continue;
    const p = project(f.geometry.coordinates);
    const box = { left: p.x + bx[0] * scale - NAME_PAD, top: p.y + bx[1] * scale - NAME_PAD, right: p.x + bx[2] * scale + NAME_PAD, bottom: p.y + bx[3] * scale + NAME_PAD };
    if (rects.some((r) => box.left < r.right && box.right > r.left && box.top < r.bottom && box.bottom > r.top)) covered.push(nid);
  }
  return covered;
}

/** The visible controls' rectangles, relative to the map's own box. Hidden or zero-size ones are skipped. */
export function controlRects(elements, box) {
  return elements.filter((el) => el && !el.hidden && shows(el)).map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0)
    .map((r) => ({ left: r.left - box.left, top: r.top - box.top, right: r.right - box.left, bottom: r.bottom - box.top }));
}

/**
 * Keeps the source in step with the controls: after the map moves (a few times a second while it
 * does, and once it stops), and when the window changes size. `elements()` lists the controls.
 * Returns a function that redraws now.
 */
export function watchKeepout(map, elements, { every = 120 } = {}) {
  let last = '', timer = 0, at = 0;
  const draw = () => {
    timer = 0; at = Date.now();
    watch();
    const source = map.getSource?.(KEEPOUT_SOURCE);
    if (!source) return;
    const box = map.getContainer().getBoundingClientRect();
    const data = keepoutData(controlRects(elements(), box), (p) => map.unproject(p));
    const key = JSON.stringify(data.features.map((f) => f.geometry.coordinates));
    if (key === last) return;
    last = key;
    source.setData(data);
  };
  const soon = () => { if (!timer) timer = setTimeout(draw, Math.max(0, every - (Date.now() - at))); };
  // A control that shows, hides or resizes while the camera is still (the search bar opening its list,
  // the Live status line, the key card) moves its marks too.
  const watched = new Set();
  const watch = () => {
    for (const el of elements()) if (el && !watched.has(el)) {
      watched.add(el);
      if (typeof ResizeObserver === 'function') new ResizeObserver(soon).observe(el);
      if (typeof MutationObserver === 'function') new MutationObserver(soon).observe(el, { attributes: true, attributeFilter: ['hidden', 'class', 'style'] });
    }
  };
  watch();
  map.on('move', soon);
  map.on('moveend', draw);
  map.on('resize', draw);
  map.on('style.load', () => { last = ''; draw(); });
  map.on('load', draw);
  return draw;
}
