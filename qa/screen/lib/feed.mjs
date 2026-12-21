// Read RTD's GTFS feed on its own, for the truth check (qa/screen/truth.mjs).
//
// Nothing from the build's network logic is used here (scripts/lib/stations.mjs,
// stretches.mjs, forks.mjs and the like): routes, stations, order and end
// stations are worked out below straight from the feed's own files, so a
// mistake in the build cannot also be a mistake in the check. Only the zip
// unpacking and the CSV reader are shared, and the build's service window
// (WINDOW_DAYS), so the check looks at exactly the days the drawing carries.
//
//   feed zip -> readFeedZip() -> { 'routes.txt': text, ... }
//   texts    -> buildFeed()   -> the feed as the check sees it
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { unzipSync } from 'fflate';
import { csvRows, readCsv } from '../../../scripts/lib/gtfs.mjs';
import { WINDOW_DAYS } from '../../../scripts/lib/stations.mjs';

// The feed's address is the build's (scripts/build-data.mjs). RTD_GTFS_ZIP names a local copy instead.
export const FEED_URL = 'https://www.rtd-denver.com/files/gtfs/google_transit.zip';
const NEEDED = ['routes.txt', 'trips.txt', 'stop_times.txt', 'stops.txt', 'calendar.txt', 'calendar_dates.txt', 'feed_info.txt'];

const base = (name) => name.split('/').pop();

/** Unpack a feed zip (bytes) into { 'routes.txt': text, ... } and say what it was. */
export function readFeedZip(bytes) {
  const zipped = unzipSync(bytes, { filter: (f) => NEEDED.includes(base(f.name)) });
  const decoder = new TextDecoder();
  const texts = Object.fromEntries(Object.entries(zipped).map(([name, data]) => [base(name), decoder.decode(data)]));
  for (const file of ['routes.txt', 'trips.txt', 'stop_times.txt', 'stops.txt']) {
    if (!texts[file]) throw new Error(`the feed has no ${file}`);
  }
  return { texts, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length };
}

/**
 * Get the feed: RTD_GTFS_ZIP if set, else download the published one. The
 * download is kept under qa/.scratch/screen/feed/ (replaced each run, so a
 * copy never passes for what RTD publishes now).
 */
export async function loadFeedZip({ url = FEED_URL, file = process.env.RTD_GTFS_ZIP, cacheDir } = {}) {
  let bytes, source;
  if (file) {
    bytes = new Uint8Array(await readFile(file));
    source = `file ${file}`;
  } else {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`downloading the feed: ${res.status}`);
    bytes = new Uint8Array(await res.arrayBuffer());
    source = url;
    if (cacheDir) {
      await mkdir(cacheDir, { recursive: true });
      await writeFile(path.join(cacheDir, 'google_transit.zip'), bytes);
    }
  }
  return { ...readFeedZip(bytes), source, local: Boolean(file) };
}

// --- dates -----------------------------------------------------------------

const DAY_FIELDS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const toDate = (ymd) => new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8)));
const toYmd = (d) => d.toISOString().slice(0, 10).replaceAll('-', '');

/** The n dates (YYYYMMDD) starting at `from` (YYYYMMDD). */
export function datesFrom(from, n) {
  const start = toDate(from);
  return Array.from({ length: n }, (_, i) => toYmd(new Date(start.getTime() + i * 86400000)));
}

/** service_id -> how many of `dates` it runs on (calendar.txt, then calendar_dates.txt exceptions). */
export function serviceDays(calendar, calendarDates, dates) {
  const days = new Map();
  const add = (id) => days.set(id, (days.get(id) ?? 0) + 1);
  for (const date of dates) {
    const on = new Set();
    const dow = DAY_FIELDS[toDate(date).getUTCDay()];
    for (const c of calendar) if (c[dow] === '1' && c.start_date <= date && date <= c.end_date) on.add(c.service_id);
    for (const e of calendarDates) {
      if (e.date !== date) continue;
      if (e.exception_type === '1') on.add(e.service_id);
      else if (e.exception_type === '2') on.delete(e.service_id);
    }
    for (const id of on) add(id);
  }
  return days;
}

// --- routes ----------------------------------------------------------------

// GTFS route_type values that are rail: the basic ones and the extended ranges.
export const isRailType = (t) => {
  const n = Number(t);
  return [0, 1, 2, 5, 7, 11, 12].includes(n) || (n >= 100 && n < 200) || (n >= 400 && n < 500) || (n >= 900 && n < 1000);
};

/** What riders call a route: its short name, else its id. */
export const routeName = (r) => r.route_short_name || r.route_id;

const mostCommon = (counts) => {
  let best = null;
  for (const [key, n] of counts) if (!best || n > best.n) best = { key, n };
  return best;
};

