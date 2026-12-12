// Which views to capture. Pure: the page's zoom bands come in as data (window.sheetsZooms),
// pins come from pins.json; nothing about RTD's network is written here.

export const VIEWPORTS = {
  phone: { w: 402, h: 874, dpr: 3 },
  // Safari with its bars showing; height to be fitted from a real phone capture.
  'phone-bars': { w: 402, h: 700, dpr: 3 },
};

/** Bands [lo, hi) from { zooms, ids }; the last runs to `maxZoom`. */
export function bands({ zooms, ids }, maxZoom) {
  return zooms.map((lo, i) => ({ id: ids[i], lo, hi: i + 1 < zooms.length ? zooms[i + 1] : maxZoom }));
}

const round = (v) => Math.round(v * 1000) / 1000;

/** Bottom, middle and top (hi - 0.05) zoom of each band. */
export function bandZooms(bs) {
  return bs.map((b) => ({ id: b.id, bottom: round(b.lo), middle: round((b.lo + b.hi) / 2), top: round(b.hi - 0.05) }));
}

/** Which band a zoom falls in (the drawing the page should be showing), or null below the first. */
export function bandAt(bs, zoom) {
  let found = null;
  for (const b of bs) if (zoom >= b.lo - 1e-9) found = b;
  return found;
}

const viewKey = (v) => [v.theme, v.viewport, v.camera.zoom, v.camera.lat, v.camera.lon].join('|');

/** A pin's view as a grid view. */
export function pinView(pin) {
  const { zoom, lat, lon, theme = 'dark', viewport = 'phone' } = pin.view;
  return { id: `pin-${pin.id}`, set: 'pins', why: `${pin.kind}: ${pin.target ?? pin.note ?? ''}`.slice(0, 160), pins: [pin.id], theme, viewport, camera: { zoom, lat, lon } };
}

/** The `pins` set: one view per distinct camera; pins that share a camera share the view. */
export function pinsSet(pins, { theme, viewport } = {}) {
  const byKey = new Map();
  for (const pin of pins) {
    if (!pin.view) continue;
    const v = pinView(pin);
    if (theme) v.theme = theme;
    if (viewport) v.viewport = viewport;
    const key = viewKey(v);
    const have = byKey.get(key);
    if (have) { have.pins.push(pin.id); have.why += `; ${v.why}`; } else byKey.set(key, v);
  }
  return [...byKey.values()];
}

export function viewsFor(set, { pins = [], ...opts } = {}) {
  if (set === 'pins') return pinsSet(pins, opts);
  throw new Error(`set "${set}" is not built yet (only "pins")`);
}
