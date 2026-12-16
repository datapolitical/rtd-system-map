// Live 2b: RTD service alerts drawn where they apply (DESIGN.md, "2. Live").
// Pure classification + feature building; live.js owns the map layers, tap and popup.
// Alerts arrive already decoded and time-filtered by realtime.js alertsFrom; this file
// only decides which of them change service now and where each mark belongs. No RTD
// network fact is hardcoded: routes, stops and stations all come from the build's data,
// and route ids are resolved through the same learned alias table vehicles use.
import { routeOf } from './realtime.js';

// GTFS-realtime Alert.Effect values (gtfs-realtime.proto). An alert whose effect is
// absent or unknown-effect is not drawn on the map; it still belongs in panels (#13).
export const EFFECT = { NO_SERVICE: 1, REDUCED_SERVICE: 2, SIGNIFICANT_DELAYS: 3, DETOUR: 4, ADDITIONAL_SERVICE: 5, MODIFIED_SERVICE: 6, OTHER_EFFECT: 7 };
// Effects that change the service a rider meets, per DESIGN.md: no service, a detour,
// major delays (and reduced/modified service, which change what runs).
export const SERVICE_EFFECTS = new Set([EFFECT.NO_SERVICE, EFFECT.REDUCED_SERVICE, EFFECT.SIGNIFICANT_DELAYS, EFFECT.DETOUR, EFFECT.MODIFIED_SERVICE]);

// An elevator outage is named in RTD's own text (the feed has no elevator effect); it applies
// to the stops it names, which are the station's platforms. Only the headline counts, it must
// name the elevator AND say it is out ("Pecos Junction Station Elevator unavailable", job 128),
// and a no-service alert on a stop is a closure whatever else it says: a closure whose text
// merely says to use the elevator stays a closure.
const ELEVATOR_OUT = /\belevators?\b:?(?:\s+\w+){0,3}?\s+(?:unavailable|out of service|out|not working|closed|down|under repair|under maintenance)\b|\belevator outage\b/i;
export const isElevatorOutage = (a) => a?.effect !== EFFECT.NO_SERVICE && ELEVATOR_OUT.test(a?.header ?? '');

/**
 * What one alert draws, if anything: 'elevator' on its stops, 'closed' for a stop or
 * station with no service, 'route' for a line with no service / detour / major delays.
 * A stop-level alert is 'closed' only when it is NO_SERVICE, or when RTD's own headline says
 * the stop is closed (RTD files some closures as detours); any other stop-level effect (a detour
 * or delay near a stop that buses still serve) is not drawn as a closure.
 * One mark kind per alert: stop-level marks win over route marks when an alert names
 * both, so a single closure is not drawn twice.
 */
export function alertKind(a) {
  if (!a) return null;
  if (a.stops?.length && isElevatorOutage(a)) return 'elevator';
  if (!SERVICE_EFFECTS.has(a.effect)) return null;
  if (a.stops?.length && (a.effect === EFFECT.NO_SERVICE || /\bclosed\b/i.test(a.header ?? ''))) return 'closed';
  if (a.routes?.length) return 'route';
  if (a.stops?.length && /\bclosed\b/i.test(a.header ?? '')) return 'closed';
  return null;
}

const point = (coordinates, properties) => ({ type: 'Feature', geometry: { type: 'Point', coordinates }, properties });

// Length in a flat approximation (longitude scaled by latitude): only ratios matter here.
const span = (a, b) => Math.hypot((b[0] - a[0]) * Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180), b[1] - a[1]);
const lengthOf = (line) => line.reduce((n, c, i) => i ? n + span(line[i - 1], c) : 0, 0);

/**
 * The point halfway along a route's drawn line, or null. A route drawn in several branches
 * takes its longest one, so the mark sits on the line itself and never between branches.
 */
export function routeMidpoint(feature) {
  const lines = (feature?.geometry?.type === 'LineString' ? [feature.geometry.coordinates]
    : feature?.geometry?.type === 'MultiLineString' ? feature.geometry.coordinates : []).filter((l) => l?.length);
  if (!lines.length) return null;
  const line = lines.reduce((best, l) => lengthOf(l) > lengthOf(best) ? l : best);
  let left = lengthOf(line) / 2;
  for (let i = 1; i < line.length; i++) {
    const d = span(line[i - 1], line[i]);
    if (left <= d && d > 0) { const k = left / d; return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * k, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * k]; }
    left -= d;
  }
  return line.at(-1);
}