/**
 * The feed as the check needs it.
 *   texts  { 'routes.txt': text, ... }
 *   today  YYYYMMDD, the first of the `days` dates looked at (default: the
 *          build's service window, WINDOW_DAYS)
 * Returns
 *   info      feed_info.txt's version and dates
 *   dates     the dates looked at
 *   stations  station id -> { id, name, points: [[lon, lat], ...] }  (a stop with a
 *             parent_station counts as part of the parent; points are the parent's and its stops')
 *   lines     rail line name -> { name, routeIds, trips, patterns, common, served }
 *               trips     trip-days in the window
 *               patterns  direction -> [{ stations: [id, ...], n }] most common first
 *               common    direction -> the most common pattern's station ids, in order
 *               served    Set of station ids any pattern calls at
 *   bus       Set of non-rail route names with trips in the window
 */
export function buildFeed(texts, { today, days = WINDOW_DAYS } = {}) {
  const routes = readCsv(texts['routes.txt']);
  const trips = readCsv(texts['trips.txt']);
  const stops = readCsv(texts['stops.txt']);
  const calendar = readCsv(texts['calendar.txt'] ?? '');
  const calendarDates = readCsv(texts['calendar_dates.txt'] ?? '');
  const infoRow = readCsv(texts['feed_info.txt'] ?? '')[0] ?? {};
  const info = { version: infoRow.feed_version ?? null, start: infoRow.feed_start_date ?? null, end: infoRow.feed_end_date ?? null };

  const dates = datesFrom(today, days);
  const running = serviceDays(calendar, calendarDates, dates);

  // Stations: a stop's station is its parent if it has one, else itself.
  const stationOf = (stop) => stop.parent_station || stop.stop_id;
  const stopById = new Map(stops.map((s) => [s.stop_id, s]));
  const stations = new Map();
  const place = (id, name, lon, lat) => {
    if (!stations.has(id)) stations.set(id, { id, name, points: [] });
    if (Number.isFinite(lon) && Number.isFinite(lat) && (lon || lat)) stations.get(id).points.push([lon, lat]);
  };
  for (const s of stops) {
    const id = stationOf(s);
    const parent = stopById.get(id);
    place(id, parent?.stop_name ?? s.stop_name, parseFloat(s.stop_lon), parseFloat(s.stop_lat));
  }

  const routeById = new Map(routes.map((r) => [r.route_id, r]));
  const railRoute = (id) => {
    const r = routeById.get(id);
    return r && isRailType(r.route_type) ? r : null;
  };

  // Trips with service in the window, and what they are worth (days run).
  const worth = new Map(); // trip_id -> { name, dir, days } for rail trips
  const bus = new Set();
  for (const t of trips) {
    const d = running.get(t.service_id);
    if (!d) continue;
    const r = routeById.get(t.route_id);
    if (!r) continue;
    if (isRailType(r.route_type)) worth.set(t.trip_id, { name: routeName(r), dir: t.direction_id || '0', days: d });
    else bus.add(routeName(r));
  }

  // Each rail trip's stops, in order, as stations (a stop called twice in a row counts once).
  const rows = csvRows(texts['stop_times.txt']);
  const head = rows.next().value ?? [];
  const col = Object.fromEntries(head.map((h, i) => [h, i]));
  const calls = new Map();
  for (const row of rows) {
    const id = row[col.trip_id];
    if (!worth.has(id)) continue;
    if (!calls.has(id)) calls.set(id, []);
    calls.get(id).push([Number(row[col.stop_sequence]), row[col.stop_id]]);
  }

  const lines = new Map();
  const counts = new Map(); // line -> dir -> Map(patternKey -> trip-days)
  for (const r of routes) {
    if (!isRailType(r.route_type)) continue;
    const name = routeName(r);
    if (!lines.has(name)) lines.set(name, { name, routeIds: [], trips: 0, patterns: {}, common: {}, served: new Set() });
    lines.get(name).routeIds.push(r.route_id);
  }
  for (const [id, seq] of calls) {
    const { name, dir, days: n } = worth.get(id);
    seq.sort((a, b) => a[0] - b[0]);
    const ids = [];
    for (const [, stopId] of seq) {
      const s = stopById.get(stopId);
      const st = s ? stationOf(s) : stopId;
      if (ids[ids.length - 1] !== st) ids.push(st);
    }
    const line = lines.get(name);
    line.trips += n;
    for (const st of ids) line.served.add(st);
    if (!counts.has(name)) counts.set(name, new Map());
    const byDir = counts.get(name);
    if (!byDir.has(dir)) byDir.set(dir, new Map());
    const key = ids.join('|');
    byDir.get(dir).set(key, (byDir.get(dir).get(key) ?? 0) + n);
  }
  for (const [name, byDir] of counts) {
    const line = lines.get(name);
    for (const [dir, patterns] of byDir) {
      line.patterns[dir] = [...patterns].map(([key, n]) => ({ stations: key.split('|'), n })).sort((a, b) => b.n - a.n);
      line.common[dir] = mostCommon(patterns).key.split('|');
    }
  }
  // A line with no trips in the window is not running.
  for (const [name, line] of [...lines]) if (!line.trips) lines.delete(name);
  return { info, dates, stations, lines, bus };
}
