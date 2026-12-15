// The rider-journey answer key (#333, plan step 1).
//
// Independent ground truth for journey tasks: it reads RTD's published GTFS
// zip, GTFS-realtime protobufs and ArcGIS facilities layer directly, and
// imports nothing from the build (`scripts/`, `live/`, `public/`). A mistake
// in the map's own pipeline therefore cannot also be a mistake here. The only
// shared code is the `fflate` zip library, which knows nothing about transit.
//
// Nothing about RTD's network is hardcoded: routes, stops, stations, service
// dates, headways and alert text all come from the feeds at run time. The
// only constants are the feeds' published addresses (overridable), GTFS
// spec constants (route_type values, calendar fields), and the grading
// tolerances below, which are project choices stated in the README.
//
//   import { loadGtfs, buildFeed, nextDepartures, gradeAnswer } from './answer-key.mjs';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';

// --- Where RTD publishes the data (source addresses, not network facts) ---

export const GTFS_URL = 'https://www.rtd-denver.com/files/gtfs/google_transit.zip';
export const RT_FEED_BASE = 'https://open-data.rtd-denver.com/files/gtfs-rt/rtd/';
export const ARCGIS_PORTAL = 'https://www.arcgis.com';
// RTD's public "System Map" Experience item, followed to its web map to find
// the facilities layer (see discoverFacilitiesLayer). Overridable.
export const ARCGIS_EXPERIENCE_ID = '4a812ebf793646be945b7d58dcfbb794';

/** Grading tolerances (project choices, README "Grading"). */
export const TOLERANCES = {
  departureSeconds: 120, // a rider reads a clock time; two minutes of slack
  headwayMinutes: (expected) => Math.max(2, Math.round(expected * 0.1)),
  walkMetres: 400, // ~5 minutes on foot at 80 m/min (task P1's definition in #333)
  shareCentreMetres: 50, // a reopened share link settles on the same view, give or take sheet snapping
  shareZoom: 0.05,
};

/** Rider consequence of a wrong answer, per docs/evaluation.md priority. */
export const SEVERITY = {
  'next-departure': 'false information',
  'last-departure': 'false information',
  alerts: 'false information',
  'headway-tier': 'false information',
  'headway-minutes': 'false information',
  'route-list': 'false information',
  'line-ends': 'false information',
  'station-served': 'false information',
  'yes-no': 'false information',
  facilities: 'false information',
  'rail-path': 'false information',
  'url-roundtrip': 'false information',
};

// --- CSV (own parser; GTFS files are comma-separated with quoted fields) ---

function* csvRows(text) {
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const n = text.length;
  while (i < n) {
    const row = [];
    for (;;) {
      let value = '';
      if (text[i] === '"') {
        i++;
        for (;;) {
          const q = text.indexOf('"', i);
          if (q < 0) throw new Error('unterminated quote in GTFS CSV');
          value += text.slice(i, q);
          if (text[q + 1] === '"') { value += '"'; i = q + 2; } else { i = q + 1; break; }
        }
      } else {
        const start = i;
        while (i < n && text[i] !== ',' && text[i] !== '\n' && text[i] !== '\r') i++;
        value = text.slice(start, i);
      }
      row.push(value.trim());
      if (text[i] === ',') { i++; continue; }
      if (text[i] === '\r') i++;
      if (text[i] === '\n') i++;
      break;
    }
    if (row.length > 1 || row[0] !== '') yield row;
  }
}

/** Parse one GTFS text file into an array of row objects keyed by header. */
export function parseCsv(text = '') {
  const rows = csvRows(text);
  const header = rows.next().value ?? [];
  const out = [];
  for (const row of rows) out.push(Object.fromEntries(header.map((h, k) => [h, row[k] ?? ''])));
  return out;
}

// --- GTFS zip --------------------------------------------------------------

const GTFS_FILES = ['agency.txt', 'calendar.txt', 'calendar_dates.txt', 'feed_info.txt',
  'routes.txt', 'stops.txt', 'trips.txt', 'stop_times.txt', 'shapes.txt'];
const baseName = (name) => name.split('/').pop();

/** Unpack a GTFS zip (bytes) into { filename -> text }, with its fingerprint. */
export function readGtfsZip(bytes) {
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const zipped = unzipSync(buf, { filter: (f) => GTFS_FILES.includes(baseName(f.name)) });
  const decoder = new TextDecoder();
  const texts = Object.fromEntries(Object.entries(zipped).map(([name, data]) => [baseName(name), decoder.decode(data)]));
  for (const file of ['routes.txt', 'stops.txt', 'trips.txt', 'stop_times.txt']) {
    if (!texts[file]) throw new Error(`GTFS feed has no ${file}`);
  }
  return { texts, sha256: createHash('sha256').update(buf).digest('hex'), bytes: buf.length };
}

