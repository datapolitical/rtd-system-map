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

const textOf = (a) => `${a.header ?? ''} ${a.description ?? ''}`;
// An elevator outage is named in RTD's own text (the feed has no elevator effect);
// it applies to the stops it names, which are the station's platforms.
export const isElevatorOutage = (a) => /elevator/i.test(textOf(a));

/**
 * What one alert draws, if anything: 'elevator' on its stops, 'closed' for a stop or
 * station with no service, 'route' for a line with no service / detour / major delays.
 * One mark kind per alert: stop-level marks win over route marks when an alert names
 * both, so a single closure is not drawn twice.
 */
export function alertKind(a) {
  if (!a) return null;
  if (a.stops?.length && isElevatorOutage(a)) return 'elevator';
  if (!SERVICE_EFFECTS.has(a.effect)) return null;
  if (a.stops?.length && a.effect === EFFECT.NO_SERVICE) return 'closed';
  if (a.routes?.length) return 'route';
  if (a.stops?.length) return 'closed';
  return null;
}

const point = (coordinates, properties) => ({ type: 'Feature', geometry: { type: 'Point', coordinates }, properties });

/** A point halfway along a route's drawn geometry (its bullet/tag country), or null. */
export function routeMidpoint(feature) {
  const lines = feature?.geometry?.type === 'LineString' ? [feature.geometry.coordinates]
    : feature?.geometry?.type === 'MultiLineString' ? feature.geometry.coordinates : [];
  const coords = lines.flat();
  return coords.length ? coords[Math.floor(coords.length / 2)] : null;
}

/**
 * GeoJSON features for every drawn alert. `routes` is a Map route->directory entry,
 * `routeFeatures` the routes.geojson features, `stops` a Map stop id -> [lon,lat],
 * `stations` a Map stop id -> { at, name } for rail stations (a closed station
 * platform and its station share the stop id space the feed names).
 * Elevator and closed marks carry cross: true (elevator: a small badge, closed: an X).
 * A route alert that stops all service carries stopAll: true — the 2a not-running
 * hook does not exist on main yet, so live.js leaves a TODO at that seam.
 */
export function alertFeatures(alerts, { routes, routeFeatures = [], stops = new Map(), stations = new Map(), aliases = {} } = {}) {
  const byRoute = new Map(routeFeatures.map((f) => [f.properties?.route, f]));
  const features = [];
  const seen = new Set();
  const push = (f) => { const k = JSON.stringify([f.properties.kind, f.properties.route, f.properties.stop, f.geometry.coordinates]); if (!seen.has(k)) { seen.add(k); features.push(f); } };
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
        push(point(at, { ...base, route, stop: '', stopAll: a.effect === EFFECT.NO_SERVICE, name: routes.get(route)?.name ?? route }));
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
