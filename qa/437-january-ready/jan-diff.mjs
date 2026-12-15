// #437: what actually changes on 2027-01-03, measured with the build's own
// functions (scripts/lib/gtfs.mjs) on RTD's GTFS feed, whose SHA-256 must
// match public/data/meta.json's recorded feed.
//
//   node qa/437-january-ready/jan-diff.mjs [gtfs-zip-or-url]
//
// For a December build day (2026-12-15) and a January build day (2027-01-04)
// it prints representativeDates and, per GTFS route, the weekday/Saturday/
// Sunday tier and trip count under each period, plus the routes whose tier
// or existence changes. Grouping is per GTFS route_id (the build's family
// grouping only merges variants that move together here).
import { readFile } from 'node:fs/promises';
import { loadGtfs, readCsv, representativeDates, routeFrequency, tierOf } from '../../scripts/lib/gtfs.mjs';

const root = new URL('../../', import.meta.url);
const meta = JSON.parse(await readFile(new URL('public/data/meta.json', root), 'utf8'));
const cacheArg = process.argv[2];
const cache = cacheArg && !/^https?:/.test(cacheArg) ? cacheArg : new URL('qa/.scratch/437/google_transit.zip', root).pathname;
const url = cacheArg && /^https?:/.test(cacheArg) ? cacheArg : meta.sources.gtfs.url;
const { sha256, text } = await loadGtfs(url, cache);
console.log(`feed sha256 ${sha256} matches meta: ${sha256 === meta.sources.gtfs.sha256}`);
if (sha256 !== meta.sources.gtfs.sha256) process.exitCode = 1;

const routes = new Map(readCsv(text['routes.txt']).map((r) => [r.route_id, r]));
const shortOf = (id) => routes.get(id)?.route_short_name || id;

const periods = {};
for (const [label, buildDay] of [['december', '2026-12-15'], ['january', '2027-01-04']]) {
  const dates = representativeDates(text, new Date(`${buildDay}T12:00:00Z`));
  console.log(`\n${label} build ${buildDay}: representative dates ${JSON.stringify(dates)}`);
  periods[label] = { dates, freq: routeFrequency(text, dates) };
}

const tierLine = (freq, id, kind) => {
  const day = freq.get(id)?.[kind];
  return day ? `${tierOf(day)} (wk ${day.headway ?? '–'}, ${day.trips} trips)` : 'none (no trips that day)';
};

console.log('\n== routes whose weekday tier or existence changes ==');
let changes = 0;
for (const id of [...new Set([...periods.december.freq.keys(), ...periods.january.freq.keys()])].sort((a, b) => shortOf(a).localeCompare(shortOf(b), undefined, { numeric: true }))) {
  const dec = periods.december.freq.get(id)?.weekday;
  const jan = periods.january.freq.get(id)?.weekday;
  const decTier = dec ? tierOf(dec) : 'none';
  const janTier = jan ? tierOf(jan) : 'none';
  if (decTier !== janTier || dec?.headway !== jan?.headway) {
    changes++;
    console.log(`${shortOf(id)} (${routes.get(id)?.route_long_name ?? id}): weekday ${tierLine(periods.december.freq, id, 'weekday')} -> ${tierLine(periods.january.freq, id, 'weekday')}`);
  }
}
console.log(`\n${changes} GTFS routes change weekday tier/headway.`);

console.log('\n== Saturday/Sunday-only changes (same tier both periods on weekday) ==');
for (const id of [...new Set([...periods.december.freq.keys(), ...periods.january.freq.keys()])].sort((a, b) => shortOf(a).localeCompare(shortOf(b), undefined, { numeric: true }))) {
  for (const kind of ['saturday', 'sunday']) {
    const dec = periods.december.freq.get(id)?.[kind];
    const jan = periods.january.freq.get(id)?.[kind];
    const decTier = dec ? tierOf(dec) : 'none';
    const janTier = jan ? tierOf(jan) : 'none';
    if (decTier !== janTier) console.log(`${shortOf(id)} ${kind}: ${tierLine(periods.december.freq, id, kind)} -> ${tierLine(periods.january.freq, id, kind)}`);
  }
}

// Whole-feed counts per period, for the report.
for (const [label, p] of Object.entries(periods)) {
  for (const kind of ['weekday', 'saturday', 'sunday']) {
    let trips = 0;
    for (const f of p.freq.values()) trips += f[kind]?.trips ?? 0;
    console.log(`${label} ${kind}: ${p.freq.size} route_ids measured, ${trips} trips on representative day`);
  }
}
