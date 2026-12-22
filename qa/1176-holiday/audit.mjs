// #1176 holiday audit: what RTD's own calendar says for Dec 24, 25, 31 and Jan 1,
// and what the map's Live tiers make of it. Reads the build on disk (public/data),
// so it needs no network:  node qa/1176-holiday/audit.mjs
//
// Give it RTD's GTFS zip and it also checks the departures card at six places
// (rail and bus, Denver and Boulder) on each of the four dates against the raw
// stop_times:  node qa/1176-holiday/audit.mjs /path/to/google_transit.zip
import fs from 'node:fs';
import { servicesOn, upcoming, chunkOf, addDays } from '../../public/js/panel/departures.js';
import { routeTiers, patternTimes, nowPhrase } from '../../public/js/live-now.js';

const root = new URL('../../', import.meta.url);
const dir = new URL('public/data/departures/', root);
const index = JSON.parse(fs.readFileSync(new URL('index.json', dir), 'utf8'));
const files = Array.from({ length: index.files }, (_, k) => JSON.parse(fs.readFileSync(new URL(`${k}.json`, dir), 'utf8')));
const byPattern = patternTimes(files);
// RTD's own services only for the day-type comparison: the extra feeds (City of Boulder
// HOP and the like) are other agencies' calendars and run by their own service ids.
const rtdPatterns = new Map([...byPattern].filter(([p]) => !String(index.patterns[p]?.[3] ?? '').includes(':')));
const tiers = (date, minutes, patterns = byPattern) => routeTiers(index, patterns, { date, minutes }, { stopped: new Set() });
const hop = (r) => r.startsWith('hop:');

console.log(`RTD departures index: ${index.from} to ${index.to}, ${Object.keys(index.services).length} services, ${index.exceptions.length} calendar exceptions`);
const dates = [
  ['20261224', 'Thu, Christmas Eve'],
  ['20261225', 'Fri, Christmas Day'],
  ['20261231', 'Thu, New Year’s Eve'],
  ['20270101', 'Fri, New Year’s Day'],
];
console.log('\nServices RTD runs (from calendar.txt + calendar_dates.txt):');
for (const [date, label] of dates) console.log(`  ${date} ${label}: ${[...(servicesOn(index, date) ?? [])].sort().join(' ')}`);

console.log('\nIdle routes whose next trip is two or more days out (the phrase before the fix\nhid the day; after it names it):');
for (const [date] of dates) {
  for (const minutes of [7 * 60, 12 * 60, 21 * 60]) {
    const rows = [...tiers(date, minutes)].filter(([, t]) => !t.running && t.next != null && t.next >= minutes + 2 * 1440);
    const days = rows.map(([, t]) => Math.floor(t.next / 1440));
    console.log(`  ${date} ${String(minutes / 60).padStart(2)}:00  ${String(rows.length).padStart(3)} routes  max ${Math.max(0, ...days)} days  e.g. ${rows.slice(0, 4).map(([r, t]) => `${r}: “${nowPhrase(t)}”`).join('  ')}`);
  }
}

// The truth check: a holiday that runs Sunday service must tier exactly as a normal
// Sunday does (running, class and wait). `next` is left out: it counts from today's
// midnight, so the same trip is a different number of minutes from a different date.
const same = (a, b) => {
  const A = tiers(a, 12 * 60, rtdPatterns), B = tiers(b, 12 * 60, rtdPatterns);
  const keys = new Set([...A.keys(), ...B.keys()]);
  const differ = [];
  for (const k of keys) {
    if (hop(k)) continue;
    const x = A.get(k), y = B.get(k);
    const sig = (t) => (t ? `${t.running ? 'run' : 'idle'}|${t.cls}|${t.wait}` : 'missing');
    if (sig(x) !== sig(y)) differ.push(`${k}: ${sig(x)} vs ${sig(y)}`);
  }
  return differ;
};
console.log('\nHoliday vs the same day type at noon (running, class, wait):');
for (const [a, b, what] of [
  ['20261225', '20261227', 'Christmas Day vs Sunday'],
  ['20270101', '20261227', 'New Year’s Day vs Sunday'],
  ['20261224', '20261223', 'Christmas Eve vs Wednesday'],
  ['20261231', '20261230', 'New Year’s Eve vs Wednesday'],
]) {
  const d = same(a, b);
  console.log(`  ${what}: ${d.length ? `${d.length} differ (${d.slice(0, 3).join('; ')})` : 'identical'}`);
}