/**
 * Where a mark that sits under the labels goes. The sheets stack one drawing per zoom band
 * (layer metadata 'rtd:drawing'), each with its own lines and then its own labels, so one layer
 * under the first label would sit beneath every later sheet's rail and bus lines (Mac job 134:
 * route marks hidden at z14). So the mark gets one copy per drawing, in front of that drawing's
 * last line and behind its first label after it (station, street, place and landmark names all
 * paint over it), limited to that drawing's zooms. `layer` is the definition; returns
 * [{ before, layer }]. Without drawing metadata: one copy per place-label layer, or one layer
 * before the first symbol.
 */
export function belowLabels(base, layer, bands = null) {
  const groups = new Map();
  base.forEach((l, i) => { const n = l.metadata?.['rtd:drawing']; if (n !== undefined) { if (!groups.has(n)) groups.set(n, []); groups.get(n).push({ l, i }); } });
  const copy = (id, at, min, max) => ({ ...layer, id, minzoom: Math.max(layer.minzoom ?? 0, min ?? 0), maxzoom: Math.min(layer.maxzoom ?? 24, max ?? 24) });
  const out = [];
  for (const [n, rows] of groups) {
    const lastShape = rows.findLast(({ l }) => l.type !== 'symbol');
    const first = rows.find(({ l, i }) => l.type === 'symbol' && (!lastShape || i > lastShape.i));
    // The drawing's zooms are its lines' (its label layers carry no band: 0 to 24, Mac job 138). Take the
    // band from the drawing's first banded layer, not its last shape: a later band-less layer (a halo)
    // would widen every copy to the full range and the copies would stack on each other (#447).
    // At runtime the drawing handoff rewrites every sheet layer's minzoom (0 or 24), so a style read
    // back from the map has lost the bands: callers that know them (live.js, from DRAWINGS) pass them
    // in, and they win over whatever the read-back layers claim (#447: full-range copies stack).
    const known = bands?.get(n);
    const band = known ? { minzoom: known[0], maxzoom: known[1] }
      : rows.find(({ l }) => l.minzoom !== undefined || l.maxzoom !== undefined)?.l ?? lastShape?.l ?? first?.l ?? {};
    if (first) out.push({ before: first.l.id, layer: copy(`${layer.id}-${n}`, first, band.minzoom, band.maxzoom) });
  }
  if (out.length) return out.filter((x) => x.layer.minzoom < x.layer.maxzoom);
  const places = base.filter((l) => l.id.startsWith('place-'));
  if (!places.length) return [{ before: alertBefore(base), layer }];
  // A drawing's planned place layer (#331) sits immediately before its fallback place
  // layer, in the same band: one mark copy per drawing, before the planned layer, so
  // the mark stays under every place name instead of stacking in the same band.
  const hasPlanned = (id) => places.some((p) => p.id === `${id}-planned`);
  const anchors = places.filter((p) => p.id.endsWith('-planned') || !hasPlanned(p.id));
  return anchors.map((p) => ({ before: p.id, layer: copy(`${layer.id}-${p.id}`, p, p.minzoom, p.maxzoom) })).filter((x) => x.layer.minzoom < x.layer.maxzoom);
}

/**
 * Where a live vehicle copy sits so every label of a drawing paints over it: before the first
 * label after the drawing's last line. `belowLabels` cannot do this for vehicles: a drawing's
 * line-letter disc is a round shape after its station names, so "the first label after the last
 * shape" would put a capsule over the names (#622). Copies are limited to that drawing's zooms;
 * the same band rule and read-back fallback as belowLabels. Without drawing metadata, defer to it.
 */
