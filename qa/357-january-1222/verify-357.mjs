// #357 readiness on 2026-12-22: does a build made on 2027-01-03 take
// RTD's January schedule, and does the watcher alert at Denver midnight?
// Read-only: it fetches the live site's meta.json and departures index and
// RTD's real GTFS zip (cached outside the repo), then calls the same
// functions the build and the hourly check call. Nothing is rebuilt.
//
//   node qa/357-january-1222/verify-357.mjs
import { createHash } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadGtfs, readCsv, representativeDates, ymd } from '../../scripts/lib/gtfs.mjs';
import { scheduleDue } from '../../refresh/check.mjs';

const SITE = (process.env.RTD_SITE_URL ?? 'https://rtd-system-map.pages.dev').replace(/\/$/, '');
const CACHE = path.join(tmpdir(), 'rtd-357-gtfs.zip');
let failures = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures++;
};

const meta = await (await fetch(`${SITE}/data/meta.json`)).json();
const index = await (await fetch(`${SITE}/data/departures/index.json`)).json();
console.log(`live build: ${meta.built}  dates ${JSON.stringify(meta.dates)}`);
console.log(`live GTFS: ${meta.sources.gtfs.version} ${meta.sources.gtfs.start}..${meta.sources.gtfs.end}`);

await mkdir(path.dirname(CACHE), { recursive: true });
const gtfs = await loadGtfs(meta.sources.gtfs.url, CACHE);
check(gtfs.sha256 === meta.sources.gtfs.sha256, `GTFS zip sha256 ${gtfs.sha256.slice(0, 12)}… matches the live build's source`);

// The feed's own periods, from calendar.txt: start date -> services.
const periods = new Map();
for (const c of readCsv(gtfs.text['calendar.txt'])) {
  const p = periods.get(c.start_date) ?? { services: 0, firstEnd: c.end_date, lastEnd: c.end_date };
  p.services++;
  p.firstEnd = [p.firstEnd, c.end_date].sort()[0];
  p.lastEnd = [p.lastEnd, c.end_date].sort().at(-1);
  periods.set(c.start_date, p);
}
const starts = [...periods.keys()].sort();
console.log(`feed periods: ${starts.map((s) => `${s} (${periods.get(s).services} services, ends ${periods.get(s).firstEnd}..${periods.get(s).lastEnd})`).join(', ')}`);
check(starts.includes('20270103'), 'the feed carries a period starting 20270103');

const periodOn = (day) => starts.filter((s) => s <= day).at(-1);
const nextPeriod = (day) => starts.find((s) => s > day) ?? '99999999';

// Every build day in the feed's span: the sampled dates must stay inside the
// period in effect that day (never borrow the next period early), and from a
// period's start they must be the new period's.
let sweepDays = 0;
const bad = [];
for (let d = new Date(Date.UTC(2026, 8, 27)); ymd(d) <= '20270327'; d = new Date(d.getTime() + 864e5)) {
  const day = ymd(d);
  const dates = Object.values(representativeDates(gtfs.text, d)).map((x) => x.date.replaceAll('-', ''));
  const p = periodOn(day);
  sweepDays++;
  if (dates.some((x) => x < p || x >= nextPeriod(day))) bad.push(`${day}: ${dates.join(' ')} outside ${p}..${nextPeriod(day)}`);
}
check(bad.length === 0, `representativeDates sweep ${sweepDays} build days 20260927..20270327 stays in the day's period${bad.length ? ` (${bad.slice(0, 3).join('; ')})` : ''}`);

for (const day of ['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04']) {
  const dates = Object.fromEntries(Object.entries(representativeDates(gtfs.text, new Date(`${day}T00:00:00Z`))).map(([k, v]) => [k, v.date]));
  console.log(`  build ${day}: ${JSON.stringify(dates)} -> period ${periodOn(day.replaceAll('-', ''))}`);
}
const jan3 = Object.values(representativeDates(gtfs.text, new Date('2027-01-03T00:00:00Z'))).map((x) => x.date.replaceAll('-', ''));
check(jan3.every((x) => x >= '20270103'), 'a 2027-01-03 build samples only the January period');
const jan2 = Object.values(representativeDates(gtfs.text, new Date('2027-01-02T00:00:00Z'))).map((x) => x.date.replaceAll('-', ''));
check(jan2.every((x) => x < '20270103'), 'a 2027-01-02 build still samples only the December period');

// The watcher, on the live build and index: silent until Denver midnight.
for (const [t, want] of [
  ['2026-12-22T12:00:00Z', null],
  ['2027-01-03T06:59:00Z', null],
  ['2027-01-03T07:00:00Z', /starting 2027-01-03/],
]) {
  const got = scheduleDue(meta, index, new Date(t));
  check(want === null ? got === null : want.test(got ?? ''), `scheduleDue at ${t}: ${got ?? 'null'}`);
}

// Route 131 runs only in the January period; RTD's map layers do not carry
// it yet, so the rebuild must be run again when they flip (#437).
const janServices = new Set(readCsv(gtfs.text['calendar.txt']).filter((c) => c.start_date === '20270103').map((c) => c.service_id));
const route131 = readCsv(gtfs.text['trips.txt']).filter((t) => t.route_id === '131');
check(route131.length > 0 && route131.every((t) => janServices.has(t.service_id)), `route 131's ${route131.length} trips all run in the 20270103 period`);
console.log(`note: route 131 on the live map's layers? ${meta.unmatched?.gtfsRoutesNotOnMap?.includes('131') ? 'no (listed unmatched; rebuild again when the layers flip)' : 'yes'}`);

console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nALL CHECKS PASS');
process.exit(failures ? 1 : 0);