// --- The departures card against RTD's raw stop_times, six places, four dates ---
// Needs the feed: node qa/1176-holiday/audit.mjs google_transit.zip (or RTD_GTFS_ZIP).
const gtfsZip = process.argv[2] ?? process.env.RTD_GTFS_ZIP ?? null;
if (gtfsZip) {
  const { loadGtfs, readCsv } = await import('../../scripts/lib/gtfs.mjs');
  const gtfs = await loadGtfs('unused', gtfsZip);
  const csv = (f) => readCsv(gtfs.text[f] ?? '');
  const shortName = new Map(csv('routes.txt').map((r) => [r.route_id, r.route_short_name]));
  const tripOf = new Map(csv('trips.txt').map((t) => [t.trip_id, t]));
  const calendar = csv('calendar.txt');
  const exceptions = csv('calendar_dates.txt');
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const dow = (date) => new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(4, 6)) - 1, Number(date.slice(6, 8)))).getUTCDay();
  const active = (date) => {
    const on = new Set(calendar.filter((s) => s.start_date <= date && date <= s.end_date && s[days[dow(date)]] === '1').map((s) => s.service_id));
    for (const e of exceptions) if (e.date === date) { if (e.exception_type === '1') on.add(e.service_id); else on.delete(e.service_id); }
    return on;
  };
  const min = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const places = [
    ['Union Station (rail)', { station: '89' }],
    ['University of Denver (rail)', { station: '129' }],
    ['17th & Lawrence (Denver bus)', { stop: '17717' }],
    ['15th & Welton (Denver bus)', { stop: '17701' }],
    ['Downtown Boulder Station Gate M', { stop: '35518' }],
    ['Broadway & Elder Ave (Boulder bus)', { stop: '12514' }],
  ];
  const ids = (p) => (p.station ? index.stations[p.station] ?? [] : [p.stop]).map(String);
  const wanted = new Set(places.flatMap(([, p]) => ids(p)));
  // One pass over stop_times: keep the chosen stops, and each trip's last sequence.
  const lastSeq = new Map();
  const at = new Map();
  const rows = gtfs.text['stop_times.txt'].split('\n');
  const head = rows.shift().replace(/^\uFEFF/, '').split(',');
  const col = (n) => head.indexOf(n);
  const T = col('trip_id'), D = col('departure_time'), S = col('stop_id'), Q = col('stop_sequence'), P = col('pickup_type');
  for (const line of rows) {
    if (!line) continue;
    const r = line.split(',');
    const seq = Number(r[Q]);
    if (seq > (lastSeq.get(r[T]) ?? -Infinity)) lastSeq.set(r[T], seq);
    if (!wanted.has(r[S])) continue;
    if (!at.has(r[S])) at.set(r[S], []);
    at.get(r[S]).push([r[T], seq, r[D], r[P]]);
  }
  const NOW = 12 * 60;
  const WITHIN = 180;
  const record = (id) => files[chunkOf(id, index.files)]?.[id] ?? null;
  console.log(`\nDepartures at noon, next ${WITHIN / 60} hours: the map's card vs RTD's raw stop_times (${places.length} places). "same" lists route:time pairs both agree on.`);
  let bad = 0;
  for (const [date, label] of dates) {
    const today = active(date);
    const yesterday = active(addDays(date, -1));
    for (const [place, p] of places) {
      const stopIds = ids(p);
      const mapSet = new Set();
      const records = stopIds.map(record).filter(Boolean);
      for (const row of upcoming(records, index, { date, minutes: NOW }, { each: Infinity, within: WITHIN }).rows) {
        for (const t of row.times) mapSet.add(`${row.name}:${Math.round(t.scheduled)}`);
      }
      const gtfsSet = new Set();
      for (const id of stopIds) for (const [tripId, seq, dep, pickup] of at.get(id) ?? []) {
        const trip = tripOf.get(tripId);
        if (!trip || seq === lastSeq.get(tripId) || pickup.trim() === '1' || !dep) continue;
        const shift = today.has(trip.service_id) ? 0 : yesterday.has(trip.service_id) ? -1440 : null;
        if (shift === null) continue;
        const t = min(dep.trim()) + shift;
        if (t < NOW || t > NOW + WITHIN) continue;
        gtfsSet.add(`${shortName.get(trip.route_id)}:${t}`);
      }
      const missing = [...gtfsSet].filter((x) => !mapSet.has(x));
      const extra = [...mapSet].filter((x) => !gtfsSet.has(x));
      const ok = missing.length === 0 && extra.length === 0;
      if (!ok) bad++;
      console.log(`  ${date} ${label} ${place}: map ${mapSet.size}, GTFS ${gtfsSet.size}, ${ok ? 'equal' : `DIFFER (map lacks ${missing.slice(0, 4).join(' ')}; map adds ${extra.slice(0, 4).join(' ')})`}`);
    }
  }
  console.log(bad ? `\n${bad} place-days differ` : '\nAll place-days equal: the card shows exactly RTD\'s timetable.');
}
