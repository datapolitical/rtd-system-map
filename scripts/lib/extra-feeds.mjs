// Extra GTFS feeds: services another agency runs that this map draws beside
// RTD's (#353/#347). One config entry per feed; parsing is general, so a
// feed added here (the CU Boulder feed is the next candidate) flows through
// the same frequency, street, directory, search and departure machinery as
// RTD's routes with no new code paths. Nothing about a feed's network is
// written down: routes, trips, stops, shapes and calendars all come from
// the feed, and the representative days are picked per feed (a feed's own
// breaks must not be measured on RTD's typical days).
import { lineEnds, lineShapes, readCsv, representativeDates, routeFrequency } from './gtfs.mjs';

// The feeds this map draws, beside RTD's own. `includeShortPrefix` is the one
// documented per-feed setting: which of the feed's routes are drawn, chosen
// by the short name riders know. It is a setting, not a route list — the
// routes it selects (and any the feed adds under the same prefix) come from
// the feed. See docs/decisions/2026-12-14-extra-feeds.md for why this, and
// not a frequency-tier rule, selects the HOP today.
export const EXTRA_FEEDS = [
  {
    key: 'hop',
    gtfsUrl: 'https://passio3.com/viaboulder/passioTransit/gtfs/google_transit.zip',
    urlEnv: 'BOULDER_HOP_GTFS_URL',
    zipEnv: 'BOULDER_HOP_GTFS_ZIP',
    // Who riders should understand runs it: the City's service, Via's buses.
    agency: 'City of Boulder',
    operator: 'Via Mobility Services',
    service: 'City of Boulder HOP',
    // The service's own page, linked from its card (the feed carries none).
    url: 'https://bouldercolorado.gov/services/hop-bus',
    urlText: 'The HOP on the City of Boulder’s site',
    includeShortPrefix: 'HOP',
  },
];

// Direction suffixes a feed hangs on a short name for one way of a loop or a
// line (HOPCW/HOPCCW): stripping them names the line riders ride.
const DIRECTION_SUFFIX = /(CW|CCW|Clockwise|Counterclockwise|EB|WB|NB|SB)$/i;
export const lineNameOf = (shortName) => (shortName || '').replace(DIRECTION_SUFFIX, '') || shortName;

const selected = (route, config) =>
  (route.route_short_name || '').toUpperCase().startsWith(config.includeShortPrefix.toUpperCase());

/**
 * Parse one extra feed into drawn lines, measured the same way RTD's are.
 * `text` is the feed's files (loadGtfs), `today` a Date. Returns null when
 * the feed selects no routes or carries no calendar. Each line is
 * { route, name, gtfsRoutes, paths, stops } plus, for the caller:
 * `dates` (the feed's own representative days), `frequency` (line -> day
 * summaries, from routeFrequency), `stopTimes` (trip_id -> stops/times on
 * the representative days, for busStretches), `lineOf` (route_id -> line)
 * and `ends` (lineEnds, for the directory).
 */
// Two GTFS routes that are one line's two ways round (HOPCW/HOPCCW) often
// both carry direction_id 0, and the shared measures key by direction_id
// alone — kept as-is, their shapes and headways would merge into one way.
// Prefix each selected route's direction with its route_id, so each way
// keeps its own shape, headway and ends.
function normalizeDirections(text, routeIds) {
  const rows = readCsv(text['trips.txt']);
  if (!rows.length || !('direction_id' in rows[0])) return text;
  const esc = (v) => {
    const value = String(v ?? '');
    return /[",]/.test(value) || value.includes(String.fromCharCode(10)) ? `"${value.replaceAll('"', '""')}"` : value;
  };
  const body = rows.map((r) => {
    const row = routeIds.has(r.route_id) ? { ...r, direction_id: `${r.route_id}:${r.direction_id ?? ''}` } : r;
    return Object.values(row).map(esc).join(',');
  });
  return { ...text, 'trips.txt': [Object.keys(rows[0]).join(','), ...body].join('\n') };
}

export function parseExtraFeed(text, config, today) {
  const routes = readCsv(text['routes.txt']).filter((r) => selected(r, config));
  text = normalizeDirections(text, new Set(routes.map((r) => r.route_id)));
  if (!routes.length) return null;
  let dates;
  try {
    dates = representativeDates(text, today);
  } catch {
    return null;
  }
  const lineOf = new Map(routes.map((r) => [r.route_id, lineNameOf(r.route_short_name || r.route_id)]));
  const stopTimes = new Map();
  const frequency = routeFrequency(text, dates, (id) => lineOf.get(id) ?? id, {
    stopTimes,
    keep: (t) => lineOf.has(t.route_id),
  });
  const byLine = new Map();
  for (const r of routes) {
    const line = lineOf.get(r.route_id);
    const group = byLine.get(line) ?? byLine.set(line, { route: line, name: line, config, gtfsRoutes: [], paths: [] }).get(line);
    group.gtfsRoutes.push({ ...r, route_url: r.route_url || config.url || '' });
  }
  const shapes = lineShapes(text, (id) => lineOf.get(id) ?? null, dates.weekday?.services);
  for (const group of byLine.values()) group.paths = shapes.get(group.route) ?? [];
  const stopPlace = new Map(readCsv(text['stops.txt']).map((s) => [s.stop_id, s]));
  const called = new Set([...stopTimes.values()].flatMap((t) => t.stops));
  for (const group of byLine.values()) {
    // A line's own stops: through its trips, in the order its first trip calls.
    const own = new Set();
    for (const t of readCsv(text['trips.txt'])) {
      if (lineOf.get(t.route_id) !== group.route) continue;
      for (const stop of stopTimes.get(t.trip_id)?.stops ?? []) own.add(stop);
    }
    group.stops = [...own]
      .map((id) => stopPlace.get(id))
      .filter((s) => s && Number.isFinite(Number(s.stop_lat)) && Number.isFinite(Number(s.stop_lon)))
      .map((s) => ({ id: `${config.key}:${s.stop_id}`, name: s.stop_name, at: [Number(s.stop_lon), Number(s.stop_lat)] }));
  }
  const lines = [...byLine.values()].filter((g) => g.paths.length && g.stops.length);
  if (!lines.length) return null;
  return {
    config,
    dates,
    frequency,
    stopTimes,
    lineOf: (id) => lineOf.get(id) ?? null,
    ends: lineEnds(text, (id) => lineOf.get(id) ?? null, dates.weekday?.services),
    lines,
  };
}

/** The meta.json record for an extra feed: its source, drawn lines and terms gap. */
export function extraMeta(feed, parsed, summary) {
  return {
    url: feed.gtfsUrl,
    ...(parsed ? { drawn: parsed.lines.map((l) => l.route) } : {}),
    agency: feed.agency,
    operator: feed.operator,
    service: feed.service,
    ...summary,
  };
}
