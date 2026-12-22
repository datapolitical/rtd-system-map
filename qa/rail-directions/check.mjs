// Rail direction words (#1197): what the map says about where a train is going,
// against an independent read of RTD's GTFS.
//
//   node qa/rail-directions/check.mjs [gtfs.zip] [--markdown]
//
// Reads the GTFS feed (RTD_GTFS_ZIP, else the zip given, else downloads it to
// qa/.scratch/rail-directions/google_transit.zip) and public/data (RTD_DATA_DIR
// overrides), and for every rail line and both directions checks the words at
// three stations - an end, the middle, and one where lines share track - on
// each surface: the station card's departures, the route card, and the Live
// vehicle label. GTFS is the truth: a trip's trip_headsign, direction_id and
// last stop, and the stop after the one it is at.
//
// Nothing about the network is written here: lines, stations, directions and
// words all come from the feed and the built data. Exit 1 on a mismatch.

import { readFileSync } from 'node:fs';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGtfs, readCsv } from '../../scripts/lib/gtfs.mjs';
import { chunkOf } from '../../public/js/panel/departures.js';
import { sign } from '../../scripts/lib/departures.mjs';
import { bearingDeg, angleBetween, compass } from '../../public/js/go.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DATA = process.env.RTD_DATA_DIR ?? path.join(ROOT, 'public/data');
const GTFS_URL = 'https://www.rtd-denver.com/files/gtfs/google_transit.zip';
const args = process.argv.slice(2);
const markdown = args.includes('--markdown');
const zipArg = args.find((a) => !a.startsWith('--'));
const zip = zipArg ? path.resolve(zipArg) : (process.env.RTD_GTFS_ZIP ?? path.join(ROOT, 'qa/.scratch/rail-directions/google_transit.zip'));

const readJson = (f) => JSON.parse(readFileSync(path.join(DATA, f), 'utf8'));
const meta = readJson('meta.json');
const index = readJson('departures/index.json');
const directory = readJson('directory.json');
const stationsGeo = readJson('stations.geojson');
const stationOfId = new Map(stationsGeo.features.map((f) => [String(f.properties.id), f]));
const mapLines = new Set(meta.rail.map((r) => r.route));

const feed = await loadGtfs(GTFS_URL, zip);
const routes = new Map(readCsv(feed.text['routes.txt']).map((r) => [r.route_id, r]));
const trips = new Map(readCsv(feed.text['trips.txt']).map((t) => [t.trip_id, t]));
const stops = new Map(readCsv(feed.text['stops.txt']).map((s) => [s.stop_id, s]));
const isRail = (r) => r && (['0', '1', '2'].includes(r.route_type) || /^(1\d\d|4\d\d|9\d\d)$/.test(r.route_type));
const railTrips = new Map([...trips].filter(([, t]) => isRail(routes.get(t.route_id))));
const lineOfTrip = (t) => routes.get(t.route_id)?.route_short_name || routes.get(t.route_id)?.route_id;

// Each rail trip's calls in order, its first and last stop.
const calls = new Map();
for (const row of readCsv(feed.text['stop_times.txt'])) {
  const t = railTrips.get(row.trip_id);
  if (!t) continue;
  (calls.get(row.trip_id) ?? calls.set(row.trip_id, []).get(row.trip_id)).push({ seq: Number(row.stop_sequence), stop: row.stop_id, pickup: row.pickup_type, drop: row.drop_off_type });
}
for (const list of calls.values()) list.sort((a, b) => a.seq - b.seq);
const firstStop = (id) => calls.get(id)?.[0]?.stop ?? null;
const lastStop = (id) => calls.get(id)?.at(-1)?.stop ?? null;
const parentOf = (stopId) => {
  const s = stops.get(stopId);
  return s?.parent_station ? stops.get(s.parent_station) ?? s : s;
};
const stopName = (stopId) => parentOf(stopId)?.stop_name ?? String(stopId);
const stopAt = (stopId) => [Number(parentOf(stopId)?.stop_lon), Number(parentOf(stopId)?.stop_lat)];
const counts = (list) => {
  const m = new Map();
  for (const x of list) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en', { numeric: true }));
};

// The map station each GTFS platform belongs to: the departures index is the build's own list.
const platformToStation = new Map();
for (const [stationId, platforms] of Object.entries(index.stations)) for (const p of platforms) platformToStation.set(String(p), stationId);
const stationOfPlatform = (stopId) => platformToStation.get(String(stopId)) ?? platformToStation.get(String(parentOf(stopId)?.stop_id)) ?? null;

