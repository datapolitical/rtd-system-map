// What a tap on a sheet names, and which routes its card offers to pick (main.js). Pure, so the
// tests can read it: it takes the properties of the drawn features under the finger.

import { freq } from '../often.js';
import { livePhrase as livePhraseOf } from '../live-phrases.js';
import { routeEnd } from './route-ends.js';

const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

/** The routes in a drawn list: "0, 1, 15L" or a stacked "15L,\n19" -> ['0', '1', '15L', '19']. */
export const routeList = (text) => String(text ?? '').split(/,\s*/).map((r) => r.trim()).filter(Boolean);
const railTitle = (routes) => routes.length === 1 ? `${routes[0]} Line` : `${routes.slice(0, -1).join(', ')} and ${routes.at(-1)} Lines`;
/** What a picked rail line is called by family (#507): 'Commuter rail' / 'Light rail' when every picked line is that kind, else 'Rail'. Kind comes from GTFS route_type at build time (railKind on the feature / directory entry). */
const railNote = (items) => {
  const kinds = new Set((Array.isArray(items) ? items : [items]).map((x) => typeof x === 'string' ? null : x?.railKind || (x?.square ? 'commuter' : null)).filter(Boolean));
  if (kinds.size === 1) return kinds.has('commuter') ? 'Commuter rail' : 'Light rail';
  return 'Rail';
};

/**
 * The drawing on screen already knows which buses use each street. If a picked bus's separate
 * route line never drew there (for example, its tile failed), highlight those streets instead
 * (style.js, pick-street); the line takes over whenever it draws. Run once the map is idle.
 */
export function busFallback(map, picked, drawing) {
  if (picked?.mode !== 'bus') return;
  const hasLine = (!map.getLayer || map.getLayer(`pick-bus-${drawing}`)) ? map.queryRenderedFeatures({ layers: [`pick-bus-${drawing}`] }).length > 0 : false;
  const fallback = hasLine ? -1 : drawing;
  if (map.getGlobalState().busFallbackSheet !== fallback) map.setGlobalStateProperty('busFallbackSheet', fallback);
}

/**
 * The card for the features under a tap, nearest kind first: a station, a line letter, a rail
 * line, a stop, a street's route numbers, a bus street. `null` when the tap is on empty ground.
 * Returns `{ title, note, rail: [route], bus: 'list' }`; `title` is HTML.
 */
export function pickFrom({ station, letter, rail = [], stop, label, bus } = {}) {
  if (station) return { title: esc(station.name), note: 'Rail station', rail: String(station.lines ?? '').split(' ').filter(Boolean) };
  if (letter) return { title: esc(railTitle([letter.route])), note: railNote(letter), rail: [letter.route] };
  if (rail.length) return { title: esc(railTitle(rail.map((r) => r.route))), note: railNote(rail), rail: rail.map((r) => r.route) };
  if (stop) return { title: esc(stop.name), note: ['Bus stop', stop.heading].filter(Boolean).join(' · '), bus: stop.routes };
  // A list giving separated lines by their common name means the routes it carries.
  const named = label && (label.routes ?? label.label);
  if (label) return { title: routeList(named).length > 1 ? 'Routes on this street' : 'Route', note: 'Bus', bus: named };
  if (bus) {
    const often = bus.hw ? `A bus about every ${Math.round(bus.hw)} minutes on this street, weekday midday` : 'Bus';
    return { title: bus.n > 1 ? 'Routes on this street' : 'Route', bus: bus.routes, note: bus.express ? `Express · ${often}` : bus.airport ? `Airport bus · ${often}` : often };
  }
  return null;
}

/**
 * The card an address with a picked route opens on (main.js): the card a tap on that route's
 * number gives, so a shared link shows what its sender saw. `{ title, note, rail | bus }`.
 */
export function pickCard({ mode, route } = {}, r = null) {
  const base = mode === 'rail' ? { title: esc(railTitle([route])), note: railNote(r ?? {}), rail: [route] } : mode === 'bus' ? { title: 'Route', note: 'Bus', bus: route } : null;
  if (!base || !r) return base;
  // With the route's entry in RTD's directory, the card says what the route is in one or two
  // lines: its chip and RTD's name for it, then its two ends and how often it runs.
  const name = mode === 'rail' ? `${route} Line` : String(r.name ?? '');
  const goes = (r.goes ?? []).map((g) => routeEnd(g.name));
  // With Live on, the route says how it runs now (live-now.js, #369); otherwise its usual tier.
  const livePhrase = livePhraseOf(route);
  return { ...base, kind: 'route', name, line: [goes.join(' – '), livePhrase ?? freq(r)].filter(Boolean).join(' · ') };
}

/**
 * The card an address opens when it names a route this build does not draw and
 * RTD's directory knows no new name for: say so plainly, naming it, instead of
 * leaving a blank map. `{ title, note }`, the shape tell() draws for a plain card.
 */
export function unknownCard({ mode, route } = {}) {
  const name = mode === 'rail' ? `${esc(route)} Line` : `Route ${esc(route)}`;
  return { title: `${name} isn’t on this map`, note: 'It may have been removed or renamed. Search for what runs there now.' };
}

/**
 * The card an address naming a station this build doesn't know opens on (#1162): say so plainly,
 * naming the id the link carried, instead of leaving a blank map. `{ title, note }`, the shape
 * tell() draws for a plain card.
 */
export function unknownStationCard(id) {
  return { title: `Station ${esc(id)} isn’t on this map`, note: 'It may have been removed or renamed. Search for what runs there now.' };
}

/**
 * The card an address naming a family now drawn as separate routes opens on (main.js): nothing is
 * picked, and each of them is offered. `{ title, note, bus: 'list' }`.
 */
export function familyCard(name, routes) {
  return { title: esc(`Route ${name}`), note: 'Bus · now separate routes', bus: routes.join(', ') };
}

export { routeEnd };