async function fetchBytes(url, fetchImpl = fetch) {
  const res = await fetchImpl(url, { headers: { 'user-agent': 'rtd-journeys answer key' } });
  if (!res.ok) throw new Error(`downloading ${url}: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * Load a GTFS feed: `file` (a local zip) wins, then `url`. Returns a feed
 * object (see buildFeed) plus `source` saying where it came from.
 */
export async function loadGtfs({ url = GTFS_URL, file = process.env.RTD_GTFS_ZIP, fetchImpl = fetch } = {}) {
  let bytes, source;
  if (file) { bytes = new Uint8Array(await readFile(file)); source = `file ${file}`; }
  else { bytes = await fetchBytes(url, fetchImpl); source = url; }
  const { texts, sha256, bytes: size } = readGtfsZip(bytes);
  return { ...buildFeed(texts, { sha256, size }), source };
}

// --- GTFS times and service dates ------------------------------------------

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const ymdOfUtcMs = (ms) => new Date(ms).toISOString().slice(0, 10).replaceAll('-', '');
const utcMsOfYmd = (s) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8));
const addDaysYmd = (s, days) => ymdOfUtcMs(utcMsOfYmd(s) + days * 86400000);
export const isoOfYmd = (s) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;

/** GTFS wall-clock "H:MM:SS" (hours may pass 24) to seconds. */
export function gtfsSeconds(t) {
  const [h, m, s] = String(t).split(':').map(Number);
  return (h || 0) * 3600 + (m || 0) * 60 + (s || 0);
}

/** Seconds to a rider's "HH:MM" (hours may pass 24, as GTFS writes them). */
export const clockOf = (sec) => `${String(Math.floor(sec / 3600)).padStart(2, '0')}:${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}`;

function tzParts(tz, utcMs) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', weekday: 'short',
  }).formatToParts(new Date(utcMs));
  const get = (type) => parts.find((p) => p.type === type).value;
  const weekdayName = get('weekday').toLowerCase();
  return {
    ymd: `${get('year')}${get('month')}${get('day')}`,
    seconds: (+get('hour')) * 3600 + (+get('minute')) * 60 + (+get('second')),
    weekday: WEEKDAYS.findIndex((d) => weekdayName.startsWith(d.slice(0, 3))),
  };
}

function localToUtcMs(tz, ymd, seconds) {
  const guess = utcMsOfYmd(ymd) + seconds * 1000;
  const p = tzParts(tz, guess);
  const asIfLocal = utcMsOfYmd(p.ymd) + p.seconds * 1000;
  return guess - (asIfLocal - guess);
}

/** The rider-local date/time of an instant, in the feed's own timezone. */
export function localParts(feed, instant) {
  return tzParts(feed.timezone, instant instanceof Date ? instant.getTime() : instant);
}

// --- Building the feed indexes ----------------------------------------------

/** GTFS route_type values that are rail (spec constants, incl. extended ranges). */
export const isRailRouteType = (t) => {
  const n = Number(t);
  return [0, 1, 2, 5, 7, 11, 12].includes(n) || (n >= 100 && n < 200) || (n >= 400 && n < 500) || (n >= 900 && n < 1000);
};

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };

/**
 * Parse GTFS texts into indexes. Pure: same texts in, same feed out.
 *   routes   route_id -> { routeId, name, longName, type, isRail }
 *   stops    stop_id  -> { stopId, code, name, lon, lat, parent }
 *   trips    trip_id  -> { tripId, routeId, routeName, serviceId, direction, headsign, shapeId }
 *   byStop   stop_id  -> [{ tripId, seconds, sequence }] sorted by seconds
 *   byTrip   trip_id  -> [{ stopId, seconds, sequence }] sorted by sequence
 *   shapes   shape_id -> [[lon, lat], ...] in sequence order
 */
export function buildFeed(texts, { sha256 = null, size = null } = {}) {
  const routes = new Map();
  for (const r of parseCsv(texts['routes.txt'])) {
    routes.set(r.route_id, {
      routeId: r.route_id,
      name: r.route_short_name || r.route_long_name || r.route_id,
      longName: r.route_long_name || '',
      type: r.route_type,
      isRail: isRailRouteType(r.route_type),
    });
  }
  const stops = new Map();
  for (const s of parseCsv(texts['stops.txt'])) {
    stops.set(s.stop_id, {
      stopId: s.stop_id, code: s.stop_code || '', name: s.stop_name || s.stop_id,
      lon: num(s.stop_lon), lat: num(s.stop_lat), parent: s.parent_station || null,
    });
  }
  const trips = new Map();
  for (const t of parseCsv(texts['trips.txt'])) {
    const route = routes.get(t.route_id);
    trips.set(t.trip_id, {
      tripId: t.trip_id, routeId: t.route_id, routeName: route?.name ?? t.route_id,
      serviceId: t.service_id, direction: t.direction_id ?? '', headsign: t.trip_headsign || '',
      shapeId: t.shape_id || null, isRail: Boolean(route?.isRail),
    });
  }
  const byStop = new Map();
  const byTrip = new Map();
  for (const row of parseCsv(texts['stop_times.txt'])) {
    if (!trips.has(row.trip_id)) continue;
    const seconds = gtfsSeconds(row.departure_time || row.arrival_time || '0:00:00');
    const entry = { tripId: row.trip_id, stopId: row.stop_id, seconds, sequence: Number(row.stop_sequence) || 0, pickup: row.pickup_type !== '1' };
    (byStop.get(row.stop_id) ?? byStop.set(row.stop_id, []).get(row.stop_id)).push(entry);
    (byTrip.get(row.trip_id) ?? byTrip.set(row.trip_id, []).get(row.trip_id)).push(entry);
  }
  for (const list of byStop.values()) list.sort((a, b) => a.seconds - b.seconds || a.tripId.localeCompare(b.tripId));
  for (const list of byTrip.values()) list.sort((a, b) => a.sequence - b.sequence);
  // A rider boards a call that is not its trip's last stop and is not set-down only, as the
  // map's own departures are built (scripts/lib/departures.mjs).
  const boards = (e) => e.pickup && byTrip.get(e.tripId)?.at(-1)?.sequence !== e.sequence;

  const shapes = new Map();
  if (texts['shapes.txt']) {
    const raw = new Map();
    for (const row of parseCsv(texts['shapes.txt'])) {
      (raw.get(row.shape_id) ?? raw.set(row.shape_id, []).get(row.shape_id))
        .push([Number(row.shape_pt_sequence) || 0, num(row.shape_pt_lon), num(row.shape_pt_lat)]);
    }
    for (const [id, pts] of raw) shapes.set(id, pts.sort((a, b) => a[0] - b[0]).map(([, lon, lat]) => [lon, lat]));
  }

  const agency = parseCsv(texts['agency.txt'] ?? '')[0] ?? {};
  const info = parseCsv(texts['feed_info.txt'] ?? '')[0] ?? {};
  return {
    sha256, size,
    timezone: agency.agency_timezone || 'America/Denver',
    feedInfo: { version: info.feed_version ?? null, start: info.feed_start_date ?? null, end: info.feed_end_date ?? null },
    routes, stops, trips, byStop, byTrip, shapes, boards,
    calendar: parseCsv(texts['calendar.txt'] ?? ''),
    calendarDates: parseCsv(texts['calendar_dates.txt'] ?? ''),
  };
}

/** Set of service_ids running on a YYYYMMDD date (calendar + exceptions). */
export function servicesOn(feed, ymd) {
  const dow = WEEKDAYS[new Date(utcMsOfYmd(ymd)).getUTCDay()];
  const on = new Set(feed.calendar.filter((c) => c[dow] === '1' && c.start_date <= ymd && ymd >= c.start_date && ymd <= c.end_date).map((c) => c.service_id));
  for (const e of feed.calendarDates) {
    if (e.date !== ymd) continue;
    if (e.exception_type === '1') on.add(e.service_id);
    else if (e.exception_type === '2') on.delete(e.service_id);
  }
  return on;
}

const routeMatches = (trip, route) => !route || trip.routeId === route || trip.routeName === route;

/** Resolve a route by id or rider name; returns the route record or null. */
export function findRoute(feed, route) {
  if (!route) return null;
  return feed.routes.get(route) ?? [...feed.routes.values()].find((r) => r.name === route) ?? null;
}

/** The station a stop belongs to (its parent, else itself). */
export const stationOfStop = (feed, stopId) => feed.stops.get(stopId)?.parent || stopId;

/** All stops of a station (the station stop itself plus its children). */
export function stationStops(feed, stationId) {
  const out = [];
  for (const s of feed.stops.values()) if (s.stopId === stationId || s.parent === stationId) out.push(s);
  return out.sort((a, b) => a.stopId.localeCompare(b.stopId));
}

/**
 * Departures from a stop at/after `at` (a Date), soonest first. Service
 * dates from yesterday (trips running past midnight) through a week ahead
 * are searched, so an after-midnight answer is still found.
 */
export function nextDepartures(feed, stopId, { at = new Date(), route = null, direction = null, limit = 5 } = {}) {
  const atMs = at instanceof Date ? at.getTime() : at;
  const { ymd } = localParts(feed, atMs);
  const out = [];
  for (let offset = -1; offset <= 7 && out.length < limit; offset++) {
    const serviceYmd = addDaysYmd(ymd, offset);
    const services = servicesOn(feed, serviceYmd);
    for (const e of feed.byStop.get(stopId) ?? []) {
      if (!feed.boards(e)) continue;
      const trip = feed.trips.get(e.tripId);
      if (!trip || !services.has(trip.serviceId)) continue;
      if (!routeMatches(trip, route)) continue;
      if (direction !== null && trip.direction !== String(direction)) continue;
      const atUtc = localToUtcMs(feed.timezone, serviceYmd, e.seconds);
      if (atUtc < atMs) continue;
      out.push({
        tripId: trip.tripId, routeId: trip.routeId, routeName: trip.routeName,
        direction: trip.direction, headsign: trip.headsign,
        serviceDate: serviceYmd, seconds: e.seconds, clock: clockOf(e.seconds),
        departure: new Date(atUtc),
      });
    }
  }
  return out.sort((a, b) => a.departure - b.departure).slice(0, limit);
}

/** The last departure of a route/direction from a stop on one service date. */
export function lastDeparture(feed, stopId, { dateYmd, route = null, direction = null } = {}) {
  const services = servicesOn(feed, dateYmd);
  let best = null;
  for (const e of feed.byStop.get(stopId) ?? []) {
    if (!feed.boards(e)) continue;
    const trip = feed.trips.get(e.tripId);
    if (!trip || !services.has(trip.serviceId)) continue;
    if (!routeMatches(trip, route)) continue;
    if (direction !== null && trip.direction !== String(direction)) continue;
    if (!best || e.seconds > best.seconds) best = { ...e, trip, serviceDate: dateYmd };
  }
  return best && {
    tripId: best.tripId, routeName: best.trip.routeName, direction: best.trip.direction,
    headsign: best.trip.headsign, serviceDate: dateYmd, seconds: best.seconds, clock: clockOf(best.seconds),
  };
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/**
 * Headway of a route inside a window [fromSec, toSec) on one service date:
 * the median gap between departures at the busiest stop in that window, per
 * direction, keeping the less frequent direction. With `stopId`, measured at
 * that stop instead (both directions there, worse one wins).
 */
export function windowHeadway(feed, route, { dateYmd, window = [9 * 3600, 15 * 3600], stopId = null } = {}) {
  const record = findRoute(feed, route);
  const routeId = record?.routeId ?? route;
  const byDirection = new Map(); // direction -> Map(stop -> [seconds])
  // A window may run past midnight: the next service date's early trips count
  // with +86400s, just as GTFS writes after-midnight trips past 24:00.
  for (const [dayOffset, ymd] of [[0, dateYmd], [1, addDaysYmd(dateYmd, 1)]]) {
    if (window[1] <= dayOffset * 86400) continue;
    const services = servicesOn(feed, ymd);
    for (const trip of feed.trips.values()) {
      if (trip.routeId !== routeId || !services.has(trip.serviceId)) continue;
      for (const e of feed.byTrip.get(trip.tripId) ?? []) {
        if (stopId && e.stopId !== stopId) continue;
        const t = e.seconds + dayOffset * 86400;
        if (t < window[0] || t >= window[1]) continue;
        const byStopMap = byDirection.get(trip.direction) ?? byDirection.set(trip.direction, new Map()).get(trip.direction);
        (byStopMap.get(e.stopId) ?? byStopMap.set(e.stopId, []).get(e.stopId)).push(t);
      }
    }
  }
  // Per direction, the busiest stop's median gap is the direction's
  // headway (a short-turn stop that only some trips call at must not
  // set it — Run 3: route 10 on Sunday is every 30 min at its busy
  // stops, 61 min at a sparse one); the route takes the worse direction.
  const perDirection = [];
  for (const direction of [...byDirection.keys()].sort()) {
    const byStopMap = byDirection.get(direction);
    let dirBest = null;
    for (const stop of [...byStopMap.keys()].sort()) {
      const times = byStopMap.get(stop);
      const sorted = [...times].sort((a, b) => a - b);
      const gaps = sorted.slice(1).map((t, i) => t - sorted[i]);
      const headway = gaps.length ? Math.round(median(gaps) / 60) : null;
      const candidate = { direction, stopId: stop, departures: sorted.length, headwayMinutes: headway };
      if (!dirBest || candidate.departures > dirBest.departures ||
          (candidate.departures === dirBest.departures && (candidate.headwayMinutes ?? Infinity) < (dirBest.headwayMinutes ?? Infinity))) dirBest = candidate;
    }
    if (dirBest) perDirection.push(dirBest);
  }
  let best = null;
  for (const candidate of perDirection) {
    if (!best || (candidate.headwayMinutes ?? Infinity) > (best.headwayMinutes ?? Infinity)) best = candidate;
  }
  return best ? { routeId, routeName: record?.name ?? route, dateYmd, ...best } : { routeId, routeName: record?.name ?? route, dateYmd, direction: null, stopId: null, departures: 0, headwayMinutes: null };
}

/** Frequency tier words for a headway in minutes (the plan's thresholds). */
export function tierOfHeadway(minutes) {
  if (minutes == null) return 'none';
  if (minutes <= 15) return '15-min-or-better';
  if (minutes <= 30) return '30-min-or-better';
  if (minutes <= 60) return 'hourly';
  return 'infrequent';
}

/** The next date (from `fromYmd`, within 14 days) whose weekday kind matches. */
export function nextDateOfKind(feed, fromYmd, kind) {
  const want = { weekday: [1, 2, 3, 4, 5], saturday: [6], sunday: [0] }[kind];
  for (let i = 0; i < 14; i++) {
    const ymd = addDaysYmd(fromYmd, i);
    const dow = new Date(utcMsOfYmd(ymd)).getUTCDay();
    if (want.includes(dow) && servicesOn(feed, ymd).size) return ymd;
  }
  return null;
}

/** Routes calling at a stop on a date: [{ routeId, routeName, isRail }], sorted. */
export function routesAtStop(feed, stopId, { dateYmd } = {}) {
  const services = servicesOn(feed, dateYmd);
  const seen = new Map();
  for (const e of feed.byStop.get(stopId) ?? []) {
    const trip = feed.trips.get(e.tripId);
    if (trip && services.has(trip.serviceId)) seen.set(trip.routeId, trip);
  }
  return [...seen.values()]
    .map((t) => ({ routeId: t.routeId, routeName: t.routeName, isRail: t.isRail }))
    .sort((a, b) => a.routeName.localeCompare(b.routeName) || a.routeId.localeCompare(b.routeId));
}

/**
 * Rail lines serving a station on a date, with each direction's most common
 * headsigns and terminal stop. [{ routeName, routeIds, directions: [{ direction, headsigns, terminalStopId, terminalName }] }]
 */
export function railLinesAtStation(feed, stationId, { dateYmd } = {}) {
  const services = servicesOn(feed, dateYmd);
  const stationStopIds = new Set(stationStops(feed, stationId).map((s) => s.stopId));
  const lines = new Map();
  for (const trip of feed.trips.values()) {
    if (!trip.isRail || !services.has(trip.serviceId)) continue;
    const calls = feed.byTrip.get(trip.tripId) ?? [];
    if (!calls.some((e) => stationStopIds.has(e.stopId))) continue;
    const line = lines.get(trip.routeName) ?? lines.set(trip.routeName, { routeName: trip.routeName, routeIds: new Set(), byDirection: new Map() }).get(trip.routeName);
    line.routeIds.add(trip.routeId);
    const dir = line.byDirection.get(trip.direction) ?? line.byDirection.set(trip.direction, { direction: trip.direction, headsigns: new Map(), terminalVotes: new Map() }).get(trip.direction);
    if (trip.headsign) dir.headsigns.set(trip.headsign, (dir.headsigns.get(trip.headsign) ?? 0) + 1);
    const last = calls.at(-1);
    if (last) dir.terminalVotes.set(last.stopId, (dir.terminalVotes.get(last.stopId) ?? 0) + 1);
  }
  const top = (map) => [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
  return [...lines.values()]
    .sort((a, b) => a.routeName.localeCompare(b.routeName))
    .map((line) => ({
      routeName: line.routeName,
      routeIds: [...line.routeIds].sort(),
      directions: [...line.byDirection.values()]
        .sort((a, b) => a.direction.localeCompare(b.direction))
        .map((d) => {
          const terminalStopId = top(d.terminalVotes);
          return {
            direction: d.direction,
            headsigns: [...d.headsigns.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([h]) => h),
            terminalStopId,
            terminalName: terminalStopId ? feed.stops.get(terminalStopId)?.name ?? null : null,
            terminalStation: terminalStopId ? stationOfStop(feed, terminalStopId) : null,
          };
        }),
    }));
}

/**
 * Where a route's trips end, per direction, on a service date: most common
 * headsigns and terminal stop (the last stop of the commonest trips).
 * Works for bus and rail alike. [{ direction, headsigns, terminalStopId, terminalName, terminalStation }]
 */
export function routeEnds(feed, route, { dateYmd } = {}) {
  const record = findRoute(feed, route);
  if (!record) return [];
  const services = servicesOn(feed, dateYmd);
  const byDirection = new Map();
  for (const trip of feed.trips.values()) {
    if (trip.routeId !== record.routeId || !services.has(trip.serviceId)) continue;
    const dir = byDirection.get(trip.direction) ?? byDirection.set(trip.direction, { direction: trip.direction, headsigns: new Map(), terminalVotes: new Map() }).get(trip.direction);
    if (trip.headsign) dir.headsigns.set(trip.headsign, (dir.headsigns.get(trip.headsign) ?? 0) + 1);
    const last = (feed.byTrip.get(trip.tripId) ?? []).at(-1);
    if (last) dir.terminalVotes.set(last.stopId, (dir.terminalVotes.get(last.stopId) ?? 0) + 1);
  }
  const top = (map) => [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
  return [...byDirection.values()]
    .sort((a, b) => a.direction.localeCompare(b.direction))
    .map((d) => {
      const terminalStopId = top(d.terminalVotes);
      return {
        direction: d.direction,
        headsigns: [...d.headsigns.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([h]) => h),
        terminalStopId,
        terminalName: terminalStopId ? feed.stops.get(terminalStopId)?.name ?? null : null,
        terminalStation: terminalStopId ? stationOfStop(feed, terminalStopId) : null,
      };
    });
}

/** Whether any trip calls at the station within [fromYmd, +days). */
export function stationServed(feed, stationId, { fromYmd, days = 7 } = {}) {
  const stopIds = new Set(stationStops(feed, stationId).map((s) => s.stopId));
  for (let i = 0; i < days; i++) {
    const ymd = addDaysYmd(fromYmd, i);
    const services = servicesOn(feed, ymd);
    for (const id of stopIds) {
      if ((feed.byStop.get(id) ?? []).some((e) => services.has(feed.trips.get(e.tripId)?.serviceId))) {
        return { served: true, firstDate: ymd };
      }
    }
  }
  return { served: false, firstDate: null };
}

const haversineM = (lon1, lat1, lon2, lat2) => {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
};
export { haversineM };

/** Stops within radiusM of a point, nearest first: [{ stop, metres }]. */
export function stopsWithin(feed, lon, lat, radiusM) {
  const out = [];
  for (const s of feed.stops.values()) {
    if (s.lon == null || s.lat == null) continue;
    const metres = haversineM(lon, lat, s.lon, s.lat);
    if (metres <= radiusM) out.push({ stop: s, metres: Math.round(metres) });
  }
  return out.sort((a, b) => a.metres - b.metres || a.stop.stopId.localeCompare(b.stop.stopId));
}

/**
 * Routes with a stop inside the walk radius, each with its headway in the
 * window and its next departure from the nearest stop it serves there.
 */
export function routesWithinWalk(feed, lon, lat, { radiusM = TOLERANCES.walkMetres, dateYmd, window, at = new Date() } = {}) {
  const near = stopsWithin(feed, lon, lat, radiusM);
  const byRoute = new Map();
  for (const { stop, metres } of near) {
    for (const r of routesAtStop(feed, stop.stopId, { dateYmd })) {
      const cur = byRoute.get(r.routeId);
      if (!cur || metres < cur.metres) byRoute.set(r.routeId, { ...r, stopId: stop.stopId, metres });
    }
  }
  return [...byRoute.values()]
    .map((r) => {
      const hw = windowHeadway(feed, r.routeId, { dateYmd, window, stopId: r.stopId });
      const next = nextDepartures(feed, r.stopId, { at, route: r.routeId, limit: 1 })[0] ?? null;
      return { ...r, headwayMinutes: hw.headwayMinutes, nextDeparture: next && { clock: next.clock, seconds: next.seconds, tripId: next.tripId, departure: next.departure } };
    })
    .sort((a, b) => (a.headwayMinutes ?? Infinity) - (b.headwayMinutes ?? Infinity) || a.routeName.localeCompare(b.routeName));
}

/** A rail line that serves both stations (direct ride, no change). */
export function railPathBetween(feed, fromStationId, toStationId, { dateYmd } = {}) {
  const atFrom = new Set(railLinesAtStation(feed, fromStationId, { dateYmd }).map((l) => l.routeName));
  for (const line of railLinesAtStation(feed, toStationId, { dateYmd })) {
    if (atFrom.has(line.routeName)) return { direct: true, line: line.routeName, fromStation: fromStationId, toStation: toStationId };
  }
  return { direct: false, line: null, fromStation: fromStationId, toStation: toStationId };
}

// --- GTFS-realtime (own protobuf reader; gtfs-realtime.proto field numbers) --

class ProtoReader {
  constructor(bytes, start = 0, end = bytes.length) {
    this.b = bytes; this.pos = start; this.end = end;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  varint() {
    let result = 0n; let shift = 0n; let byte;
    do {
      if (this.pos >= this.end) throw new Error('protobuf: truncated varint');
      byte = this.b[this.pos++];
      result |= BigInt(byte & 0x7f) << shift;
      shift += 7n;
    } while (byte & 0x80);
    return result;
  }
  signed() { // int32/int64: sign-extended varint, read back as a signed 32-bit value
    const v = this.varint();
    const low = Number(v & 0xffffffffn);
    return low >= 2 ** 31 ? low - 2 ** 32 : low;
  }
  slice() {
    const len = Number(this.varint());
    if (this.pos + len > this.end) throw new Error('protobuf: truncated field');
    const range = [this.pos, this.pos + len];
    this.pos += len;
    return range;
  }
  string() { const [s, e] = this.slice(); return new TextDecoder().decode(this.b.subarray(s, e)); }
  float() { const v = this.view.getFloat32(this.pos, true); this.pos += 4; return v; }
  skip(type) {
    if (type === 0) this.varint();
    else if (type === 1) this.pos += 8;
    else if (type === 2) this.slice();
    else if (type === 5) this.pos += 4;
    else throw new Error(`protobuf: unknown wire type ${type}`);
  }
  each(field) {
    while (this.pos < this.end) {
      const tag = Number(this.varint());
      const before = this.pos;
      field(tag >>> 3, tag & 7, this);
      if (this.pos === before) this.skip(tag & 7);
    }
  }
  message(read) { const [s, e] = this.slice(); return read(new ProtoReader(this.b, s, e)); }
}

const rtTrip = (r) => {
  const t = {};
  r.each((n, _, rd) => {
    if (n === 1) t.tripId = rd.string();
    else if (n === 5) t.routeId = rd.string();
    else if (n === 6) t.direction = Number(rd.varint());
    else if (n === 3) t.startDate = rd.string();
  });
  return t;
};
const rtTranslated = (r) => {
  const texts = [];
  r.each((n, _, rd) => {
    if (n !== 1) return;
    const t = {};
    rd.message((inner) => inner.each((m, __, x) => {
      if (m === 1) t.text = x.string();
      else if (m === 2) t.language = x.string();
    }));
    texts.push(t);
  });
  return (texts.find((t) => !t.language || t.language.startsWith('en')) ?? texts[0])?.text ?? '';
};
const rtEvent = (r) => {
  const e = {};
  r.each((n, _, rd) => {
    if (n === 1) e.delay = rd.signed();
    else if (n === 2) e.time = Number(rd.varint());
  });
  return e;
};
const rtStopTimeUpdate = (r) => {
  const u = {};
  r.each((n, _, rd) => {
    if (n === 1) u.sequence = Number(rd.varint());
    else if (n === 4) u.stopId = rd.string();
    else if (n === 2) u.arrival = rd.message(rtEvent);
    else if (n === 3) u.departure = rd.message(rtEvent);
    else if (n === 5) u.relationship = Number(rd.varint());
  });
  return u;
};
const rtTripUpdate = (r) => {
  const u = { stops: [] };
  r.each((n, _, rd) => {
    if (n === 1) u.trip = rd.message(rtTrip);
    else if (n === 2) u.stops.push(rd.message(rtStopTimeUpdate));
    else if (n === 4) u.timestamp = Number(rd.varint());
    else if (n === 5) u.delay = rd.signed();
  });
  return u;
};
const rtSelector = (r) => {
  const e = {};
  r.each((n, _, rd) => {
    if (n === 2) e.routeId = rd.string();
    else if (n === 4) e.tripId = rd.message(rtTrip).tripId;
    else if (n === 5) e.stopId = rd.string();
    else if (n === 1) e.agencyId = rd.string();
  });
  return e;
};
const rtAlert = (r) => {
  const a = { periods: [], entities: [] };
  r.each((n, _, rd) => {
    if (n === 1) a.periods.push(rd.message((inner) => {
      const p = {};
      inner.each((m, __, x) => { if (m === 1) p.start = Number(x.varint()); else if (m === 2) p.end = Number(x.varint()); });
      return p;
    }));
    else if (n === 5) a.entities.push(rd.message(rtSelector));
    else if (n === 6) a.cause = Number(rd.varint());
    else if (n === 7) a.effect = Number(rd.varint());
    else if (n === 10) a.header = rd.message(rtTranslated);
    else if (n === 11) a.description = rd.message(rtTranslated);
  });
  return a;
};
const rtVehicle = (r) => {
  const v = {};
  r.each((n, _, rd) => {
    if (n === 1) v.trip = rd.message(rtTrip);
    else if (n === 7) v.stopId = rd.string();
    else if (n === 5) v.timestamp = Number(rd.varint());
    else if (n === 3) v.stopSequence = Number(rd.varint());
  });
  return v;
};

/** Decode a GTFS-realtime FeedMessage: { header: {timestamp}, entities: [...] }. */
export function decodeRtFeed(bytes) {
  const feed = { header: {}, entities: [] };
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  new ProtoReader(buf).each((n, _, rd) => {
    if (n === 1) feed.header = rd.message((r) => {
      const h = {};
      r.each((m, __, x) => { if (m === 3) h.timestamp = Number(x.varint()); else if (m === 1) h.version = x.string(); });
      return h;
    });
    else if (n === 2) {
      const e = {};
      rd.message((inner) => inner.each((m, __, x) => {
        if (m === 1) e.id = x.string();
        else if (m === 3) e.tripUpdate = x.message(rtTripUpdate);
        else if (m === 4) e.vehicle = x.message(rtVehicle);
        else if (m === 5) e.alert = x.message(rtAlert);
      }));
      feed.entities.push(e);
    }
  });
  return feed;
}

/** Download and decode one realtime feed file ('Alerts.pb', 'TripUpdate.pb', ...). */
export async function loadRtFeed(name, { base = RT_FEED_BASE, fetchImpl = fetch } = {}) {
  return decodeRtFeed(await fetchBytes(base + name, fetchImpl));
}

const alertIsActive = (alert, atSec) =>
  !alert.periods.length || alert.periods.some((p) => (p.start ?? 0) <= atSec && (p.end === undefined || atSec < p.end));

/**
 * Alerts active at `at` (epoch seconds) affecting a route: matched by the
 * alert's entity selectors against GTFS route ids and rider names (realtime
 * route ids are learned from trip ids, never assumed to equal GTFS names).
 * With no route filter, all active alerts.
 */
export function alertsForRoute(rtFeed, feed, { route = null, at = new Date() } = {}) {
  const atSec = Math.floor((at instanceof Date ? at.getTime() : at) / 1000);
  const record = route ? findRoute(feed, route) : null;
  const tripRoute = (tripId) => feed.trips.get(tripId)?.routeId;
  const out = [];
  for (const e of rtFeed?.entities ?? []) {
    const alert = e.alert;
    if (!alert || !alertIsActive(alert, atSec)) continue;
    if (route) {
      const hit = alert.entities.some((sel) =>
        (sel.routeId && (sel.routeId === record?.routeId || sel.tripId && tripRoute(sel.tripId) === record?.routeId)) ||
        (sel.tripId && record && tripRoute(sel.tripId) === record.routeId) ||
        (sel.routeId && sel.routeId === record?.name));
      if (!hit && alert.entities.length) continue;
      if (!hit && !alert.entities.length) continue; // system-wide alert read with no selectors: not route-specific
    }
    out.push({ id: e.id, header: alert.header ?? '', description: alert.description ?? '', cause: alert.cause ?? null, effect: alert.effect ?? null, entities: alert.entities });
  }
  return out;
}

/**
 * Realtime departure prediction for one trip at one stop, from TripUpdates:
 * the feed's absolute time if given, else the scheduled time plus delay.
 * Returns a Date or null when the feed says nothing about it.
 */
export function predictedDeparture(rtFeed, feed, { tripId, stopId, scheduledDeparture } = {}) {
  for (const e of rtFeed?.entities ?? []) {
    const update = e.tripUpdate;
    if (!update?.trip?.tripId || update.trip.tripId !== tripId) continue;
    const stop = update.stops.find((s) => s.stopId === stopId);
    const event = stop?.departure ?? stop?.arrival;
    if (event?.time) return new Date(event.time * 1000);
    const delay = event?.delay ?? update.delay;
    if (delay != null && scheduledDeparture) return new Date(scheduledDeparture.getTime() + delay * 1000);
    if (stop) return scheduledDeparture ?? null;
  }
  return null;
}

/** Trip ids a realtime feed reports for a GTFS route (either naming). */
export function rtTripIdsForRoute(rtFeed, feed, route) {
  const record = findRoute(feed, route);
  if (!record) return [];
  const ids = new Set();
  for (const e of rtFeed?.entities ?? []) {
    const t = e.tripUpdate?.trip ?? e.vehicle?.trip;
    if (!t) continue;
    if (t.tripId && feed.trips.get(t.tripId)?.routeId === record.routeId) ids.add(t.tripId);
    else if (t.routeId === record.routeId || t.routeId === record.name) ids.add(t.tripId ?? t.routeId);
  }
  return [...ids].sort();
}

// --- ArcGIS facilities (read directly; layer discovered from RTD's map) ----

async function fetchJson(url, fetchImpl = fetch) {
  const res = await fetchImpl(url, { headers: { 'user-agent': 'rtd-journeys answer key' } });
  if (!res.ok) throw new Error(`downloading ${url}: ${res.status}`);
  const body = await res.json();
  if (body?.error) throw new Error(`${url}: ${body.error.message ?? JSON.stringify(body.error)}`);
  return body;
}

async function portalItem(portal, id, fetchImpl) {
  const base = `${portal.replace(/\/$/, '')}/sharing/rest/content/items/${id}`;
  const [info, data] = await Promise.all([
    fetchJson(`${base}?f=json`, fetchImpl),
    fetchJson(`${base}/data?f=json`, fetchImpl).catch(() => ({})),
  ]);
  return { info, data };
}

/**
 * Find RTD's facilities layer by following the public Experience item to its
 * web map, as a reader of ArcGIS would — the answer key lists no layer URL
 * and imports no build discovery code. Returns { url, name, fields }.
 */
export async function discoverFacilitiesLayer({ portal = ARCGIS_PORTAL, experienceId = ARCGIS_EXPERIENCE_ID, fetchImpl = fetch } = {}) {
  const experience = await portalItem(portal, experienceId, fetchImpl);
  const maps = Object.values(experience.data.dataSources ?? {}).filter((d) => d.type === 'WEB_MAP');
  if (maps.length !== 1) throw new Error(`expected one web map in the Experience, found ${maps.length}`);
  const webmap = await portalItem(maps[0].portalUrl ?? portal, maps[0].itemId, fetchImpl);
  const urls = [];
  (function walk(layers) {
    for (const layer of layers ?? []) {
      walk(layer.layers);
      if (layer.layerType === 'ArcGISFeatureLayer' && layer.url) urls.push(layer.url.replace(/\/$/, ''));
    }
  })(webmap.data.operationalLayers);
  for (const url of [...new Set(urls)]) {
    const meta = await fetchJson(`${url}?f=json`, fetchImpl).catch(() => null);
    const haystack = `${meta?.name ?? ''} ${meta?.description ?? ''}`;
    if (/facilit/i.test(haystack)) return { url, name: meta.name, fields: (meta.fields ?? []).map((f) => f.name) };
  }
  throw new Error('no facilities layer found in RTD\'s web map');
}

const pickField = (attrs, patterns) => {
  for (const p of patterns) {
    const key = Object.keys(attrs).find((k) => p.test(k));
    if (key && attrs[key] != null && attrs[key] !== '') return attrs[key];
  }
  return null;
};

/** Normalize ArcGIS facility features (GeoJSON or Esri JSON) to { name, spaces, lon, lat }. */
export function normalizeFacilities(features = []) {
  return features.map((f) => {
    const attrs = f.attributes ?? f.properties ?? {};
    const geom = f.geometry ?? {};
    const lon = num(geom.x ?? (geom.coordinates ? geom.coordinates[0] : undefined) ?? attrs.LONGITUDE ?? attrs.longitude);
    const lat = num(geom.y ?? (geom.coordinates ? geom.coordinates[1] : undefined) ?? attrs.LATITUDE ?? attrs.latitude);
    const spaces = pickField(attrs, [/^AUTOS$/i, /^SPACES?$/i, /PARKING.*(CAPACITY|SPACES?)/i, /^CAPACITY$/i]);
    return {
      name: String(pickField(attrs, [/^NAME$/i, /FACILITY.*NAME/i, /^TITLE$/i]) ?? 'unnamed facility'),
      spaces: spaces == null ? null : Number(spaces),
      lon, lat, attrs,
    };
  }).filter((f) => f.lon != null && f.lat != null);
}

/** Download every facility from a layer URL (paged, 1=1). */
export async function fetchFacilities(layerUrl, { fetchImpl = fetch } = {}) {
  const base = layerUrl.replace(/\/$/, '');
  const meta = await fetchJson(`${base}?f=json`, fetchImpl).catch(() => ({}));
  const pageSize = meta.maxRecordCount ?? 1000;
  const oid = meta.objectIdField ?? 'OBJECTID';
  const { count } = await fetchJson(`${base}/query?where=1%3D1&returnCountOnly=true&f=json`, fetchImpl);
  const features = [];
  for (let offset = 0; offset < count; offset += pageSize) {
    const body = await fetchJson(
      `${base}/query?${new URLSearchParams({
        where: '1=1', f: 'geojson', outFields: '*', outSR: '4326',
        orderByFields: oid, resultOffset: String(offset), resultRecordCount: String(pageSize),
      })}`, fetchImpl);
    features.push(...(body.features ?? []));
  }
  return normalizeFacilities(features);
}

/** Facilities within radiusM of a point (default: all, nearest first). */
export function facilitiesNear(facilities, lon, lat, { radiusM = Infinity } = {}) {
  return facilities
    .map((f) => ({ ...f, metres: Math.round(haversineM(lon, lat, f.lon, f.lat)) }))
    .filter((f) => f.metres <= radiusM)
    .sort((a, b) => a.metres - b.metres || a.name.localeCompare(b.name));
}

// --- Grading ------------------------------------------------------------------

const norm = (v) => String(v ?? '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Facility-name identity by distinctive tokens (Run 3, the facilities
 * analogue of `matchTerminalEnds`): cards drop generic suffixes riders
 * never read as part of the name ("41st / Fox" for the feed's
 * "41st / Fox Station"), so generic words (station, transit center,
 * park-n-ride, lot) are removed and the remaining token sets must be
 * equal and non-empty. A dropped distinctive token, an invented lot, or
 * generic words alone do not match.
 */
const FACILITY_GENERIC = new Set(['station', 'transit', 'center', 'park', 'n', 'ride', 'lot']);
function facilityNameTokens(name) {
  return new Set(norm(name).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter((w) => w && !FACILITY_GENERIC.has(w)));
}
export function matchFacilityName(got, expectedName) {
  const a = facilityNameTokens(got);
  const b = facilityNameTokens(expectedName);
  if (!a.size || !b.size) return false;
  return a.size === b.size && [...a].every((w) => b.has(w));
}
const asSet = (xs) => new Set((Array.isArray(xs) ? xs : xs == null ? [] : [xs]).map(norm).filter(Boolean));

/**
 * The name prefixes that stand for one service: a prefix under which every
 * GTFS route has the same route_long_name, and which two or more published
 * names share (a lone route has no family). The map draws a family as one line
 * under the part its members' names share -- FF for FF1 to FF5 (DESIGN,
 * "Routes are matched between ArcGIS and GTFS") -- so a rider can only answer
 * "FF". A prefix shared by different services ("0" over 0, 0B and 0L; "15"
 * over 15 and 15L) is never coherent, so a family name can never stand for a
 * route that is not its own service. Derived from the feed alone: `routes` is
 * an iterable of { name, longName } (buildFeed's feed.routes values).
 */
export function coherentRoutePrefixes(routes) {
  const at = new Map(); // prefix -> { longs: Set(route_long_name), names: Set(route name) }
  for (const r of routes ?? []) {
    const name = norm(r?.name ?? r?.route_short_name ?? r?.routeId);
    const long = norm(r?.longName ?? r?.route_long_name);
    for (let i = 1; i <= name.length; i++) {
      const p = name.slice(0, i);
      const e = at.get(p) ?? at.set(p, { longs: new Set(), names: new Set() }).get(p);
      e.longs.add(long);
      e.names.add(name);
    }
  }
  // Two or more published names under one long name: a lone route's shorter
  // prefix ("1" over only "10") is not a family name.
  return [...at].filter(([, e]) => e.longs.size === 1 && e.names.size >= 2).map(([p]) => p).sort();
}

function verdict(ok, task, detail) {
  return { verdict: ok ? 'right' : 'wrong', taskId: task.id, kind: task.check?.kind ?? null, severity: ok ? null : SEVERITY[task.check?.kind] ?? 'false information', ...detail };
}

// --- terminal-station identity for `line-ends` (Run 1 finding, #333) --------
// A card names a terminal in the form riders read ("Jeffco", "Mineral",
// "124th – Eastlake"); GTFS names the same station in full
// ("Jeffco Government Center Station", "Littleton / Mineral Ave Station").
// Grading by raw headsign string therefore fails a substantively right
// card. When the key carries terminal identities, grade by identity:
// a rider string names a terminal when its distinctive tokens are
// contained in (or contain) one of that terminal's GTFS names, and every
// terminal must be named exactly once. A string matching zero or two
// terminals, a dropped terminal, or a duplicated one all fail.

/** Distinctive tokens of a place name: dash variants unified, line prefixes ("W-Line to …"), track numbers, direction suffixes and the generic "station" dropped. */
export function endTokens(text) {
  let toks = String(text ?? '').toLowerCase()
    .replace(/[–—−]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/).filter(Boolean);
  if (toks.length > 2 && toks[1] === 'line') toks = toks.slice(toks[2] === 'to' ? 3 : 2);
  toks = toks.filter((t, i, arr) => t !== 'track' && !(i > 0 && arr[i - 1] === 'track'));
  if (toks.at(-1) === 'bound') {
    toks = toks.slice(0, -1);
    if (toks.at(-1)?.length === 1) toks = toks.slice(0, -1);
  }
  return new Set(toks.filter((t) => t !== 'station'));
}

const isSubset = (a, b) => [...a].every((t) => b.has(t));

/**
 * Match rider `gotList` (name strings) against expected terminal
 * identities `terminals` ([{ id, name, names }]). Returns
 * { ok, missing, extra, ambiguous, identified } with missing/identified
 * as terminal labels and extra/ambiguous as the rider's own strings.
 */
export function matchTerminalEnds(gotList, terminals) {
  const prepared = (terminals ?? []).map((t) => {
    // A "via …" headsign alias describes routing, not the terminal's
    // name: its tokens must not make another terminal's plain name
    // ("Evans") ambiguous with this one (Run 3 exploration, route 21).
    const aliases = t.names ?? [t.name ?? t.stationName];
    const usable = aliases.filter((n) => !/\bvia\b/i.test(String(n)));
    return {
      id: t.id ?? t.stationId ?? t.name,
      label: t.name ?? t.stationName ?? t.id ?? t.stationId ?? '',
      tokenSets: (usable.length ? usable : aliases).map(endTokens).filter((s) => s.size),
    };
  });
  const identified = [];
  const extra = [];
  const ambiguous = [];
  for (const raw of gotList) {
    const toks = endTokens(raw);
    const hits = toks.size
      ? prepared.filter((p) => p.tokenSets.some((a) => isSubset(toks, a) || isSubset(a, toks)))
      : [];
    if (hits.length === 1) identified.push(hits[0].id);
    else {
      extra.push(raw);
      if (hits.length > 1) ambiguous.push(raw);
    }
  }
  const seen = new Set();
  const duplicated = identified.filter((id) => (seen.has(id) ? true : (seen.add(id), false)));
  const missing = prepared.filter((p) => !seen.has(p.id)).map((p) => p.label);
  return {
    ok: !extra.length && !missing.length && !duplicated.length,
    missing, extra, ambiguous,
    identified: [...seen],
    duplicated: duplicated.map((id) => prepared.find((p) => p.id === id)?.label).filter(Boolean),
  };
}

/**
 * Grade one rider answer against the answer key's expected value.
 * `task` is a generated task spec ({ id, check: { kind, ... } }, see tasks.mjs);
 * `answer` is what the simulated rider said, in the shape README documents
 * per kind. A missing/empty answer is 'unanswered', never silently right.
 * Returns { verdict: 'right'|'wrong'|'unanswered'|'not-gradable', expected, got, detail, severity }.
 */
export function gradeAnswer(task, answer) {
  const kind = task?.check?.kind;
  const expected = task?.expected ?? null;
  const unanswered = { verdict: 'unanswered', taskId: task?.id, kind, severity: null, expected, got: answer ?? null, detail: 'no answer given' };
  if (!task || !kind) return { ...unanswered, verdict: 'not-gradable', detail: 'task has no answer-key check' };
  if (answer == null || answer === '' || (Array.isArray(answer) && !answer.length && kind !== 'alerts')) return unanswered;

  switch (kind) {
    case 'composite': {
      // check.parts: [{ kind, from }] — grade answer[from] against expected[from]
      // with the part's own grader; right only when every part is right.
      const parts = task.check.parts ?? [];
      if (!parts.length) return { verdict: 'not-gradable', taskId: task.id, kind, severity: null, expected, got: answer, detail: 'composite task has no parts' };
      const results = parts.map((part) => {
        // `line-ends` parts grade by terminal identity when the key carries
        // it alongside the raw headsign list (expected.terminals).
        const subExpected = part.kind === 'line-ends' && expected?.terminals
          ? { terminals: expected.terminals, ends: expected?.[part.from] }
          : expected?.[part.from];
        const sub = gradeAnswer(
          { id: task.id, check: { kind: part.kind }, expected: subExpected },
          typeof answer === 'object' ? answer[part.from] : undefined,
        );
        return { from: part.from, kind: part.kind, verdict: sub.verdict, detail: sub.detail ?? null };
      });
      const ok = results.every((r) => r.verdict === 'right');
      const anyWrong = results.some((r) => r.verdict === 'wrong');
      const anyUnanswered = results.some((r) => r.verdict === 'unanswered');
      return {
        verdict: ok ? 'right' : anyWrong ? 'wrong' : anyUnanswered ? 'unanswered' : 'not-gradable',
        taskId: task.id, kind, severity: ok ? null : 'false information', parts: results, expected, got: answer,
      };
    }
    case 'next-departure':
    case 'last-departure': {
      const gotText = typeof answer === 'object' ? (answer.clock ?? answer.departure ?? answer.time) : answer;
      if (!gotText) return unanswered;
      const gotSec = typeof gotText === 'number' ? gotText : gtfsSeconds(String(gotText).includes(':') ? String(gotText) : '0:00');
      const expSec = expected?.seconds;
      if (expSec == null) return { verdict: 'not-gradable', taskId: task.id, kind, severity: null, expected, got: answer, detail: 'answer key found no such departure' };
      // A rider reads a clock, and a card says "12:10am" for an after-midnight trip GTFS writes as
      // 24:10: when the key's time is past midnight, also compare against its clock within the day.
      // (Only then: wrapping two ordinary times would let 23:59 and 00:01 pass as two minutes.)
      const day = 24 * 3600;
      const diff = expSec >= day ? Math.min(Math.abs(gotSec - expSec), Math.abs(gotSec - (expSec % day))) : Math.abs(gotSec - expSec);
      return { ...verdict(diff <= TOLERANCES.departureSeconds, task, { diffSeconds: diff }), expected, got: answer };
    }
    case 'headway-minutes': {
      const got = Number(typeof answer === 'object' ? answer.headwayMinutes ?? answer.minutes : answer);
      if (!Number.isFinite(got)) return unanswered;
      const exp = typeof expected === 'number' ? expected : expected?.headwayMinutes;
      if (exp == null) return { verdict: 'not-gradable', taskId: task.id, kind, severity: null, expected, got: answer, detail: 'route does not run in that window' };
      return { ...verdict(Math.abs(got - exp) <= TOLERANCES.headwayMinutes(exp), task, { diffMinutes: got - exp }), expected, got: answer };
    }
    case 'headway-tier': {
      const gotText = typeof answer === 'object' ? (answer.tier ?? answer.headwayMinutes ?? answer.minutes) : answer;
      if (gotText == null || gotText === '') return unanswered;
      const gotTier = typeof gotText === 'number' ? tierOfHeadway(gotText) : normTier(String(gotText));
      const expTier = typeof expected === 'string' ? normTier(expected) : (expected?.tier ?? tierOfHeadway(expected?.headwayMinutes));
      return { ...verdict(gotTier !== null && gotTier === expTier, task, { gotTier, expectedTier: expTier }), expected, got: answer };
    }
    case 'route-list': {
      const got = asSet(Array.isArray(answer) ? answer : typeof answer === 'string' ? [answer] : answer.routes ?? answer.lines ?? answer.route ?? answer.line);
      if (!got.size) return unanswered;
      const exp = asSet(expected?.routes ?? expected?.lines ?? expected);
      // The map draws a family as one line under the part its members' names
      // share (FF for FF1 to FF5), so a family name and its variant subname are
      // the same service. `familyPrefixes` (tasks.mjs, from GTFS alone) holds
      // only prefixes under which every route is one service, so "0" never
      // stands for 0B, nor "15" for 15L.
      const family = new Set((expected?.familyPrefixes ?? []).map(norm));
      const same = (a, b) => a === b ||
        (a.length < b.length && family.has(a) && b.startsWith(a)) ||
        (b.length < a.length && family.has(b) && a.startsWith(b));
      const missing = [...exp].filter((e) => ![...got].some((g) => same(e, g)));
      const extra = [...got].filter((g) => ![...exp].some((e) => same(g, e)));
      return { ...verdict(!missing.length && !extra.length, task, { missing, extra }), expected, got: answer };
    }
    case 'line-ends': {
      const gotList = Array.isArray(answer) ? answer : typeof answer === 'string' ? [answer] : answer.ends ?? answer.terminals ?? answer.headsigns ?? answer.end;
      if (!Array.isArray(gotList) || !gotList.filter(Boolean).length) return unanswered;
      const terminals = expected?.terminals ?? expected?.terminalStations;
      if (Array.isArray(terminals) && terminals.length) {
        const m = matchTerminalEnds(gotList.filter(Boolean), terminals);
        return { ...verdict(m.ok, task, { missing: m.missing, extra: m.extra, ambiguous: m.ambiguous, duplicated: m.duplicated, identified: m.identified }), expected, got: answer };
      }
      const got = asSet(gotList);
      if (!got.size) return unanswered;
      const exp = asSet(expected?.ends ?? expected?.terminals ?? expected);
      const missing = [...exp].filter((r) => !got.has(r));
      const extra = [...got].filter((r) => !exp.has(r));
      return { ...verdict(!missing.length && !extra.length, task, { missing, extra }), expected, got: answer };
    }
    case 'alerts': {
      const claims = Array.isArray(answer) ? answer : (answer.alerts ?? (answer.header ? [answer.header] : answer.none ? [] : null));
      if (claims == null) return unanswered;
      const exp = expected?.alerts ?? [];
      if (!exp.length) {
        return { ...verdict(!claims.length, task, { claimed: claims.length }), expected, got: answer };
      }
      if (!claims.length) return { ...verdict(false, task, { detail: 'said no alert; the feed has one active' }), expected, got: answer };
      const expNorm = exp.map((a) => norm(a.header));
      const hit = claims.some((c) => expNorm.some((h) => h && (norm(c).includes(h) || h.includes(norm(c)))));
      return { ...verdict(hit, task, { matchedHeader: hit }), expected, got: answer };
    }
    case 'station-served':
    case 'yes-no': {
      const got = typeof answer === 'object' ? (answer.served ?? answer.answer ?? answer.yes) : answer;
      if (got == null || got === '') return unanswered;
      const gotBool = got === true || norm(got) === 'yes' || norm(got) === 'served' || norm(got) === 'true';
      const expBool = typeof expected === 'boolean' ? expected : Boolean(expected?.served ?? expected?.answer ?? expected?.yes);
      return { ...verdict(gotBool === expBool, task, { gotBool, expectedBool: expBool }), expected, got: answer };
    }
    case 'rail-path': {
      const obj = typeof answer === 'string' ? { answer } : answer;
      if (!obj || typeof obj !== 'object') return unanswered;
      const text = norm(obj.answer ?? obj.line ?? obj.route ?? '');
      const saysNoDirect = obj.direct === false || text.startsWith('no ') || text === 'none' || text.includes('no direct');
      const gotLine = saysNoDirect ? '' : norm(obj.line ?? obj.route ?? text);
      if (!gotLine && !saysNoDirect) return unanswered;
      const expDirect = Boolean(expected?.direct);
      const ok = expDirect ? gotLine === norm(expected.line) : saysNoDirect;
      return { ...verdict(ok, task, { gotLine: obj.line ?? null, expectedLine: expected?.line ?? null }), expected, got: answer };
    }
    case 'url-roundtrip': {
      const expView = expected?.view ?? expected;
      const gotCentre = typeof answer === 'object' ? (answer.centre ?? answer.center) : null;
      const gotZoom = typeof answer === 'object' ? Number(answer.zoom) : NaN;
      if (!Array.isArray(gotCentre) || !Number.isFinite(gotZoom) || !Array.isArray(expView?.centre)) return unanswered;
      const metres = Math.round(haversineM(expView.centre[0], expView.centre[1], gotCentre[0], gotCentre[1]));
      const zoomDiff = Math.abs(gotZoom - expView.zoom);
      return { ...verdict(metres <= TOLERANCES.shareCentreMetres && zoomDiff <= TOLERANCES.shareZoom, task, { centreMetres: metres, zoomDiff }), expected, got: answer };
    }
    case 'facilities': {
      if (typeof answer !== 'object') return unanswered;
      const gotName = norm(answer.name);
      if (!gotName) return unanswered;
      const nameOk = matchFacilityName(answer.name, expected?.name ?? '');
      const spacesOk = expected?.spaces == null || answer.spaces == null || Number(answer.spaces) === Number(expected.spaces);
      return { ...verdict(nameOk && spacesOk, task, { gotName: answer.name, expectedName: expected?.name ?? null }), expected, got: answer };
    }
    default:
      return { verdict: 'not-gradable', taskId: task.id, kind, severity: null, expected, got: answer, detail: `no grader for kind ${kind} (harness-graded)` };
  }
}

function normTier(text) {
  const t = norm(text);
  if (/15/.test(t) && /or better|frequent/.test(t)) return '15-min-or-better';
  if (/15/.test(t)) return '15-min-or-better';
  if (/30/.test(t)) return '30-min-or-better';
  if (/none|no service/.test(t)) return 'none';
  if (/infrequent|hourly|60/.test(t)) return t.includes('infrequent') ? 'infrequent' : 'hourly';
  return null;
}
