// The City of Boulder's HOP feed (#353): a second, non-RTD GTFS source.
//
// The build downloads Via Mobility Services' feed (published by Passio) and
// records what it holds in meta.json (`sources.hop`), the way RTD's own feed
// is recorded. The HOP is not drawn yet: whether a non-RTD service belongs
// on this map, and how it would be marked as the City's rather than RTD's,
// is #347, and the feed's terms of use are unconfirmed (docs/hop-source.md).
//
// Everything here is read from the feed itself. The only choice made in code
// is which routes are the HOP: the ones whose short name starts with the
// service name riders know ("HOPCW"/"HOPCCW" in this feed), so a route the
// feed adds or drops flows through with no code change.

import { readCsv } from './gtfs.mjs';

/** The feed's own validity window and licence, in GTFS YYYYMMDD dates. */
export function feedWindow(text) {
  const info = readCsv(text['feed_info.txt'])[0] ?? {};
  return {
    publisher: info.feed_publisher_name || null,
    version: info.feed_version || null,
    start: info.feed_start_date || null,
    end: info.feed_end_date || null,
    // Empty or absent both mean the feed states no licence.
    license: info.feed_license?.trim() || null,
  };
}

/**
 * Whether a feed window covers `today` (YYYYMMDD). String comparison is
 * exact for zero-padded GTFS dates. The Passio window is a rolling month,
 * so an expired window means the copy on disk is stale, not that the
 * service ended.
 */
export function feedStatus(window, today) {
  if (!window?.start || !window?.end) return 'unknown';
  if (today < window.start) return 'not-yet-started';
  if (today > window.end) return 'expired';
  return 'current';
}

/**
 * What the HOP feed holds: its agency, its window, and its HOP routes with
 * the trips, stops and shape points each carries in the feed.
 */
export function hopSummary(text, today) {
  const window = feedWindow(text);
  const agency = readCsv(text['agency.txt'])[0] ?? {};
  const trips = readCsv(text['trips.txt']);
  const shapePoints = new Map();
  for (const point of readCsv(text['shapes.txt'])) {
    shapePoints.set(point.shape_id, (shapePoints.get(point.shape_id) ?? 0) + 1);
  }
  const tripRoute = new Map(trips.map((t) => [t.trip_id, t.route_id]));
  const stopsOf = new Map();
  for (const row of readCsv(text['stop_times.txt'])) {
    const route = tripRoute.get(row.trip_id);
    if (!route) continue;
    const stops = stopsOf.get(route) ?? stopsOf.set(route, new Set()).get(route);
    stops.add(row.stop_id);
  }
  const routes = readCsv(text['routes.txt'])
    .filter((r) => (r.route_short_name ?? '').toUpperCase().startsWith('HOP'))
    .map((r) => {
      const own = trips.filter((t) => t.route_id === r.route_id);
      return {
        routeId: r.route_id,
        short: r.route_short_name,
        long: r.route_long_name || null,
        color: r.route_color ? r.route_color.toUpperCase() : null,
        trips: own.length,
        stops: stopsOf.get(r.route_id)?.size ?? 0,
        shapePoints: [...new Set(own.map((t) => t.shape_id))].reduce((sum, id) => sum + (shapePoints.get(id) ?? 0), 0),
      };
    });
  return {
    agency: {
      name: agency.agency_name || null,
      url: agency.agency_url || null,
      email: agency.agency_email || null,
      phone: agency.agency_phone || null,
    },
    publisher: window.publisher,
    version: window.version,
    start: window.start,
    end: window.end,
    license: window.license,
    status: feedStatus(window, today),
    routes,
  };
}