// The words at each station, as the build's departures data says them: pattern headsign per trip.
const chunkFiles = new Map();
const chunkJson = (k, kind = '') => {
  const key = `${kind}${k}`;
  if (!chunkFiles.has(key)) chunkFiles.set(key, JSON.parse(readFileSync(path.join(DATA, `departures/${kind}${k}.json`), 'utf8')));
  return chunkFiles.get(key);
};
const tripId = (raw) => (index.tripBase === null || typeof raw !== 'number' ? String(raw) : String(raw + index.tripBase));

// Lines and their ordered stations: the longest trip in either direction.
const lines = [...new Set([...railTrips.values()].map(lineOfTrip))].filter((l) => mapLines.has(l)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
const lineStations = new Map();
for (const line of lines) {
  const longest = [...railTrips].filter(([, t]) => lineOfTrip(t) === line).sort((a, b) => (calls.get(b[0])?.length ?? 0) - (calls.get(a[0])?.length ?? 0))[0]?.[0];
  const order = [];
  for (const { stop } of calls.get(longest) ?? []) {
    const id = stationOfPlatform(stop);
    if (id && id !== order.at(-1)) order.push(id);
  }
  lineStations.set(line, order);
}
const linesAt = new Map(); // map station id -> Set(lines)
for (const [id, list] of railTrips) for (const { stop } of calls.get(id) ?? []) {
  const station = stationOfPlatform(stop);
  if (station) (linesAt.get(station) ?? linesAt.set(station, new Set()).get(station)).add(lineOfTrip(list));
}

const stationName = (id) => stationOfId.get(String(id))?.properties?.label ?? stationOfId.get(String(id))?.properties?.name ?? String(id);
const stationAt = (id) => stationOfId.get(String(id))?.geometry?.coordinates ?? null;
const metres = (a, b) => {
  const R = 6371008.8, rad = Math.PI / 180;
  const dp = (b[1] - a[1]) * rad, dl = (b[0] - a[0]) * rad;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
};

const rows = [];
const notes = [];
const routeRows = [];
const problems = [];
let departuresCompared = 0;
let departuresDifferent = 0;

for (const line of lines) {
  const order = lineStations.get(line) ?? [];
  const entry = directory.routes.find((r) => r.route === line && r.mode === 'rail');
  const dirs = [...new Set([...railTrips].filter(([, t]) => lineOfTrip(t) === line).map(([, t]) => String(t.direction_id ?? '')))].sort();
  // Route card: its ends against where the feed's trips of the line actually end.
  const feedTerminals = dirs.map((d) => {
    const ids = [...railTrips].filter(([, t]) => lineOfTrip(t) === line && String(t.direction_id ?? '') === d);
    const ends = counts(ids.map(([id]) => lastStop(id)).filter(Boolean));
    return { d, stop: ends[0]?.[0] ?? null, name: ends[0] ? stopName(ends[0][0]) : null };
  });
  const goes = (entry?.goes ?? []).map((g) => ({ name: g.name, at: g.at }));
  const routeProblems = [];
  for (const t of feedTerminals) {
    if (!goes.some((g) => g.at && metres(g.at, stopAt(t.stop)) <= 400)) routeProblems.push(`no route-card end at ${t.name} (direction ${t.d})`);
  }
  for (const g of goes) {
    if (!feedTerminals.some((t) => g.at && metres(g.at, stopAt(t.stop)) <= 400)) routeProblems.push(`route-card end "${g.name}" is not a terminal the feed's trips reach`);
  }
  if (goes.length !== new Set(feedTerminals.map((t) => t.stop)).size) routeProblems.push(`${goes.length} route-card ends for ${new Set(feedTerminals.map((t) => t.stop)).size} feed terminals`);
  routeRows.push({ line, title: entry ? `${line} Line` : '(no route entry)', goes: goes.map((g) => g.name).join(' – '), feed: feedTerminals.map((t) => `${t.name} (dir ${t.d})`).join(' / '), ok: routeProblems.length === 0 });
  for (const p of routeProblems) problems.push(`${line} route card: ${p}`);

  for (const d of dirs) {
    const tripIds = [...railTrips].filter(([, t]) => lineOfTrip(t) === line && String(t.direction_id ?? '') === d).map(([id]) => id);
    const other = dirs.find((x) => x !== d);
    const startStation = counts(tripIds.map((id) => stationOfPlatform(firstStop(id))).filter(Boolean))[0]?.[0];
    const endStation = counts(tripIds.map((id) => stationOfPlatform(lastStop(id))).filter(Boolean))[0]?.[0];
    const terminals = new Set([startStation, endStation].filter(Boolean));
    const sharing = order
      .map((id, i) => ({ id, i, others: (linesAt.get(id)?.size ?? 1) - 1 }))
      .filter((x) => x.others > 0)
      .sort((a, b) => b.others - a.others || Math.abs(a.i - order.length / 2) - Math.abs(b.i - order.length / 2));
    // A station where lines share track, not the direction's own two ends; the hub
    // itself when the line shares nowhere else.
    const shared = (sharing.find((x) => !terminals.has(x.id)) ?? sharing[0])?.id;
    const middle = order.filter((id) => id !== startStation && id !== shared && id !== endStation)
      .sort((a, b) => Math.abs(order.indexOf(a) - order.length / 2) - Math.abs(order.indexOf(b) - order.length / 2))[0];
    // Three stations, always: a line that shares track only at its own end (the N
    // at Union) gets the same station twice, and the row says so.
    const picks = [['end', startStation], ['middle', middle], ['shared', shared]].filter(([, id]) => id)
      .map(([kind, id]) => [id, kind === 'shared' && id === startStation ? 'shared (the end)' : kind]);
    for (const [stationId, kind] of picks) {
      const platforms = (index.stations[stationId] ?? []).map(String);
      // GTFS: the boardable calls at this station's platforms, for this line and direction.
      const here = tripIds.filter((id) => (calls.get(id) ?? []).some((c, i, list) => platforms.includes(c.stop) && i < list.length - 1 && c.pickup !== '1'));
      const gtfsWords = new Set(here.map((id) => sign(railTrips.get(id).trip_headsign, line)));
      const gtfsLast = new Set(here.map((id) => stopName(lastStop(id))));
      // The map: patterns of this line at the platforms whose trips are this direction's.
      const mapWords = new Set();
      const mapLast = new Set();
      let compared = 0;
      for (const stop of platforms) {
        const k = chunkOf(stop, index.files);
        const record = chunkJson(k)[stop];
        const tripRec = chunkJson(k, 'trips-')[stop] ?? [];
        (record?.d ?? []).forEach(([pattern], j) => {
          const [route, , headsign] = index.patterns[pattern] ?? [];
          if (route !== line) return;
          for (const raw of tripRec[j]?.[1] ?? []) {
            const id = tripId(raw);
            const t = railTrips.get(id);
            if (!t || lineOfTrip(t) !== line || String(t.direction_id ?? '') !== d) continue;
            compared++;
            departuresCompared++;
            mapWords.add(headsign);
            mapLast.add(stopName(lastStop(id)));
            const want = sign(t.trip_headsign, line);
            if (want !== headsign) { departuresDifferent++; problems.push(`${line} dir ${d} at ${stationName(stationId)}: card says "${headsign}", GTFS sign "${want}" (${t.trip_headsign})`); }
          }
        });
      }
      // Live: the words on a vehicle of this direction at this station. The card says the
      // compass word of the bearing it draws (next stop over reported bearing), or "Train"
      // when it has neither. GTFS gives the stop after this one on the trip.
      const boardable = (id) => {
        const list = calls.get(id);
        const i = list.findIndex((c) => platforms.includes(c.stop));
        return i >= 0 && i < list.length - 1 && list[i].pickup !== '1' ? list[i + 1]?.stop ?? null : null;
      };
      const sample = here.map((id) => ({ id, next: boardable(id) })).filter((x) => x.next);
      const liveWords = new Set(sample.map(({ next }) => compass(bearingSafe(stationAt(stationId), stopAt(next)))).filter(Boolean));
      const feedNext = new Set(sample.map(({ next }) => stopName(next)));
      const opposite = other === undefined ? null : (() => {
        const ids = [...railTrips].filter(([, t]) => lineOfTrip(t) === line && String(t.direction_id ?? '') === other).map(([id]) => id);
        const words = new Set(ids.flatMap((id) => {
          const next = boardable(id);
          const w = next ? compass(bearingSafe(stationAt(stationId), stopAt(next))) : null;
          return w ? [w] : [];
        }));
        return [...words].join('/');
      })();
      const terminal = feedTerminals.find((t) => t.d === d)?.stop;
      const toward = terminal ? bearingSafe(stationAt(stationId), stopAt(terminal)) : null;
      const against = Number.isFinite(toward) ? sample.map(({ next }) => angleBetween(bearingSafe(stationAt(stationId), stopAt(next)), toward)).filter(Number.isFinite) : [];
      const sameWay = liveWords.size > 1 ? 'several words' : [...liveWords][0] ?? '';
      // A right word is not always a telling one: where the track leaves a station
      // the same way for both directions (a curve before it turns), the compass
      // word cannot say which direction the train is going. That is a note, not a fault.
      const ambiguous = opposite !== null && sameWay === opposite;
      const liveOk = liveWords.size <= 1 && (against.length === 0 || Math.max(...against) < 90);
      if (!liveOk) problems.push(`${line} dir ${d} at ${stationName(stationId)}: Live words "${sameWay}", ${against.length ? Math.max(...against).toFixed(0) : '?'}° from the way to its terminus`);
      if (ambiguous) notes.push(`${line} dir ${d} at ${stationName(stationId)}: both directions' next stop is ${sameWay.toLowerCase()} (${[...feedNext].join(', ')})`);
      rows.push({
        line, dir: d, kind, station: stationName(stationId),
        card: [...mapWords].sort().join(', ') || '–',
        gtfs: [...gtfsWords].sort().join(', ') || '–',
        cardOk: setEqual(mapWords, gtfsWords) && setEqual(mapLast, gtfsLast),
        last: [...gtfsLast].sort().join(', '),
        live: `${sameWay || '–'}${ambiguous ? ' (same both ways)' : ''}`, liveNext: [...feedNext].sort().join(', ') || '–', liveOk,
        n: compared,
      });
    }
  }
}

function bearingSafe(a, b) {
  if (!a || !b || ![...a, ...b].every(Number.isFinite)) return null;
  return bearingDeg(a, b);
}
function setEqual(a, b) {
  return a.size === b.size && [...a].every((x) => b.has(x));
}

// The whole network, not a sample: every departure the map keeps at every rail
// platform, against every boardable call in the feed, in both directions. Lines
// the map does not draw (the D line, trains getting into position) are included:
// where they share a platform their words must still be right.
let every = 0;
let extra = 0;
let missing = 0;
for (const [stationId, platforms] of Object.entries(index.stations)) {
  for (const stop of platforms.map(String)) {
    const k = chunkOf(stop, index.files);
    const record = chunkJson(k)[stop];
    const tripRec = chunkJson(k, 'trips-')[stop] ?? [];
    const seen = new Set();
    (record?.d ?? []).forEach(([pattern], j) => {
      const [, , headsign] = index.patterns[pattern] ?? [];
      for (const raw of tripRec[j]?.[1] ?? []) {
        const id = tripId(raw);
        const t = railTrips.get(id);
        if (!t) continue;
        seen.add(id);
        every++;
        if (sign(t.trip_headsign, lineOfTrip(t)) !== headsign) {
          extra++;
          if (extra <= 5) problems.push(`${stationName(stationId)} stop ${stop}: card says "${headsign}" for trip ${id}, GTFS sign "${sign(t.trip_headsign, lineOfTrip(t))}"`);
        }
      }
    });
    for (const [id, list] of calls) {
      const i = list.findIndex((c) => c.stop === stop);
      if (i >= 0 && i < list.length - 1 && list[i].pickup !== '1' && !seen.has(id)) {
        missing++;
        if (missing <= 5) problems.push(`${stationName(stationId)} stop ${stop}: trip ${id} boards in GTFS but not on the card`);
      }
    }
  }
}

const failures = problems.length;
const linesOut = [];
const mdRow = (cells) => `| ${cells.join(' | ')} |`;
if (markdown) {
  linesOut.push('### Station card and Live words, every line and direction', '');
  linesOut.push(mdRow(['Line', 'Direction', 'Station (kind)', 'Card says', 'GTFS says', 'Card = GTFS', 'Last stops in GTFS', 'Live word', 'Live next stop', 'Live ok']));
  linesOut.push(mdRow(Array(10).fill('---')));
  for (const r of rows) linesOut.push(mdRow([r.line, r.dir, `${r.station} (${r.kind})`, r.card, r.gtfs, r.cardOk ? 'yes' : '**NO**', r.last, r.live, r.liveNext, r.liveOk ? 'yes' : '**NO**']));
  linesOut.push('', '### Route card, every line', '');
  linesOut.push(mdRow(['Line', 'Card title', 'Card says', 'GTFS terminals', 'Card = GTFS']));
  linesOut.push(mdRow(Array(5).fill('---')));
  for (const r of routeRows) linesOut.push(mdRow([r.line, r.title, r.goes, r.feed, r.ok ? 'yes' : '**NO**']));
} else {
  for (const r of rows) console.log(`${r.cardOk && r.liveOk ? 'ok ' : 'BAD'} ${r.line} dir ${r.dir} ${r.kind} ${r.station}: card "${r.card}" GTFS "${r.gtfs}" live "${r.live}" next "${r.liveNext}"`);
  for (const r of routeRows) console.log(`${r.ok ? 'ok ' : 'BAD'} ${r.line} route card "${r.goes}" GTFS terminals "${r.feed}"`);
}
console.log(`\n${lines.length} rail lines, ${rows.length} line x direction x station rows, ${departuresCompared} departures compared, ${departuresDifferent} different; ${failures} problem${failures === 1 ? '' : 's'}`);
console.log(`every rail platform, every departure: ${every} card entries, ${extra} with other words than GTFS, ${missing} GTFS boardable calls absent from the card`);
for (const n of notes) console.log(`  note: ${n}`);
for (const p of problems.slice(0, 40)) console.log(`  ${p}`);
if (markdown) console.log(linesOut.join('\n'));
process.exit(failures ? 1 : 0);
