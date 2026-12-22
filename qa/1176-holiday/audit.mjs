// #1176 holiday audit: what RTD's own calendar says for Dec 24, 25, 31 and Jan 1,
// and what the map's Live tiers make of it. Reads the build on disk (public/data),
// so it needs no network:  node qa/1176-holiday/audit.mjs
import fs from 'node:fs';
import { servicesOn } from '../../public/js/panel/departures.js';
import { routeTiers, patternTimes, nowPhrase } from '../../public/js/live-now.js';

const root = new URL('../../', import.meta.url);
const dir = new URL('public/data/departures/', root);
const index = JSON.parse(fs.readFileSync(new URL('index.json', dir), 'utf8'));
const files = fs.readdirSync(dir).filter((f) => !f.startsWith('trips-') && f !== 'index.json')
  .map((f) => JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8')));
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
