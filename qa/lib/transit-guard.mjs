// A capture is only evidence if the map's own transit actually drew. Two capture
// jobs on 12-17 saved visual before/after pictures with no transit at all: the
// page had a stale #poster stamp (scripts/lib/page-stamp.mjs), every PMTiles read
// failed, and only the keep-off-controls layer rendered. These helpers count
// rendered features from the map's transit sources and fail loudly on zero.

// Count rendered features from the sheet/route sources, never ground or controls.
// Written as a self-contained function so page.evaluate can run it directly.
export function countTransitFeatures(map = typeof window === 'undefined' ? null : (window.sheetsMap ?? window.__map)) {
  if (!map || typeof map.getStyle !== 'function') return 0;
  const layers = (map.getStyle().layers ?? [])
    .filter((l) => l.type !== 'background' && l.source && /^(sheet-|routes?-|bus|rail|pair)/.test(String(l.source)) && !/^ground/.test(String(l.source)))
    .map((l) => l.id);
  let n = 0;
  for (const id of layers) {
    try { n += map.queryRenderedFeatures({ layers: [id] }).length; } catch { /* layer not drawn yet */ }
  }
  return n;
}

/** Where the page is, for the failure message. */
export function captureWhere(map = typeof window === 'undefined' ? null : (window.sheetsMap ?? window.__map)) {
  if (!map) return 'no map';
  const c = map.getCenter();
  return `z${Number(map.getZoom().toFixed(2))} ${c.lat.toFixed(5)},${c.lng.toFixed(5)}`;
}

/**
 * Assert a map capture rendered transit, before its picture is saved.
 * Throws (loudly) with the view and a hint when nothing transit-like drew.
 */
export async function assertTransitRendered(page, { label = 'capture', min = 1 } = {}) {
  const n = await page.evaluate(countTransitFeatures);
  if (!(n >= min)) {
    const where = await page.evaluate(captureWhere);
    throw new Error(`${label}: no transit drew (${n} rendered transit features at ${where}); `
      + 'the page may have a stale #poster tile stamp or missing public/tiles - refusing to save a misleading capture');
  }
  return n;
}
