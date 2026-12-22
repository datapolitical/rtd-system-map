// A copy of directory.json carrying the route frequencies the fixed build code
// writes (scripts/lib/gtfs.mjs; issue #1210), so check.mjs can be run against the
// next build's card figures before that build exists:
//
//   node qa/frequency-cards/fixed-directory.mjs
//   node qa/frequency-cards/check.mjs gtfs qa/.scratch/frequency-cards-fixed
//
// Run from the repo root, with the RTD feed unpacked at gtfs/.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { matchGtfs, readCsv, routeFrequency, serviceDates, tierOf } from '../../scripts/lib/gtfs.mjs';

const bytes = new Uint8Array(readFileSync('qa/.scratch/gtfs.zip'));
const FILES = ['routes.txt', 'trips.txt', 'stop_times.txt', 'calendar.txt', 'calendar_dates.txt'];
const zipped = unzipSync(bytes, { filter: (f) => FILES.includes(f.name.split('/').pop()) });
const text = Object.fromEntries(Object.entries(zipped).map(([n, d]) => [n.split('/').pop(), new TextDecoder().decode(d)]));
const data = JSON.parse(readFileSync('public/data/directory.json', 'utf8'));
const meta = JSON.parse(readFileSync('public/data/meta.json', 'utf8'));

const active = serviceDates(text);
const dates = Object.fromEntries(Object.entries(meta.dates).map(([kind, date]) => {
  const ymd = date.replaceAll('-', '');
  return [kind, { date, services: [...active].filter(([, s]) => s.has(ymd)).map(([id]) => id) }];
}));
const gtfsRoutes = readCsv(text['routes.txt']);
const drawn = new Set(data.routes.map((r) => r.route));
const groupOf = new Map();
for (const r of data.routes) for (const g of matchGtfs(r, gtfsRoutes, drawn)) groupOf.set(g.route_id, r.route);
const frequency = routeFrequency(text, dates, (id) => groupOf.get(id) ?? id);

let changed = 0;
for (const r of data.routes) {
  const f = frequency.get(r.route);
  if (!f) continue;
  const before = JSON.stringify([r.wk, r.sa, r.su, r.wk_am, r.wk_pm, r.wk_eve]);
  Object.assign(r, {
    tier: tierOf(f.weekday),
    wk: f.weekday?.headway ?? null,
    sa: f.saturday?.headway ?? null,
    su: f.sunday?.headway ?? null,
    wk_trips: f.weekday?.trips ?? 0,
    sa_trips: f.saturday?.trips ?? 0,
    su_trips: f.sunday?.trips ?? 0,
    wk_first: f.weekday?.first ?? null,
    wk_last: f.weekday?.last ?? null,
  });
  for (const name of ['am', 'pm', 'eve']) {
    delete r[`wk_${name}`];
    delete r[`wk_${name}_trips`];
    const w = f.weekday?.windows?.[name];
    if (!w) continue;
    if (w.headway != null) r[`wk_${name}`] = w.headway; else r[`wk_${name}_trips`] = w.departures;
  }
  const one = Object.entries(f.weekday?.windows ?? {}).filter(([, w]) => w.headway != null && w.oneWay).map(([n]) => n);
  if (one.length) r.wk_one = one.join(' '); else delete r.wk_one;
  if (JSON.stringify([r.wk, r.sa, r.su, r.wk_am, r.wk_pm, r.wk_eve]) !== before) changed++;
}
mkdirSync('qa/.scratch/frequency-cards-fixed', { recursive: true });
writeFileSync('qa/.scratch/frequency-cards-fixed/directory.json', JSON.stringify(data));
copyFileSync('public/data/meta.json', 'qa/.scratch/frequency-cards-fixed/meta.json');
console.log(`patched ${changed} routes into qa/.scratch/frequency-cards-fixed/directory.json`);
