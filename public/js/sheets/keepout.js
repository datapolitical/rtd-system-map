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

/**
 * A control's rectangle grown out to the mark grid. A status line whose words change by a
 * few px (a count going from 9 to 10) then makes the very same marks, so the source is not
 * rewritten and MapLibre does not re-place every symbol for nothing (#1086). Grown, never
 * shrunk: a name still keeps out of the whole control.
 */
export function snapRect(rect, step = STEP) {
  return { left: Math.floor(rect.left / step) * step, top: Math.floor(rect.top / step) * step,
    right: Math.ceil(rect.right / step) * step, bottom: Math.ceil(rect.bottom / step) * step };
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

/** Air around a station name's measured box, for its halo: the halo's own width in style.js
 * (2 px, 1.2 tight), so a name whose glyphs clear a control is kept even if its halo brushes it. */
const NAME_PAD = 2;

/**
 * How far a name's measured box has grown since its drawing was built, at `zoom`: the size the
 * page sets its lettering at this zoom over the size its drawing set it at. The style
 * interpolates text-size linearly across a band (style.js, smoothLayer), from `sizeAt` at
 * `drawingZoom` to `sizeNext` at `nextZoom`; before the band and with no next drawing the
 * size is the drawing's own. The box never grows by the ground's spread (2^(zoom -
 * drawingZoom)): `bx` offsets are typographic px at the drawing's font size, and the glyphs
 * on screen are that size grown only this far (screen-checks 2026-12-14).
 */
export function letteringScale(zoom, drawingZoom, nextZoom, sizeAt, sizeNext) {
  if (!nextZoom || nextZoom <= drawingZoom || !sizeAt) return 1;
  const t = Math.min(1, Math.max(0, (zoom - drawingZoom) / (nextZoom - drawingZoom)));
  return (sizeAt + (sizeNext - sizeAt) * t) / sizeAt;
}

/**
 * The `nid`s of the given station-name features whose measured box runs under one of `rects`
 * (screen px, as from `controlRects`). The build writes each name's box as `bx` (px from the
 * name's point, covering the name and its letters). `project([lon, lat]) -> {x, y}` places the
 * point on screen. A covered name is dropped by filter (main.js), not half-hidden: the name
 * layer lets its names overlap every other symbol, so the keepout marks above cannot hold
 * them back (#435).
 *
 * `scale` is how far the lettering has grown since the drawing was built (letteringScale):
 * `bx` offsets are in the drawing's own pixels at its font size, so on screen the box is
 * `bx` grown by that much about the name's point, and no more (#445, corrected
 * screen-checks 2026-12-14).
 */
export function coveredLabels(features, rects, project, scale = 1, of = 'bx') {
  const covered = [];
  for (const f of features) {
    const hit = labelBox(f, project, scale, of);
    if (hit && rects.some((r) => hit.box.left < r.right && hit.box.right > r.left && hit.box.top < r.bottom && hit.box.bottom > r.top)) covered.push(hit.nid);
  }
  return covered;
}

/**
 * What each station's name, letters, chips and arrow keep out of, keyed by `nid` (#1076).
 * The same boxes `main.js` judged before, gathered once: a name's words (`tx`) for the name
 * itself (#947), its whole box (`bx`) for its letters, and the controls (`rects`) or the
 * screen's edges for each. Returns a Map `nid -> { name, letter, chip, pointer }`, each a
 * boolean: true means that part is held off and must be hidden. The page turns these into
 * feature-state, so one state change hides every layer that reads it, instead of a filter
 * (and a tile reload) per layer. A feature with no `nid` or no measured box is left alone.
 */
export function nameChromeHeld(features, rects, { width, height } = {}, project, scale = 1) {
  const covered = new Set(coveredLabels(features, rects, project, scale));
  const coveredText = new Set(coveredLabels(features, rects, project, scale, 'tx'));
  const off = new Set(edgeLabels(features, { width, height }, project, scale));
  const offText = new Set(edgeLabels(features, { width, height }, project, scale, 'tx'));
  const held = new Map();
  for (const f of features) {
    const nid = f.properties?.nid;
    if (nid == null || f.geometry?.type !== 'Point') continue;
    // Keys match the feature-state names the name layers read (style.js, CHROME_HELD).
    held.set(nid, {
      offName: coveredText.has(nid) || offText.has(nid),
      offLetter: covered.has(nid) || off.has(nid),
      offChip: covered.has(nid),
      offPointer: covered.has(nid) || off.has(nid),
    });
  }
  return held;
}

/** A feature's measured box on screen (its `bx` from its point, with halo air), or null.
 * `of` names another measured box the feature carries: a station name's `tx` is its words
 * alone, without the row of letters under them (#947). */
function labelBox(f, project, scale = 1, of = 'bx') {
  const nid = f.properties?.nid;
  if (nid == null || f.geometry?.type !== 'Point') return null;
  const bx = String(f.properties[of] ?? f.properties.bx ?? '').split(',').map(Number);
  if (bx.length !== 4 || bx.some((v) => !Number.isFinite(v))) return null;
  const p = project(f.geometry.coordinates);
  return { nid, box: { left: p.x + bx[0] * scale - NAME_PAD, top: p.y + bx[1] * scale - NAME_PAD, right: p.x + bx[2] * scale + NAME_PAD, bottom: p.y + bx[3] * scale + NAME_PAD } };
}

/**
 * The `nid`s of the given features whose measured box is not whole on the screen: it
 * runs past an edge of the `{width, height}` screen (px, as `project` gives). For a
 * pointing name (#579): it names no station at its pin, only the direction its line
 * leaves the whole-district frame, so where the next zooms run its fixed place off
 * a phone it is dropped whole — name, arrow and letters — not half a word at the
 * edge, as a town's name is kept whole on that drawing (main.js, townsOnScreen).
 * Station names are judged the same way (PR709 evidence, residuals 19 and 40): a
 * name cut by the screen reads as cut, so it is kept whole or left off, its letters
 * with it, rather than half a word at the edge. A name with no measured box is never
 * dropped by guesswork.
 * `scale` is the lettering growth since the drawing was built (letteringScale, as
 * in coveredLabels): at a band's top the unscaled box can fit by a few px while
 * the grown glyphs run past the edge (#685).
 *
 * Only a box that reaches the screen is judged (#1076): a name wholly outside it is
 * not seen, so it is neither cut nor in the way, and dropping it only rewrote the
 * layer's filter (and reloaded its tiles) on every pan for a name no rider could see.
 * The returned list is therefore the names that both touch the screen and cross one
 * of its edges, which is small and steady as the camera moves.
 */
export function edgeLabels(features, { width, height } = {}, project, scale = 1, of = 'bx') {
  if (!(width > 0) || !(height > 0)) return [];
  const off = [];
  for (const f of features) {
    const hit = labelBox(f, project, scale, of);
    if (!hit) continue;
    const { left, top, right, bottom } = hit.box;
    // Wholly outside the screen: nothing of it shows, so there is nothing to keep whole.
    if (right <= 0 || bottom <= 0 || left >= width || top >= height) continue;
    if (left < 0 || top < 0 || right > width || bottom > height) off.push(hit.nid);
  }
  return off;
}

/** The visible controls' rectangles, relative to the map's own box. Hidden or zero-size ones are skipped. */
export function controlRects(elements, box) {
  return elements.filter((el) => el && !el.hidden && shows(el)).map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0)
    .map((r) => ({ left: r.left - box.left, top: r.top - box.top, right: r.right - box.left, bottom: r.bottom - box.top }));
}

