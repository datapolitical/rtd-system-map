// Every stop's departures, from RTD's timetable, in small files the page reads when a stop's or
// a station's card opens (DESIGN.md, "Tap anything and it explains itself"; #13). The page works
// out "next" itself (public/js/panel/departures.js), for today's real calendar: the feed's
// services and its exceptions go with the times, so a holiday shows its own timetable.
//
// Nothing about the network is written here: routes, stops, services and the hours are RTD's,
// plus any extra feed's (scripts/lib/extra-feeds.mjs), whose stops and services are prefixed
// with the feed's key so the two feeds' ids cannot collide in one set of files.

import { csvRows, readCsv } from './gtfs.mjs';
import { chunkOf } from '../../public/js/panel/departures.js';

// A file of about this many characters before compression: small enough to fetch for one stop.
const CHUNK_CHARS = 40_000;
const WEEK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

/**
 * Where a trip is headed, from its sign, without the line it is on ("E-Line RidgeGate" is
 * RidgeGate, "Train to Alameda Station" is Alameda Station): the row's chip already says the
 * line. The place keeps RTD's own words, "Station" and its short forms (Stn, PnR) included.
 */
export function sign(headsign, route) {
  const text = String(headsign ?? '').replace(/\s+/g, ' ').trim();
  const name = String(route ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const place = text.replace(new RegExp(`^(${name}[- ]?line|train)\\b\\s*`, 'i'), '').replace(/^to\s+/i, '').replace(/\s+-\s+/g, ' \u2013 ').trim();
  return place || text;
}

const minutes = (t) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

/**
 * `text` is the feed's files, or `feeds`: `[{ text, lineOf, prefix }]` for
 * several feeds in one set of files (extra feeds prefix their stop and
 * service ids with `prefix`, e.g. `hop:`). `lineOf(route_id)` names the map's
 * route a GTFS route belongs to (FF1 to FF5 are the map's FF), or null for
 * one the map doesn't draw; `stations` is `[{ id, stops: [stop_id] }]`, each
 * rail station's platform stops.
 *
 * Returns `{ index, files }`. `index` is `{ tz, from, to, services, exceptions, patterns, files,
 * stations }` (see public/js/panel/departures.js); `files[k]` is `{ stop_id: { a, d } }` for the
 * stops chunkOf puts in file k: `a` is the stop's wheelchair boarding as RTD gives it, `d` its
 * departures as `[[pattern, [first, gap, gap…]]]` in minutes, and `end: 1` marks a stop where
 * trips call but none can be boarded.
 *
 * `tripFiles` hold each departure's trip id beside it (see below), for matching RTD's live
 * predictions to the timetable. A trip's last stop is not a departure, nor is a stop where it
 * only sets down.
 */
export function departureTables(text, { lineOf = (id) => id, stations = [], feeds = null } = {}) {
  const feedList = feeds ?? [{ text, lineOf, prefix: '' }];
  const patterns = new Map(); // JSON of [route, name, headsign, service] -> index
  const patternOf = (feed, trip) => {
    const r = feed.routes.get(trip.route_id);
    const name = r?.route_short_name || trip.route_id;
    const line = feed.lineOf(trip.route_id) ?? name;
    const key = JSON.stringify([line, name, sign(trip.trip_headsign, line), `${feed.prefix}${trip.service_id}`]);
    if (!patterns.has(key)) patterns.set(key, patterns.size);
    return patterns.get(key);
  };

  const byStop = new Map(); // stop -> Map(pattern -> [[minutes, trip_id]])
  const called = new Set(); // every stop a trip calls at, boarding or not
  const boarding = new Map();
  const rawTripIds = [];
  const services = {};
  const exceptions = [];
  let tz = 'America/Denver';
  let from = null;
  let to = null;

  for (const feed of feedList) {
    const prefix = feed.prefix ?? '';
    const routes = new Map(readCsv(feed.text['routes.txt']).map((r) => [r.route_id, r]));
    const trips = new Map(readCsv(feed.text['trips.txt']).map((t) => [`${prefix}${t.trip_id}`, t]));
    const view = { ...feed, prefix, routes };
    // Each trip's calls in order, so its last can be left out.
    const calls = new Map(); // prefixed trip_id -> [[sequence, stop, minutes | null], rawId]
    const rows = csvRows(feed.text['stop_times.txt']);
    const header = rows.next().value;
    const [tripCol, depCol, stopCol, seqCol, pickupCol] = ['trip_id', 'departure_time', 'stop_id', 'stop_sequence', 'pickup_type'].map((n) => header.indexOf(n));
    for (const row of rows) {
      const key = `${prefix}${row[tripCol]}`;
      if (!trips.has(key)) continue;
      let entry = calls.get(key);
      if (!entry) calls.set(key, (entry = [[], row[tripCol]]));
      entry[0].push([Number(row[seqCol]), `${prefix}${row[stopCol]}`, row[depCol] && row[pickupCol] !== '1' ? minutes(row[depCol]) : null]);
    }
    for (const [key, [list]] of calls) {
      list.sort((a, b) => a[0] - b[0]);
      const pattern = patternOf(view, trips.get(key));
      for (const [, stop] of list) called.add(stop);
      for (const [, stop, at] of list.slice(0, -1)) {
        if (at === null) continue;
        let of = byStop.get(stop);
        if (!of) byStop.set(stop, (of = new Map()));
        let times = of.get(pattern);
        if (!times) of.set(pattern, (times = []));
        times.push([at, `${prefix}${calls.get(key)[1]}`]);
      }
    }
    rawTripIds.push(...[...calls.values()].map(([, raw]) => raw));
    for (const s of readCsv(feed.text['stops.txt'])) boarding.set(`${prefix}${s.stop_id}`, Number(s.wheelchair_boarding) || 0);
    const calendar = readCsv(feed.text['calendar.txt']);
    tz = readCsv(feed.text['agency.txt'])[0]?.agency_timezone || tz;
    for (const c of calendar) {
      services[`${prefix}${c.service_id}`] = { days: WEEK.map((d) => (c[d] === '1' ? '1' : '0')).join(''), from: c.start_date, to: c.end_date };
      if (!from || c.start_date < from) from = c.start_date;
      if (!to || c.end_date > to) to = c.end_date;
    }
    for (const e of readCsv(feed.text['calendar_dates.txt'])) exceptions.push([e.date, `${prefix}${e.service_id}`, Number(e.exception_type)]);
  }

  // Trip ids are kept beside the times, in files of their own: only a page showing live times
  // needs to know which trip each departure is. RTD's ids are long numbers close together, so
  // each is stored as its distance from the smallest; ids that aren't numbers are kept whole.
  // With several feeds there is one base for all, so ids are kept whole unless they share it.
  const numeric = feedList.length === 1 && rawTripIds.length > 0 && rawTripIds.every((id) => /^\d{1,15}$/.test(id));
  const base = numeric ? Math.min(...rawTripIds.map(Number)) : null;
  const records = new Map();
  const tripRecords = new Map();
  let chars = 0;
  for (const [stop, of] of byStop) {
    const sorted = [...of].sort((a, b) => a[0] - b[0]).map(([pattern, times]) => [pattern, times.sort((a, b) => a[0] - b[0] || String(a[1]).localeCompare(String(b[1])))]);
    const d = sorted.map(([pattern, times]) => [pattern, times.map(([t], i) => (i ? t - times[i - 1][0] : t))]);
    tripRecords.set(stop, sorted.map(([pattern, times]) => [pattern, times.map(([, id]) => (numeric ? Number(id) - base : id))]));
    const record = { a: boarding.get(stop) ?? 0, d };
    records.set(stop, record);
    chars += JSON.stringify(record).length + stop.length + 4;
  }
  // A stop where trips only end or set down (an arrivals gate): its card says so, not "no departures".
  let ends = 0;
  for (const stop of called) {
    if (records.has(stop)) continue;
    records.set(stop, { a: boarding.get(stop) ?? 0, d: [], end: 1 });
    ends++;
  }
  const count = Math.max(1, 2 ** Math.ceil(Math.log2(chars / CHUNK_CHARS)));
  const files = Array.from({ length: count }, () => ({}));
  for (const [stop, record] of [...records].sort((a, b) => a[0].localeCompare(b[0], 'en', { numeric: true }))) files[chunkOf(stop, count)][stop] = record;
  // The trips of each departure, filed as the departures are: `tripFiles[k][stop]` is
  // `[[pattern, [trip…]]]`, each trip in step with the time at the same place in `files`.
  const tripFiles = Array.from({ length: count }, () => ({}));
  for (const [stop, record] of [...tripRecords].sort((a, b) => a[0].localeCompare(b[0], 'en', { numeric: true }))) tripFiles[chunkOf(stop, count)][stop] = record;

  const index = {
    tz,
    from,
    to,
    services,
    exceptions,
    patterns: [...patterns.keys()].map((key) => JSON.parse(key)),
    files: count,
    // How a trip's id is read from the trips files: the number there plus this, or the id itself when null.
    tripBase: base,
    // Only the platforms trains leave from: a station's card reads these.
    stations: Object.fromEntries(stations.map((s) => [s.id, s.stops.filter((id) => records.has(id))]).filter(([, stops]) => stops.length)),
  };
  return { index, files, tripFiles, ends, stops: records.size - ends, departures: [...byStop.values()].reduce((n, of) => n + [...of.values()].reduce((k, t) => k + t.length, 0), 0), chars };
}
