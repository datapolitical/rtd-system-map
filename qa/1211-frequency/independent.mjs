// Independent cross-check for #1211: route weekday tiers straight from the GTFS
// text (its own CSV reader, its own grouping by route_short_name, its own median),
// compared with routes.geojson's route_tier/route_wk. Imports no build code.
import fs from 'node:fs';
import { unzipSync } from 'fflate';

const zip = unzipSync(new Uint8Array(fs.readFileSync('qa/.scratch/gtfs.zip')));
const read = (name) => new TextDecoder().decode(zip[`google_transit/${name}`] ?? zip[name] ?? new Uint8Array()).trim().split(/\r?\n/);
const csv = (name) => {
  const [head, ...rows] = read(name);
  const cols = head.split(',');
  return rows.filter(Boolean).map((line) => {
    const out = []; let cur = ''; let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur);
    return Object.fromEntries(cols.map((c, i) => [c, out[i] ?? '']));
  });
};
const meta = JSON.parse(fs.readFileSync('public/data/meta.json', 'utf8'));
const routes = JSON.parse(fs.readFileSync('public/data/routes.geojson', 'utf8')).features;

const date = meta.dates.weekday;
const ymd = date.replaceAll('-', '');
const calendar = csv('calendar.txt');
const weekdayCol = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][new Date(`${date}T00:00:00Z`).getUTCDay()];
const services = new Set(calendar.filter((c) => c.start_date <= ymd && ymd <= c.end_date && c[weekdayCol] === '1').map((c) => c.service_id));
for (const e of csv('calendar_dates.txt')) {
  if (e.date !== ymd) continue;
  if (e.exception_type === '1') services.add(e.service_id);
  if (e.exception_type === '2') services.delete(e.service_id);
}
const secs = (t) => { const [h, m, s] = t.split(':').map(Number); return h * 3600 + m * 60 + (s || 0); };
const short = new Map(csv('routes.txt').map((r) => [r.route_id, r.route_short_name]));
const trips = new Map(csv('trips.txt').filter((t) => services.has(t.service_id)).map((t) => [t.trip_id, t]));

// route short name | direction -> stop -> [midday seconds]
const byStop = new Map();
for (const row of csv('stop_times.txt')) {
  const trip = trips.get(row.trip_id);
  if (!trip || !row.departure_time || row.pickup_type === '1') continue;
  const t = secs(row.departure_time);
  if (t < 9 * 3600 || t >= 15 * 3600) continue;
  const key = `${short.get(trip.route_id)}|${trip.direction_id}`;
  (byStop.get(key) ?? byStop.set(key, new Map()).get(key)).set(row.stop_id, [...(byStop.get(key)?.get(row.stop_id) ?? []), t]);
}
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const average = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const perRoute = new Map(); // short -> { gap, departures }
for (const [key, stops] of byStop) {
  const [route] = key.split('|');
  const best = ([...stops.values()].sort((a, b) => b.length - a.length)[0] ?? []).sort((a, b) => a - b);
  const gaps = best.slice(1).map((t, i) => t - best[i]);
  const gap = gaps.length ? Math.round(median(gaps) / 60) : null;
  const avg = gaps.length ? Math.round(average(gaps) / 60) : null;
  const old = perRoute.get(route) ?? { gap: -Infinity, departures: 0 };
  const g = gap ?? Infinity;
  const worse = g > old.gap || (g === old.gap && best.length < old.departures);
  if (worse) perRoute.set(route, { gap, avg, departures: best.length });
}
const tier = (gap) => (gap == null ? 'none' : gap <= 15 ? 'frequent' : gap <= 30 ? 'every30' : gap <= 60 ? 'hourly' : 'infrequent');

const drawn = new Map();
for (const f of routes) {
  const p = f.properties;
  for (const name of `${p.gtfs ?? ''} ${p.route} ${p.code ?? ''}`.split(/\s+/).filter(Boolean)) {
    if (!drawn.has(name)) drawn.set(name, { route: p.route, tier: p.route_tier ?? p.tier, wk: p.route_wk ?? p.wk });
  }
}
// GTFS routes the map draws as one line (a family): not judged here, the build
// measures the family together and this script measures each member alone.
const family = new Map();
for (const f of routes) {
  const names = `${f.properties.gtfs ?? ''}`.split(/\s+/).filter(Boolean);
  if (names.length > 1) for (const name of names) family.set(name, names.join(' '));
}
let same = 0; const diffs = []; const skippedFamilies = [];
for (const [route, mine] of [...perRoute].sort()) {
  const d = drawn.get(route);
  if (!d) { diffs.push({ route, mine: `${tier(mine.gap)} ${mine.gap}`, drawn: 'not on map' }); continue; }
  if (family.has(route)) { skippedFamilies.push(route); continue; }
  if (d.tier === tier(mine.gap) && d.wk === mine.gap) same++;
  else diffs.push({ route, mine: `${tier(mine.gap)} ${mine.gap} (avg ${mine.avg})`, drawn: `${d.tier} ${d.wk} (${d.route})` });
}
console.log(`weekday ${date}: ${perRoute.size} GTFS route short names, ${same} agree exactly with the drawn route tier/headway`);
for (const d of diffs) console.log(`  differs: ${d.route}: independent ${d.mine}, drawn ${d.drawn}`);
console.log(`not judged here (drawn as one family line): ${skippedFamilies.join(', ') || 'none'}`);