export function belowSheetLabels(base, layer, bands = null) {
  const groups = new Map();
  base.forEach((l, i) => { const n = l.metadata?.['rtd:drawing']; if (n !== undefined) { if (!groups.has(n)) groups.set(n, []); groups.get(n).push({ l, i }); } });
  const copy = (id, min, max) => ({ ...layer, id, minzoom: Math.max(layer.minzoom ?? 0, min ?? 0), maxzoom: Math.min(layer.maxzoom ?? 24, max ?? 24) });
  const out = [];
  for (const [n, rows] of groups) {
    const lastLine = rows.findLast(({ l }) => l.type === 'line');
    const first = rows.find(({ l, i }) => l.type === 'symbol' && (!lastLine || i > lastLine.i));
    if (!first) continue;
    const known = bands?.get(n);
    const band = known ? { minzoom: known[0], maxzoom: known[1] }
      : rows.find(({ l }) => l.minzoom !== undefined || l.maxzoom !== undefined)?.l ?? lastLine?.l ?? first.l;
    out.push({ before: first.l.id, layer: copy(`${layer.id}-${n}`, band.minzoom, band.maxzoom) });
  }
  return out.length ? out.filter((x) => x.layer.minzoom < x.layer.maxzoom) : belowLabels(base, layer, bands);
}

/** An alert's link as an https URL, or null: RTD's text comes through the relay, so nothing else is offered. */
export function safeHttps(url) {
  try { const u = new URL(url); return u.protocol === 'https:' && !u.username && !u.password ? u.href : null; } catch { return null; }
}

/** The layer id the alert layers go in front of: the map's first place label, else its first symbol. */
export const alertBefore = (layers) => (layers.find((l) => l.id.startsWith('place-')) ?? layers.find((l) => l.type === 'symbol'))?.id;

/**
 * GeoJSON features for every drawn alert. `routes` is a Map route->directory entry,
 * `routeFeatures` the routes.geojson features, `stops` a Map stop id -> [lon,lat],
 * `stations` a Map stop id -> { at, name } for rail stations (a closed station
 * platform and its station share the stop id space the feed names).
 * Elevator and closed marks carry cross: true (elevator: a small badge, closed: an X).
 * A route alert carries stopAll: true only when it is NO_SERVICE, names the route by itself
 * (not one trip, stop or direction of it) and is in its active period at `now` (seconds);
 * live.js hands those to live-now.js's not-running hook.
 */
export function alertFeatures(alerts, { routes, routeFeatures = [], stops = new Map(), stations = new Map(), aliases = {}, now = Date.now() / 1000 } = {}) {
  const byRoute = new Map(routeFeatures.map((f) => [f.properties?.route, f]));
  const features = [];
  const seen = new Map();
  // A second alert on the same mark adds nothing to draw, but it may be the one that stops the route.
  const push = (f) => {
    const k = JSON.stringify([f.properties.kind, f.properties.route, f.properties.stop, f.geometry.coordinates]);
    if (!seen.has(k)) { seen.set(k, f); features.push(f); } else if (f.properties.stopAll) seen.get(k).properties.stopAll = true;
  };
  for (const a of alerts?.list ?? []) {
    const kind = alertKind(a);
    if (!kind) continue;
    const base = { kind, header: a.header ?? '', description: a.description ?? '', url: a.url ?? '', effect: a.effect ?? null, cause: a.cause ?? null, alertId: a.id ?? '' };
    if (kind === 'route') {
      for (const raw of a.routes) {
        const route = routeOf(raw, aliases, (r) => routes?.has(r));
        if (!route) continue;
        const at = routeMidpoint(byRoute.get(route));
        if (!at) continue;
        push(point(at, { ...base, route, stop: '', stopAll: a.effect === EFFECT.NO_SERVICE && (a.routeOnly ?? []).includes(raw) && (a.from == null || a.from <= now) && (a.to == null || a.to >= now), name: routes.get(route)?.name ?? route }));
      }
    } else {
      // One elevator badge per alert: a station names several platforms, and a badge
      // on each stacks over the station's name (Mac captures, Pecos Junction).
      const stopsToDraw = kind === 'elevator' ? a.stops.slice(0, 1) : a.stops;
      for (const stop of stopsToDraw) {
        const stn = stations.get(String(stop));
        const at = stn?.at ?? stops.get(String(stop));
        if (!at) continue;
        push(point(at, { ...base, route: '', stop: String(stop), stopAll: false, name: stn?.name ?? '' }));
      }
    }
  }
  return { type: 'FeatureCollection', features };
}

/** Routes whose alert stops all their service (for the 2a seam in live.js). */
export const stoppedRoutes = (features) => [...new Set((features?.features ?? []).filter((f) => f.properties.stopAll && f.properties.route).map((f) => f.properties.route))];
