// The page's address is its share link (DESIGN.md, "Five sheets", "The address is the link"):
// `#zoom/lat/lon`, MapLibre's own form, which the page has always read, then an open station
// (`#16/39.75360/-105.00067/station/89`) and a picked route (`#14/39.74230/-104.99210/bus/15L`),
// each standing alone: a station with a route picked on its card carries both. Pure, so the
// tests can read it (test/sheets-address.test.mjs).
import { MAP_TIMES } from './times.js';

const MODES = ['bus', 'rail'];
/** The map's modes (#400): the share link carries the mode, `?mode=live` after the view; Network is the plain address. */
export const MAP_MODES = ['network', 'live', 'go'];
/** The times the map can show (#11): the share link carries the chosen one after the view,
 * `?time=sunday` beside any mode; weekday daytime is the plain address, as Network is. */
export const MAP_TIME_LIST = MAP_TIMES;
// A route's name as RTD's data gives it: "15L", "FF1", "A". Anything else in an address is ignored.
const ROUTE = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,15}$/;
// A station's id as RTD's data gives it (a number today). The name is not in the address: it can
// change, and the id is what the card's departures are asked for.
const STATION = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;

/**
 * What an address asks for: `{ zoom, center: [lon, lat] | null, pick: { mode, route } | null,
 * station: string | null }`, or `null` when it names no view. Each part stands alone: a bad
 * centre still keeps the zoom, a bad station or pick still keeps the view.
 */
export function readView(hash) {
  const [path, query = ''] = String(hash ?? '').replace(/^#/, '').split('?');
  const parts = path.split('/');
  const asked = new URLSearchParams(query);
  const modeAsked = asked.get('mode');
  const mode = MAP_MODES.includes(modeAsked) ? modeAsked : 'network';
  const timeAsked = asked.get('time');
  const time = MAP_TIMES.includes(timeAsked) ? timeAsked : 'weekday';
  const num = (s) => (/^-?\d+(\.\d+)?$/.test(s ?? '') ? Number(s) : NaN);
  const zoom = num(parts[0]);
  if (!Number.isFinite(zoom) || zoom < 0 || zoom > 24) return null;
  const [lat, lon] = [num(parts[1]), num(parts[2])];
  const center = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180 ? [lon, lat] : null;
  const part = (i) => {
    try { return parts[i] === undefined ? null : decodeURIComponent(parts[i]); } catch { return null; /* a broken escape */ }
  };
  // The station, then the picked route: an old route-only address has no station part, and
  // both read the same way after it (`station/89/bus/15`).
  let at = 3;
  let station = null;
  if (parts[at] === 'station') {
    const id = part(at + 1);
    station = center && STATION.test(id ?? '') ? id : null;
    at += 2;
  }
  const route = part(at + 1);
  const pick = center && MODES.includes(parts[at]) && ROUTE.test(route ?? '') ? { mode: parts[at], route } : null;
  return { zoom, center, pick, station, mode, time };
}

/** The address for a view: its zoom, its centre to about half a pixel, the open station and the picked route. */
export function writeView({ zoom, center: [lon, lat], pick, station, mode = 'network', time = 'weekday', usual = 'weekday' }) {
  // MapLibre's own rule for how many decimals hold a centre to half a pixel at a zoom.
  const places = Math.max(0, Math.ceil((zoom * Math.LN2 + Math.log(512 / 360 / 0.5)) / Math.LN10));
  const z = Math.round(zoom * 100) / 100;
  const at = `#${z}/${lat.toFixed(places)}/${lon.toFixed(places)}`;
  const place = station != null && STATION.test(String(station)) ? `${at}/station/${encodeURIComponent(String(station))}` : at;
  const view = pick && MODES.includes(pick.mode) && ROUTE.test(pick.route) ? `${place}/${pick.mode}/${encodeURIComponent(pick.route)}` : place;
  const query = new URLSearchParams();
  if (mode === 'live' || mode === 'go') query.set('mode', mode);
  if (MAP_TIMES.includes(time) && time !== usual) query.set('time', time);
  const q = query.toString();
  return q ? `${view}?${q}` : view;
}

/** An address with one query part changed and the other left as it is (a mode or time change
 * never rewrites the centre): `?mode=live&time=sunday`, either part dropped by asking for the
 * plain one (Network, weekday daytime). */
function withQuery(hash, key, value, usual = 'weekday') {
  const [path, query = ''] = String(hash ?? '').split('?');
  const asked = new URLSearchParams(query);
  const modeAsked = asked.get('mode');
  const timeAsked = asked.get('time');
  const next = {
    mode: key === 'mode' ? value : (modeAsked === 'live' || modeAsked === 'go' ? modeAsked : null),
    time: key === 'time' ? value : (MAP_TIMES.includes(timeAsked) && timeAsked !== usual ? timeAsked : null),
  };
  const params = new URLSearchParams();
  if (next.mode) params.set('mode', next.mode);
  if (next.time) params.set('time', next.time);
  const q = params.toString();
  return q ? `${path || '#'}?${q}` : path;
}

/** An address with its mode changed, the view and chosen time in it left as they are. */
export function withMode(hash, mode, usual = 'weekday') {
  return withQuery(hash, 'mode', mode === 'live' || mode === 'go' ? mode : null, usual);
}

/** An address with its chosen time changed, the view and mode in it left as they are. An
 * unknown time changes nothing. */
export function withTime(hash, time, usual = 'weekday') {
  if (!MAP_TIMES.includes(time)) return String(hash ?? '');
  return withQuery(hash, 'time', time === usual ? null : time, usual);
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

/** The time an address names, or null when it names none (readView says weekday either way).
 * A holiday opens on Sunday for a reader who has not picked, so a picked weekday must show. */
export function timeAsked(hash) {
  const t = new URLSearchParams(String(hash ?? '').split('?')[1] ?? '').get('time');
  return MAP_TIMES.includes(t) ? t : null;
}
