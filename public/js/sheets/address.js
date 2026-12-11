// The page's address is its share link (DESIGN.md, "Five sheets", "The address is the link"):
// `#zoom/lat/lon`, MapLibre's own form, which the page has always read, and a picked route after
// it: `#14/39.74230/-104.99210/bus/15L`. Pure, so the tests can read it (test/sheets-address.test.mjs).

const MODES = ['bus', 'rail'];
/** The map's modes (#400): the share link carries the mode, `?mode=live` after the view; Network is the plain address. */
export const MAP_MODES = ['network', 'live', 'go'];
// A route's name as RTD's data gives it: "15L", "FF1", "A". Anything else in an address is ignored.
const ROUTE = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,15}$/;

/**
 * What an address asks for: `{ zoom, center: [lon, lat] | null, pick: { mode, route } | null }`,
 * or `null` when it names no view. Each part stands alone: a bad centre still keeps the zoom,
 * a bad pick still keeps the view.
 */
export function readView(hash) {
  const [path, query = ''] = String(hash ?? '').replace(/^#/, '').split('?');
  const parts = path.split('/');
  const asked = new URLSearchParams(query).get('mode');
  const mode = MAP_MODES.includes(asked) ? asked : 'network';
  const num = (s) => (/^-?\d+(\.\d+)?$/.test(s ?? '') ? Number(s) : NaN);
  const zoom = num(parts[0]);
  if (!Number.isFinite(zoom) || zoom < 0 || zoom > 24) return null;
  const [lat, lon] = [num(parts[1]), num(parts[2])];
  const center = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180 ? [lon, lat] : null;
  let route = null;
  try { route = parts[4] === undefined ? null : decodeURIComponent(parts[4]); } catch { /* a broken escape: no pick */ }
  const pick = center && MODES.includes(parts[3]) && ROUTE.test(route ?? '') ? { mode: parts[3], route } : null;
  return { zoom, center, pick, mode };
}

/** The address for a view: its zoom, its centre to about half a pixel, and the picked route. */
export function writeView({ zoom, center: [lon, lat], pick, mode = 'network' }) {
  // MapLibre's own rule for how many decimals hold a centre to half a pixel at a zoom.
  const places = Math.max(0, Math.ceil((zoom * Math.LN2 + Math.log(512 / 360 / 0.5)) / Math.LN10));
  const z = Math.round(zoom * 100) / 100;
  const at = `#${z}/${lat.toFixed(places)}/${lon.toFixed(places)}`;
  const view = pick && MODES.includes(pick.mode) && ROUTE.test(pick.route) ? `${at}/${pick.mode}/${encodeURIComponent(pick.route)}` : at;
  return mode === 'live' || mode === 'go' ? `${view}?mode=${mode}` : view;
}

/** An address with its mode changed, the view in it left as it is (a mode change never rewrites the centre). */
export function withMode(hash, mode) {
  const [path] = String(hash ?? '').split('?');
  return mode === 'live' || mode === 'go' ? `${path || '#'}?mode=${mode}` : path;
}

/**
 * The drawn routes an old name now stands for: those whose `code` in RTD's directory
 * (directory.json, routes) it is. A family drawn as separate lines (#306) gives each of them, a
 * route shown by its rider name ("BOND") gives that one, and any other name gives none.
 */
export function renamedRoutes(directory, drawn, { mode, route }) {
  return (directory ?? []).filter((r) => r.mode === mode && r.code === route && drawsRoute(drawn, r)).map((r) => r.route);
}

/** Whether the sheets draw a route: `drawn` is the build's list of them (sheets.json, routes). */
export function drawsRoute(drawn, { mode, route }) {
  return (mode === 'rail' ? drawn?.rail : drawn?.bus)?.includes(route) ?? false;
}