/**
 * The part of the keepout a layer belongs to (#1137), or null. Station names, their letters,
 * chips and arrows read the four states of their `nid`; route numbers and a rail letter with no
 * station read a held state on the feature id the build gives every feature (`fid`), because
 * they allow overlap and so ignore the unseen keepout marks.
 */
export function heldLabelPart(layerId) {
  if (/^letter(?:-|$)/.test(layerId)) return 'letter';
  if (/^(?:bus-number|bus-stack|picked-number|picked-stack)(?:-|$)/.test(layerId)) return 'label';
  return null;
}

/** What a held part switches off while a control covers it. One key for every allow-overlap
 * label, so this pass never writes the states the station-name pass owns (#1076). */
export const HELD_LABEL_STATE = {
  letter: { offLabel: true },
  label: { offLabel: true },
};

/** The features a control's box query returned, as held-label entries keyed by source, part
 * and feature id. Layers with no held part, and features with no id, are left out. */
export function heldLabelEntries(features) {
  const out = new Map();
  for (const f of features) {
    const part = heldLabelPart(f.layer?.id ?? '');
    if (!part || f.id == null || !f.source) continue;
    out.set(`${f.source}\u0000${part}\u0000${f.id}`, { source: f.source, sourceLayer: f.sourceLayer, id: f.id, part, geometry: f.geometry });
  }
  return out;
}

/** The feature-state writes that take `was` to `now`: a new entry is held, a gone one cleared. */
export function heldLabelChanges(was, now) {
  const set = [], clear = [];
  for (const [k, v] of now) if (!was.has(k)) set.push([{ source: v.source, sourceLayer: v.sourceLayer, id: v.id }, HELD_LABEL_STATE[v.part]]);
  for (const [k, v] of was) if (!now.has(k)) clear.push([{ source: v.source, sourceLayer: v.sourceLayer, id: v.id }, Object.fromEntries(Object.keys(HELD_LABEL_STATE[v.part]).map((key) => [key, false]))]);
  return { set, clear };
}

/**
 * The screen's own edge, as four thin rectangles just inside the map's box (#954). A word that
 * runs past the edge is cut, so it is kept whole on the screen or not placed at all: covering
 * the edge with the same unseen marks as a control makes a label that would cross it give way,
 * exactly as one under the search bar does. Only text is moved or dropped; lines and vehicles
 * never are.
 */
export function frameRects({ width, height } = {}) {
  if (!(width > 0) || !(height > 0)) return [];
  return [
    { left: 0, top: 0, right: width, bottom: 1 },
    { left: 0, top: height - 1, right: width, bottom: height },
    { left: 0, top: 0, right: 1, bottom: height },
    { left: width - 1, top: 0, right: width, bottom: height },
  ];
}

/**
 * Keeps the source in step with the controls: after the map moves (a few times a second while it
 * does, and once it stops), and when the window changes size. `elements()` lists the controls.
 * Returns a function that redraws now.
 */
export function watchKeepout(map, elements, { every = 120, frame = true } = {}) {
  let last = '', timer = 0, at = 0;
  const draw = () => {
    timer = 0; at = Date.now();
    watch();
    const source = map.getSource?.(KEEPOUT_SOURCE);
    if (!source) return;
    const box = map.getContainer().getBoundingClientRect();
    const rects = [...controlRects(elements(), box), ...(frame ? frameRects(box) : [])].map((r) => snapRect(r));
    const data = keepoutData(rects, (p) => map.unproject(p));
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
