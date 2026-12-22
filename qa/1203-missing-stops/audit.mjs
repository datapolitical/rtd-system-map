// #1203: how many stops RTD's GTFS lists are missing from a built map, and why.
//
//   node qa/1203-missing-stops/audit.mjs --feed DIR --data DIR [--drawn DIR]
//
// --feed is an unpacked GTFS feed (stops.txt, trips.txt, stop_times.txt,
// routes.txt), --data the built public/data to compare against, and --drawn
// another built public/data whose routes are the map's drawn lines (defaults
// to --data). It prints, for every location_type 0 stop in stops.txt that the
// map does not list: whether any trip calls there at all, which routes call,
// whether those routes are drawn, and whether its service starts in a later
// period than the one in effect. Nothing about the network is written here.
import { readFileSync } from 'node:fs';
import path from 'node:path';

const arg = (name, fallback = null) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const feed = arg('--feed') ?? 'qa/.scratch/1203/feed';
const data = arg('--data') ?? 'public/data';
const drawnDir = arg('--drawn') ?? data;

const csv = (name) => {
  const text = readFileSync(path.join(feed, name), 'utf8').trim();
  const [head, ...rows] = text.split(/\r?\n/);
  const cols = head.split(',');
  return rows.map((row) => {
    // GTFS fields may be quoted with commas inside; a small reader is enough here.
    const cells = [];
    let cell = '', quoted = false;
    for (let i = 0; i < row.length; i++) {
      const c = row[i];
      if (quoted) {
        if (c === '"' && row[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') quoted = false;
        else cell += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') { cells.push(cell); cell = ''; }
      else cell += c;
    }
    cells.push(cell);
    return Object.fromEntries(cols.map((c, i) => [c, cells[i]]));
  });
};

const stops = csv('stops.txt').filter((s) => (s.location_type || '0') === '0');
const trips = new Map(csv('trips.txt').map((t) => [t.trip_id, t]));
const routes = new Map(csv('routes.txt').map((r) => [r.route_id, r]));
const calls = new Map(); // stop id -> Set(route short name)
const services = new Map(); // stop id -> Set(service id)
for (const row of csv('stop_times.txt')) {
  const trip = trips.get(row.trip_id);
  if (!trip) continue;
  const code = routes.get(trip.route_id)?.route_short_name || trip.route_id;
  (calls.get(row.stop_id) ?? calls.set(row.stop_id, new Set()).get(row.stop_id)).add(code);
  (services.get(row.stop_id) ?? services.set(row.stop_id, new Set()).get(row.stop_id)).add(trip.service_id);
}
const calendar = new Map(csv('calendar.txt').map((c) => [c.service_id, c]));
const firstDate = (id) => {
  const c = calendar.get(id);
  return c ? c.start_date : '99999999';
};
const mapIds = new Set(JSON.parse(readFileSync(path.join(data, 'stops.geojson'), 'utf8')).features.map((f) => String(f.properties.id)));
const drawn = new Set(JSON.parse(readFileSync(path.join(drawnDir, 'routes.geojson'), 'utf8')).features.flatMap((f) => [f.properties.route, ...String(f.properties.gtfs ?? '').split(' ').filter(Boolean)]));

const missing = stops.filter((s) => !mapIds.has(s.stop_id));
const called = missing.filter((s) => calls.has(s.stop_id));
const never = missing.filter((s) => !calls.has(s.stop_id));
const onDrawn = called.filter((s) => [...calls.get(s.stop_id)].some((c) => drawn.has(c)));
const onUndrawn = called.filter((s) => ![...calls.get(s.stop_id)].some((c) => drawn.has(c)));
const nextPeriod = onDrawn.filter((s) => Math.min(...[...services.get(s.stop_id)].map(firstDate)) > '20270102');

console.log(`${data}: ${stops.length} boarding stops in stops.txt, ${mapIds.size} stops on the map`);
console.log(`missing from the map: ${missing.length}`);
console.log(`  no trip calls there, ever: ${never.length}`);
console.log(`  a trip calls there: ${called.length}`);
console.log(`    on a drawn line: ${onDrawn.length} (${nextPeriod.length} of them served only from the next period)`);
console.log(`    only on a line the map does not draw: ${onUndrawn.length} (${[...new Set(onUndrawn.flatMap((s) => [...calls.get(s.stop_id)].filter((c) => !drawn.has(c))))].join(' ')})`);
